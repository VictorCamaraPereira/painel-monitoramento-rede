"""API do Painel de Monitoramento de Rede (FastAPI).

Rodar:  uvicorn app.main:app --reload --port 8000
Docs interativas: http://127.0.0.1:8000/docs

Persistência: SQLite em arquivo (backend/painel.db por padrão), então
dispositivos, confiáveis, histórico e alertas sobrevivem a restart.
Pra trocar o caminho (ou usar ":memory:" efêmero), define a variável
de ambiente PAINEL_DB_PATH.
"""
from __future__ import annotations

import csv
import io
import os
from pathlib import Path

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse

from . import scanner
from .models import (
    Alert,
    AlertSummary,
    Device,
    HistoryEvent,
    PingResult,
    PingScanRequest,
    PortInfo,
    Settings,
    TrustedRequest,
)
from .store import Store

app = FastAPI(
    title="Painel de Monitoramento de Rede",
    description=(
        "Inventário de dispositivos, portas abertas e alertas de "
        "dispositivo novo. Dados semeados são de EXEMPLO (fictícios); "
        "ping real só nos IPs informados pelo usuário."
    ),
    version="0.2.0",
)
# Front Angular roda em outra porta no dev (4200) — CORS liberado só pra dev local.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:4200", "http://127.0.0.1:4200"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Banco em arquivo por padrão (backend/painel.db); PAINEL_DB_PATH sobrescreve.
_DEFAULT_DB = Path(__file__).resolve().parents[1] / "painel.db"
store = Store(os.environ.get("PAINEL_DB_PATH") or _DEFAULT_DB)


@app.get("/health")
def health() -> dict:
    return {
        "status": "ok",
        "servico": "painel-monitoramento-rede",
        "persistencia": "sqlite" if store.persistent else "memoria",
    }


@app.get("/api/dashboard")
def dashboard() -> dict:
    devices = list(store.devices.values())
    return {
        "total_dispositivos": len(devices),
        "online_agora": sum(1 for d in devices if d.status.value == "online"),
        "offline": sum(1 for d in devices if d.status.value == "offline"),
        "nao_confiaveis": sum(1 for d in devices if not d.confiavel),
        "alertas_nao_reconhecidos": sum(1 for a in store.alerts if not a.reconhecido),
        "alertas_abertos": sum(1 for a in store.alerts if not a.resolvido),
        "alertas_resolvidos": sum(1 for a in store.alerts if a.resolvido),
        "alertas_recentes": store.alerts[:5],
        "contem_dados_de_exemplo": any(d.is_example for d in devices),
        "aviso": "Dispositivos com is_example=true são fictícios, só pra demonstração.",
    }


@app.get("/api/devices", response_model=list[Device])
def list_devices(
    search: str = Query(default="", description="Busca por IP, hostname ou fabricante"),
    status: str = Query(default="", description="online | offline | desconhecido"),
    port: int | None = Query(default=None, description="Só quem tem essa porta aberta"),
) -> list[Device]:
    return store.list_devices(search=search, status=status, port=port)


@app.get("/api/devices/{device_id}", response_model=Device)
def get_device(device_id: str) -> Device:
    device = store.get(device_id)
    if device is None:
        raise HTTPException(status_code=404, detail="Dispositivo não encontrado")
    return device


@app.get("/api/devices/{device_id}/ports", response_model=list[PortInfo])
def device_ports(device_id: str) -> list[PortInfo]:
    device = store.get(device_id)
    if device is None:
        raise HTTPException(status_code=404, detail="Dispositivo não encontrado")
    return device.portas


@app.get("/api/devices/{device_id}/history", response_model=list[HistoryEvent])
def device_history(device_id: str) -> list[HistoryEvent]:
    """Histórico persistido do dispositivo (visto, sumiu, voltou, porta...)."""
    device = store.get(device_id)
    if device is None:
        raise HTTPException(status_code=404, detail="Dispositivo não encontrado")
    return device.historico


@app.patch("/api/devices/{device_id}/trusted", response_model=Device)
def set_trusted(device_id: str, body: TrustedRequest) -> Device:
    device = store.set_trusted(device_id, body.confiavel)
    if device is None:
        raise HTTPException(status_code=404, detail="Dispositivo não encontrado")
    return device


@app.get("/api/alerts", response_model=list[Alert])
def list_alerts(
    tipo: str = Query(default="", description="dispositivo_novo | porta_nova | dispositivo_sumiu"),
    reconhecido: bool | None = Query(default=None),
    resolvido: bool | None = Query(default=None),
    dispositivo_id: str = Query(default=""),
    limit: int | None = Query(default=None, ge=1, le=1000),
) -> list[Alert]:
    """Histórico de alertas persistido, mais recentes primeiro."""
    return store.list_alerts(
        tipo=tipo, reconhecido=reconhecido, resolvido=resolvido,
        dispositivo_id=dispositivo_id, limit=limit)


@app.get("/api/alerts/summary", response_model=AlertSummary)
def alerts_summary() -> AlertSummary:
    return store.alert_summary()


@app.patch("/api/alerts/{alert_id}/acknowledge", response_model=Alert)
def acknowledge_alert(alert_id: str) -> Alert:
    alert = store.acknowledge_alert(alert_id)
    if alert is None:
        raise HTTPException(status_code=404, detail="Alerta não encontrado")
    return alert


@app.patch("/api/alerts/{alert_id}/resolve", response_model=Alert)
def resolve_alert(alert_id: str) -> Alert:
    """Marca como resolvido (problema tratado); implica reconhecer."""
    alert = store.resolve_alert(alert_id)
    if alert is None:
        raise HTTPException(status_code=404, detail="Alerta não encontrado")
    return alert


@app.post("/api/scan/simulated")
def simulated_scan() -> dict:
    """Descoberta simulada com dados de exemplo — não toca na rede."""
    return store.simulated_scan()


@app.post("/api/scan/ping", response_model=list[PingResult])
def ping_scan(body: PingScanRequest) -> list[PingResult]:
    """Ping REAL só nos IPs informados (máx. 20, timeout curto).

    Quem responder e for desconhecido entra no inventário e gera alerta
    de dispositivo novo. Use só na sua rede / rede autorizada.
    """
    results: list[PingResult] = []
    for raw in body.ips:
        try:
            ip = scanner.validate_ip(raw)
        except ValueError as exc:
            results.append(PingResult(ip=raw, respondeu=False, erro=str(exc)))
            continue
        respondeu, tempo, erro_ping = scanner.ping(ip)
        portas: list[tuple[int, str]] = []
        novo = False
        if respondeu:
            if body.verificar_portas_comuns:
                portas = scanner.check_common_ports(ip)
            _, novo = store.register_seen(
                ip, is_example=False, fonte="ping_real", open_ports=portas)
        else:
            existing = store.find_by_ip(ip)
            if existing is not None and not existing.is_example:
                store.mark_offline(existing)
        results.append(PingResult(
            ip=ip, respondeu=respondeu, tempo_ms=tempo,
            dispositivo_novo=novo, portas_abertas=[n for n, _ in portas],
            erro=erro_ping))
    return results


@app.get("/api/export/csv", response_class=PlainTextResponse)
def export_csv() -> PlainTextResponse:
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["ip", "hostname", "fabricante", "status", "confiavel",
                     "exemplo", "portas_abertas", "primeira_vez_visto", "ultima_vez_visto"])
    for d in store.list_devices():
        writer.writerow([
            d.ip, d.hostname, d.fabricante or "", d.status.value, d.confiavel,
            d.is_example, ";".join(str(p.numero) for p in d.portas),
            d.primeira_vez_visto.isoformat(), d.ultima_vez_visto.isoformat(),
        ])
    return PlainTextResponse(
        buffer.getvalue(), media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=dispositivos.csv"})


@app.get("/api/settings", response_model=Settings)
def get_settings() -> Settings:
    return store.settings


@app.put("/api/settings", response_model=Settings)
def put_settings(body: Settings) -> Settings:
    return store.save_settings(body)
