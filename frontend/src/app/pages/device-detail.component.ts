import { DatePipe } from '@angular/common';
import { Component, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Device } from '../models';
import { ApiService } from '../services/api.service';

const PORTAS_RISCO = new Set([21, 23, 69, 135, 139, 445, 1433, 3306, 3389, 4444, 5900]);

@Component({
  selector: 'app-device-detail',
  standalone: true,
  imports: [DatePipe, RouterLink],
  template: `
    <a class="voltar" routerLink="/dispositivos">← Voltar pros dispositivos</a>

    @if (dispositivo(); as d) {
      <header class="card hero rise" [class.risco]="!d.confiavel">
        <span class="hero-icone" [class.on]="d.status === 'online'" aria-hidden="true">
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="2.5" y="4" width="19" height="13" rx="2"/><path d="M8 21h8M12 17v4"/></svg>
        </span>
        <div class="hero-corpo">
          <span class="eyebrow">Detalhe do ativo · Ficha técnica</span>
          <h1>{{ d.hostname }}</h1>
          <p class="mono hero-ip">{{ d.ip }}@if (d.mac) { <span class="faint"> · {{ d.mac }}</span> }</p>
          <div class="badges">
            <span class="badge" [class.online]="d.status === 'online'"
                  [class.offline]="d.status === 'offline'"
                  [class.desconhecido]="d.status === 'desconhecido'"
                  [class.pulse]="d.status === 'online'"><span class="dot"></span>{{ d.status }}</span>
            @if (d.confiavel) { <span class="badge confiavel">✓ confiável</span> }
            @else { <span class="badge nao-confiavel">⚠ não confiável</span> }
            @if (d.is_example) { <span class="badge exemplo">dispositivo de EXEMPLO</span> }
          </div>
        </div>
        <div class="hero-acao">
          <button [class.btn-ghost]="d.confiavel" [class.btn-success]="!d.confiavel"
                  (click)="alternarConfiavel()">
            {{ d.confiavel ? 'Remover confiança' : 'Marcar como confiável' }}
          </button>
          <small>{{ d.confiavel ? 'Ele volta pra fila de revisão.' : 'Você reconhece esse ativo na rede.' }}</small>
        </div>
      </header>

      @if (mensagem()) { <p class="msg" role="status">{{ mensagem() }}</p> }

      <section class="meta-grade rise" style="animation-delay:.06s" aria-label="Dados do dispositivo">
        <div class="card meta"><span>Fabricante</span><strong>{{ d.fabricante ?? 'desconhecido' }}</strong></div>
        <div class="card meta"><span>Fonte</span><strong>{{ d.fonte }}</strong></div>
        <div class="card meta"><span>Primeira vez visto</span><strong>{{ d.primeira_vez_visto | date: 'short' }}</strong></div>
        <div class="card meta"><span>Última vez visto</span><strong>{{ d.ultima_vez_visto | date: 'short' }}</strong></div>
      </section>

      <section class="secao rise" style="animation-delay:.12s">
        <div class="secao-topo">
          <h2>Portas e serviços</h2>
          <span class="badge">{{ d.portas.length }} conhecida(s)</span>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Porta</th><th>Serviço</th><th>Estado</th><th>Desde</th></tr></thead>
            <tbody>
              @for (p of d.portas; track p.numero) {
                <tr>
                  <td><span class="chip" [class.risco]="ehRisco(p.numero)">{{ p.numero }}<b>/{{ p.protocolo }}</b></span></td>
                  <td class="servico">{{ p.servico }}
                    @if (ehRisco(p.numero)) { <span class="badge alerta">sensível</span> }
                  </td>
                  <td><span class="badge online"><span class="dot"></span>{{ p.estado }}</span></td>
                  <td class="muted">{{ p.primeira_vez_vista | date: 'short' }}</td>
                </tr>
              } @empty {
                <tr><td colspan="4" class="muted">Nenhuma porta aberta conhecida.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>

      <section class="secao rise" style="animation-delay:.18s">
        <div class="secao-topo"><h2>Histórico</h2></div>
        @if (d.historico.length) {
          <ol class="timeline card">
            @for (h of d.historico; track h.quando) {
              <li>
                <span class="ponto" aria-hidden="true"></span>
                <div>
                  <p class="evento">{{ h.descricao }}</p>
                  <p class="quando mono">{{ h.tipo }} · {{ h.quando | date: 'short' }}</p>
                </div>
              </li>
            }
          </ol>
        } @else {
          <div class="card vazio"><strong>Sem histórico ainda.</strong>
            Eventos desse dispositivo vão aparecer aqui.</div>
        }
      </section>
    } @else {
      <div class="skeleton hero-skeleton" aria-label="Carregando dispositivo"></div>
      <section class="meta-grade"><div class="skeleton"></div><div class="skeleton"></div></section>
    }
  `,
  styles: [`
    .voltar{display:inline-flex;gap:6px;font-weight:700;font-size:14px;margin-bottom:18px;
      transition:transform .15s ease}
    .voltar:hover{transform:translateX(-3px)}
    .hero{display:flex;gap:22px;align-items:center;flex-wrap:wrap;padding:28px;position:relative;overflow:hidden}
    .hero::after{content:"";position:absolute;width:240px;height:240px;border-radius:50%;
      right:-90px;top:-120px;border:1px dashed rgba(159,216,255,.55);pointer-events:none;}
    .hero.risco{border-color:rgba(255,184,28,.65)}
    .hero-icone{width:74px;height:74px;flex:none;display:grid;place-items:center;border-radius:0;
      color:var(--faint);background:rgba(191,225,255,.07);border:1px solid var(--border)}
    .hero-icone.on{color:var(--ok);background:var(--ok-bg);border-color:rgba(82,210,115,.6);
      box-shadow:4px 4px 0 rgba(3,20,44,.45)}
    .hero-corpo{flex:1;min-width:230px}
    .hero-ip{margin:7px 0 13px;color:var(--accent);font-weight:700;font-size:15px}
    .badges{display:flex;gap:6px;flex-wrap:wrap}
    .hero-acao{display:flex;flex-direction:column;gap:8px;align-items:stretch;position:relative;z-index:1}
    .hero-acao small{color:var(--faint);font-size:12px;text-align:center}
    .meta-grade{display:grid;grid-template-columns:repeat(4,1fr);gap:16px;margin:16px 0 30px}
    .meta{padding:18px 20px}
    .meta span{display:block;font-family:var(--mono);font-size:10px;font-weight:700;
      letter-spacing:.14em;text-transform:uppercase;color:var(--faint);margin-bottom:7px}
    .meta strong{font-size:15.5px;overflow-wrap:anywhere}
    .secao{margin-bottom:30px}
    .secao-topo{display:flex;align-items:center;gap:12px;margin-bottom:14px}
    .servico{font-weight:700}
    .servico .badge{margin-left:8px}
    .timeline{list-style:none;margin:0;padding:10px 24px}
    .timeline li{display:flex;gap:16px;position:relative;padding:15px 0}
    .timeline li:not(:last-child)::before{content:"";position:absolute;left:5px;top:36px;bottom:-8px;
      width:1px;background:repeating-linear-gradient(180deg,rgba(159,216,255,.65) 0 6px,transparent 6px 12px)}
    .ponto{width:11px;height:11px;border-radius:0;flex:none;margin-top:6px;background:var(--accent);
      box-shadow:0 0 0 3px rgba(159,216,255,.18)}
    .evento{margin:0;font-weight:600;font-size:14.5px}
    .quando{margin:3px 0 0;color:var(--faint);font-size:12px}
    .hero-skeleton{min-height:150px;margin-bottom:16px}
    @media (max-width:900px){.meta-grade{grid-template-columns:repeat(2,1fr)}}
    @media (max-width:560px){.meta-grade{grid-template-columns:1fr}.hero{padding:22px}
      .hero-acao{width:100%}}
  `],
})
export class DeviceDetailComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly route = inject(ActivatedRoute);
  readonly dispositivo = signal<Device | null>(null);
  readonly mensagem = signal('');

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id') ?? '';
    this.api.device(id).subscribe((d) => this.dispositivo.set(d));
  }

  ehRisco(numero: number): boolean {
    return PORTAS_RISCO.has(numero);
  }

  alternarConfiavel(): void {
    const d = this.dispositivo();
    if (!d) return;
    this.api.setTrusted(d.id, !d.confiavel).subscribe({
      next: (atualizado) => {
        this.dispositivo.set(atualizado);
        this.mensagem.set(atualizado.confiavel
          ? 'Dispositivo marcado como confiável.'
          : 'Confiança removida — ele volta pra revisão.');
      },
      error: () => this.mensagem.set('Backend offline: não deu pra salvar.'),
    });
  }
}
