# Design Spec — Wave 4: Remodelação Visual & Arquitetural ("Overclock ADE Cockpit")

**Data:** 2026-12-16  
**Escopo:** Portal Principal (`gostate/frontend`, `:5173`), Console Administrativo (`gostate/admin`, `:4001`) e ajuste pontual WebSocket (`gostate/backend/src/realtime/gateway.ts`)  
**Status:** Revisado (`Builder Check` + `EGM Design Critic` incorporados), aguardando aprovação explícita (`<HARD-GATE>`) antes do plano de execução  

---

## 1. Intenção e Por Quê (`Intent & The Why`)

Apesar da solidez funcional construída nas Waves 1–3, todas as 30+ páginas do Portal e do Console Admin compartilham o mesmo molde estrutural ("sidebar fixa de 240px + grid uniforme de cartões `.card` `#171f31`"). Isso produz monotonia visual ("tudo parece a mesma caixa"), oculta a diferença operacional entre um estúdio de criação de testes, um monitor de vídeo efêmero ao vivo, um acervo visual de evidências e uma torre administrativa de infraestrutura — além de causar micro-cards aninhados que truncam rótulos no Admin (`GERENCIA...`, `LEITURA/M`).

Inspirado no DNA visual e tátil de **`https://overclock.sh/`**, o objetivo da Wave 4 é **remodelar por completo o design system, os shells, os componentes e todas as telas do Portal e do Admin**, dando **DNA espacial único para cada contexto** com estética minimalista, técnica, viva e altamente interativa, sem perder nenhuma rotina existente e mantendo acessibilidade para usuários leigos e engenheiros avançados.

---

## 2. Objetivos, Não-Objetivos e Anti-Objetivos

### Objetivos (`Goals`)
1. **Substituir a uniformidade de cartões por 6 Topologias Espaciais Distintas**, alinhadas ao papel de cada tela.
2. **Adotar integralmente o DNA `overclock.sh`**: canvas `#000000` / `#050505` (e variante **Swiss Technical Light** `#fafafa` com contraste WCAG AA ≥ 4.5:1 comprovado), divisórias cirúrgicas `1px solid` no lugar de sombras pesadas, tipografia dual `Geist Mono` + `Geist`, acentos **Signal Crimson** (`#ef4444` / `#dc2626`) e **Amber** (`#fbbf24` / `#92400e`), e janelas estilo **Multi-Pane OS Cockpit**.
3. **Introduzir produtividade estilo ADE**: Workspace Tabs dinâmicas no topo (`Alt+1..8`), *rail* retrátil em 3 estados (`188px` / `52px` / `0px` zen com `Ctrl+B`), micro-interações fluidas (`document.startViewTransition` sincronizado com React 18) e **Cockpit Multi-Watch 2×2** ao vivo em `/executions` com suporte real de sala WebSocket (`exec:unwatch`).
4. **Destacar completamente o Admin (`:4001`)**: substituir a sidebar lateral idêntica à do Portal por uma **Torre de Controle Horizontal (`GOSTATE // TORRE _`)**, com barras matriciais de telemetria sem truncamentos e criação rápida em `<dialog>` para usuários/admins em `/users`.

### Não-Objetivos (`Non-Goals`)
- Não alterar esquemas SQLite, autenticação, CI/CD ou engine Kiri/Docker das Waves 1–3; a única edição no backend é o handler pontual `exec:unwatch` + limite de salas em `backend/src/realtime/gateway.ts`.
- Não substituir bibliotecas funcionais core (`React Router`, `TanStack Query`, `reactflow@^11.11.4`, `Recharts`, `Socket.IO`).

### Anti-Objetivos (`Anti-Goals` — Falha Automática se Violado)
- **Zero Roxo/Violeta/Índigo:** proibido usar `#8b5cf6`, `purple-*`, `violet-*`, `indigo-*` ou gradientes neon roxos em tokens, ícones, badges ou glows (papéis semânticos usam **Crimson**, **Amber**, **Emerald**, **Cyan** e **Rose**).
- **Zero Monotonia de Caixas:** proibido envolver todas as seções no mesmo `.card` arredondado `#171f31` ou aninhar micro-cards estreitos truncando labels.
- **Zero Emojis como Ícones de UI:** utilizar exclusivamente `lucide-react` ou geometria SVG técnica (`6x6px` square markers).
- **Zero Polling Ocioso Novo e Zero Regressão de Rede:** preservar o único WebSocket compartilhado e `AuthImage` preguiçoso.
- **Zero Alterações em `essence-qa-automation/`:** diretório permanece 100% somente leitura.

---

## 3. Abordagens Avaliadas (`Approaches`) & Escolha

Três direções no DNA `overclock.sh` foram prototipadas ao vivo no Visual Companion (`/brainstorming`):

1. **Direção A — Overclock ADE Cockpit (ESCOLHIDA):** Janelas *multi-pane*, barra superior estilo OS com **Workspace Tabs**, *rail* retrátil de 3 níveis (`188px` expandido / `52px` compacto / `0px` zen via `Ctrl+B`) e 6 layouts distintos entre Portal e Torre Admin `:4001`.
2. **Direção B — Editorial Minimalista + Cockpit Embutido:** Remove qualquer menu lateral deixando apenas navbar glass + busca `Ctrl+K`. *Trade-off descartado:* aumenta o número de cliques para usuários operacionais e leigos alternarem entre Catálogo, Execuções e Evidências.
3. **Direção C — Tactile Terminal / CRT Industrial:** Cantos `2px` e 100% monospace em todas as descrições. *Trade-off descartado:* prejudica leitura rápida para perfis não técnicos no Modo Guiado.

**Insight da Escolha (Decisão do Usuário):** O usuário explorou comparativamente A e B e selecionou explicitamente a **Direção A**. O *rail* retrátil até `0px` (`Ctrl+B`) garante a amplitude da Direção B quando desejado mantendo o seletor de projeto, `Ctrl+K`, perfil/sair e Admin `:4001` sempre acessíveis na barra superior.

---

## 4. Sistema Visual & Tokens Unificados (`shared/overclock-tokens.css`)

### 4.1 Paridade `frontend/` ↔ `admin/` & Aliases de Compatibilidade
Para eliminar a deriva de CSS identificada entre Portal e Admin:
- Criar **`gostate/shared/overclock-tokens.css`** importado tanto em `frontend/src/index.css` quanto em `admin/src/index.css` (adicionando `darkMode: 'class'` e mapeamento semântico idêntico em `admin/tailwind.config.js`).
- Incluir `.cv-auto` (`content-visibility: auto; contain-intrinsic-size: auto 320px`) e `overflow-x: clip` no `body` de ambos os apps (preservando `position: sticky` sem sangramento horizontal).
- Manter **aliases retrocompatíveis** para todos os componentes existentes durante e após a migração:
  - `--surface-1: var(--deep)`, `--surface-2: var(--pane-solid)`, `--surface-3: #11141c` (dark) / `#ebedf0` (light), `--border: var(--hair)`, `--text: var(--ink)`, `--text-muted: var(--muted-2)`, `--primary: var(--brand)`, `--action: var(--brand-2)`, `--success: var(--emerald)`, `--warning: var(--amber)`, `--error: var(--brand)`, `--focus-ring: rgba(239, 68, 68, 0.42)`.

### 4.2 Tipografia Dual & Escala
- Carregamento em `frontend/index.html` e `admin/index.html` de `Geist Mono` (`400..700`), `Geist` (`400..600`) e `JetBrains Mono` (`400..600`) via Google Fonts com `display=swap` e fallback local seguro.
- **`--font-mono`:** fonte primária de UI em headings (`h1`–`h4`), labels, abas, botões, métricas tabulares (`font-variant-numeric: tabular-nums`), badges, tabelas e terminal.
  - Display `h1`: `clamp(1.625rem, 1.2rem + 2vw, 3rem)` (razão ≤ 2.5× para zoom 200% WCAG 1.4.4), `font-weight: 600`, `letter-spacing: -0.03em`, `line-height: 1.08`.
  - Section Eyebrow: `10px`, uppercase, `letter-spacing: 0.18em`, precedido por quadrado sólido `6px × 6px` (`--brand`).
- **`--font-sans`:** aplicada em `.prose-copy`, descrições longas de cenários e textos explicativos para leigos (`line-height: 1.6`).

### 4.3 Paleta Dual Theme Verificada (WCAG AA `>= 4.5:1`)

| Token Semântico | Dark Mode (`Overclock Obsidian`) | Light Mode (`Swiss Technical`) | Regra Estrita de Contraste (`>= 4.5:1`) |
|---|---|---|---|
| `--bg` | `#000000` | `#fafafa` | Canvas raiz |
| `--deep` | `#050505` | `#f4f4f5` | Fundo sólido de panes, nós ReactFlow, titlebars |
| `--pane` | `#08080a` (opaco em vídeo/canvas; `rgba(8,8,10,0.82)` estático) | `#ffffff` | Superfície de painéis operacionais |
| `--nav-bg` | `rgba(0, 0, 0, 0.86)` | `rgba(250, 250, 250, 0.90)` | Apenas top navbar glass (`backdrop-filter: blur(12px)`) |
| `--hair` | `#1f2937` | `#e4e4e7` | Divisórias `1px` e bordas estruturais |
| `--ink` | `#ffffff` | `#09090b` | Texto principal |
| `--muted-2` | `#9ca3af` | `#3f3f46` | Descrições e labels secundários |
| `--muted` | `#7b8494` | `#52525b` | Eyebrows/metadados (`#7b8494` sobre `#08080a` = `4.95:1`) |
| `--brand` | `#ef4444` | `#b91c1c` | No Dark: texto/bordas/marcadores (`5.35:1` em `#000`). No Light: texto/badges sobre `#f4f4f5` (`6.08:1`) |
| `--brand-2` | `#dc2626` | `#b91c1c` | Fundo de botões CTA primários com texto `#ffffff` (`4.83:1` em Dark / `6.47:1` em Light) + hover `#b91c1c` |
| `--amber` | `#fbbf24` | `#92400e` | Highlights/Modo Guiado (`#92400e` em tint 10% Light = `> 6.0:1`) |
| `--emerald` | `#22c55e` | `#166534` | `passed`/online/scores (`#166534` em tint 10% Light = `> 6.2:1`) |
| `--cyan` | `#22d3ee` | `#155e75` | Inspetor DOM/APIs/Engine (`#155e75` em tint 10% Light = `> 6.3:1`) |
| `--rose` | `#ec4899` | `#9d174d` | Papel Torre/Auditoria (`#9d174d` em tint 10% Light = `> 6.8:1`) |

---

## 5. As 6 Topologias Espaciais Distintas (DNA Único por Contexto)

| Topologia | Rotas Cobertas | Anatomia Visual & Diferencial |
|---|---|---|
| **T0 · Hero Auth Stage** | Portal `/login`, Admin `/` (login) | Tela dividida sem card flutuante clichê: `<StarfieldBackdrop />` (DPR ≤ 2, pausa offscreen e em `prefers-reduced-motion`), tipografia display com rotador `--amber` ("Você dispara um lote efêmero / uma rotina Essence / um seletor ao vivo"), pulse real de saúde e janela terminal `GOSTATE _` com traffic lights `#ff5f57 / #febc2e / #28c840`. |
| **T1 · Cockpit Shell & Telemetry Strip** | `Layout.tsx` + `/dashboard`, `/reports`, `/agents` | **Desktop Header em 2 faixas enxutas (`74px` total):** Faixa 1 (`34px`) com marca `GOSTATE _`, Workspace Tabs fecháveis (máx. 8, `Alt+1..8`) + Toggle Rail `Ctrl+B`; Faixa 2 (`40px`) com Seletor Global de Projeto (`?projectId=`), `SLOTS X/Y`, `Ctrl+K`, Tema Claro/Escuro, Link Admin `:4001` e chip Usuário/Sair — mantendo tudo acessível mesmo em **`0px` Zen Mode**. Mobile (`< 768px`): colapsa em faixa única `44px` + `<dialog>` drawer sem overflow. Em `/dashboard`: Fita `1px` de 4 KPIs + Split `46fr 54fr`. |
| **T2 · 3-Pane ADE Studio** | `/suites/:id/testcases/:id/editor`, `/scripts` | **`TestCaseEditorPage`:** Ao entrar na rota em `< 1536px`, o rail lateral contrai automaticamente para `52px`. Preserva as abas principais de acesso rápido (`Modo Guiado`, `Fluxo Visual`, `Passos & Código`, `Execuções`) + gaveta `Qualidade & IA` e `#qa-guided-authoring-panel`, reorganizados visualmente em **Workspace ADE de Panes Acoplados** (split `55fr 45fr` em `1366px` garantindo largura ≥ 480px por painel e 3 colunas em `>= 1536px`) com cabeçalhos numerados `[01]`, `[02]`, `[03]`. Canvas ReactFlow (`reactflow@^11.11.4`) usa superfícies opacas (`--deep`) e overrides escuros completos para `.react-flow__controls`, edges e `<Background color="var(--hair)" />`.<br>**`ScriptsPage` (`/scripts`):** Layout ADE adaptado em 2/3 painéis específicos de código (`[01] Biblioteca de Scripts` | `[02] Editor Playwright Mono` | `[03] Recorder Import & Diagnóstico`). |
| **T3 · CRT Cinema Broadcast & Multi-Watch** | `/executions`, `/executions/:execId`, `/executions/ephemeral/:projectId/:runId`, `/app/containers` | Em `/executions/:id` e `/executions/ephemeral/:projectId/:runId`: palco `58fr 42fr` opaco (`#050505`, **zero `backdrop-filter`** sobre mídia) com indicador `● REC .WEBM`, badge `gostate-eph-*`, seletor `role="tab"` `Stream Ao Vivo \| Vídeo Gravado (.webm) \| Screenshots` à esquerda; Terminal TUI + métricas API (`ms`) + Parecer Humano à direita (mantendo polling existente apenas em `/executions/ephemeral/:projectId/:runId`).<br>**Em `/executions` (Novo Recurso Wave 4):** Alternador **Lista Hairline ⇄ Multi-Watch 2×2** exibindo até 4 streams simultâneos lado a lado, com `exec:watch` e novo `exec:unwatch` real no `gateway.ts`. |
| **T4 · Hairline Mosaic & Swiss Ledger** | `/app/qa-hub`, `/app/evidence`, `/projects*`, `/app/test-cases`, `/app/test-collections`, `/app/test-plans`, `/app/cicd`, `/scheduler`, `/app/environments`, `/integrations`, `/app/team`, `/users`, `/account`, `/app/audit` | **Galerias (`qa-hub`, `evidence`, `projects`):** grade *border-to-border* `1px solid var(--hair)` com spotlight radial carmesim no hover e Lightbox via `<dialog>`. Em `/app/qa-hub`, mantém `section[aria-label="Lista de specs QA"] ul li button` sem quebrar automação.<br>**Tabelas de Gestão:** estilo **Swiss Ledger** (cabeçalho editorial limpo, filtros inline sem caixas duplas, linhas `1px` nítidas e ações alinhadas à direita). |
| **T5 · Torre de Controle Hardware (`:4001`)** | Todo o Admin (`Admin :4001`: `/dashboard`, `/agents`, `/containers`, `/users`, `/artifacts`, `/logs`, `/api-tokens`) | **Identidade visual própria sem sidebar fixa no desktop (`>= 1024px`, `lg:`):** **Hardware Topbar Horizontal (`GOSTATE // TORRE _`)** com links diretos e `Portal :5173` (abaixo de `1024px` usa menu `<dialog>` acessível garantindo `0` overflow em `768px` e `360px`). Dashboard Admin troca os micro-cards truncados (`GERENCIA...`) por **Medidores Matriciais em Fita (`▮▮▮▮▮▯▯▯`)**, Rack Kiri/Docker limpo, Switchboard de IA Configurável e criação/edição rápida em `/users` via `<dialog>` + presets de papel (`admin`, `tester`, `viewer`) sobre os endpoints atuais. |

---

## 6. Padrões Web Modernos, Responsividade & Performance

1. **Same-Document View Transitions Sincronizadas (`navigateWithTransition`):**
   - Usa `document.startViewTransition(() => flushSync(() => navigate(to)))` com feature-detection (`'startViewTransition' in document`).
   - Aplica `view-transition-name: gostate-stage` apenas no `<main>`, limpa após `transition.finished`, move foco (`tabindex="-1"`) para o heading principal **somente se nenhum `<dialog[open], [role="dialog"]>` estiver aberto** (evitando roubo de foco com `Ctrl+K`), e desativa animação em `prefers-reduced-motion: reduce`.
2. **Container Queries (`@container`) + Dynamic Viewport (`dvh`):**
   - Panes externos de T1/T2/T3 usam `container-type: inline-size;` (nunca direto no wrapper `flowContainer` medido pelo `ResizeObserver` do `reactflow`, que mantém `min-h-[25rem]`). Shells usam `h-dvh` / `min-h-dvh`.
3. **Diálogos Nativos & Top-Layer Safe (`TechnicalDialog` + Toasts):**
   - Modais (`CommandPalette`, `RerunWithBaseModal`, Lightbox, Criação Rápida) usam `<dialog>` com `showModal()`, atributo `closedby="any"` aplicado via ref tipada (compatível com `@types/react@18`) + fallback `getBoundingClientRect()` e sincronia `onCancel`/`onClose`.
   - `ToastProvider` passa a renderizar em `popover="manual"` + `showPopover()` (com fallback fixo `z-[70]`), garantindo que toasts sempre apareçam **acima** do `::backdrop` na Top Layer!
4. **Starfield `<StarfieldBackdrop />`:**
   - Limite de `Math.min(window.devicePixelRatio || 1, 2)`, pausa automática via `IntersectionObserver` e `visibilitychange`, e render estático em `prefers-reduced-motion: reduce`.

---

## 7. Decisões Técnicas Assumidas (`Builder Calls`) & Contratos

1. **Contrato WebSocket Multi-Watch (`backend/src/realtime/gateway.ts` + `frontend`):**
   - Adicionar `socket.on('exec:unwatch', (execId: string) => { if (typeof execId === 'string') socket.leave(\`exec:\${execId}\`); })` e `socket.on('exec:watch', ({ execId, includeScript } | string))` limitando cada cliente a no máximo **4 salas `exec:*` simultâneas** (FIFO para remover a mais antiga ao exceder 4) e evitando reenviar payloads pesados `exec:script` quando `includeScript === false`.
   - No Multi-Watch 2×2 (`/executions`): os 4 slots autopreenchem com as até 4 execuções `running`/`queued` mais recentes (ou fixadas manualmente pelo usuário, separadas do `compareSet`); execuções que terminam permanecem fixadas exibindo badge `PASSED`/`FAILED` + atalho `.webm`; listeners usam referência exata `socket.off('exec:live', handler)`, coalescimento via `requestAnimationFrame` e pausa (`exec:unwatch`) quando `document.hidden === true`.
2. **Workspace Tabs State (`gostate:ws-tabs:${userId}`):**
   - Persistido por usuário (`gostate:ws-tabs:${user.id}` e limpo no logout), máximo **8 abas fecháveis** além da aba fixa `/dashboard`, deduplicando por `pathname` (atualizando `?projectId=` no lugar ao trocar de projeto), atalho `Alt+1..8` e confirmação de saída caso `TestCaseEditorPage` esteja `dirty`.
3. **Contrato de Compatibilidade E2E & Documentação (`scripts/generate-full-docs-and-pdf.mjs`):**
   - Todos os seletores existentes críticos permanecem intactos nas novas telas (`#qa-guided-authoring-panel`, `Rotinas Essence QA`, `Inspetor de Seletores Reais`, `Qualidade & IA`, `[aria-label="Auditoria de Qualidade e IA"]`, `Fluxo Visual`, `Converter para Canvas Editável`, `.react-flow`, `Passos & Código`, `button[role="tab"]` com `"Vídeo Gravado (.webm)"` e `"Screenshots"`, `Alterar Base & Re-executar`, `Código & Base`, `Somente Efêmeras`, `section[aria-label="Lista de specs QA"] ul li button` contendo `"evidências"`, `section[aria-label="Detalhes do spec"]`, `aria-label` contendo `tema`, `#admin-login-email`, `#ai-validation`).
   - Ao final da implementação, `scripts/generate-full-docs-and-pdf.mjs` e `scripts/lib/manual-renderers.mjs` serão atualizados para refletir a **Wave 4 · Overclock ADE Cockpit** (tokens Obsidian + Signal Crimson no cabeçalho/capa do PDF) e reexecutados integralmente.

---

## 8. Plano de Validação Pós-Implementação

1. **Testes Unitários & Estática (`@[plugin:coderabbit]`):**
   - Teste em `backend/tests/` validando `exec:watch`/`exec:unwatch` e teto de 4 salas simultâneas; todos os testes backend + agent passando (`100%`), zero `purple|violet|indigo`, builds TypeScript/Vite limpos nos 4 pacotes.
2. **Auditoria Browser & Performance (`@[plugin:chrome-devtools-plugin]` + Playwright):**
   - Teste em `1920x1080`, `1366x768`, `1024x768`, `768x1024` e `360x800` (Dark + Light no Portal `:5173` e Admin `:4001`): `0` erros console/página, `0` overflows, LCP/INP saudáveis via DevTools, `Ctrl+B`, `Alt+1..8`, Multi-Watch 2×2 ao vivo, CRT `.webm`, ReactFlow e `<dialog>`.
3. **Documentação Oficial & Git:**
   - Regenerar as 40+ capturas PNG, 4 GIFs, 16 storyboards e PDF de 44+ páginas com o novo visual e publicar em `master`.
