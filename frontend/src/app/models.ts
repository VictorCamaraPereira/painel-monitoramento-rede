// Modelos tipados — espelho dos modelos Pydantic do backend (app/models.py).
// TypeScript forte de ponta a ponta, do jeitinho que empresa corporativa gosta.

export type DeviceStatus = 'online' | 'offline' | 'desconhecido';
export type AlertType = 'dispositivo_novo' | 'porta_nova' | 'dispositivo_sumiu';

export interface PortInfo {
  numero: number;
  protocolo: string;
  servico: string;
  estado: string;
  primeira_vez_vista: string;
}

export interface HistoryEvent {
  quando: string;
  tipo: string;
  descricao: string;
}

export interface Device {
  id: string;
  ip: string;
  mac: string | null;
  hostname: string;
  fabricante: string | null;
  status: DeviceStatus;
  confiavel: boolean;
  /** true = dado fictício de demonstração, nunca rede real. */
  is_example: boolean;
  fonte: string;
  primeira_vez_visto: string;
  ultima_vez_visto: string;
  portas: PortInfo[];
  historico: HistoryEvent[];
}

export interface Alert {
  id: string;
  tipo: AlertType;
  dispositivo_id: string;
  ip: string;
  hostname: string;
  mensagem: string;
  criado_em: string;
  /** Ciclo de vida: aberto -> reconhecido (vi) -> resolvido (tratei). */
  reconhecido: boolean;
  reconhecido_em: string | null;
  resolvido: boolean;
  resolvido_em: string | null;
  is_example: boolean;
}

export interface AlertSummary {
  total: number;
  abertos: number;
  reconhecidos: number;
  resolvidos: number;
  por_tipo: Record<string, number>;
}

export interface Dashboard {
  total_dispositivos: number;
  online_agora: number;
  offline: number;
  nao_confiaveis: number;
  alertas_nao_reconhecidos: number;
  alertas_abertos: number;
  alertas_resolvidos: number;
  alertas_recentes: Alert[];
  contem_dados_de_exemplo: boolean;
  aviso: string;
}

export interface PingResult {
  ip: string;
  respondeu: boolean;
  tempo_ms: number | null;
  dispositivo_novo: boolean;
  portas_abertas: number[];
  erro: string | null;
}

export interface Settings {
  faixa_rede_exemplo: string;
  intervalo_varredura_segundos: number;
  alertar_dispositivo_novo: boolean;
  alertar_porta_nova: boolean;
}
