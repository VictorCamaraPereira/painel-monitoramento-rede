# Painel de Monitoramento de Rede

E aí, mano. Esse projeto é um painel que mostra o que tá na rede: quais
dispositivos existem, quais portas estão abertas em cada um e um alerta
quando aparece **dispositivo novo** ou **porta nova aberta** — que é
justamente o tipo de coisa que um SOC/infra olha todo dia.

É a evolução do scanner estilo mini-Nmap que eu já tinha (Python +
FastAPI), agora com cara de sistema interno de verdade: back em FastAPI
e front em **Angular + TypeScript**.

> ⚠️ **Dados de exemplo:** os dispositivos que já vêm carregados
> (roteador, notebook, celular, impressora, um "desconhecido" com telnet
> aberto...) são **fictícios**, marcados com `is_example=true` na API e
> com selo "exemplo" na tela. Eles servem pra demonstrar o painel sem
> escanear rede nenhuma. Rede real só entra pelo ping opcional, e só
> nos IPs que você digitar. **Só use na sua rede ou em rede autorizada,
> tá ligado?**

## Demo online × uso real (por que ele roda local)

Tem uma **demonstração online** do front (link no portfólio): fora de
localhost ele entra sozinho em **modo demonstração simulada** — banner
na tela, dispositivos fictícios na memória do navegador, fluxo inteiro
testável (descoberta simulada, alertas, reconhecer/resolver, CSV) e
ping real desligado. Nada ali é rede de verdade, e é de propósito:

- **Monitoramento de rede local roda local.** Os endereços que ele
  vigia (`192.168.x.x`, `10.x.x.x`) só existem *dentro* da tua
  casa/empresa. Um servidor na nuvem (Vercel etc.) não alcança esses
  IPs — se um painel online dissesse que está vendo a tua rede, ou é
  mentira, ou é um agente rodando aí dentro mandando os dados pra fora.
- Então a arquitetura honesta é: **baixa o projeto, roda o FastAPI na
  mesma rede que você quer monitorar** (teu PC, um Raspberry, um
  servidor interno) e o Angular conversa com ele. Aí sim: ping real
  nos IPs que você informar, inventário persistido em SQLite, conta
  com isolamento por usuário.
- A demo online existe pra recrutador/visitante ver interface e fluxo
  sem instalar nada — marcada como simulação em toda tela, sem fingir
  que escaneou rede nenhuma. Maturidade é saber onde cada peça roda,
  tá ligado?

Persistência segue a mesma lógica: o uso real já persiste em **SQLite
local** (contas, inventário, alertas, histórico — ver abaixo), e a demo
online guarda só os dispositivos fictícios na memória do navegador.
Blob/banco na nuvem não entra: persistir a demo seria guardar dado
fictício à toa, e subir inventário real de rede local pra nuvem
exporia a topologia da tua rede sem o backend conseguir vigiá-la de lá.

Pra rodar de verdade é só seguir o **Como rodar** abaixo (backend +
frontend, dois comandos). Pra testar a demo localmente sem backend:
`http://localhost:4200/?demo=1`.

## Conta e isolamento por usuário

Criar conta + login na cara blueprint do painel. Senha guardada só como
hash **PBKDF2-HMAC-SHA256 com salt** no SQLite; sessão por token
aleatório (no banco fica só o SHA-256 dele, validade de 7 dias).
**Cada conta só vê os próprios dispositivos, alertas, configurações,
CSV e descoberta simulada** — o isolamento é no backend (`dono_id`),
não só na tela: dispositivo/alerta de outra conta responde 404.
Conta nova nasce com os próprios dispositivos de exemplo; a primeira
conta de um banco antigo (pré-auth) adota os dados que já existiam.
Sem serviço pago/externo: tudo no SQLite local.

## O que faz

- **Dashboard:** total de dispositivos, online agora, não confiáveis, alertas abertos
- **Lista de dispositivos** com busca e filtro por IP/nome/fabricante, status e porta
- **Detalhe do dispositivo:** portas, serviços, histórico (primeira/última vez visto), marcar como confiável
- **Alertas:** dispositivo novo, porta nova aberta, dispositivo que sumiu — histórico persistido, com reconhecer ("vi") e resolver ("tratei"), filtro por estado e contadores
- **Persistência em SQLite:** dispositivos, portas, confiáveis, histórico, alertas e configurações ficam em `backend/painel.db` e sobrevivem a restart (stdlib, zero dependência nova). Pra outro caminho ou banco efêmero: `PAINEL_DB_PATH` (ex.: `:memory:`)
- **Descoberta simulada:** um botão que "descobre" um dispositivo fictício novo pra demonstrar o alerta (não toca na rede)
- **Ping real opcional:** você digita até 20 IPs, ele pinga com timeout curto (1s) e, se você quiser, testa as portas comuns de quem responder. IP desconhecido que responder entra no inventário e gera alerta
- **Exportar CSV** do inventário
- **Configurações:** intervalo de varredura e liga/desliga dos alertas

## Por que isso importa (pra recrutador SOC/dev)

- **Inventário de ativos** é a base de qualquer defesa: você não protege o que não sabe que existe
- **Detecção de dispositivo não autorizado** e de **superfície de ataque nova** (porta que abriu do nada, tipo um telnet 23 esquecido) é conversa direta com SOC
- Mostra API REST tipada (Pydantic), regras de alerta com histórico, validação de entrada (só IP literal, lista limitada, sem shell = sem injeção de comando)
- Front em **Angular + TypeScript** — padrão corporativo/bancário, componentes e serviços organizados, modelo de dados tipado de ponta a ponta. Variedade de framework de verdade, não só uma receita de bolo

## Exemplo rápido

1. Sobe o back e o front (abaixo), abre `http://localhost:4200` e cria tua conta (ou entra)
2. No dashboard já tem 1 alerta aberto: o `exemplo-desconhecido` (192.168.0.45) com telnet aberto — fictício, mas é o cenário clássico de risco
3. Clica em **"Rodar descoberta simulada"**: aparece um dispositivo fictício novo (192.168.0.99, porta 4444) e um alerta novo é gerado
4. Vai em **Configurações → Ping real**, digita o IP do seu roteador (ex.: `192.168.0.1`) e pinga: ele entra no inventário como dispositivo real (`is_example=false`) e gera alerta de dispositivo novo. Pingar de novo não duplica

## Como rodar

### Backend (FastAPI) — porta 8000

```powershell
cd backend
python -m venv .venv
.venv\Scripts\activate        # Windows; no Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Docs interativas da API: http://127.0.0.1:8000/docs

Na primeira subida os dispositivos de exemplo são semeados no
`backend/painel.db`; depois disso o banco é a fonte da verdade —
reiniciar o back **não** apaga inventário, confiáveis nem histórico de
alertas. Pra começar do zero, apaga o `painel.db` (e os `-wal`/`-shm`
se existirem) com o back desligado.

### Frontend (Angular) — porta 4200

```powershell
cd frontend
npm install
npm start
```

Abre http://localhost:4200. Se o backend estiver desligado, o front cai
pra dados de exemplo locais (com aviso na tela) — dá pra demonstrar a
interface sozinha, sem fingir que é rede real.

### Testes do backend

```powershell
cd backend
pip install -r requirements-dev.txt
python -m pytest -q
```

Os testes mockam o ping — teste nenhum escaneia rede de verdade.

## Estrutura

```
painel-monitoramento-rede/
├── backend/
│   ├── app/
│   │   ├── main.py      # rotas FastAPI (dashboard, devices, alerts, scan, csv, settings)
│   │   ├── models.py    # modelos Pydantic (Device, PortInfo, Alert, ...)
│   │   ├── store.py     # inventário em SQLite + dados de EXEMPLO + regras de alerta
│   │   └── scanner.py   # ping real opcional (só IP informado, timeout curto, sem shell)
│   ├── tests/test_api.py
│   └── requirements.txt / requirements-dev.txt
└── frontend/            # Angular 20 + TypeScript (standalone components, signals)
    └── src/app/
        ├── models.ts            # tipos espelhando o backend
        ├── services/api.service.ts
        └── pages/               # dashboard, dispositivos, detalhe, alertas, configurações
```

## Visual (identidade blueprint / planta de rede)

Front com cara de **planta técnica de rede**: azul profundo de papel
heliográfico com grade de desenho (linhas finas + mestras), moldura de
folha com marcas de registro, régua no topo, sidebar em formato de
carimbo/legenda de desenho (folha A-100, escala, revisão), cantos retos
com marcas de canto nos blocos, etiquetas e chips tracejados, hachura
vermelha pras portas sensíveis e anotações em âmbar. Tipografia técnica:
Barlow Semi Condensed nos títulos, Barlow no texto e IBM Plex Mono nos
dados (IP, relógio, contadores), com fallback pra fonte do sistema se
estiver offline. KPIs com círculo de compasso tracejado, fila de alertas
com contadores clicáveis e ciclo de vida criado → reconhecido →
resolvido, toggles retangulares nas configurações e layout responsivo
(sidebar vira topo no celular). O app é 100% signals e roda **zoneless**
(`provideZonelessChangeDetection` no `main.ts` — sem isso o Angular 20
nem sobe, erro NG0908).

## Limitações (honestidade, mano)

- **SQLite local, um processo só:** perfeito pra rodar na própria máquina; pra vários usuários/servidor, o passo é Postgres/Supabase — a troca fica isolada no `store.py`
- **Sem descoberta automática de rede local ainda** (ARP/mDNS): de propósito, pra não sair escaneando faixa nenhuma. Hoje é simulação + ping nos IPs informados
- **Sem autenticação** e sem varredura agendada (Celery + Redis é o próximo passo da spec)
- **Fabricante/MAC** só existem nos exemplos; ping real não descobre isso sozinho
- O ping usa o comando do sistema operacional — em ambiente sem permissão de socket raw ele retorna erro explicando, em vez de fingir que o host tá offline

## Próximos passos

1. Varredura agendada com Celery + Redis e alerta em tempo real (WebSocket)
2. Descoberta ARP na rede local autorizada (MAC + fabricante pelo OUI)
3. Login no painel e relatório em PDF
4. Migrar SQLite -> Postgres/Supabase se for pra servidor/multiusuário
5. Print/vídeo pro portfólio e LinkedIn
