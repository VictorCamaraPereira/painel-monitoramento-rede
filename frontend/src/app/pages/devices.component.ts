import { DatePipe } from '@angular/common';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Device } from '../models';
import { ApiService } from '../services/api.service';

/** Portas clássicas de risco — só destaque visual no chip, sem mudar regra nenhuma. */
const PORTAS_RISCO = new Set([21, 23, 69, 135, 139, 445, 1433, 3306, 3389, 4444, 5900]);

@Component({
  selector: 'app-devices',
  standalone: true,
  imports: [FormsModule, RouterLink, DatePipe],
  template: `
    <header class="page-head head-row">
      <div>
        <span class="eyebrow">Prancha A-102 · Inventário de ativos</span>
        <h1>Dispositivos</h1>
        <p>Você não protege o que não sabe que existe. Cada card é um ativo
           conhecido, com presença, confiança e superfície exposta.</p>
      </div>
      <div class="resumo mono" aria-label="Resumo da lista">
        <span><strong>{{ dispositivos().length }}</strong> exibidos</span>
        <span class="sep">·</span>
        <span class="ok">{{ online() }} online</span>
        <span class="sep">·</span>
        <span class="risco">{{ naoConfiaveis() }} não confiáveis</span>
      </div>
    </header>

    <form class="card filtros" (ngSubmit)="carregar()" role="search">
      <label class="campo busca">
        <span>Buscar</span>
        <input [(ngModel)]="busca" name="busca" placeholder="IP, nome ou fabricante…" autocomplete="off" />
      </label>
      <label class="campo">
        <span>Status</span>
        <select [(ngModel)]="status" name="status">
          <option value="">todos os status</option>
          <option value="online">online</option>
          <option value="offline">offline</option>
        </select>
      </label>
      <label class="campo porta">
        <span>Porta aberta</span>
        <input [(ngModel)]="porta" name="porta" type="number" min="1" max="65535" placeholder="ex.: 22" />
      </label>
      <div class="filtro-acoes">
        <button type="submit">Filtrar</button>
        @if (busca || status || porta !== null) {
          <button type="button" class="btn-ghost" (click)="limpar()">Limpar</button>
        }
      </div>
    </form>

    @if (carregando()) {
      <section class="grade" aria-label="Carregando dispositivos">
        <div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>
      </section>
    } @else {
      <section class="grade">
        @for (d of dispositivos(); track d.id) {
          <article class="card hoverable dispositivo rise"
                   [class.offline-card]="d.status === 'offline'"
                   [class.risco-card]="!d.confiavel">
            <div class="disp-topo">
              <span class="disp-icone" [class.on]="d.status === 'online'" aria-hidden="true">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><rect x="2.5" y="4" width="19" height="13" rx="2"/><path d="M8 21h8M12 17v4"/></svg>
              </span>
              <div class="disp-titulo">
                <h2>{{ d.hostname }}</h2>
                <p class="mono ip">{{ d.ip }}</p>
              </div>
              <span class="badge" [class.online]="d.status === 'online'"
                    [class.offline]="d.status === 'offline'"
                    [class.desconhecido]="d.status === 'desconhecido'"
                    [class.pulse]="d.status === 'online'">
                <span class="dot"></span>{{ d.status }}
              </span>
            </div>

            <div class="badges">
              @if (d.confiavel) {
                <span class="badge confiavel">✓ confiável</span>
              } @else {
                <span class="badge nao-confiavel">⚠ não confiável</span>
              }
              @if (d.is_example) { <span class="badge exemplo">exemplo</span> }
              @if (temPortaRisco(d)) { <span class="badge alerta">porta sensível aberta</span> }
            </div>

            <dl class="meta">
              <div><dt>Fabricante</dt><dd>{{ d.fabricante ?? 'desconhecido' }}</dd></div>
              <div><dt>Última vez visto</dt><dd>{{ d.ultima_vez_visto | date: 'short' }}</dd></div>
            </dl>

            <div class="portas">
              <span class="portas-rotulo">Portas abertas</span>
              <div class="chips">
                @for (p of d.portas; track p.numero) {
                  <span class="chip" [class.risco]="ehRisco(p.numero)">{{ p.numero }}<b>/{{ p.servico }}</b></span>
                } @empty { <span class="muted">nenhuma conhecida</span> }
              </div>
            </div>

            <a class="btn btn-ghost detalhe" [routerLink]="['/dispositivos', d.id]">
              Ver detalhe <span aria-hidden="true">→</span>
            </a>
          </article>
        } @empty {
          <div class="card vazio vazio-grade">
            <div class="icone" aria-hidden="true">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/></svg>
            </div>
            <strong>Nada encontrado com esse filtro.</strong>
            Ajusta a busca, o status ou a porta e tenta de novo, mano.
          </div>
        }
      </section>
    }
  `,
  styles: [`
    .resumo{display:flex;gap:8px;flex-wrap:wrap;align-items:center;font-size:13px;color:var(--muted);
      padding:11px 16px;border:1px solid var(--border);border-radius:0;background:rgba(4,28,58,.5)}
    .resumo strong{color:var(--text);font-size:16px}
    .resumo .ok{color:#8df0ab}.resumo .risco{color:#ffd166}.resumo .sep{color:var(--faint)}
    .filtros{display:flex;gap:14px;flex-wrap:wrap;align-items:flex-end;padding:18px 20px;margin-bottom:20px}
    .campo{display:flex;flex-direction:column;gap:7px}
    .campo span{font-family:var(--mono);font-size:10.5px;font-weight:700;
      letter-spacing:.15em;text-transform:uppercase;color:var(--faint)}
    .campo.busca{flex:1 1 260px}.campo.porta input{width:130px}
    .filtro-acoes{display:flex;gap:9px}
    .grade{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:16px}
    .dispositivo{display:flex;flex-direction:column;gap:16px;position:relative;overflow:hidden}
    .dispositivo::before{content:"";position:absolute;inset:0 auto 0 0;width:3px;
      background:var(--ok)}
    .dispositivo.offline-card::before{background:var(--danger)}
    .dispositivo.risco-card{border-color:rgba(255,184,28,.6)}
    .disp-topo{display:flex;gap:13px;align-items:flex-start}
    .disp-icone{width:46px;height:46px;flex:none;display:grid;place-items:center;border-radius:0;
      color:var(--faint);background:rgba(4,28,58,.5);border:1px dashed var(--border-strong)}
    .disp-icone.on{color:var(--ok);background:var(--ok-bg);border-color:rgba(82,210,115,.6)}
    .disp-titulo{flex:1;min-width:0}
    .disp-titulo h2{font-size:16.5px;overflow-wrap:anywhere}
    .ip{margin:3px 0 0;color:var(--accent);font-size:13.5px;font-weight:600}
    .badges{display:flex;gap:6px;flex-wrap:wrap}
    .meta{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:0;padding:14px 0;
      border-top:1px dashed rgba(160,205,255,.3);border-bottom:1px dashed rgba(160,205,255,.3)}
    .meta dt{font-family:var(--mono);font-size:10px;font-weight:700;letter-spacing:.14em;
      text-transform:uppercase;color:var(--faint)}
    .meta dd{margin:4px 0 0;font-size:13.5px;font-weight:600;overflow-wrap:anywhere}
    .portas-rotulo{font-family:var(--mono);font-size:10px;font-weight:700;letter-spacing:.14em;
      text-transform:uppercase;color:var(--faint)}
    .chips{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
    .detalhe{margin-top:auto;width:100%}
    .detalhe:hover{border-color:var(--border-strong)}
    .vazio-grade{grid-column:1/-1}
    @media (max-width:560px){.grade{grid-template-columns:1fr}.meta{grid-template-columns:1fr}}
  `],
})
export class DevicesComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly dispositivos = signal<Device[]>([]);
  readonly carregando = signal(true);
  readonly online = computed(() => this.dispositivos().filter((d) => d.status === 'online').length);
  readonly naoConfiaveis = computed(() => this.dispositivos().filter((d) => !d.confiavel).length);
  busca = '';
  status = '';
  porta: number | null = null;

  ngOnInit(): void {
    this.carregar();
  }

  carregar(): void {
    this.carregando.set(true);
    this.api.devices(this.busca, this.status, this.porta).subscribe((d) => {
      this.dispositivos.set(d);
      this.carregando.set(false);
    });
  }

  limpar(): void {
    this.busca = '';
    this.status = '';
    this.porta = null;
    this.carregar();
  }

  ehRisco(numero: number): boolean {
    return PORTAS_RISCO.has(numero);
  }

  temPortaRisco(d: Device): boolean {
    return d.portas.some((p) => this.ehRisco(p.numero));
  }

  portasTexto(d: Device): string {
    return d.portas.map((p) => `${p.numero}/${p.servico}`).join(', ') || '—';
  }
}
