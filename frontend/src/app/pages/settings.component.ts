import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PingResult, Settings } from '../models';
import { ApiService } from '../services/api.service';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [FormsModule],
  template: `
    <header class="page-head">
      <span class="eyebrow">Prancha A-104 · Operação do painel</span>
      <h1>Configurações</h1>
      <p>Como o painel varre e quando ele te avisa — e o ping real, só nos
         IPs que você mandar.</p>
    </header>

    <div class="colunas">
      <section class="card painel rise">
        <div class="painel-topo">
          <span class="painel-icone" aria-hidden="true">◎</span>
          <div><h2>Varredura e alertas</h2>
          <p class="muted">Persistido no SQLite do backend.</p></div>
        </div>

        @if (config(); as c) {
          <label class="campo">
            <span>Faixa de rede (referência)</span>
            <input [(ngModel)]="c.faixa_rede_exemplo" class="mono" />
            <small>Só referência visual — nada é escaneado sozinho.</small>
          </label>
          <label class="campo">
            <span>Intervalo de varredura (segundos)</span>
            <input [(ngModel)]="c.intervalo_varredura_segundos" type="number" min="30" class="mono" />
            <small>Mínimo de 30s pra não martelar a rede.</small>
          </label>

          <div class="opcao">
            <label class="switch">
              <input [(ngModel)]="c.alertar_dispositivo_novo" type="checkbox" />
              <span class="trilho" aria-hidden="true"></span>
              <span><strong>Alertar dispositivo novo</strong>
              <small>Ativo desconhecido apareceu no inventário.</small></span>
            </label>
          </div>
          <div class="opcao">
            <label class="switch">
              <input [(ngModel)]="c.alertar_porta_nova" type="checkbox" />
              <span class="trilho" aria-hidden="true"></span>
              <span><strong>Alertar porta nova aberta</strong>
              <small>Superfície de ataque nova num ativo conhecido.</small></span>
            </label>
          </div>

          <button type="button" class="salvar" (click)="salvar()">Salvar configurações</button>
        } @else {
          <div class="skeleton" aria-label="Carregando configurações"></div>
        }
      </section>

      <section class="card painel rise" style="animation-delay:.08s">
        <div class="painel-topo">
          <span class="painel-icone" aria-hidden="true">⌁</span>
          <div><h2>Ping real (opcional)</h2>
          <p class="muted">Descoberta sob demanda, sem varredura de faixa.</p></div>
        </div>

        <p class="aviso aviso-inline"><span class="badge exemplo">autorização</span>
          <span>Só pinga os IPs que <strong>você</strong> digitar aqui (máx. 20, timeout curto).
          Use só na sua rede ou em rede autorizada, tá ligado?</span></p>

        <label class="campo">
          <span>IPs pra pingar</span>
          <input [(ngModel)]="ipsTexto" class="mono" placeholder="Ex.: 192.168.0.1, 192.168.0.10"
                 (keyup.enter)="pingar()" />
          <small>Separados por vírgula. IP desconhecido que responder entra no inventário e gera alerta.</small>
        </label>

        <div class="opcao">
          <label class="switch">
            <input [(ngModel)]="verificarPortas" type="checkbox" />
            <span class="trilho" aria-hidden="true"></span>
            <span><strong>Verificar portas comuns</strong>
            <small>Só de quem responder ao ping.</small></span>
          </label>
        </div>

        <button type="button" class="salvar" (click)="pingar()" [disabled]="pingando()">
          {{ pingando() ? 'Pingando…' : 'Pingar IPs informados' }}
        </button>

        @if (resultados().length) {
          <div class="resultados" aria-label="Resultados do ping">
            @for (r of resultados(); track r.ip) {
              <article class="resultado" [class.on]="r.respondeu">
                <span class="ponto" aria-hidden="true"></span>
                <div class="resultado-corpo">
                  <p class="mono resultado-ip">{{ r.ip }}
                    @if (r.tempo_ms !== null) { <span class="tempo">{{ r.tempo_ms }} ms</span> }
                  </p>
                  <p class="resultado-nota">
                    {{ r.respondeu ? 'respondeu' : 'não respondeu' }}
                    @if (r.portas_abertas.length) { · portas: <span class="mono">{{ r.portas_abertas.join(', ') }}</span> }
                  </p>
                  @if (r.erro) { <p class="resultado-nota erro">{{ r.erro }}</p> }
                </div>
                @if (r.dispositivo_novo) { <span class="badge alerta">dispositivo novo!</span> }
                @else if (r.respondeu) { <span class="badge online"><span class="dot"></span>online</span> }
                @else { <span class="badge offline"><span class="dot"></span>sem resposta</span> }
              </article>
            }
          </div>
        }
      </section>
    </div>

    @if (mensagem()) { <p class="msg" role="status">{{ mensagem() }}</p> }
  `,
  styles: [`
    .colunas{display:grid;grid-template-columns:1fr 1fr;gap:16px;align-items:start}
    .painel{padding:26px}
    .painel-topo{display:flex;gap:14px;align-items:center;margin-bottom:22px}
    .painel-topo p{margin:3px 0 0;font-size:13px}
    .painel-icone{width:44px;height:44px;flex:none;display:grid;place-items:center;border-radius:0;
      font-size:20px;color:var(--accent);background:rgba(4,28,58,.5);border-style:dashed;
      border:1px solid rgba(159,216,255,.55)}
    .campo{display:flex;flex-direction:column;gap:7px;margin-bottom:18px}
    .campo > span{font-family:var(--mono);font-size:10.5px;font-weight:700;
      letter-spacing:.14em;text-transform:uppercase;color:var(--faint)}
    .campo small,.opcao small{display:block;color:var(--faint);font-size:12.5px;margin-top:3px;line-height:1.45}
    .opcao{padding:15px 16px;border:1px dashed var(--border);border-radius:0;
      background:rgba(4,28,58,.45);margin-bottom:12px;transition:border-color .18s ease}
    .opcao:hover{border-color:var(--border-strong)}
    .opcao strong{font-size:14.5px}
    .salvar{width:100%;margin-top:8px;padding:13px 18px}
    .salvar[disabled]{opacity:.65;cursor:wait;transform:none}
    .aviso-inline{font-size:13.5px}
    .resultados{display:flex;flex-direction:column;gap:10px;margin-top:20px}
    .resultado{display:flex;gap:13px;align-items:flex-start;padding:15px 16px;border-radius:0;
      border:1px solid var(--border);background:rgba(4,28,58,.5);animation:rise .35s ease both}
    .resultado .ponto{width:10px;height:10px;border-radius:0;flex:none;margin-top:6px;
      background:var(--danger);box-shadow:0 0 0 3px rgba(255,107,94,.2)}
    .resultado.on .ponto{background:var(--ok);box-shadow:0 0 0 3px rgba(82,210,115,.2)}
    .resultado-corpo{flex:1;min-width:0}
    .resultado-ip{margin:0;font-weight:700;font-size:14.5px}
    .tempo{color:var(--ok);font-size:12.5px;margin-left:8px}
    .resultado-nota{margin:3px 0 0;color:var(--muted);font-size:13px;overflow-wrap:anywhere}
    .resultado-nota.erro{color:#ffd166}
    @media (max-width:900px){.colunas{grid-template-columns:1fr}}
  `],
})
export class SettingsComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly config = signal<Settings | null>(null);
  readonly resultados = signal<PingResult[]>([]);
  readonly mensagem = signal('');
  readonly pingando = signal(false);
  ipsTexto = '';
  verificarPortas = false;

  ngOnInit(): void {
    this.api.settings().subscribe((s) => this.config.set(s));
  }

  salvar(): void {
    const c = this.config();
    if (!c) return;
    this.api.saveSettings(c).subscribe({
      next: () => this.mensagem.set('Configurações salvas.'),
      error: () => this.mensagem.set('Backend offline ou valor inválido.'),
    });
  }

  pingar(): void {
    const ips = this.ipsTexto.split(',').map((s) => s.trim()).filter(Boolean);
    if (!ips.length) {
      this.mensagem.set('Digita pelo menos um IP, mano.');
      return;
    }
    this.pingando.set(true);
    this.api.pingScan(ips, this.verificarPortas).subscribe({
      next: (r) => { this.resultados.set(r); this.pingando.set(false); },
      error: () => {
        this.pingando.set(false);
        this.mensagem.set('Backend offline: sobe o FastAPI pra pingar de verdade.');
      },
    });
  }
}
