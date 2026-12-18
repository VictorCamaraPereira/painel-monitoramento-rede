import { Component, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ApiService } from './services/api.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="shell">
      <aside class="sidebar">
        <a class="brand" routerLink="/" aria-label="Painel de Monitoramento de Rede — início">
          <span class="brand-mark" aria-hidden="true">
            <!-- nós e enlaces desenhados como na planta: quadrados + linhas retas -->
            <svg width="30" height="30" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.6">
              <rect x="12" y="12" width="8" height="8"/>
              <rect x="2" y="2" width="6" height="6"/>
              <rect x="24" y="2" width="6" height="6"/>
              <rect x="2" y="24" width="6" height="6"/>
              <rect x="24" y="24" width="6" height="6"/>
              <path d="M8 5h16M5 8v16M27 8v16M8 27h16" stroke-dasharray="3 3"/>
              <path d="M12 12 8 8M20 12l4-4M12 20l-4 4M20 20l4 4"/>
            </svg>
          </span>
          <span class="brand-text">
            <strong>Monitoramento<br>de Rede</strong>
            <small>Planta de rede · NOC</small>
          </span>
        </a>

        <nav aria-label="Navegação principal">
          <a routerLink="/" routerLinkActive="ativo" [routerLinkActiveOptions]="{ exact: true }">
            <span class="num">01</span>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="7" height="9"/><rect x="14" y="3" width="7" height="5"/><rect x="14" y="12" width="7" height="9"/><rect x="3" y="16" width="7" height="5"/></svg>
            Dashboard
          </a>
          <a routerLink="/dispositivos" routerLinkActive="ativo">
            <span class="num">02</span>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="2.5" y="4" width="19" height="13"/><path d="M8 21h8M12 17v4"/></svg>
            Dispositivos
          </a>
          <a routerLink="/alertas" routerLinkActive="ativo">
            <span class="num">03</span>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="miter"><path d="M12 3 22 20H2Z"/><path d="M12 10v5M12 17.8v.2"/></svg>
            Alertas
          </a>
          <a routerLink="/configuracoes" routerLinkActive="ativo">
            <span class="num">04</span>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1"/></svg>
            Configurações
          </a>
        </nav>

        <section class="legenda" aria-label="Legenda da planta">
          <h3>Legenda</h3>
          <ul>
            <li><i class="amostra ok"></i> dispositivo online</li>
            <li><i class="amostra perigo"></i> alerta / porta sensível</li>
            <li><i class="amostra anotacao"></i> anotação / exemplo</li>
            <li><i class="amostra tracejado"></i> limite tracejado</li>
          </ul>
        </section>

        <div class="sidebar-foot">
          <div class="status-box">
            @if (api.usandoExemploLocal()) {
              <span class="badge exemplo"><span class="dot"></span>dados de exemplo locais</span>
              <p>Backend offline — a tela usa dados fictícios de demonstração.</p>
            } @else {
              <span class="badge online pulse"><span class="dot"></span>monitoramento ativo</span>
              <p>Inventário, portas e alertas persistidos no backend.</p>
            }
            <p class="relogio mono" aria-label="Hora atual">{{ hora() }}</p>
          </div>

          <!-- carimbo da folha, igual desenho técnico de verdade -->
          <table class="carimbo" aria-label="Carimbo do desenho">
            <tr><th>Projeto</th><td>Rede</td><th>Folha</th><td>A-100</td></tr>
            <tr><th>Escala</th><td>1:1</td><th>Rev.</th><td>02</td></tr>
          </table>
          <footer>Dados marcados como “exemplo” são fictícios — demonstração, não rede real.</footer>
        </div>
      </aside>

      <main>
        <div class="regua" aria-hidden="true">
          <span>0</span><span>10</span><span>20</span><span>30</span><span>40</span>
          <span>50</span><span>60</span><span>70</span><span>80</span><span>90</span><span>100</span>
        </div>
        <router-outlet />
        <p class="coords mono" aria-hidden="true">
          GRADE 28 · MESTRA 140 · UNID. M · NORTE ↑ · DESENHO SEM ESCALA DE IMPRESSÃO
        </p>
      </main>
    </div>
  `,
  styles: [`
    .shell{display:grid;grid-template-columns:280px minmax(0,1fr);min-height:100vh}
    .sidebar{position:sticky;top:0;height:100vh;display:flex;flex-direction:column;gap:26px;
      padding:28px 20px 22px;border-right:2px solid var(--border-strong);
      background:linear-gradient(180deg,rgba(5,28,58,.92),rgba(7,37,76,.88))}
    .brand{display:flex;gap:14px;align-items:center;color:var(--text);
      border:1px solid var(--border-strong);padding:14px;position:relative;
      background:rgba(4,28,58,.45)}
    .brand:hover{color:var(--text);text-decoration:none;border-color:#fff}
    .brand::before{content:"";position:absolute;top:-1px;left:-1px;width:12px;height:12px;
      border-top:2px solid var(--accent);border-left:2px solid var(--accent)}
    .brand::after{content:"";position:absolute;bottom:-1px;right:-1px;width:12px;height:12px;
      border-bottom:2px solid var(--accent);border-right:2px solid var(--accent)}
    .brand-mark{width:46px;height:46px;flex:none;display:grid;place-items:center;color:#fff;
      border:1px dashed var(--border-strong);background:rgba(9,46,92,.6)}
    .brand-text strong{display:block;font-family:var(--display);font-size:17px;line-height:1.05;
      letter-spacing:.01em;text-transform:uppercase;font-weight:700}
    .brand-text small{color:var(--accent);font-family:var(--mono);font-size:10px;
      letter-spacing:.16em;text-transform:uppercase}
    nav{display:flex;flex-direction:column;gap:0;border:1px solid var(--border)}
    nav a{display:flex;align-items:center;gap:11px;padding:12px 14px;
      color:var(--muted);font-weight:600;font-size:15px;
      font-family:var(--display);letter-spacing:.05em;text-transform:uppercase;
      border-bottom:1px dashed var(--line-faint);
      transition:background .15s ease,color .15s ease}
    nav a:last-child{border-bottom:none}
    nav a .num{font-family:var(--mono);font-size:10.5px;color:var(--faint);letter-spacing:.1em}
    nav a svg{flex:none;opacity:.85}
    nav a:hover{background:rgba(205,232,255,.08);color:#fff;text-decoration:none}
    nav a.ativo{color:#fff;background:rgba(255,184,28,.13);
      box-shadow:inset 4px 0 0 var(--accent)}
    nav a.ativo .num{color:var(--accent)}
    nav a.ativo svg{color:var(--accent);opacity:1}
    .legenda{border:1px solid var(--border);padding:13px 15px;background:rgba(4,28,58,.35)}
    .legenda h3{margin:0 0 10px;font-family:var(--mono);font-size:10.5px;font-weight:600;
      letter-spacing:.22em;text-transform:uppercase;color:var(--accent-2)}
    .legenda ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:7px}
    .legenda li{display:flex;align-items:center;gap:10px;color:var(--muted);font-size:12.5px;
      font-family:var(--mono)}
    .amostra{width:22px;height:11px;flex:none;border:1px solid var(--border-strong)}
    .amostra.ok{background:rgba(82,210,115,.45)}
    .amostra.perigo{background:repeating-linear-gradient(45deg,rgba(255,107,94,.6) 0 4px,transparent 4px 8px)}
    .amostra.anotacao{background:rgba(255,184,28,.5)}
    .amostra.tracejado{border-style:dashed;background:transparent}
    .sidebar-foot{margin-top:auto;display:flex;flex-direction:column;gap:14px}
    .status-box{padding:15px;border:1px dashed var(--border-strong);background:rgba(4,28,58,.45)}
    .status-box p{color:var(--muted);font-size:12.5px;margin:10px 0 0;line-height:1.5}
    .status-box .relogio{color:var(--accent);font-size:16px;font-weight:600;letter-spacing:.1em}
    .carimbo{width:100%;min-width:0;border-collapse:collapse;border:1px solid var(--border-strong);
      font-family:var(--mono);font-size:11px}
    .carimbo th,.carimbo td{padding:6px 7px;white-space:nowrap;border:1px solid var(--border);text-align:left}
    .carimbo th{color:var(--faint);text-transform:uppercase;letter-spacing:.12em;font-weight:600;
      border-bottom:1px solid var(--border);font-size:10px}
    .carimbo td{color:var(--text)}
    footer{color:var(--faint);font-size:11.5px;line-height:1.55;padding:0 2px}
    main{width:100%;max-width:1180px;margin:0 auto;padding:30px 40px 40px;min-width:0}
    .regua{display:flex;justify-content:space-between;align-items:flex-end;height:22px;
      margin-bottom:22px;padding-bottom:4px;border-bottom:1px solid var(--border);
      background:repeating-linear-gradient(90deg,rgba(205,232,255,.5) 0 1px,transparent 1px 28px)
        bottom left/100% 8px no-repeat;
      font-family:var(--mono);font-size:9.5px;color:var(--faint)}
    .coords{margin:38px 0 0;padding-top:12px;border-top:1px dashed var(--border);
      font-size:10px;letter-spacing:.18em;color:var(--faint);text-align:right}
    @media (max-width:900px){
      .shell{grid-template-columns:1fr}
      .sidebar{position:sticky;top:0;z-index:20;height:auto;flex-direction:row;flex-wrap:wrap;
        align-items:center;gap:14px;padding:14px 16px;border-right:none;
        border-bottom:2px solid var(--border-strong)}
      .brand{padding:9px 12px}
      .brand-text strong{font-size:16px}.brand-text small{display:none}
      .brand-mark{width:40px;height:40px}
      nav{flex-direction:row;flex-wrap:wrap;width:100%}
      nav a{padding:8px 11px;font-size:13px;border-bottom:none;border-right:1px dashed var(--line-faint)}
      nav a.ativo{box-shadow:inset 0 -3px 0 var(--accent)}
      .legenda,.sidebar-foot{display:none}
      main{padding:22px 18px 44px}
    }
    @media (max-width:520px){ nav a svg{display:none} nav{justify-content:space-between}
      nav a{padding:8px 7px;font-size:12px} .regua span:nth-child(even){display:none} }
  `],
})
export class AppComponent implements OnInit, OnDestroy {
  readonly api = inject(ApiService);
  readonly hora = signal('');
  private timer: ReturnType<typeof setInterval> | undefined;

  ngOnInit(): void {
    const tick = () =>
      this.hora.set(new Date().toLocaleTimeString('pt-BR', { hour12: false }));
    tick();
    this.timer = setInterval(tick, 1000);
  }

  ngOnDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }
}
