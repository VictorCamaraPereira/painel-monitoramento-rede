import { DatePipe } from '@angular/common';
import { Component, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Alert, Dashboard } from '../models';
import { ApiService } from '../services/api.service';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [RouterLink, DatePipe],
  template: `
    <header class="page-head head-row">
      <div>
        <span class="eyebrow">Prancha A-101 · Visão geral da rede</span>
        <h1>Dashboard</h1>
        <p>Inventário, presença e risco num olhar só — o que um NOC/SOC confere
           antes de qualquer outra coisa, tá ligado?</p>
      </div>
      <div class="acoes">
        <button (click)="scanSimulado()" [disabled]="rodando()">
          {{ rodando() ? 'Descobrindo…' : 'Rodar descoberta simulada' }}
        </button>
        <a class="btn btn-ghost" [href]="api.csvUrl()">Exportar CSV</a>
      </div>
    </header>

    @if (api.usandoExemploLocal()) {
      <p class="aviso"><span class="badge exemplo">exemplo</span>
        <span>Backend offline — mostrando dados de <strong>EXEMPLO locais</strong> (fictícios).</span></p>
    }

    @if (dados(); as d) {
      @if (d.contem_dados_de_exemplo) {
        <p class="aviso"><span class="badge exemplo">exemplo</span>
          <span>Contém dispositivos de <strong>EXEMPLO</strong> (fictícios) pra demonstração — não é rede real.</span></p>
      }

      <section class="kpis" aria-label="Indicadores">
        <article class="card hoverable kpi rise" style="--cor:var(--accent-2)">
          <div class="kpi-top"><span class="kpi-icone">▦</span><span class="kpi-rotulo">Dispositivos</span></div>
          <strong class="kpi-numero">{{ d.total_dispositivos }}</strong>
          <p class="kpi-nota">no inventário conhecido</p>
        </article>

        <article class="card hoverable kpi rise" style="--cor:var(--ok);animation-delay:.06s">
          <div class="kpi-top"><span class="kpi-icone">●</span><span class="kpi-rotulo">Online agora</span></div>
          <strong class="kpi-numero">{{ d.online_agora }}</strong>
          <div class="barra" role="img" [attr.aria-label]="pct(d.online_agora, d.total_dispositivos) + '% online'">
            <i [style.width.%]="pct(d.online_agora, d.total_dispositivos)"></i>
          </div>
          <p class="kpi-nota">{{ pct(d.online_agora, d.total_dispositivos) }}% do inventário · {{ d.offline }} offline</p>
        </article>

        <article class="card hoverable kpi rise" [class.alerta-kpi]="d.nao_confiaveis > 0"
                 style="--cor:var(--warn);animation-delay:.12s">
          <div class="kpi-top"><span class="kpi-icone">⚠</span><span class="kpi-rotulo">Não confiáveis</span></div>
          <strong class="kpi-numero">{{ d.nao_confiaveis }}</strong>
          <div class="barra perigo"><i [style.width.%]="pct(d.nao_confiaveis, d.total_dispositivos)"></i></div>
          <p class="kpi-nota">{{ d.nao_confiaveis ? 'precisam de revisão, mano' : 'tudo reconhecido por aqui' }}</p>
        </article>

        <article class="card hoverable kpi rise" [class.alerta-kpi]="d.alertas_abertos > 0"
                 style="--cor:var(--danger);animation-delay:.18s">
          <div class="kpi-top"><span class="kpi-icone">◉</span><span class="kpi-rotulo">Alertas abertos</span></div>
          <strong class="kpi-numero">{{ d.alertas_abertos }}</strong>
          <p class="kpi-nota">{{ d.alertas_nao_reconhecidos }} sem reconhecer · {{ d.alertas_resolvidos }} resolvidos</p>
          <a class="kpi-link" routerLink="/alertas">Abrir fila de alertas →</a>
        </article>
      </section>

      <section class="card painel-alertas rise" style="animation-delay:.22s">
        <div class="painel-topo">
          <div>
            <h2>Alertas recentes</h2>
            <p class="muted">Dispositivo novo, porta nova aberta ou sumiço — os últimos eventos do histórico.</p>
          </div>
          <a class="btn btn-ghost btn-sm" routerLink="/dispositivos">Ver dispositivos</a>
        </div>

        @for (a of d.alertas_recentes; track a.id) {
          <article class="linha-alerta" [class.resolvida]="a.resolvido">
            <span class="sinal" [class.ok]="a.resolvido" [class.visto]="!a.resolvido && a.reconhecido" aria-hidden="true"></span>
            <div class="linha-corpo">
              <p class="linha-msg">{{ a.mensagem }}</p>
              <p class="linha-meta mono">{{ a.hostname }} · {{ a.ip }} · {{ a.criado_em | date: 'short' }}</p>
            </div>
            <div class="linha-badges">
              <span class="badge" [class.aberto]="!a.reconhecido && !a.resolvido"
                    [class.reconhecido]="a.reconhecido && !a.resolvido"
                    [class.resolvido]="a.resolvido">{{ estado(a) }}</span>
              @if (a.is_example) { <span class="badge exemplo">exemplo</span> }
            </div>
          </article>
        } @empty {
          <div class="vazio">
            <div class="icone" aria-hidden="true">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5c0 4.6-3 8.4-7 10-4-1.6-7-5.4-7-10V6z"/><path d="m9 12 2 2 4-4.5"/></svg>
            </div>
            <strong>Nenhum alerta. Rede tranquila, mano.</strong>
            Nada de dispositivo estranho nem porta nova por enquanto.
          </div>
        }
      </section>

      @if (mensagem()) { <p class="msg" role="status">{{ mensagem() }}</p> }
    } @else {
      <section class="kpis" aria-label="Carregando indicadores">
        <div class="skeleton"></div><div class="skeleton"></div>
        <div class="skeleton"></div><div class="skeleton"></div>
      </section>
    }
  `,
  styles: [`
    .acoes{display:flex;gap:10px;flex-wrap:wrap}
    .kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:16px;margin-bottom:16px}
    .kpi{position:relative;overflow:hidden;padding:22px}
    .kpi::before{content:"";position:absolute;inset:0 0 auto;height:3px;
      background:var(--cor)}
    .kpi::after{content:"";position:absolute;width:130px;height:130px;border-radius:50%;
      right:-55px;top:-65px;border:1px dashed var(--cor);opacity:.45;pointer-events:none}
    .alerta-kpi{border-color:rgba(255,184,28,.65)}
    .kpi-top{display:flex;align-items:center;gap:9px}
    .kpi-icone{width:30px;height:30px;display:grid;place-items:center;border-radius:0;
      color:var(--cor);background:rgba(4,28,58,.5);border:1px dashed var(--border-strong);font-size:14px}
    .kpi-rotulo{font-family:var(--mono);font-size:11px;font-weight:700;
      letter-spacing:.15em;text-transform:uppercase;color:var(--muted)}
    .kpi-numero{display:block;font-family:var(--display);font-size:clamp(48px,5vw,64px);line-height:1;font-weight:700;
      letter-spacing:.01em;margin:12px 0 8px;font-variant-numeric:tabular-nums}
    .kpi .barra{margin:10px 0 8px}
    .kpi-nota{color:var(--muted);font-size:13px;margin:4px 0 0}
    .kpi-link{display:inline-block;margin-top:10px;font-size:13.5px;font-weight:700}
    .painel-alertas{padding:8px 22px 14px}
    .painel-topo{display:flex;justify-content:space-between;align-items:center;gap:16px;
      flex-wrap:wrap;padding:16px 0 6px}
    .painel-topo p{margin:4px 0 0;font-size:13.5px}
    .linha-alerta{display:flex;gap:14px;align-items:flex-start;padding:16px 6px;
      border-top:1px dashed rgba(160,205,255,.3);transition:background .15s ease;border-radius:0}
    .linha-alerta:hover{background:rgba(205,232,255,.07)}
    .linha-alerta.resolvida{opacity:.62}
    .sinal{width:10px;height:10px;border-radius:0;margin-top:7px;flex:none;background:var(--danger);
      box-shadow:0 0 0 3px rgba(255,107,94,.2)}
    .sinal.visto{background:var(--violet);box-shadow:0 0 0 3px rgba(255,184,28,.2)}
    .sinal.ok{background:var(--ok);box-shadow:0 0 0 3px rgba(82,210,115,.2)}
    .linha-corpo{flex:1;min-width:0}
    .linha-msg{margin:0;font-weight:600;font-size:14.5px;overflow-wrap:anywhere}
    .linha-meta{margin:4px 0 0;color:var(--faint);font-size:12px}
    .linha-badges{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
    button[disabled]{opacity:.65;cursor:wait;transform:none}
    @media (max-width:1020px){.kpis{grid-template-columns:repeat(2,1fr)}}
    @media (max-width:560px){.kpis{grid-template-columns:1fr}
      .linha-alerta{flex-wrap:wrap}.linha-badges{justify-content:flex-start;padding-left:24px}}
  `],
})
export class DashboardComponent implements OnInit {
  readonly api = inject(ApiService);
  readonly dados = signal<Dashboard | null>(null);
  readonly mensagem = signal('');
  readonly rodando = signal(false);

  ngOnInit(): void {
    this.carregar();
  }

  private carregar(): void {
    this.api.dashboard().subscribe((d) => this.dados.set(d));
  }

  /** Percentual só pra barra visual — derivado dos números reais da API. */
  pct(parte: number, total: number): number {
    return total > 0 ? Math.round((parte / total) * 100) : 0;
  }

  estado(a: Alert): string {
    return a.resolvido ? 'resolvido' : a.reconhecido ? 'reconhecido' : 'aberto';
  }

  scanSimulado(): void {
    this.rodando.set(true);
    this.api.simulatedScan().subscribe({
      next: () => {
        this.rodando.set(false);
        this.mensagem.set('Descoberta simulada rodada (dados de exemplo).');
        this.carregar();
      },
      error: () => {
        this.rodando.set(false);
        this.mensagem.set('Backend offline: sobe o FastAPI pra rodar a simulação.');
      },
    });
  }
}
