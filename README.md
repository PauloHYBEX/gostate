# goState

Plataforma unificada de automação Playwright, observabilidade em tempo real, containers efêmeros autodestrutivos, Hub QA Essence e **Overclock ADE Cockpit** (Wave 4 — Obsidian `#000000` / Swiss Light `#fafafa`, Workspace Tabs `Alt+1..8`, Rail Zen `Ctrl+B`, **Multi-Watch `2×2`** e **Torre Admin `:4001`**).

---

## Visão Geral & Arquitetura

O ecossistema é composto por 4 serviços orquestrados via Kiri/Docker Compose:

| Serviço | Porta | Stack | Função |
|---|---|---|---|
| **Backend API & Gateway** | `4000` | Node.js, Express, TypeScript, SQLite (WAL + mmap), Socket.IO | API REST, compilador determinístico de passos, balanceamento de frota, orquestrador efêmero (`/var/run/docker.sock`), CI/CD, QA Hub e Autoria/IA. |
| **Portal Principal** | `5173` | React 18, Vite, TanStack Query, Tailwind CSS, React Flow, Nginx | Cockpit ADE (T0–T4): Workspace Tabs (`Alt+1..8`), Rail Zen (`Ctrl+B`), criação guiada, rotinas Essence 1-clique, inspetor DOM, canvas opaco `--deep`, **Multi-Watch `2×2`**, vídeo `.webm`, QA Hub e CI/CD. |
| **Console Administrativo (Torre)** | `4001` | React 18, Vite, TanStack Query, Nginx | Topologia T5 (`GOSTATE // TORRE _`) com barra horizontal (`>=1024px`), matrix meters, agentes, containers/imagens/templates Kiri, usuários, auditoria, rate limits e IA configurável. |
| **Agente Executor** | Interno | Node.js, Playwright Chromium, Socket.IO Client | Semáforo dinâmico multi-slot (`AGENT_MAX_CONCURRENT`), modo efêmero one-shot (`AGENT_EPHEMERAL_ONCE`), inspetor ao vivo e stream JPEG + vídeo `.webm`. |

---

## Início Rápido (Kiri Compose no Windows)

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\iniciar-kiri.ps1
```

O inicializador gera um `.env` local seguro caso ainda não exista, constrói as quatro imagens e sobe o stack:

- **Portal Principal:** http://localhost:5173
- **Console Admin:** http://localhost:4001
- **Healthcheck API:** http://localhost:4000/api/health

> As credenciais iniciais do administrador são lidas de `ADMIN_EMAIL` e `ADMIN_PASSWORD` no `.env` local (nunca versionado). O volume `gostate_backend_data` preserva o SQLite e os artefatos.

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

- **Autoria Guiada, Rotinas Essence & Inspetor de Seletores:** criação sem código em português, scaffolding em 1 clique de fluxos Essence mapeados (`GET /api/qa-authoring/essence-routines`), captura real de seletores no Chromium com pontuação `0–100` (`POST /api/qa-authoring/inspect-selectors`) e auditoria determinística + IA configurável (`validate-case` / `ai-validate`).
- **Fluxo Visual Espacial:** editor React Flow categorizado com badges inline de validação nos nós e inspetor lateral acoplado.
- **Execução Paralela & Containers Efêmeros Autodestrutivos:** lotes paralelos (`1x–10x`) distribuídos por balanceamento (`weighted_least_loaded`, `round_robin`, `resource_aware`), containers isolados `gostate-eph-*` com `no-new-privileges:true`, stream JPEG ao vivo (`exec:live`), consolidação de vídeo `.webm` e auto-destruição imediata.
- **Hub QA Essence & Re-execução com Base Editável:** sincronização idempotente de `qa-playwright` (`7` sprints, `68` specs, `70` rodadas, `504` evidências, `21` docs e `13` componentes), Lightbox com zoom e modal **Alterar Base & Re-executar** para validar aprovação fiel ou regressão simulada.
- **CI/CD & Observabilidade:** tokens com escopo (`ci:trigger`, `read:reports`), disparo via API (`POST /api/cicd/trigger`), relatórios JUnit XML, badges SVG públicos e proteção por rate limiting + Helmet + Nginx gzip/immutable.

---

## Documentação Completa, Rotinas de Usabilidade, GIFs e PDF

- **PDF Consolidado Wave 4 (45 páginas · 18 capítulos · Obsidian & Signal Crimson):** [docs/goState-Documentacao-Completa.pdf](docs/goState-Documentacao-Completa.pdf) — cabeçalho e rodapé institucionais Overclock ADE, mapa de perfis (usuário leigo, QA, SDET, DevOps e Admin), todas as rotinas passo a passo de usabilidade (incluindo Workspace Tabs `Alt+1..8`, Rail Zen `Ctrl+B`, Multi-Watch `2×2` e Torre Admin `:4001`), 42 capturas reais e 4 storyboards passo a passo.
- **Manual Completo (Markdown):** [docs/manual-completo/MANUAL-COMPLETO-GOSTATE.md](docs/manual-completo/MANUAL-COMPLETO-GOSTATE.md)
- **Manual Completo (HTML):** [docs/manual-completo/MANUAL-COMPLETO-GOSTATE.html](docs/manual-completo/MANUAL-COMPLETO-GOSTATE.html)
- **Ativos Visuais:** 42 capturas PNG em [`docs/manual-completo/assets/png/`](docs/manual-completo/assets/png/), 16 quadros de storyboard e 4 GIFs animados reais em [`docs/manual-completo/assets/`](docs/manual-completo/assets/).
- **Relatório de Stress & Carga (Baseline Wave 3 · validado em Wave 4):** [docs/validation/STRESS-LOAD-REPORT.md](docs/validation/STRESS-LOAD-REPORT.md)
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

# Campanha de stress/carga + geração completa de capturas, 4 GIFs, manual de 18 capítulos e PDF (stack Kiri ativa)
node scripts/stress-load-suite.mjs
node scripts/generate-full-docs-and-pdf.mjs

# Recompilar apenas HTML/Markdown/PDF preservando capturas existentes
node scripts/generate-full-docs-and-pdf.mjs --pdf-only
```
