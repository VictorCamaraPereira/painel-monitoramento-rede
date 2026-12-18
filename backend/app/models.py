"""Modelos de dados do painel (Pydantic).

Tudo tipado de ponta a ponta, tá ligado? Dispositivo, porta, alerta e
histórico são contratos claros entre o back (FastAPI) e o front (Angular).
"""
from __future__ import annotations

from datetime import datetime
from enum import Enum

from pydantic import BaseModel, Field


class DeviceStatus(str, Enum):
    online = "online"
    offline = "offline"
    desconhecido = "desconhecido"


class AlertType(str, Enum):
    dispositivo_novo = "dispositivo_novo"
    porta_nova = "porta_nova"
    dispositivo_sumiu = "dispositivo_sumiu"


class PortInfo(BaseModel):
    numero: int = Field(ge=1, le=65535)
    protocolo: str = "tcp"
    servico: str = "desconhecido"
    estado: str = "aberta"  # aberta | fechada | filtrada
    primeira_vez_vista: datetime


class HistoryEvent(BaseModel):
    quando: datetime
    tipo: str  # visto | sumiu | porta_nova | marcado_confiavel | ...
    descricao: str


class Device(BaseModel):
    id: str
    ip: str
    mac: str | None = None
    hostname: str
    fabricante: str | None = None
    status: DeviceStatus = DeviceStatus.desconhecido
    confiavel: bool = False
    # True = dado fictício de demonstração. NUNCA confundir com rede real.
    is_example: bool = False
    fonte: str = "exemplo"  # exemplo | ping_real | manual
    primeira_vez_visto: datetime
    ultima_vez_visto: datetime
    portas: list[PortInfo] = []
    historico: list[HistoryEvent] = []


class Alert(BaseModel):
    """Alerta persistido — o histórico de alertas sobrevive a restart.

    Ciclo de vida: aberto -> reconhecido (alguém viu) -> resolvido
    (problema tratado). Resolver implica reconhecer. Os timestamps
    reconhecido_em/resolvido_em ficam no histórico pra auditoria.
    """

    id: str
    tipo: AlertType
    dispositivo_id: str
    ip: str
    hostname: str
    mensagem: str
    criado_em: datetime
    reconhecido: bool = False
    reconhecido_em: datetime | None = None
    resolvido: bool = False
    resolvido_em: datetime | None = None
    is_example: bool = False


class AlertSummary(BaseModel):
    """Resumo do histórico de alertas (contadores pro dashboard/tela)."""

    total: int
    abertos: int  # nem reconhecidos nem resolvidos
    reconhecidos: int  # reconhecidos e ainda não resolvidos
    resolvidos: int
    por_tipo: dict[str, int] = {}


class PingScanRequest(BaseModel):
    """Ping REAL, mas só nos IPs que o usuário informar explicitamente.

    Sem varredura de faixa/sub-rede: isso aqui não é ferramenta pra
    escanear rede dos outros, mano. Só IP literal, lista curta.
    """

    ips: list[str] = Field(min_length=1, max_length=20)
    verificar_portas_comuns: bool = False


class PingResult(BaseModel):
    ip: str
    respondeu: bool
    tempo_ms: float | None = None
    dispositivo_novo: bool = False
    portas_abertas: list[int] = []
    erro: str | None = None


class TrustedRequest(BaseModel):
    confiavel: bool


class Settings(BaseModel):
    faixa_rede_exemplo: str = "192.168.0.0/24 (exemplo)"
    intervalo_varredura_segundos: int = Field(default=300, ge=30, le=86400)
    alertar_dispositivo_novo: bool = True
    alertar_porta_nova: bool = True
