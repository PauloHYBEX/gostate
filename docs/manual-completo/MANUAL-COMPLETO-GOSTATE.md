# Manual Completo da Plataforma goState (Wave 3)

**Versão verificada:** Wave 3 (Autoria Cognitiva, Canvas Espacial, Containers Efêmeros com Vídeo ao Vivo, QA Hub Essence e Console Administrativo)  
**Última atualização e validação E2E:** 2026-12-15

---

## 1. Visão Geral da Plataforma

O **goState** é uma plataforma unificada de automação, observabilidade e governança de qualidade (QA) construída com foco em velocidade operacional, clareza visual (paleta Cobalt em modos Dark e Light com contraste WCAG AA) e ausência de complexidade acidental.

### Pilares Arquiteturais (4 Serviços Orquestrados)

| Serviço | Porta | Tecnologia | Responsabilidade |
|---|---|---|---|
| **Backend API & Gateway** | `:4000` | Node.js, Express, TypeScript, SQLite (WAL + mmap), Socket.IO | Persistência, compilação determinística de passos, balanceamento de frota, orquestrador efêmero via Engine API (`/var/run/docker.sock`), API CI/CD, QA Hub e Autoria/IA. |
| **Portal Principal** | `:5173` | React 18, Vite, TanStack Query, Tailwind CSS, Recharts, React Flow, Nginx | Centro de comando QA, criação guiada (sem código), rotinas Essence 1-clique, inspetor de seletores, canvas visual, execução paralela, stream/vídeo `.webm`, QA Hub e CI/CD. |
| **Console Administrativo** | `:4001` | React 18, Vite, TanStack Query, Nginx | Governança de usuários, frota de agentes, gestão Kiri/Docker de containers/imagens/templates, parâmetros globais, auditoria e configuração de IA. |
| **Agente Executor Playwright** | Interno | Node.js, Playwright Chromium, Socket.IO Client | Semáforo dinâmico multi-slot (`AGENT_MAX_CONCURRENT`), modo efêmero one-shot (`AGENT_EPHEMERAL_ONCE`), inspetor DOM ao vivo, stream JPEG (`350ms`) e upload de vídeo `.webm` + screenshots. |

---

## 2. Centro de Comando, Projetos e Navegação Rápida

- **Dashboard Operacional (`/dashboard`):** KPIs com `tabular-nums` (taxa de aprovação, latência média, execuções ativas e capacidade da frota), gráfico de tendência de 7 dias, resumo do acervo Essence QA e barra de início rápido em 3 passos.
- **Paleta de Comandos (`Ctrl+K` / `Cmd+K`):** Busca indexada em `GET /api/search` (com debounce de `200ms`) para saltar instantaneamente entre projetos, casos de teste, specs do QA Hub, containers e alternância de tema Dark/Light.
- **Pulse em Tempo Real (`GET /api/pulse` + Socket.IO):** A barra superior exibe o contador ao vivo e slots da frota sem polling ocioso em background.

![Dashboard Dark](assets/png/01-dashboard-dark.png)

![Dashboard Light](assets/png/02-dashboard-light.png)

---

## 3. Autoria Guiada, Rotinas Essence QA, Inspetor de Seletores e Validador com IA

A tela de **Editor de Caso de Teste** oferece três modos complementares (`Modo Guiado`, `Fluxo Visual` e `Passos & Código`), além da gaveta **Qualidade & IA**:

1. **Construtor Guiado (Sem Código):** Templates estruturados (*Página / Texto*, *Formulário / Campo Obrigatório*, *API Contrato + Latência ms* e *Fluxo Completo*) que geram prévia em português e passos Playwright determinísticos sem interpolação insegura.
2. **Rotinas Essence QA (1 Clique):** Catálogo sincronizado de fluxos mapeados do acervo Essence (`Auth/Login`, `Pedidos 2127`, `Dashboard & KPIs`, `Encaminhar Entrega`, `Chamados & Financeiro` e `Layout Responsivo`), gerando passos, Gherkin, script Playwright e `automation_base` prontos para execução.
3. **Inspetor de Seletores Reais (`POST /api/qa-authoring/inspect-selectors`):** Aciona o navegador headless no agente conectado via RPC Socket.IO (`agent:inspect_url`) — com fallback seguro por DOM HTML — ranqueando candidatos por resiliência (`0–100`): `data-testid` > `role` > `label` > `placeholder` > `#id` > `css`, com injeção em 1 clique no passo ativo.
4. **Auditoria de Qualidade & IA (`validate-case` + `ai-validate`):** Calcula nota (`0–100`, conceito `A–F`), sinaliza seletores frágeis (`nth-child`, XPath posicional), esperas fixas (`wait_ms`) ou ausência de asserções, e aplica correções automáticas (`autoFixes`).

![Autoria Guiada e Inspetor de Seletores](assets/png/03-guided-inspector.png)

![Auditoria de Qualidade e IA](assets/png/04-quality-ai-drawer.png)

### Fluxo Animado: Criação Guiada, Seletores Reais e Validação com IA

![GIF Criação Guiada, Seletores e IA](assets/01-criacao-guiada-seletores-ia.gif)

---

## 4. Fluxo Visual Espacial (Estilo Orange Data Mining)

O modo **Fluxo Visual** apresenta uma paleta compacta categorizada (*Navegação*, *Interação*, *Validação*, *API & Dados*, *Controle de Fluxo*), badges inline de prontidão/alerta diretamente nos nós (indicando configurações pendentes ou seletores frágeis) e um painel inspetor lateral acoplado para edição imediata sem poluição visual.

![Fluxo Visual Espacial](assets/png/05-visual-canvas.png)

---

## 5. Execução Paralela, Containers Efêmeros Autodestrutivos e Vídeo `.webm` ao Vivo

### Orquestração Kiri / Docker e Modo Efêmero One-Shot

Quando uma execução ou re-execução é disparada com `execution_mode: "ephemeral"`:

1. O **Backend** (`ephemeral-orchestrator.ts`) utiliza um cliente HTTP nativo sobre `/var/run/docker.sock` (sem chamadas shell `sh -c`) para instanciar um container isolado `gostate-eph-<id>` com `AGENT_EPHEMERAL_ONCE=true`, `AGENT_TARGET_EXEC_ID`, `no-new-privileges:true`, `PidsLimit: 256` e limite explícito de memória/TTL.
2. Durante a execução no Chromium headless, o **Agente** captura frames JPEG em cadência de `350ms` (qualidade `52`) enviando `exec:live` para a sala `exec:<id>`, permitindo acompanhamento ao vivo com indicador de FPS/frames.
3. Ao concluir, o agente finaliza o upload dos screenshots e do vídeo `.webm` (com janela de sincronização de flush até `3500ms`) antes de emitir `agent:ephemeral_done`.
4. O orquestrador registra `destroyed_at` na tabela `ephemeral_containers` e remove o container (`force=1&v=1`) imediatamente, mantendo **zero containers órfãos**.

### Seletor Unificado de Mídia (`Stream Ao Vivo | Vídeo Gravado (.webm) | Screenshots`)

Na página de detalhes da execução (`/executions/:execId`), o usuário alterna facilmente entre o stream em tempo real, o player HTML5 do vídeo `.webm` consolidado e a galeria de screenshots, com exibição destacada do badge do container efêmero (`gostate-eph-*`).

![Execução Efêmera com Vídeo WebM](assets/png/06-ephemeral-video-player.png)

![Containers e Efêmeros no Portal](assets/png/07-portal-containers.png)

### Fluxo Animado: Execução Efêmera, Stream Ao Vivo e Consolidação de Vídeo

![GIF Execução Efêmera e Vídeo ao Vivo](assets/02-execucao-efemera-video-ao-vivo.gif)

---

## 6. Re-execução com Base Editável e Hub QA Essence (`qa-playwright`)

- **Base de Automação Editável (`Código & Base`):** Todas as **68 specs** do workspace `essence-qa-automation/qa-playwright` foram sincronizadas com `status: active` e `automation_base` executável (zero bloqueios por passos `reference`).
- **Re-execução Fiel vs. Variação Alternativa:** Re-executar com a base original reproduz o resultado esperado (`passed`, com `api_metrics` em `ms` e screenshots); alterar parâmetros no modal **Alterar Base & Re-executar** (ex.: `simulateRegression: true`, `expectedHttpStatus: 422`) permite extrair e auditar resultados alternativos (`failed`) em Chromium real.
- **Hub QA Essence (`/app/qa-hub`) e Central de Evidências (`/app/evidence`):** Indexam **7 sprints**, **68 specs**, **70 rodadas**, **504 evidências**, **21 documentos Markdown** e **13 componentes reutilizáveis**, com carregamento preguiçoso (`IntersectionObserver`), Lightbox com zoom e filtro *Somente Efêmeras*.

![QA Hub e Lightbox](assets/png/08-qa-hub-lightbox.png)

![Re-execução com Base Alternativa](assets/png/09-rerun-altered-base.png)

![Central de Evidências](assets/png/10-evidence-center.png)

### Fluxo Animado: Re-execução com Base Editável, Execuções Paralelas e Evidências

![GIF Re-execução Base Paralela e Evidências](assets/03-reexecucao-base-paralela-evidencias.gif)

---

## 7. Integrações CI/CD, JUnit XML e Badges SVG

Na rota `/app/cicd`, equipes geram tokens pessoais com escopo restrito (`ci:trigger`, `read:reports`), copiam templates prontos para **GitHub Actions, GitLab CI, Jenkins, Azure DevOps, Bitbucket, CircleCI e cURL/PowerShell**, disparam lotes paralelos via `POST /api/cicd/trigger`, coletam relatórios padrão `GET /api/cicd/batches/:id/junit.xml` e incorporam badges públicos `GET /api/cicd/badges/:projectId.svg`.

![CI/CD Hub](assets/png/11-cicd-hub.png)

---

## 8. Console Administrativo (`:4001`), IA Configurável, Segurança e Balanceamento

O Console Administrativo oferece visão operacional separada para governança:

- **Dashboard Admin (`/dashboard`):** Capacidade da frota, fila paralela, armazenamento SQLite/artefatos, hit-rate de cache de consultas, telemetria de rate limits, status da configuração de IA e sincronização do QA Hub.
- **Containers, Imagens & Efêmeros (`/containers`):** Status do Engine conectado (`/var/run/docker.sock`), criação/reinício/parada/remoção de containers gerenciados, builder seguro de imagens customizadas (com allowlist de imagens base e validação anti-injeção de pacotes/variáveis), templates efêmeros e histórico de execuções autodestruídas.
- **Operações, Balanceamento & Validação com IA Configurável (`/artifacts`):** Seleção da estratégia de balanceamento de carga (`weighted_least_loaded`, `round_robin`, `resource_aware` usando `cpuLoad` + `memoryMb` + circuit breaker) e painel completo **Validação com IA Configurável** (provedores `local-heuristic`, `openai`, `gemini`, `anthropic`, `ollama`, mascaramento seguro de API key e botão **Testar Conexão**).

![Admin Dashboard](assets/png/12-admin-dashboard.png)

![Admin Validação com IA Configurável](assets/png/13-admin-ai-config.png)

![Admin Containers e Efêmeros](assets/png/14-admin-containers.png)

### Fluxo Animado: Admin IA Configurável, Containers e Operação

![GIF Admin IA e Containers](assets/04-admin-ia-containers-operacao.gif)

---

## 9. Resultados Reais de Stress, Carga e Estabilidade (Wave 3)

Todos os testes abaixo foram executados contra a stack completa em Kiri Compose (`http://127.0.0.1:4000`, `:5173`, `:4001`):

| Campanha | Carga / Cenário | Resultado | Latência / Métricas |
|---|---|---|---|
| **Autoria & IA Concorrente** | `36` reqs simultâneas (`inspect-selectors`, `validate-case`, `ai-validate`, `preview`) | **36/36 HTTP 2xx** (`0` erros 5xx) | p50: `105.77 ms` · p95: `606.03 ms` · **58.75 req/s** |
| **Leitura Concorrente** | `120` reqs simultâneas (`essence-routines`, `qa-hub/summary`, `search`, `pulse`) | **120/120 HTTP 2xx** (`0` erros 5xx) | p50: `230.49 ms` · p95: `457.04 ms` · **234.6 req/s** |
| **Lote Paralelo Playwright** | `8` execuções concorrentes Web + API (`max_parallel: 3`) | **8/8 aprovadas** (`0` falhas) | Wall: `12224 ms` · Média/caso: `3951 ms` |
| **Efêmeros Simultâneos c/ Vídeo** | `2` containers `gostate-eph-*` com `video_enabled: true` | **100% aprovados**, vídeo `.webm` + frames `exec:live` + **0 órfãos** | Wall: `6270 ms` · Auto-destruídos: `true` |
| **Testes Automatizados** | `backend/tests/*.test.cjs` + `agent/tests/*.test.cjs` (Node v22) | **19/19 backend** + **7/7 agent** passando (100%) | Builds TS/Vite dos 4 pacotes: exit `0` |
| **Qualidade UI & Responsividade** | Portal (`:5173`) + Admin (`:4001`) em `1920x1080`, `1366x768` e `360x800` | **0 erros de console**, **0 overflows horizontais** | Vídeo `.webm` validado: `videoWidth=800px` |

---

## 10. Segurança, Hardening e Responsividade

- **Hardening HTTP e Nginx:** `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin`, `gzip` ativo, cache imutável de 1 ano em `/assets/`, zero `innerHTML` dinâmico nas fixtures QA (`createElement` + `textContent`) e zero classes `purple-`/`violet-`/`indigo-`.
- **Proteção contra Abuso:** Rate limiting segmentado (`authLimiter`: 10/15min, `heavyMutationLimiter`: 120/min, `readApiLimiter`: 600/min), URLs de artefatos e mídia assinadas com HMAC/JWT e remoção automática de segredos (`AGENT_TOKEN`, `JWT_SECRET`) antes de instanciar processos Playwright.
- **Responsividade Mobile (`360x800`):** Layout adaptado sem transbordamento horizontal no Portal e no Console Admin.

![Mobile 360px](assets/png/15-mobile-360.png)
