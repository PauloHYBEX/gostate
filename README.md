<div align="center">

# goState

**Plataforma unificada de automação Playwright, containers efêmeros autodestrutivos e observabilidade em tempo real.**

<p>
  <img alt="Node.js 20+" src="https://img.shields.io/badge/Node.js-20%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white" />
  <img alt="TypeScript 0 any" src="https://img.shields.io/badge/TypeScript-0%20any-3178C6?style=flat-square&logo=typescript&logoColor=white" />
  <img alt="Playwright" src="https://img.shields.io/badge/Playwright-Chromium-2EAD33?style=flat-square&logo=playwright&logoColor=white" />
  <img alt="React 18 + Vite" src="https://img.shields.io/badge/React%2018-Vite-61DAFB?style=flat-square&logo=react&logoColor=0B0D12" />
  <img alt="Kiri / Docker" src="https://img.shields.io/badge/Runtime-Kiri%20%2F%20Docker-2496ED?style=flat-square&logo=docker&logoColor=white" />
  <img alt="Tests 53/53 Passing" src="https://img.shields.io/badge/Tests-53%2F53%20passing-10B981?style=flat-square&logo=checkmarx&logoColor=white" />
  <img alt="Zero-Leak Hardened" src="https://img.shields.io/badge/Security-Zero--Leak%20Hardened-E11D48?style=flat-square&logo=shield&logoColor=white" />
</p>

<p>
  <a href="#arquitetura">Arquitetura</a> ·
  <a href="#tour-visual">Tour Visual</a> ·
  <a href="#inicio-rapido">Início Rápido</a> ·
  <a href="#guia-por-perfil">Recursos por Perfil</a> ·
  <a href="#seguranca-e-garantias">Segurança</a> ·
  <a href="#documentacao-e-benchmarks">Documentação</a> ·
  <a href="#comandos">Comandos</a>
</p>

</div>

---

O **goState** combina o cockpit visual **Overclock ADE** (Obsidian `#000000` / Swiss Light `#fafafa`, Workspace Tabs `Alt+1..8`, Rail Zen `Ctrl+B` e **Multi-Watch `2×2`**) com execução distribuída via agentes Playwright em **Kiri/Docker**, criação guiada em português, **Hub QA Essence** e a **Torre Admin `:4001`** para governança completa.

<p align="center">
  <img src="docs/manual-completo/assets/png/02-dashboard-dark.png" alt="Dashboard do goState em modo Obsidian Dark" width="100%" />
</p>

---

<a id="tour-visual"></a>
## Tour Visual

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/manual-completo/assets/01-criacao-guiada-seletores-ia.gif" alt="Criação guiada com inspetor de seletores e validação por IA" width="100%" />
      <br /><sub><b>Criação Guiada &amp; Seletores:</b> passos em português, inspetor DOM real e validação determinística + IA configurável.</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/manual-completo/assets/02-execucao-efemera-video-ao-vivo.gif" alt="Execução efêmera com stream ao vivo e vídeo webm" width="100%" />
      <br /><sub><b>Execução Efêmera ao Vivo:</b> containers isolados autodestrutivos com stream JPEG e consolidação de vídeo <code>.webm</code>.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/manual-completo/assets/png/17b-executions-multiwatch-2x2.png" alt="Multi-Watch 2x2 de execuções simultâneas" width="100%" />
      <br /><sub><b>Multi-Watch 2×2:</b> acompanhe até quatro execuções paralelas em tempo real na mesma grade.</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/manual-completo/assets/png/33-admin-dashboard.png" alt="Torre Admin goState na porta 4001" width="100%" />
      <br /><sub><b>Torre Admin (:4001):</b> governança de frota, containers/imagens Kiri, usuários, tokens, auditoria e IA.</sub>
    </td>
  </tr>
</table>

---

<a id="arquitetura"></a>
## Arquitetura

Arquitetura **Monólito Modular Multi-Serviço em Camadas** com pacote compartilhado de interface (`@shared`), sem ciclos de import e sem inversões entre `repository`/`shared` e `service`.

```mermaid
flowchart TB
  subgraph UI["Camada Web (Nginx + CSP Estrito)"]
    FE["Portal Principal (:5173)\nReact 18 · Vite · TanStack Query"]
    AD["Torre Admin (:4001)\nReact 18 · Vite · TanStack Query"]
    SH["packages/shared-ui (@shared)\nTokens Overclock · Dialogs · Toast"]
    FE --> SH
    AD --> SH
  end

  subgraph API["Backend Modular (:4000)"]
    RT["Routes & Middleware\nHttpOnly · CSRF · Rate Limit · Helmet"]
    SV["Services\nCompilador · QA Hub · CI/CD · Notificações"]
    RP["Repositories\nQueries tipadas sem SQL em rotas"]
    GW["Realtime Gateway\nSocket.IO · Salas isoladas"]
    DB[("SQLite (WAL + mmap)\nVolume gostate_backend_data")]
    RT --> SV --> RP --> DB
    GW --> SV
  end

  subgraph FLEET["Frota Kiri / Docker"]
    AG1["agente-local\nPlaywright Chromium"]
    AG2["gostate-bot-02\nPlaywright Chromium"]
    AG3["gostate-bot-03\nPlaywright Chromium"]
    EPH["Containers Efêmeros\nCapDrop: ALL · Autodestruição"]
  end

  FE -- "Cookie HttpOnly + WS" --> RT
  AD -- "Cookie HttpOnly + WS" --> RT
  FE -. "exec:watch" .-> GW
  AD -. "admin telemetry" .-> GW
  GW <-- "X-Agent-Token (SHA-256)" --> FLEET
```

| Pacote / Serviço | Porta | Stack | Responsabilidade |
|---|---|---|---|
| **`packages/shared-ui`** | Interno (`@shared`) | React, TypeScript, CSS Tokens | Tokens visuais, `TechnicalDialog`, `Toast`, `StarfieldBackdrop`, transições e formatadores compartilhados entre Portal e Admin. |
| **`backend`** | `4000` | Node.js, Express, TypeScript, SQLite (WAL), Socket.IO | API REST em camadas (`routes → service → repository`), autenticação `HttpOnly`, balanceamento de frota, orquestrador efêmero, CI/CD, QA Hub e autoria/IA. |
| **`frontend`** | `5173` | React 18, Vite, Tailwind CSS, React Flow, Nginx | Cockpit ADE (T0–T4): Workspace Tabs, busca `Ctrl+K`, autoria guiada, rotinas Essence 1-clique, editor visual, Multi-Watch `2×2`, vídeo `.webm` e relatórios. |
| **`admin`** | `4001` | React 18, Vite, Tailwind CSS, TanStack Query, Nginx | Torre Admin (`GOSTATE // TORRE _`): frota de agentes, containers/imagens Kiri, usuários, rate limits, tokens, auditoria e IA configurável. |
| **`agent`** | Interno | Node.js, Playwright Chromium, Socket.IO Client | Semáforo multi-slot (`AGENT_MAX_CONCURRENT`), execução efêmera one-shot, inspetor DOM com guarda SSRF/DNS e upload de vídeo/screenshots. |

---

<a id="inicio-rapido"></a>
## Início Rápido

Suba toda a stack no Windows usando **Kiri Compose** com um único comando:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\iniciar-kiri.ps1
```

O script gera o `.env` local (nunca versionado) caso ainda não exista, compila as quatro imagens e inicia os serviços com volume persistente único `gostate_backend_data`:

| Serviço | URLs de Acesso |
|---|---|
| **Portal Principal** | `http://localhost:5173` ou `http://127.0.0.1:5173` |
| **Torre Admin** | `http://localhost:4001` ou `http://127.0.0.1:4001` |
| **Healthcheck API** | `http://localhost:4000/api/health` |

> **Acesso inicial:** o e-mail e a senha do administrador são definidos em `ADMIN_EMAIL` e `ADMIN_PASSWORD` no arquivo `.env` local. A autenticação web utiliza cookies `HttpOnly; SameSite=Lax` (`X-Auth-Mode: cookie`), sem gravação de JWT em `localStorage`.

<details>
<summary><b>Desenvolvimento local sem containers (Node.js)</b></summary>

```powershell
# Instalar dependências em todos os pacotes
npm.cmd run install:all

# Subir backend + frontend + admin simultaneamente
npm.cmd run dev:all

# Em outro terminal, subir o agente Playwright
npm.cmd run agent
```

</details>

---

<a id="guia-por-perfil"></a>
## Guia por Perfil

| Perfil | O que faz no goState | Principais áreas |
|---|---|---|
| **Usuário Leigo / Negócios** | Cria cenários em português natural sem código, acompanha execuções em vídeo `.webm` e registra parecer de homologação humana. | Busca `Ctrl+K`, Modo Guiado, Rotinas Essence 1-clique, Evidências |
| **Analista de QA** | Organiza suítes e planos, inspeciona seletores reais no Chromium, compara execuções e re-executa com base editável. | Catálogo, Coleções, Planos, Inspetor DOM, QA Hub, Relatórios |
| **Engenheiro SDET** | Modela fluxos espaciais no canvas React Flow, edita scripts Playwright, analisa métricas de API (`ms`) e investiga flakiness. | Estúdio Visual, Passos & Código, IDE `/scripts`, Detalhe de Execução |
| **DevOps / CI-CD** | Dispara suítes via tokens escopados (`ci:trigger`, `read:reports`), publica JUnit XML/badges SVG e escala agentes efêmeros. | CI/CD & Pipelines, Tokens, Agendamentos, `deploy/` |
| **Administrador** | Gerencia usuários, frota de agentes, containers/imagens Kiri, rate limits, trilha de auditoria e provedor de IA. | Torre Admin (`:4001`), Containers, Operações & IA, Auditoria |

---

<a id="seguranca-e-garantias"></a>
## Segurança Zero-Leak & Garantias Arquiteturais

| Garantia | Estado Verificado |
|---|---|
| **Ciclos de import (`backend/src`)** | **`0`** — garantido automaticamente em `backend/tests/architecture-boundaries.test.cjs` |
| **Inversões `repository/shared → service`** | **`0`** — módulos neutros (`qa-media.ts`, `inspect-rpc-store.ts`) e dispatcher unificado |
| **Uso de `any` em código fonte** | **`0`** nos 5 pacotes (`backend`, `agent`, `frontend`, `admin`, `packages/shared-ui`) |
| **Blocos `catch {}` vazios** | **`0`** em todos os pacotes |
| **Sessão & Armazenamento** | Cookie `HttpOnly; SameSite=Lax`, zero JWT em `localStorage`, `Cache-Control: no-store` sem `ETag` |
| **CSRF & WebSocket Loopback** | Nginx preserva `Host: $http_host` (com porta) e `resolveCorsOrigin` auto-pareia `localhost ↔ 127.0.0.1` rejeitando origens externas (`403 CSRF_FORBIDDEN`) |
| **Isolamento de Execução & SSRF** | Guarda SSRF/DNS no inspetor e integrações; containers efêmeros com `no-new-privileges:true` e `CapDrop: ALL` |
| **Build de Produção** | **`0` sourcemaps (`.map`)** em `dist/`; variáveis `secret: true` mascaradas nas respostas da API |
| **Testes Automatizados** | **`53/53 PASS`** (`36/36` backend + `17/17` agent em Node 22 LTS) |

---

## Estrutura do Repositório

```text
gostate/
├── admin/                 # Console Torre Admin (:4001) — React 18 + Vite + Nginx
├── agent/                 # Agente executor Playwright (strict: true, multi-slot)
├── backend/               # API REST modular + Socket.IO + SQLite (WAL)
├── deploy/                # Manifests Compose para VPS, agente remoto e escala Kiri
├── design-system/         # Tokens e especificações visuais Overclock ADE
├── docs/                  # Guias 01–09, Manual PDF (45 pág.), HTML/MD e relatórios ativos
├── frontend/              # Portal Principal (:5173) — Cockpit ADE + Nginx
├── packages/shared-ui/    # Biblioteca compartilhada (@shared) entre Portal e Admin
├── scripts/               # Operação ao vivo, execução paralela, stress/carga e gerador de PDF
├── .env.example           # Modelo de variáveis de ambiente (sem segredos)
├── docker-compose.yml     # Orquestração local completa (volume gostate_backend_data)
└── iniciar-kiri.ps1       # Inicializador Windows/Kiri em 1 comando
```

---

<a id="documentacao-e-benchmarks"></a>
## Documentação & Benchmarks

| Recurso | Link |
|---|---|
| **Manual Completo em PDF (45 páginas · 18 capítulos)** | [docs/goState-Documentacao-Completa.pdf](docs/goState-Documentacao-Completa.pdf) |
| **Manual Completo (Markdown & HTML)** | [MANUAL-COMPLETO-GOSTATE.md](docs/manual-completo/MANUAL-COMPLETO-GOSTATE.md) · [HTML](docs/manual-completo/MANUAL-COMPLETO-GOSTATE.html) |
| **Índice de Guias (`01` a `09`)** | [docs/README.md](docs/README.md) · [Arquitetura](docs/01-arquitetura.md) · [API REST](docs/08-api-reference.md) |
| **Validação Essence 1-a-1 ao Vivo (`109/109`)** | [essence-one-by-one-live-report.json](docs/validation/essence-one-by-one-live-report.json) |
| **Capacidade Paralela de Bots** | [AGENT-PARALLEL-CAPACITY-REPORT.md](docs/validation/AGENT-PARALLEL-CAPACITY-REPORT.md) |
| **Benchmark de Stress & Carga** | [STRESS-LOAD-REPORT.md](docs/validation/STRESS-LOAD-REPORT.md) |
| **Design System (Overclock ADE)** | [design-system/gostate/MASTER.md](design-system/gostate/MASTER.md) |

---

<a id="comandos"></a>
## Comandos Úteis

### Operação Kiri / Docker

```powershell
kiri compose ps
kiri compose logs --tail 50 backend agent
kiri compose stop
powershell -NoProfile -ExecutionPolicy Bypass -File .\iniciar-kiri.ps1 -NoBuild
```

Para deploy em VPS ou escala de agentes remotos, consulte [`deploy/`](deploy/).

### Typecheck, Build e Testes

```powershell
# Verificação de tipos e build dos 4 pacotes
npm.cmd run typecheck
npm.cmd run build:all

# Testes automatizados (Node 22 LTS para ABI nativa do better-sqlite3)
node --test backend/tests/*.test.cjs
node --test agent/tests/*.test.cjs
```

### Scripts de Validação & Documentação

```powershell
# Execução 1-a-1 ao vivo com vídeo .webm e screenshots automáticas
node scripts/generate-essence-live-one-by-one.mjs

# Execução paralela multi-bot no Kiri
node scripts/run-essence-parallel-kiri.mjs

# Campanhas de carga/capacidade e regeneração do PDF
node scripts/stress-load-suite.mjs
node scripts/stress-agents-and-parallel-capacity.mjs
node scripts/generate-full-docs-and-pdf.mjs
```
