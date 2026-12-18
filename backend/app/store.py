"""Inventário persistido em SQLite + dados de EXEMPLO.

Persistência (sqlite3 da stdlib — zero dependência nova, roda com um
comando, sem conta em nuvem): dispositivos, portas, histórico de cada
dispositivo, alertas (com reconhecer/resolver) e configurações ficam
num arquivo .db e sobrevivem a restart do backend. A spec prevê
Supabase/Postgres depois — a troca continua isolada nesta classe, o
resto da API não muda.

Como funciona: o Store mantém o inventário em memória (leitura rápida,
regras de alerta simples) e grava cada mutação no SQLite na mesma
transação (write-through). Ao subir, carrega tudo do banco; os dados
de exemplo só são semeados se o banco estiver vazio.

Caminho do banco: argumento `db_path` > variável de ambiente
PAINEL_DB_PATH > ":memory:" (efêmero, útil pra teste). Quem roda a API
(app/main.py) passa um arquivo por padrão — ver lá.

ATENÇÃO: todos os dispositivos semeados aqui são FICTÍCIOS
(is_example=True, hostname começando com "exemplo-"). Eles existem pra
demonstrar a tela sem precisar escanear rede nenhuma.
"""
from __future__ import annotations

import os
import sqlite3
import threading
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Iterator

from .models import (
    Alert,
    AlertSummary,
    AlertType,
    Device,
    DeviceStatus,
    HistoryEvent,
    PortInfo,
    Settings,
)

_SCHEMA = """
CREATE TABLE IF NOT EXISTS devices (
    id TEXT PRIMARY KEY,
    ip TEXT NOT NULL UNIQUE,
    mac TEXT,
    hostname TEXT NOT NULL,
    fabricante TEXT,
    status TEXT NOT NULL,
    confiavel INTEGER NOT NULL DEFAULT 0,
    is_example INTEGER NOT NULL DEFAULT 0,
    fonte TEXT NOT NULL,
    primeira_vez_visto TEXT NOT NULL,
    ultima_vez_visto TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ports (
    device_id TEXT NOT NULL REFERENCES devices(id),
    numero INTEGER NOT NULL,
    protocolo TEXT NOT NULL,
    servico TEXT NOT NULL,
    estado TEXT NOT NULL,
    primeira_vez_vista TEXT NOT NULL,
    PRIMARY KEY (device_id, numero, protocolo)
);
CREATE TABLE IF NOT EXISTS history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    device_id TEXT NOT NULL REFERENCES devices(id),
    quando TEXT NOT NULL,
    tipo TEXT NOT NULL,
    descricao TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS alerts (
    id TEXT PRIMARY KEY,
    tipo TEXT NOT NULL,
    dispositivo_id TEXT NOT NULL,
    ip TEXT NOT NULL,
    hostname TEXT NOT NULL,
    mensagem TEXT NOT NULL,
    criado_em TEXT NOT NULL,
    reconhecido INTEGER NOT NULL DEFAULT 0,
    reconhecido_em TEXT,
    resolvido INTEGER NOT NULL DEFAULT 0,
    resolvido_em TEXT,
    is_example INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS meta (
    chave TEXT PRIMARY KEY,
    valor TEXT NOT NULL
);
"""


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _iso(dt: datetime) -> str:
    return dt.isoformat()


def _parse(value: str) -> datetime:
    return datetime.fromisoformat(value)


class Store:
    def __init__(self, db_path: str | Path | None = None) -> None:
        resolved = str(db_path) if db_path is not None else os.environ.get(
            "PAINEL_DB_PATH", ":memory:")
        self.db_path = resolved
        self.persistent = resolved != ":memory:"
        if self.persistent:
            Path(resolved).expanduser().parent.mkdir(parents=True, exist_ok=True)
        # check_same_thread=False + lock: endpoints sync do FastAPI rodam
        # em threadpool, então a conexão é compartilhada com segurança.
        self._conn = sqlite3.connect(
            resolved, check_same_thread=False, isolation_level=None)
        self._conn.row_factory = sqlite3.Row
        self._lock = threading.RLock()
        self._tx_depth = 0
        with self._lock:
            if self.persistent:
                self._conn.execute("PRAGMA journal_mode=WAL")
            self._conn.execute("PRAGMA foreign_keys=ON")
            self._conn.executescript(_SCHEMA)

        self.devices: dict[str, Device] = {}
        self.alerts: list[Alert] = []  # mais recentes primeiro
        self.settings = Settings()
        self._next_id = 1
        self._simulated_round = 0
        self._load()
        if not self.devices:
            with self._tx():
                self._seed_examples()

    # ---------- infraestrutura SQLite ----------
    @contextmanager
    def _tx(self) -> Iterator[None]:
        """Transação reentrante: só o nível mais externo faz BEGIN/COMMIT."""
        with self._lock:
            if self._tx_depth == 0:
                self._conn.execute("BEGIN")
            self._tx_depth += 1
            try:
                yield
            except BaseException:
                self._tx_depth -= 1
                if self._tx_depth == 0:
                    self._conn.execute("ROLLBACK")
                raise
            else:
                self._tx_depth -= 1
                if self._tx_depth == 0:
                    self._conn.execute("COMMIT")

    def close(self) -> None:
        with self._lock:
            self._conn.close()

    def _set_meta(self, chave: str, valor: str) -> None:
        self._conn.execute(
            "INSERT INTO meta(chave, valor) VALUES(?, ?) "
            "ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor",
            (chave, valor))

    def _load(self) -> None:
        with self._lock:
            meta = {r["chave"]: r["valor"]
                    for r in self._conn.execute("SELECT chave, valor FROM meta")}
            self._next_id = int(meta.get("next_id", "1"))
            self._simulated_round = int(meta.get("simulated_round", "0"))

            row = self._conn.execute(
                "SELECT json FROM settings WHERE id=1").fetchone()
            if row is not None:
                self.settings = Settings.model_validate_json(row["json"])

            ports: dict[str, list[PortInfo]] = {}
            for r in self._conn.execute(
                    "SELECT * FROM ports ORDER BY numero"):
                ports.setdefault(r["device_id"], []).append(PortInfo(
                    numero=r["numero"], protocolo=r["protocolo"],
                    servico=r["servico"], estado=r["estado"],
                    primeira_vez_vista=_parse(r["primeira_vez_vista"])))

            history: dict[str, list[HistoryEvent]] = {}
            for r in self._conn.execute(
                    "SELECT * FROM history ORDER BY quando, id"):
                history.setdefault(r["device_id"], []).append(HistoryEvent(
                    quando=_parse(r["quando"]), tipo=r["tipo"],
                    descricao=r["descricao"]))

            for r in self._conn.execute("SELECT * FROM devices"):
                device = Device(
                    id=r["id"], ip=r["ip"], mac=r["mac"],
                    hostname=r["hostname"], fabricante=r["fabricante"],
                    status=DeviceStatus(r["status"]),
                    confiavel=bool(r["confiavel"]),
                    is_example=bool(r["is_example"]), fonte=r["fonte"],
                    primeira_vez_visto=_parse(r["primeira_vez_visto"]),
                    ultima_vez_visto=_parse(r["ultima_vez_visto"]),
                    portas=ports.get(r["id"], []),
                    historico=history.get(r["id"], []))
                self.devices[device.id] = device

            # rowid DESC = ordem de inserção invertida (mais novo primeiro),
            # igual ao comportamento antigo da lista em memória.
            for r in self._conn.execute(
                    "SELECT * FROM alerts ORDER BY rowid DESC"):
                self.alerts.append(Alert(
                    id=r["id"], tipo=AlertType(r["tipo"]),
                    dispositivo_id=r["dispositivo_id"], ip=r["ip"],
                    hostname=r["hostname"], mensagem=r["mensagem"],
                    criado_em=_parse(r["criado_em"]),
                    reconhecido=bool(r["reconhecido"]),
                    reconhecido_em=(_parse(r["reconhecido_em"])
                                    if r["reconhecido_em"] else None),
                    resolvido=bool(r["resolvido"]),
                    resolvido_em=(_parse(r["resolvido_em"])
                                  if r["resolvido_em"] else None),
                    is_example=bool(r["is_example"])))

            # Rede de segurança: nunca reusar um id que já existe no banco,
            # mesmo se o meta estiver atrasado (ex.: banco editado na mão).
            for existing in list(self.devices) + [a.id for a in self.alerts]:
                suffix = existing.rsplit("-", 1)[-1]
                if suffix.isdigit():
                    self._next_id = max(self._next_id, int(suffix) + 1)

    # ---------- gravação (write-through) ----------
    def _new_id(self, prefix: str) -> str:
        new = f"{prefix}-{self._next_id:04d}"
        self._next_id += 1
        self._set_meta("next_id", str(self._next_id))
        return new

    def _save_device(self, d: Device) -> None:
        self._conn.execute(
            "INSERT INTO devices(id, ip, mac, hostname, fabricante, status,"
            " confiavel, is_example, fonte, primeira_vez_visto,"
            " ultima_vez_visto) VALUES(?,?,?,?,?,?,?,?,?,?,?)"
            " ON CONFLICT(id) DO UPDATE SET ip=excluded.ip, mac=excluded.mac,"
            " hostname=excluded.hostname, fabricante=excluded.fabricante,"
            " status=excluded.status, confiavel=excluded.confiavel,"
            " is_example=excluded.is_example, fonte=excluded.fonte,"
            " primeira_vez_visto=excluded.primeira_vez_visto,"
            " ultima_vez_visto=excluded.ultima_vez_visto",
            (d.id, d.ip, d.mac, d.hostname, d.fabricante, d.status.value,
             int(d.confiavel), int(d.is_example), d.fonte,
             _iso(d.primeira_vez_visto), _iso(d.ultima_vez_visto)))

    def _save_port(self, device_id: str, p: PortInfo) -> None:
        self._conn.execute(
            "INSERT INTO ports(device_id, numero, protocolo, servico, estado,"
            " primeira_vez_vista) VALUES(?,?,?,?,?,?)"
            " ON CONFLICT(device_id, numero, protocolo) DO UPDATE SET"
            " servico=excluded.servico, estado=excluded.estado",
            (device_id, p.numero, p.protocolo, p.servico, p.estado,
             _iso(p.primeira_vez_vista)))

    def _add_history(self, device: Device, tipo: str, descricao: str,
                     quando: datetime | None = None) -> HistoryEvent:
        event = HistoryEvent(quando=quando or _now(), tipo=tipo,
                             descricao=descricao)
        device.historico.append(event)
        self._conn.execute(
            "INSERT INTO history(device_id, quando, tipo, descricao)"
            " VALUES(?,?,?,?)",
            (device.id, _iso(event.quando), tipo, descricao))
        return event

    def _add_alert(self, tipo: AlertType, device: Device, mensagem: str) -> Alert:
        alert = Alert(
            id=self._new_id("alerta"),
            tipo=tipo,
            dispositivo_id=device.id,
            ip=device.ip,
            hostname=device.hostname,
            mensagem=mensagem,
            criado_em=_now(),
            is_example=device.is_example,
        )
        self.alerts.insert(0, alert)
        self._conn.execute(
            "INSERT INTO alerts(id, tipo, dispositivo_id, ip, hostname,"
            " mensagem, criado_em, reconhecido, reconhecido_em, resolvido,"
            " resolvido_em, is_example) VALUES(?,?,?,?,?,?,?,0,NULL,0,NULL,?)",
            (alert.id, tipo.value, device.id, device.ip, device.hostname,
             mensagem, _iso(alert.criado_em), int(alert.is_example)))
        return alert

    def _save_alert_state(self, alert: Alert) -> None:
        self._conn.execute(
            "UPDATE alerts SET reconhecido=?, reconhecido_em=?, resolvido=?,"
            " resolvido_em=? WHERE id=?",
            (int(alert.reconhecido),
             _iso(alert.reconhecido_em) if alert.reconhecido_em else None,
             int(alert.resolvido),
             _iso(alert.resolvido_em) if alert.resolvido_em else None,
             alert.id))

    def _seed_examples(self) -> None:
        now = _now()
        seed = [
            # ip, hostname, fabricante, status, confiavel, portas[(n, servico)]
            ("192.168.0.1", "exemplo-roteador", "Fabricante Exemplo A",
             DeviceStatus.online, True, [(80, "http"), (443, "https"), (53, "dns")]),
            ("192.168.0.10", "exemplo-notebook", "Fabricante Exemplo B",
             DeviceStatus.online, True, [(22, "ssh")]),
            ("192.168.0.20", "exemplo-celular", "Fabricante Exemplo C",
             DeviceStatus.online, True, []),
            ("192.168.0.30", "exemplo-impressora", "Fabricante Exemplo D",
             DeviceStatus.online, True, [(9100, "jetdirect"), (80, "http")]),
            ("192.168.0.45", "exemplo-desconhecido", None,
             DeviceStatus.online, False, [(23, "telnet"), (8080, "http-alt")]),
            ("192.168.0.60", "exemplo-smart-tv", "Fabricante Exemplo E",
             DeviceStatus.offline, True, [(8008, "http-alt")]),
        ]
        for i, (ip, host, fab, status, confiavel, portas) in enumerate(seed):
            first = now - timedelta(days=7 - i)
            device = Device(
                id=self._new_id("dev"),
                ip=ip,
                mac=f"AA:BB:CC:00:00:{i + 1:02X}",  # MAC fictício de exemplo
                hostname=host,
                fabricante=fab,
                status=status,
                confiavel=confiavel,
                is_example=True,
                fonte="exemplo",
                primeira_vez_visto=first,
                ultima_vez_visto=now - timedelta(minutes=2 if status == DeviceStatus.online else 180),
            )
            self.devices[device.id] = device
            self._save_device(device)
            for numero, servico in portas:
                port = PortInfo(numero=numero, servico=servico,
                                primeira_vez_vista=first)
                device.portas.append(port)
                self._save_port(device.id, port)
            self._add_history(
                device, "visto",
                "Dispositivo de exemplo visto pela primeira vez (dado fictício).",
                quando=first)
            if not confiavel:
                self._add_alert(
                    AlertType.dispositivo_novo, device,
                    f"Dispositivo novo (EXEMPLO) na rede: {host} ({ip}) — ainda não marcado como confiável.",
                )

    # ---------- consultas ----------
    def list_devices(self, search: str = "", status: str = "", port: int | None = None) -> list[Device]:
        result = list(self.devices.values())
        if search:
            q = search.lower()
            result = [d for d in result
                      if q in d.ip.lower() or q in d.hostname.lower()
                      or q in (d.fabricante or "").lower()]
        if status:
            result = [d for d in result if d.status.value == status]
        if port is not None:
            result = [d for d in result if any(p.numero == port for p in d.portas)]
        return sorted(result, key=lambda d: d.ip)

    def get(self, device_id: str) -> Device | None:
        return self.devices.get(device_id)

    def find_by_ip(self, ip: str) -> Device | None:
        return next((d for d in self.devices.values() if d.ip == ip), None)

    def list_alerts(self, tipo: str = "", reconhecido: bool | None = None,
                    resolvido: bool | None = None,
                    dispositivo_id: str = "",
                    limit: int | None = None) -> list[Alert]:
        """Histórico de alertas (mais recentes primeiro), com filtros."""
        result = self.alerts
        if tipo:
            result = [a for a in result if a.tipo.value == tipo]
        if reconhecido is not None:
            result = [a for a in result if a.reconhecido is reconhecido]
        if resolvido is not None:
            result = [a for a in result if a.resolvido is resolvido]
        if dispositivo_id:
            result = [a for a in result if a.dispositivo_id == dispositivo_id]
        return result[:limit] if limit is not None else list(result)

    def alert_summary(self) -> AlertSummary:
        por_tipo: dict[str, int] = {}
        for a in self.alerts:
            por_tipo[a.tipo.value] = por_tipo.get(a.tipo.value, 0) + 1
        return AlertSummary(
            total=len(self.alerts),
            abertos=sum(1 for a in self.alerts
                        if not a.reconhecido and not a.resolvido),
            reconhecidos=sum(1 for a in self.alerts
                             if a.reconhecido and not a.resolvido),
            resolvidos=sum(1 for a in self.alerts if a.resolvido),
            por_tipo=por_tipo,
        )

    # ---------- mutações / regras de alerta ----------
    def register_seen(self, ip: str, *, is_example: bool, fonte: str,
                      hostname: str | None = None,
                      open_ports: list[tuple[int, str]] | None = None) -> tuple[Device, bool]:
        """Registra um dispositivo visto. Retorna (device, eh_novo).

        Regras (o coração SOC do projeto):
        - IP nunca visto -> cria dispositivo + alerta 'dispositivo_novo'
        - Porta aberta que não existia -> alerta 'porta_nova'
        - Dispositivo que tinha sumido e voltou -> evento no histórico
        Tudo gravado no SQLite na mesma transação.
        """
        with self._tx():
            now = _now()
            device = self.find_by_ip(ip)
            is_new = device is None
            if is_new:
                device = Device(
                    id=self._new_id("dev"), ip=ip,
                    hostname=hostname or f"dispositivo-{ip}",
                    status=DeviceStatus.online, confiavel=False,
                    is_example=is_example, fonte=fonte,
                    primeira_vez_visto=now, ultima_vez_visto=now,
                )
                self.devices[device.id] = device
                self._save_device(device)
                self._add_history(device, "visto",
                                  f"Visto pela primeira vez via {fonte}.",
                                  quando=now)
                if self.settings.alertar_dispositivo_novo:
                    self._add_alert(AlertType.dispositivo_novo, device,
                                    f"Dispositivo novo na rede: {device.hostname} ({ip}).")
            else:
                voltou = device.status == DeviceStatus.offline
                device.status = DeviceStatus.online
                device.ultima_vez_visto = now
                self._save_device(device)
                if voltou:
                    self._add_history(device, "voltou",
                                      "Voltou a responder.", quando=now)

            for numero, servico in open_ports or []:
                if not any(p.numero == numero for p in device.portas):
                    port = PortInfo(numero=numero, servico=servico,
                                    primeira_vez_vista=now)
                    device.portas.append(port)
                    self._save_port(device.id, port)
                    self._add_history(
                        device, "porta_nova",
                        f"Porta {numero}/{servico} aberta detectada.",
                        quando=now)
                    if not is_new and self.settings.alertar_porta_nova:
                        self._add_alert(AlertType.porta_nova, device,
                                        f"Porta nova aberta em {device.hostname} ({ip}): {numero}/{servico}.")
            return device, is_new

    def mark_offline(self, device: Device) -> None:
        with self._tx():
            if device.status == DeviceStatus.online:
                device.status = DeviceStatus.offline
                self._save_device(device)
                self._add_history(device, "sumiu", "Parou de responder.")
                self._add_alert(AlertType.dispositivo_sumiu, device,
                                f"Dispositivo sumiu: {device.hostname} ({device.ip}).")

    def set_trusted(self, device_id: str, confiavel: bool) -> Device | None:
        with self._tx():
            device = self.get(device_id)
            if device is None:
                return None
            if device.confiavel != confiavel:
                device.confiavel = confiavel
                self._save_device(device)
                self._add_history(
                    device,
                    "marcado_confiavel" if confiavel else "confianca_removida",
                    "Marcado como confiável." if confiavel
                    else "Confiança removida.")
            return device

    def acknowledge_alert(self, alert_id: str) -> Alert | None:
        """Reconhecer = 'vi, tô ciente'. Idempotente (mantém o 1º horário)."""
        with self._tx():
            alert = next((a for a in self.alerts if a.id == alert_id), None)
            if alert is None:
                return None
            if not alert.reconhecido:
                alert.reconhecido = True
                alert.reconhecido_em = _now()
                self._save_alert_state(alert)
            return alert

    def resolve_alert(self, alert_id: str) -> Alert | None:
        """Resolver = 'problema tratado'. Implica reconhecer. Idempotente."""
        with self._tx():
            alert = next((a for a in self.alerts if a.id == alert_id), None)
            if alert is None:
                return None
            if not alert.resolvido:
                now = _now()
                if not alert.reconhecido:
                    alert.reconhecido = True
                    alert.reconhecido_em = now
                alert.resolvido = True
                alert.resolvido_em = now
                self._save_alert_state(alert)
            return alert

    def save_settings(self, settings: Settings) -> Settings:
        with self._tx():
            self.settings = settings
            self._conn.execute(
                "INSERT INTO settings(id, json) VALUES(1, ?)"
                " ON CONFLICT(id) DO UPDATE SET json=excluded.json",
                (settings.model_dump_json(),))
            return self.settings

    def simulated_scan(self) -> dict:
        """Descoberta SIMULADA: não toca na rede.

        Cada rodada atualiza 'última vez visto' dos exemplos online e,
        na primeira rodada, 'descobre' um dispositivo fictício novo pra
        demonstrar o alerta. Tudo marcado is_example=True. A rodada é
        persistida: reiniciar o back não "redescobre" o intruso.
        """
        with self._tx():
            self._simulated_round += 1
            self._set_meta("simulated_round", str(self._simulated_round))
            now = _now()
            for d in self.devices.values():
                if d.is_example and d.status == DeviceStatus.online:
                    d.ultima_vez_visto = now
                    self._save_device(d)
            novos: list[str] = []
            if self._simulated_round == 1 and self.find_by_ip("192.168.0.99") is None:
                device, _ = self.register_seen(
                    "192.168.0.99", is_example=True, fonte="exemplo",
                    hostname="exemplo-intruso-simulado",
                    open_ports=[(4444, "desconhecido")])
                novos.append(device.ip)
            return {
                "modo": "simulado",
                "aviso": "Descoberta simulada com dados de EXEMPLO — nenhuma rede foi escaneada.",
                "rodada": self._simulated_round,
                "dispositivos_exemplo_online": sum(
                    1 for d in self.devices.values()
                    if d.is_example and d.status == DeviceStatus.online),
                "novos_dispositivos_exemplo": novos,
            }
