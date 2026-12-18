# goState

Plataforma unificada de automação Playwright, observabilidade em tempo real, containers efêmeros autodestrutivos, Hub QA Essence e **Overclock ADE Cockpit** (Obsidian `#000000` / Swiss Light `#fafafa`, Workspace Tabs `Alt+1..8`, Rail Zen `Ctrl+B`, **Multi-Watch `2×2`**, arquitetura modular em camadas com **`packages/shared-ui`** e **Torre Admin `:4001`**).

---

## Visão Geral & Arquitetura

Arquitetura **Monólito Modular Multi-Serviço em Camadas** composta por 4 serviços orquestrados via Kiri/Docker Compose e um pacote compartilhado de interface (`@shared`):

| Pacote / Serviço | Porta | Stack | Função |
|---|---|---|---|
| **`packages/shared-ui`** | Compartilhado | React, TypeScript, CSS Tokens | Tokens Overclock, diálogos acessíveis (`TechnicalDialog`), `StarfieldBackdrop`, transições e formatadores compartilhados entre Portal e Admin. |
| **Backend API & Gateway** | `4000` | Node.js, Express, TypeScript, SQLite (WAL + mmap + índices v27), Socket.IO | API REST modular (`routes` → `service` → `repository`), autenticação Zero-Leak (`HttpOnly` cookie), compilador determinístico de passos, balanceamento de frota, orquestrador efêmero (`/var/run/docker.sock`), CI/CD, QA Hub e Autoria/IA. |
| **Portal Principal** | `5173` | React 18, Vite (code-splitting), TanStack Query, Tailwind CSS, React Flow, Nginx | Cockpit ADE (T0–T4): Workspace Tabs (`Alt+1..8`), Rail Zen (`Ctrl+B`), criação guiada, rotinas Essence 1-clique, inspetor DOM, canvas opaco `--deep`, **Multi-Watch `2×2`**, vídeo `.webm`, QA Hub e CI/CD. |
| **Console Administrativo (Torre)** | `4001` | React 18, Vite (code-splitting), TanStack Query, Nginx | Topologia T5 (`GOSTATE // TORRE _`) com barra horizontal (`>=1024px`), matrix meters, agentes, containers/imagens/templates Kiri, usuários, auditoria, rate limits e IA configurável. |
| **Agente Executor (`strict: true`)** | Interno | Node.js, Playwright Chromium, Socket.IO Client | Semáforo dinâmico multi-slot (`AGENT_MAX_CONCURRENT`), modo efêmero one-shot (`AGENT_EPHEMERAL_ONCE`), inspetor ao vivo (com guarda SSRF/DNS) e stream JPEG + vídeo `.webm`. |

---

## Início Rápido (Kiri Compose no Windows)

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\iniciar-kiri.ps1
```

O inicializador gera um `.env` local seguro caso ainda não exista, constrói as quatro imagens e sobe o stack:

- **Portal Principal:** http://localhost:5173
- **Console Admin:** http://localhost:4001
- **Healthcheck API:** http://localhost:4000/api/health

> As credenciais iniciais do administrador são lidas de `ADMIN_EMAIL` e `ADMIN_PASSWORD` no `.env` local (nunca versionado). Nos portais Web e Admin a autenticação utiliza cookies `HttpOnly; SameSite=Lax` (`X-Auth-Mode: cookie`), sem exposição de JWT em `localStorage`. O volume `gostate_backend_data` preserva o SQLite e os artefatos ao vivo.

Comandos operacionais úteis:

```powershell
kiri compose ps
kiri compose logs --tail 50 backend agent
kiri compose stop
powershell -NoProfile -ExecutionPolicy Bypass -File .\iniciar-kiri.ps1 -NoBuild
```

Para deploy em VPS ou escala de agentes, consulte os manifests em [`deploy/`](deploy/).

---

## Principais Recursos

- **Projeto `Essence` Sincronizado em Estado Limpo (Zero Evidências Estáticas):** sincronização idempotente a partir de `essence-qa-automation/qa-playwright` importando **9 sprints**, **109 specs**, **109 scripts Playwright**, **10 planos de teste**, **32 docs** e **30 componentes** sem importar evidências ou resultados estáticos; todas as evidências passam a ser geradas exclusivamente por execuções ao vivo (`109/109` validadas 1 por 1 com vídeos `.webm` e screenshots `.png` automáticas).
- **Autoria Guiada, Rotinas Essence & Inspetor de Seletores:** criação sem código em português, scaffolding em 1 clique de fluxos Essence mapeados (`GET /api/qa-authoring/essence-routines`), captura real de seletores no Chromium com pontuação `0–100` (`POST /api/qa-authoring/inspect-selectors`) e auditoria determinística + IA configurável (`validate-case` / `ai-validate`).
- **Fluxo Visual Espacial:** editor React Flow categorizado com badges inline de validação nos nós e inspetor lateral acoplado.
- **Execução Paralela & Containers Efêmeros Autodestrutivos:** lotes paralelos distribuídos por balanceamento (`weighted_least_loaded`, `round_robin`, `resource_aware`), containers isolados `gostate-eph-*` com `no-new-privileges:true` e `CapDrop: ALL`, stream JPEG ao vivo (`exec:live`), consolidação de vídeo `.webm` e auto-destruição imediata.
- **Hub QA & Re-execução com Base Editável:** Lightbox com zoom, player `.webm` ao vivo e modal **Alterar Base & Re-executar** para validar aprovação fiel ou regressão simulada com propagação automática dos resultados em `qa_hub_runs`.
- **CI/CD, Zero-Leak & Observabilidade:** tokens com escopo (`ci:trigger`, `read:reports`), disparo via API (`POST /api/cicd/trigger`), relatórios JUnit XML, badges SVG públicos, rate limiting, Helmet CSP sem `ETag` e zero sourcemaps em produção.

---

## Documentação Completa, Relatórios & PDF

- **PDF Consolidado Wave 4 (45 páginas · 18 capítulos · Obsidian & Signal Crimson):** [docs/goState-Documentacao-Completa.pdf](docs/goState-Documentacao-Completa.pdf) — cabeçalho e rodapé institucionais Overclock ADE, mapa de perfis (usuário leigo, QA, SDET, DevOps e Admin), rotinas passo a passo de usabilidade, 42 capturas reais e 4 storyboards passo a passo.
- **Manual Completo:** [docs/manual-completo/MANUAL-COMPLETO-GOSTATE.md](docs/manual-completo/MANUAL-COMPLETO-GOSTATE.md) e [docs/manual-completo/MANUAL-COMPLETO-GOSTATE.html](docs/manual-completo/MANUAL-COMPLETO-GOSTATE.html)
- **Validação ao Vivo 1-a-1 (109/109 specs · Vídeo + Screenshots):** [`docs/validation/essence-one-by-one-live-report.json`](docs/validation/essence-one-by-one-live-report.json)
- **Capacidade Paralela & Stress/Carga:** [`docs/validation/AGENT-PARALLEL-CAPACITY-REPORT.md`](docs/validation/AGENT-PARALLEL-CAPACITY-REPORT.md) e [docs/validation/STRESS-LOAD-REPORT.md](docs/validation/STRESS-LOAD-REPORT.md)
- **Design System:** [design-system/gostate/MASTER.md](design-system/gostate/MASTER.md)

---

## Builds, Testes e Scripts de Verificação

```powershell
# Builds dos 4 pacotes
npm.cmd run build --prefix backend
npm.cmd run build --prefix frontend
npm.cmd run build --prefix admin
npm.cmd run build --prefix agent

# Testes automatizados (Node 22 LTS para ABI nativa do better-sqlite3)
node --test backend/tests/*.test.cjs
node --test agent/tests/*.test.cjs

# Geração e validação ao vivo 1 por 1 do projeto Essence (vídeo .webm + screenshots automáticas)
node scripts/generate-essence-live-one-by-one.mjs

# Execução paralela 6x multi-bot no Kiri (3 bots x 2 slots)
node scripts/run-essence-parallel-kiri.mjs

# Campanha de stress/carga e documentação PDF
node scripts/stress-load-suite.mjs
node scripts/generate-full-docs-and-pdf.mjs
```
