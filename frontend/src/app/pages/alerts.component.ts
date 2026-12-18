import { DatePipe } from '@angular/common';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { Alert, AlertSummary } from '../models';
import { ApiService } from '../services/api.service';

type FiltroEstado = 'todos' | 'abertos' | 'reconhecidos' | 'resolvidos';

@Component({
  selector: 'app-alerts',
  standalone: true,
  imports: [DatePipe],
  template: `
    <header class="page-head">
      <span class="eyebrow">Prancha A-103 · Fila de triagem SOC</span>
      <h1>Alertas</h1>
      <p>Histórico persistido (SQLite) de dispositivo novo, porta nova aberta e
         dispositivo que sumiu. Reconhecer é “vi”; resolver é “tratei”.</p>
    </header>

    @if (resumo(); as r) {
      <section class="resumo" aria-label="Resumo de alertas">
        <button type="button" class="card hoverable contador perigo"
                [class.selecionado]="filtro() === 'abertos'" (click)="filtro.set('abertos')">
          <strong>{{ r.abertos }}</strong><span>abertos</span>
          <small>esperando triagem</small>
        </button>
        <button type="button" class="card hoverable contador visto"
                [class.selecionado]="filtro() === 'reconhecidos'" (click)="filtro.set('reconhecidos')">
          <strong>{{ r.reconhecidos }}</strong><span>reconhecidos</span>
          <small>vistos, em tratamento</small>
        </button>
        <button type="button" class="card hoverable contador ok"
                [class.selecionado]="filtro() === 'resolvidos'" (click)="filtro.set('resolvidos')">
          <strong>{{ r.resolvidos }}</strong><span>resolvidos</span>
          <small>problema tratado</small>
        </button>
        <button type="button" class="card hoverable contador total"
                [class.selecionado]="filtro() === 'todos'" (click)="filtro.set('todos')">
          <strong>{{ r.total }}</strong><span>no histórico</span>
          <small>todos os eventos</small>
        </button>
      </section>
    }

    <div class="segmentado" role="tablist" aria-label="Filtrar alertas por estado">
      @for (f of filtros; track f.valor) {
        <button type="button" role="tab" [attr.aria-selected]="filtro() === f.valor"
                [class.ativo]="filtro() === f.valor" (click)="filtro.set(f.valor)">
          {{ f.rotulo }}
        </button>
      }
      <span class="contagem mono">{{ visiveis().length }} exibido(s)</span>
    </div>

    <section class="lista">
      @for (a of visiveis(); track a.id) {
        <article class="card hoverable alerta-card rise"
                 [class.estado-aberto]="!a.reconhecido && !a.resolvido"
                 [class.estado-reconhecido]="a.reconhecido && !a.resolvido"
                 [class.estado-resolvido]="a.resolvido">
          <span class="alerta-icone" aria-hidden="true">{{ icone(a) }}</span>
          <div class="alerta-corpo">
            <div class="badges">
              <span class="badge alerta">{{ rotuloTipo(a) }}</span>
              <span class="badge" [class.aberto]="!a.reconhecido && !a.resolvido"
                    [class.reconhecido]="a.reconhecido && !a.resolvido"
                    [class.resolvido]="a.resolvido">
                <span class="dot"></span>{{ estado(a) }}
              </span>
              @if (a.is_example) { <span class="badge exemplo">exemplo</span> }
            </div>
            <p class="mensagem">{{ a.mensagem }}</p>
            <p class="meta mono">{{ a.hostname }} · {{ a.ip }}</p>
            <ol class="ciclo" aria-label="Ciclo de vida do alerta">
              <li class="feito"><i></i>criado {{ a.criado_em | date: 'short' }}</li>
              <li [class.feito]="a.reconhecido_em"><i></i>
                reconhecido{{ a.reconhecido_em ? ' ' + (a.reconhecido_em | date: 'short') : '' }}</li>
              <li [class.feito]="a.resolvido_em"><i></i>
                resolvido{{ a.resolvido_em ? ' ' + (a.resolvido_em | date: 'short') : '' }}</li>
            </ol>
          </div>
          @if (!a.resolvido) {
            <div class="acoes">
              @if (!a.reconhecido) {
                <button type="button" class="btn-ghost btn-sm" (click)="reconhecer(a)">Reconhecer</button>
              }
              <button type="button" class="btn-success btn-sm" (click)="resolver(a)">Resolver</button>
            </div>
          } @else {
            <span class="badge resolvido selo-resolvido">✓ tratado</span>
          }
        </article>
      } @empty {
        <div class="card vazio">
          <div class="icone" aria-hidden="true">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5c0 4.6-3 8.4-7 10-4-1.6-7-5.4-7-10V6z"/><path d="m9 12 2 2 4-4.5"/></svg>
          </div>
          <strong>Nenhum alerta nesse filtro.</strong>
          Fila limpa por aqui, mano.
        </div>
      }
    </section>

    @if (mensagem()) { <p class="msg" role="status">{{ mensagem() }}</p> }
  `,
  styles: [`
    .resumo{display:grid;grid-template-columns:repeat(4,1fr);gap:16px;margin-bottom:18px}
    .contador{text-align:left;color:var(--text);font-family:var(--font);cursor:pointer;
      display:block;width:100%;position:relative;overflow:hidden}
    .contador::before{content:"";position:absolute;inset:0 0 auto;height:3px;
      background:var(--cor)}
    .contador.perigo{--cor:var(--danger)} .contador.visto{--cor:var(--violet)}
    .contador.ok{--cor:var(--ok)} .contador.total{--cor:var(--accent-2)}
    .contador strong{display:block;font-family:var(--display);font-size:48px;line-height:1;font-weight:700;
      letter-spacing:.01em;font-variant-numeric:tabular-nums}
    .contador span{display:block;margin-top:8px;font-family:var(--mono);font-size:11px;
      font-weight:700;letter-spacing:.15em;text-transform:uppercase;color:var(--muted)}
    .contador small{display:block;margin-top:4px;color:var(--faint);font-size:12.5px}
    .contador.selecionado{border-color:var(--cor);outline:1px dashed var(--cor);outline-offset:3px}
    .segmentado{display:flex;align-items:center;gap:0;flex-wrap:wrap;padding:0;
      border:1px solid var(--border-strong);border-radius:0;background:rgba(4,28,58,.55);
      margin-bottom:18px;width:fit-content;max-width:100%}
    .segmentado button{background:transparent;color:var(--muted);box-shadow:none;border:none;
      border-right:1px dashed var(--line-faint);padding:9px 16px;border-radius:0;font-size:11.5px}
    .segmentado button:hover{background:rgba(191,225,255,.12);color:#fff;transform:none;box-shadow:none}
    .segmentado button.ativo{background:var(--accent);
      color:#2a1c00;box-shadow:3px 3px 0 rgba(3,20,44,.55)}
    .contagem{color:var(--faint);font-size:12px;padding:0 10px}
    .lista{display:flex;flex-direction:column;gap:14px}
    .alerta-card{display:flex;gap:18px;align-items:flex-start;position:relative;overflow:hidden;padding:22px}
    .alerta-card::before{content:"";position:absolute;inset:0 auto 0 0;width:3px;background:var(--cor)}
    .estado-aberto{--cor:var(--danger)} .estado-reconhecido{--cor:var(--violet)}
    .estado-resolvido{--cor:var(--ok);opacity:.78}
    .alerta-icone{width:46px;height:46px;flex:none;display:grid;place-items:center;border-radius:0;
      font-size:19px;color:var(--cor);background:rgba(191,225,255,.07);
      border:1px solid var(--border)}
    .alerta-corpo{flex:1;min-width:0}
    .badges{display:flex;gap:6px;flex-wrap:wrap}
    .mensagem{margin:11px 0 0;font-size:15.5px;font-weight:650;overflow-wrap:anywhere}
    .meta{margin:5px 0 0;color:var(--accent);font-size:12.5px}
    .ciclo{list-style:none;display:flex;gap:8px 22px;flex-wrap:wrap;margin:15px 0 0;padding:13px 0 0;
      border-top:1px solid rgba(160,205,255,.22);color:var(--faint);font-size:12.5px}
    .ciclo li{display:flex;align-items:center;gap:7px}
    .ciclo i{width:8px;height:8px;border-radius:0;background:rgba(160,205,255,.4);flex:none}
    .ciclo li.feito{color:var(--muted)}
    .ciclo li.feito i{background:var(--cor);box-shadow:0 0 0 3px rgba(191,225,255,.15)}
    .acoes{display:flex;flex-direction:column;gap:8px;flex:none}
    .selo-resolvido{flex:none;margin-top:4px}
    @media (max-width:900px){.resumo{grid-template-columns:repeat(2,1fr)}}
    @media (max-width:600px){.alerta-card{flex-wrap:wrap}.acoes{flex-direction:row;width:100%}
      .acoes button{flex:1}.segmentado{width:100%}.contagem{margin-left:auto}}
  `],
})
export class AlertsComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly alertas = signal<Alert[]>([]);
  readonly resumo = signal<AlertSummary | null>(null);
  readonly mensagem = signal('');
  readonly filtro = signal<FiltroEstado>('todos');
  readonly filtros: { valor: FiltroEstado; rotulo: string }[] = [
    { valor: 'todos', rotulo: 'Todos' },
    { valor: 'abertos', rotulo: 'Abertos' },
    { valor: 'reconhecidos', rotulo: 'Reconhecidos' },
    { valor: 'resolvidos', rotulo: 'Resolvidos' },
  ];
  readonly visiveis = computed(() => {
    const f = this.filtro();
    return this.alertas().filter((a) =>
      f === 'todos' ? true
      : f === 'abertos' ? !a.reconhecido && !a.resolvido
      : f === 'reconhecidos' ? a.reconhecido && !a.resolvido
      : a.resolvido);
  });

  ngOnInit(): void {
    this.carregar();
  }

  estado(a: Alert): string {
    return a.resolvido ? 'resolvido' : a.reconhecido ? 'reconhecido' : 'aberto';
  }

  /** Rótulo humano do tipo — o valor cru continua vindo da API, sem inventar dado. */
  rotuloTipo(a: Alert): string {
    return {
      dispositivo_novo: 'dispositivo novo',
      porta_nova: 'porta nova aberta',
      dispositivo_sumiu: 'dispositivo sumiu',
    }[a.tipo] ?? a.tipo;
  }

  icone(a: Alert): string {
    if (a.resolvido) return '✓';
    return { dispositivo_novo: '＋', porta_nova: '⚠', dispositivo_sumiu: '◌' }[a.tipo] ?? '!';
  }

  private carregar(): void {
    this.api.alerts().subscribe((a) => this.alertas.set(a));
    this.api.alertSummary().subscribe((r) => this.resumo.set(r));
  }

  reconhecer(a: Alert): void {
    this.api.acknowledge(a.id).subscribe({
      next: () => { this.mensagem.set('Alerta reconhecido — “vi”, tá na sua fila.'); this.carregar(); },
      error: () => this.mensagem.set('Backend offline: não deu pra reconhecer.'),
    });
  }

  resolver(a: Alert): void {
    this.api.resolve(a.id).subscribe({
      next: () => { this.mensagem.set('Alerta resolvido — tratado. Boa, mano.'); this.carregar(); },
      error: () => this.mensagem.set('Backend offline: não deu pra resolver.'),
    });
  }
}
