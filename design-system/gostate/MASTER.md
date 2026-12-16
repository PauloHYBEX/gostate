# goState — Design System Master (`MASTER.md`)

> **Fonte de verdade visual e ergonômica do goState (Wave 4 — Overclock ADE Cockpit).**
> Portal Principal (`frontend/`, `:5173`) e Torre Administrativa (`admin/`, `:4001`) compartilham exatamente os mesmos tokens (`overclock-tokens.css`).

---

## 1. Identidade Visual ("Overclock ADE Cockpit")

O goState adota arquitetura visual de **baixa fricção cognitiva e alta densidade técnica**:
- **Canvas Obsidian (`#000000` / `#050505`)** no tema escuro e **Swiss Technical Light (`#fafafa` / `#ffffff`)** no tema claro.
- **Divisórias cirúrgicas `1px solid var(--hair)`** no lugar de sombras pesadas ou caixas repetitivas.
- **Tipografia dual**: `Geist Mono` (`JetBrains Mono` fallback) para headings, rótulos, abas, botões, métricas tabulares e tabelas; `Geist` (`--font-sans`) com `.prose-copy` para descrições e fluxos guiados.
- **Signal Crimson (`#ef4444` / `#dc2626` / `#b91c1c`)** para ação primária, marca e estado de falha; **Amber** (`#fbbf24` / `#92400e`), **Emerald** (`#22c55e` / `#166534`), **Cyan** (`#22d3ee` / `#155e75`) e **Rose** (`#ec4899` / `#9d174d`) para papéis semânticos.
- **PROIBIÇÃO ESTRITA**: zero `purple-*`, `violet-*`, `indigo-*` ou `#8b5cf6`; zero emojis como ícones de UI (`lucide-react` ou marcadores quadrados `6x6px` apenas).

---

## 2. Tokens Semânticos (`overclock-tokens.css`)

| Token | Escuro (`Overclock Obsidian`) | Claro (`Swiss Technical`) | Contraste WCAG AA (`>= 4.5:1`) |
|---|---|---|---|
| `--bg` | `#000000` | `#fafafa` | Canvas raiz |
| `--deep` | `#050505` | `#f4f4f5` | Panes, nós ReactFlow, titlebars |
| `--pane-solid` | `#08080a` | `#ffffff` | Superfície principal |
| `--hair` | `#1f2937` | `#e4e4e7` | Bordas e divisórias `1px` |
| `--ink` | `#ffffff` | `#09090b` | Texto principal |
| `--muted-2` | `#9ca3af` | `#3f3f46` | Texto secundário |
| `--muted` | `#7b8494` | `#52525b` | Eyebrows e metadados (`4.95:1` dark) |
| `--brand` | `#ef4444` | `#b91c1c` | Marcadores, foco, falha (`5.35:1` dark) |
| `--brand-2` | `#dc2626` | `#b91c1c` | Botão CTA com texto `#ffffff` (`4.83:1` dark / `6.47:1` light) |
| `--amber` | `#fbbf24` | `#92400e` | Fila / Modo Guiado |
| `--emerald` | `#22c55e` | `#166534` | Aprovado / Online / Scores |
| `--cyan` | `#22d3ee` | `#155e75` | Inspetor DOM / APIs / Engine |
| `--rose` | `#ec4899` | `#9d174d` | Torre Admin / Auditoria |

---

## 3. As 6 Topologias Espaciais

1. **T0 · Hero Auth Stage**: `/login` (Portal e Admin) — `<StarfieldBackdrop />`, rotador `--amber`, janela terminal `GOSTATE _`.
2. **T1 · Cockpit Shell & Telemetry Strip**: Header OS de 2 faixas (`34px` Workspace Tabs `Alt+1..8` + `40px` Seletor `?projectId=`, Pulse, `SLOTS X/Y`, `Ctrl+K`, Tema, Admin, Usuário/Sair) + rail retrátil de 3 níveis (`188px` / `52px` / `0px` Zen `Ctrl+B`) + Fita de Telemetria `1px` em `/dashboard`, `/reports`, `/agents`.
3. **T2 · 3-Pane ADE Studio**: `/suites/:id/testcases/:id/editor` e `/scripts` — rail auto-recolhe para `52px` abaixo de `1536px`, painéis numerados `[01]`/`[02]`/`[03]` com `oc-role-badge`, nós ReactFlow opacos `--deep` (zero `backdrop-filter`).
4. **T3 · CRT Cinema Broadcast & Multi-Watch**: `/executions`, `/executions/:execId`, `/app/containers` — palco CRT `#050505` opaco `58fr 42fr`, alternador `Lista Hairline ⇄ Multi-Watch 2×2` com `exec:watch` (`max 4`) + `exec:unwatch`.
5. **T4 · Hairline Mosaic & Swiss Ledger**: `/app/qa-hub`, `/app/evidence`, `/projects*`, `/app/test-cases`, `/app/test-collections`, `/app/test-plans`, `/app/cicd`, `/scheduler`, `/app/environments`, `/integrations`, `/app/team`, `/users`, `/account`, `/app/audit` — grade `1px` border-to-border com spotlight carmesim e tabelas Swiss Ledger.
6. **T5 · Torre de Controle Hardware (`:4001`)**: Barra horizontal superior em `lg:` (`>= 1024px`) sem sidebar fixa; medidores matriciais em fita (`▮▮▮▯▯`), Rack Kiri/Docker, Switchboard de IA e criação rápida em `<dialog>`.

---

## 4. Primitivas Web Modernas

- **`<TechnicalDialog>`**: `<dialog>` nativo + `showModal()`, `closedby="any"` via ref + fallback `getBoundingClientRect()`, `onCancel`/`onClose` sincronizados.
- **`ToastProvider`**: `popover="manual"` + `showPopover()` com fallback `z-[70]` para aparecer sempre acima da Top Layer (`::backdrop`).
- **`navigateWithTransition`**: `document.startViewTransition(() => flushSync(() => navigate(to)))` no `<main>` (`view-transition-name: gostate-stage`), respeitando `<dialog[open]>` e `prefers-reduced-motion`.
- **`useWorkspaceTabs(userId)`**: persistido em `gostate:ws-tabs:${userId}`, `/dashboard` fixo + até 8 abas fecháveis (`Alt+1..8`), deduplicação por `pathname`, guarda de `window.__gostateEditorDirty`.
