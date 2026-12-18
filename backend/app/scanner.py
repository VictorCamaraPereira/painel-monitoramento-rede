"""Ping real OPCIONAL — só em IPs informados explicitamente pelo usuário.

Regras de segurança (não negociáveis, mano):
- Só IP literal válido (sem hostname, sem faixa, sem CIDR).
- Lista curta (validada no modelo: máx. 20 IPs).
- Timeout curto (1s no ping, 0.3s por porta).
- Sem shell: subprocess com lista de argumentos, nada de injeção.
- Porta só é testada se o usuário pedir, e só nas portas comuns abaixo.
- Use só na sua rede ou em rede que você tem autorização pra testar.
"""
from __future__ import annotations

import ipaddress
import platform
import re
import socket
import subprocess
import time

COMMON_PORTS: dict[int, str] = {
    21: "ftp", 22: "ssh", 23: "telnet", 53: "dns", 80: "http",
    443: "https", 445: "smb", 3389: "rdp", 8080: "http-alt", 9100: "jetdirect",
}

PING_TIMEOUT_SECONDS = 1
PORT_TIMEOUT_SECONDS = 0.3


def validate_ip(value: str) -> str:
    """Retorna o IP normalizado ou levanta ValueError."""
    try:
        return str(ipaddress.ip_address(value.strip()))
    except ValueError:
        raise ValueError(f"IP inválido (só IP literal é aceito): {value!r}") from None


def ping(ip: str) -> tuple[bool, float | None, str | None]:
    """Um único ping com timeout curto. Retorna (respondeu, tempo_ms, erro).

    erro != None significa que o ping nem rodou (ex.: sem permissão de
    socket raw no ambiente) — diferente de "host não respondeu".
    """
    ip = validate_ip(ip)
    if platform.system().lower() == "windows":
        cmd = ["ping", "-n", "1", "-w", str(PING_TIMEOUT_SECONDS * 1000), ip]
    else:
        cmd = ["ping", "-c", "1", "-W", str(PING_TIMEOUT_SECONDS), ip]
    start = time.monotonic()
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True,
                              timeout=PING_TIMEOUT_SECONDS + 2)
    except (subprocess.TimeoutExpired, FileNotFoundError, OSError):
        return False, None, "ping indisponível neste ambiente"
    if proc.returncode != 0:
        if "permitted" in proc.stderr.lower() or "permission" in proc.stderr.lower():
            return False, None, "ping sem permissão neste ambiente (socket raw bloqueado)"
        return False, None, None
    match = re.search(r"time[=<]([\d.]+)\s*ms", proc.stdout)
    tempo = float(match.group(1)) if match else (time.monotonic() - start) * 1000
    return True, round(tempo, 2), None


def check_common_ports(ip: str) -> list[tuple[int, str]]:
    """Testa conexão TCP nas portas comuns do IP informado (timeout curto)."""
    ip = validate_ip(ip)
    abertas: list[tuple[int, str]] = []
    for numero, servico in COMMON_PORTS.items():
        try:
            with socket.create_connection((ip, numero), timeout=PORT_TIMEOUT_SECONDS):
                abertas.append((numero, servico))
        except OSError:
            continue
    return abertas
