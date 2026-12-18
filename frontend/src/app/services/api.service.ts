import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { catchError, Observable, of } from 'rxjs';
import { Alert, AlertSummary, Dashboard, Device, PingResult, Settings } from '../models';

/**
 * Serviço que conversa com o FastAPI.
 *
 * Se o backend estiver desligado, cai pra dados de EXEMPLO locais
 * (claramente marcados na tela) — assim dá pra demonstrar o front
 * sozinho pro recrutador, sem fingir que é rede real.
 */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly base = 'http://127.0.0.1:8000/api';

  /** true quando a tela está mostrando o fallback de exemplo. */
  readonly usandoExemploLocal = signal(false);

  private comFallback<T>(req: Observable<T>, exemplo: T): Observable<T> {
    return req.pipe(
      catchError(() => {
        this.usandoExemploLocal.set(true);
        return of(exemplo);
      }),
    );
  }

  dashboard(): Observable<Dashboard> {
    return this.comFallback(this.http.get<Dashboard>(`${this.base}/dashboard`), EXEMPLO_DASHBOARD);
  }

  devices(search = '', status = '', port: number | null = null): Observable<Device[]> {
    let params = new HttpParams().set('search', search).set('status', status);
    if (port !== null) params = params.set('port', port);
    return this.comFallback(
      this.http.get<Device[]>(`${this.base}/devices`, { params }),
      EXEMPLO_DEVICES.filter(
        (d) =>
          (!search || d.ip.includes(search) || d.hostname.includes(search.toLowerCase())) &&
          (!status || d.status === status) &&
          (port === null || d.portas.some((p) => p.numero === port)),
      ),
    );
  }

  device(id: string): Observable<Device> {
    return this.comFallback(
      this.http.get<Device>(`${this.base}/devices/${id}`),
      EXEMPLO_DEVICES.find((d) => d.id === id) ?? EXEMPLO_DEVICES[0],
    );
  }

  setTrusted(id: string, confiavel: boolean): Observable<Device> {
    return this.http.patch<Device>(`${this.base}/devices/${id}/trusted`, { confiavel });
  }

  /** Histórico completo de alertas persistido no backend (SQLite). */
  alerts(): Observable<Alert[]> {
    return this.comFallback(this.http.get<Alert[]>(`${this.base}/alerts`), EXEMPLO_ALERTS);
  }

  alertSummary(): Observable<AlertSummary> {
    return this.comFallback(
      this.http.get<AlertSummary>(`${this.base}/alerts/summary`),
      EXEMPLO_RESUMO_ALERTAS,
    );
  }

  acknowledge(id: string): Observable<Alert> {
    return this.http.patch<Alert>(`${this.base}/alerts/${id}/acknowledge`, {});
  }

  /** Resolver = problema tratado; o backend implica reconhecer junto. */
  resolve(id: string): Observable<Alert> {
    return this.http.patch<Alert>(`${this.base}/alerts/${id}/resolve`, {});
  }

  simulatedScan(): Observable<unknown> {
    return this.http.post(`${this.base}/scan/simulated`, {});
  }

  /** Ping REAL só nos IPs que o usuário digitar (backend limita a 20). */
  pingScan(ips: string[], verificarPortas: boolean): Observable<PingResult[]> {
    return this.http.post<PingResult[]>(`${this.base}/scan/ping`, {
      ips,
      verificar_portas_comuns: verificarPortas,
    });
  }

  settings(): Observable<Settings> {
    return this.comFallback(this.http.get<Settings>(`${this.base}/settings`), {
      faixa_rede_exemplo: '192.168.0.0/24 (exemplo)',
      intervalo_varredura_segundos: 300,
      alertar_dispositivo_novo: true,
      alertar_porta_nova: true,
    });
  }

  saveSettings(s: Settings): Observable<Settings> {
    return this.http.put<Settings>(`${this.base}/settings`, s);
  }

  csvUrl(): string {
    return `${this.base}/export/csv`;
  }
}

// ---- Fallback de EXEMPLO (fictício, só pra demonstrar sem backend) ----
const agora = new Date().toISOString();
export const EXEMPLO_DEVICES: Device[] = [
  {
    id: 'dev-exemplo-1', ip: '192.168.0.1', mac: 'AA:BB:CC:00:00:01',
    hostname: 'exemplo-roteador', fabricante: 'Fabricante Exemplo A',
    status: 'online', confiavel: true, is_example: true, fonte: 'exemplo',
    primeira_vez_visto: agora, ultima_vez_visto: agora,
    portas: [{ numero: 443, protocolo: 'tcp', servico: 'https', estado: 'aberta', primeira_vez_vista: agora }],
    historico: [],
  },
  {
    id: 'dev-exemplo-2', ip: '192.168.0.45', mac: 'AA:BB:CC:00:00:05',
    hostname: 'exemplo-desconhecido', fabricante: null,
    status: 'online', confiavel: false, is_example: true, fonte: 'exemplo',
    primeira_vez_visto: agora, ultima_vez_visto: agora,
    portas: [{ numero: 23, protocolo: 'tcp', servico: 'telnet', estado: 'aberta', primeira_vez_vista: agora }],
    historico: [],
  },
];
export const EXEMPLO_ALERTS: Alert[] = [
  {
    id: 'alerta-exemplo-1', tipo: 'dispositivo_novo', dispositivo_id: 'dev-exemplo-2',
    ip: '192.168.0.45', hostname: 'exemplo-desconhecido',
    mensagem: 'Dispositivo novo (EXEMPLO): exemplo-desconhecido (192.168.0.45)',
    criado_em: agora, reconhecido: false, reconhecido_em: null,
    resolvido: false, resolvido_em: null, is_example: true,
  },
];
export const EXEMPLO_RESUMO_ALERTAS: AlertSummary = {
  total: 1, abertos: 1, reconhecidos: 0, resolvidos: 0,
  por_tipo: { dispositivo_novo: 1 },
};
export const EXEMPLO_DASHBOARD: Dashboard = {
  total_dispositivos: EXEMPLO_DEVICES.length, online_agora: 2, offline: 0,
  nao_confiaveis: 1, alertas_nao_reconhecidos: 1,
  alertas_abertos: 1, alertas_resolvidos: 0, alertas_recentes: EXEMPLO_ALERTS,
  contem_dados_de_exemplo: true,
  aviso: 'Backend offline: mostrando dados de EXEMPLO locais.',
};
