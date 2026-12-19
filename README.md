# Painel de Monitoramento de Rede

Painel que mostra o que está na rede: quais dispositivos existem, quais
portas estão abertas em cada um e um alerta quando aparece
**dispositivo novo** ou **porta nova aberta** — o tipo de coisa que um
time de SOC/infra acompanha no dia a dia.

É a evolução do scanner estilo mini-Nmap que eu já tinha (Python +
FastAPI), agora com estrutura de sistema interno: back-end em FastAPI
e front-end em **Angular + TypeScript**.

> ⚠️ **Dados de exemplo:** os dispositivos que já vêm carregados
> (roteador, notebook, celular, impressora, um "desconhecido" com telnet
> aberto...) são **fictícios**, marcados com `is_example=true` na API e
> com selo "exemplo" na tela. Eles servem para demonstrar o painel sem
> escanear rede nenhuma. Rede real só entra pelo ping opcional, e só
> nos IPs que você digitar. **Use apenas na sua rede ou em rede
> autorizada.**

## Demo online × uso real (por que ele roda local)

Existe uma **demonstração online** do front-end (link no portfólio):
fora de localhost ele entra sozinho em **modo demonstração simulada** —
banner na tela, dispositivos fictícios na memória do navegador, fluxo
inteiro testável (descoberta simulada, alertas, reconhecer/resolver,
CSV) e ping real desligado. Nada ali é rede de verdade, e isso é
intencional:

- **Monitoramento de rede local roda local.** Os endereços que ele
  vigia (`192.168.x.x`, `10.x.x.x`) só existem *dentro* da sua
  casa/empresa. Um servidor na nuvem (Vercel etc.) não alcança esses
  IPs — se um painel online dissesse que está vendo a sua rede, ou
  seria mentira, ou haveria um agente rodando aí dentro mandando os
  dados para fora.
- A arquitetura correta, então, é: **baixar o projeto e rodar o
  FastAPI na mesma rede que você quer monitorar** (seu PC, um
  Raspberry, um servidor interno), com o Angular conversando com ele.
  Aí sim: ping real nos IPs que você informar, inventário persistido
  em SQLite e conta com isolamento por usuário.
- A demo online existe para o visitante ver a interface e o fluxo sem
  instalar nada — marcada como simulação em toda tela, sem fingir que
  escaneou rede nenhuma.

A persistência segue a mesma lógica: o uso real já persiste em
**SQLite local** (contas, inventário, alertas, histórico — ver abaixo),
e a demo online guarda só os dispositivos fictícios na memória do
navegador. Blob/banco na nuvem não entra: persistir a demo seria
guardar dado fictício sem necessidade, e subir o inventário real de
uma rede local para a nuvem exporia a topologia dessa rede sem que o
back-end conseguisse vigiá-la de lá.

Para rodar de verdade, é só seguir o **Como rodar** abaixo (back-end +
front-end, dois comandos). Para testar a demo localmente sem back-end:
`http://localhost:4200/?demo=1`.

## Conta e isolamento por usuário

Criação de conta e login na identidade visual do painel. A senha é
guardada apenas como hash **PBKDF2-HMAC-SHA256 com salt** no SQLite; a
sessão usa token aleatório (no banco fica só o SHA-256 dele, com
validade de 7 dias). **Cada conta só vê os próprios dispositivos,
alertas, configurações, CSV e descoberta simulada** — o isolamento é
feito no back-end (`dono_id`), não só na tela: dispositivo ou alerta
de outra conta responde 404. Conta nova nasce com os próprios
dispositivos de exemplo; a primeira conta de um banco antigo (pré-auth)
adota os dados que já existiam. Sem serviço pago ou externo: tudo no
SQLite local.

## O que faz

- **Dashboard:** total de dispositivos, online agora, não confiáveis, alertas abertos
- **Lista de dispositivos** com busca e filtro por IP/nome/fabricante, status e porta
- **Detalhe do dispositivo:** portas, serviços, histórico (primeira/última vez visto), marcar como confiável
- **Alertas:** dispositivo novo, porta nova aberta, dispositivo que sumiu — histórico persistido, com reconhecer ("vi") e resolver ("tratei"), filtro por estado e contadores
- **Persistência em SQLite:** dispositivos, portas, confiáveis, histórico, alertas e configurações ficam em `backend/painel.db` e sobrevivem a restart (stdlib, zero dependência nova). Para outro caminho ou banco efêmero: `PAINEL_DB_PATH` (ex.: `:memory:`)
- **Descoberta simulada:** um botão que "descobre" um dispositivo fictício novo para demonstrar o alerta (não toca na rede)
- **Ping real opcional:** você digita até 20 IPs, ele pinga com timeout curto (1s) e, se você quiser, testa as portas comuns de quem responder. IP desconhecido que responder entra no inventário e gera alerta
- **Exportar CSV** do inventário
- **Configurações:** intervalo de varredura e liga/desliga dos alertas

## Por que isso importa

- **Inventário de ativos** é a base de qualquer defesa: não dá para proteger o que você não sabe que existe
- **Detecção de dispositivo não autorizado** e de **superfície de ataque nova** (porta que abriu do nada, como um telnet 23 esquecido) é assunto direto de SOC
- Mostra API REST tipada (Pydantic), regras de alerta com histórico e validação de entrada (só IP literal, lista limitada, sem shell = sem injeção de comando)
- Front-end em **Angular + TypeScript** — padrão corporativo/bancário, componentes e serviços organizados, modelo de dados tipado de ponta a ponta

## Exemplo rápido

1. Suba o back-end e o front-end (abaixo), abra `http://localhost:4200` e crie sua conta (ou entre)
2. No dashboard já existe 1 alerta aberto: o `exemplo-desconhecido` (192.168.0.45) com telnet aberto — fictício, mas é o cenário clássico de risco
3. Clique em **"Rodar descoberta simulada"**: aparece um dispositivo fictício novo (192.168.0.99, porta 4444) e um alerta novo é gerado
4. Vá em **Configurações → Ping real**, digite o IP do seu roteador (ex.: `192.168.0.1`) e pingue: ele entra no inventário como dispositivo real (`is_example=false`) e gera alerta de dispositivo novo. Pingar de novo não duplica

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

Na primeira subida, os dispositivos de exemplo são semeados no
`backend/painel.db`; depois disso o banco é a fonte da verdade —
reiniciar o back-end **não** apaga inventário, confiáveis nem
histórico de alertas. Para começar do zero, apague o `painel.db` (e os
`-wal`/`-shm`, se existirem) com o back-end desligado.

### Frontend (Angular) — porta 4200

```powershell
cd frontend
npm install
npm start
```

Abra http://localhost:4200. Se o back-end estiver desligado, o
front-end cai para dados de exemplo locais (com aviso na tela) — dá
para demonstrar a interface sozinha, sem fingir que é rede real.

### Testes do backend

```powershell
cd backend
pip install -r requirements-dev.txt
python -m pytest -q
```

Os testes mockam o ping — nenhum teste escaneia rede de verdade.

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

Front-end com cara de **planta técnica de rede**: azul profundo de
papel heliográfico com grade de desenho (linhas finas + mestras),
moldura de folha com marcas de registro, régua no topo, sidebar em
formato de carimbo/legenda de desenho (folha A-100, escala, revisão),
cantos retos com marcas de canto nos blocos, etiquetas e chips
tracejados, hachura vermelha para as portas sensíveis e anotações em
âmbar. Tipografia técnica: Barlow Semi Condensed nos títulos, Barlow
no texto e IBM Plex Mono nos dados (IP, relógio, contadores), com
fallback para a fonte do sistema se estiver offline. KPIs com círculo
de compasso tracejado, fila de alertas com contadores clicáveis e
ciclo de vida criado → reconhecido → resolvido, toggles retangulares
nas configurações e layout responsivo (a sidebar vira topo no
celular). O app é 100% signals e roda **zoneless**
(`provideZonelessChangeDetection` no `main.ts` — sem isso o Angular 20
nem sobe, erro NG0908).

## Limitações

- **SQLite local, um processo só:** perfeito para rodar na própria máquina; para vários usuários/servidor, o passo é Postgres/Supabase — a troca fica isolada no `store.py`
- **Sem descoberta automática de rede local ainda** (ARP/mDNS): de propósito, para não sair escaneando faixa nenhuma. Hoje é simulação + ping nos IPs informados
- **Sem autenticação** e sem varredura agendada (Celery + Redis é o próximo passo da spec)
- **Fabricante/MAC** só existem nos exemplos; ping real não descobre isso sozinho
- O ping usa o comando do sistema operacional — em ambiente sem permissão de socket raw ele retorna erro explicando, em vez de fingir que o host está offline

## Próximos passos

1. Varredura agendada com Celery + Redis e alerta em tempo real (WebSocket)
2. Descoberta ARP na rede local autorizada (MAC + fabricante pelo OUI)
3. Login no painel e relatório em PDF
4. Migrar SQLite -> Postgres/Supabase se for para servidor/multiusuário
5. Print/vídeo para o portfólio e LinkedIn
