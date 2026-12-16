# Wave 4 — Overclock ADE Cockpit Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or parallel `/swarm` execution to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remodel 100% of goState Portal (`:5173`) and Admin Console (`:4001`) into the 6 spatial topologies inspired by `overclock.sh`, add live `Multi-Watch 2x2` WebSocket room streaming/unwatching, and preserve full Wave 1–3 functionality, WCAG AA contrast, zero purple/violet, and full PDF documentation.

**Architecture:** Share unified Obsidian Dark (`#000000`) & Swiss Technical Light (`#fafafa`) CSS tokens (`overclock-tokens.css` duplicated across `frontend/src/styles/` and `admin/src/styles/` due to Docker build contexts), build modern primitives (`TechnicalDialog`, `StarfieldBackdrop`, `popover="manual"` Toast, synchronized `startViewTransition`, `workspaceTabs`), remodel Portal routes into T0–T4 and Admin into T5 (`GOSTATE // TORRE _`), and add bounded `exec:unwatch` / max-4-room enforcement in `backend/src/realtime/gateway.ts`.

**Tech Stack:** React 18, TypeScript, Vite, Tailwind CSS, TanStack Query, `reactflow@^11.11.4`, Recharts, Socket.IO, Node.js 22, Express, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-16-wave4-overclock-ade-cockpit-design.md`

## Global Constraints
- Zero purple, violet, or indigo classes/hex (`#8b5cf6`, `purple-*`, `violet-*`, `indigo-*` strictly forbidden; use Crimson `#ef4444`/`#dc2626`, Amber `#fbbf24`/`#92400e`, Emerald `#22c55e`/`#166534`, Cyan `#22d3ee`/`#155e75`, Rose `#ec4899`/`#9d174d`).
- Zero emojis used as UI icons (`lucide-react` or crisp geometric SVG markers only).
- WCAG AA contrast (`>= 4.5:1`) in both Dark (`#000000`) and Swiss Light (`#fafafa`) modes (`--muted: #7b8494` dark, `#dc2626`/`#b91c1c` for white-text CTAs, darkened badge text variants in Light).
- Zero idle polling (`refetchInterval` forbidden except preserved `EphemeralExecutionDetail.tsx`); single shared WebSocket connection.
- Preserved E2E selectors: `#qa-guided-authoring-panel`, `Rotinas Essence QA`, `Inspetor de Seletores Reais`, `Qualidade & IA`, `[aria-label="Auditoria de Qualidade e IA"]`, `Fluxo Visual`, `Converter para Canvas Editável`, `.react-flow`, `Passos & Código`, `button[role="tab"]` (`Vídeo Gravado (.webm)`, `Screenshots`), `Alterar Base & Re-executar`, `Código & Base`, `Somente Efêmeras`, `section[aria-label="Lista de specs QA"] ul li button:has-text("evidências")`, `section[aria-label="Detalhes do spec"]`, `aria-label` containing `tema`, `#admin-login-email`, `#ai-validation`.
- `essence-qa-automation/` remains 100% untouched.

## Review Focus
1. **Multi-Watch `exec:unwatch` room leaks:** Switching cards, leaving `/executions`, or backgrounding the tab must emit `exec:unwatch` and leave `exec:<id>` server-side; capped at 4 rooms FIFO per client.
2. **WCAG AA contrast in Dark & Light modes:** Primary buttons (`#dc2626` + `#ffffff`), muted labels (`#7b8494`), and Light Mode 10% tint badges (`#b91c1c`, `#92400e`, `#166534`, `#155e75`, `#9d174d`) must stay readable.
3. **Top-Layer `<dialog>` vs Toasts/Menus:** `ToastProvider` uses `popover="manual"` + `showPopover()` so notifications never vanish behind `showModal()`'s `::backdrop`.
4. **Responsive layout math (`1366x768`, `768px`, `360x800`):** T2 auto-collapses rail to `52px` below `1536px` and opens 2-column primary studio + docked drawer; T5 switches to horizontal topbar only at `lg:` (`>= 1024px`); T1 mobile header collapses tabs into compact chip (`0` overflow).
5. **Preserved Playwright/PDF selectors & `reactflow@^11.11.4`:** Nodes stay opaque `--deep` (no `backdrop-filter` inside ReactFlow or CRT video player) and all Wave 3 selectors continue functioning.

---

### Task 1: Bounded `exec:watch` & `exec:unwatch` WebSocket Rooms (`@backend-core`)

**Files:**
- Modify: `backend/src/realtime/gateway.ts:395-409`
- Test: `backend/tests/wave4-socket.test.cjs`

**Interfaces:**
- Produces Socket.IO client handlers:
  - `exec:watch` accepting `string | { execId: string; includeScript?: boolean }` (FIFO max 4 `exec:*` rooms per socket; emits `exec:script` only when `includeScript !== false`).
  - `exec:unwatch` accepting `string | { execId?: string }` (leaves `exec:${execId}` and clears FIFO entry).

- [ ] **Step 1:** Write `backend/tests/wave4-socket.test.cjs` verifying `exec:watch` with `includeScript: false`, `exec:unwatch` stops `exec:live` delivery, and joining a 5th execution evicts the 1st (`max 4`).
- [ ] **Step 2:** Implement `exec:watch` FIFO cap + `exec:unwatch` in `backend/src/realtime/gateway.ts`.
- [ ] **Step 3:** Run `npx.cmd tsc --noEmit` (in `backend/`), `npm.cmd run build --prefix backend`, and Node 22 tests `node --test backend/tests/*.test.cjs`.

---

### Task 2: Unified Overclock Design Tokens, Primitives & Portal Shell (`@frontend-shell`)

**Files:**
- Modify: `design-system/gostate/MASTER.md`
- Create: `frontend/src/styles/overclock-tokens.css`
- Modify: `frontend/index.html`, `frontend/tailwind.config.js`, `frontend/src/index.css`
- Create: `frontend/src/components/StarfieldBackdrop.tsx`, `frontend/src/components/TechnicalDialog.tsx`, `frontend/src/lib/viewTransition.ts`, `frontend/src/lib/workspaceTabs.ts`
- Modify: `frontend/src/components/Toast.tsx`, `frontend/src/components/GoStateIcon.tsx`, `frontend/src/components/CommandPalette.tsx`, `frontend/src/components/Layout.tsx`, `frontend/src/components/ProjectWorkspace.tsx`
- Modify shell & ledger pages: `LoginPage.tsx`, `DashboardPage.tsx`, `ProjectsPage.tsx`, `ProjectDetailPage.tsx`, `CollectionsPage.tsx`, `TestPlansPage.tsx`, `EnvironmentsPage.tsx`, `IntegrationsPage.tsx`, `SchedulerPage.tsx`, `ReportsPage.tsx`, `AgentsPage.tsx`, `ProjectMembersPage.tsx`, `UsersPage.tsx`, `ProfilePage.tsx`, `AuditPage.tsx`

**Interfaces:**
- Produces exact copy target `frontend/src/styles/overclock-tokens.css` (mirrored identically to `admin/src/styles/overclock-tokens.css` by Task 4).
- Produces `<TechnicalDialog open onClose title ariaLabel>`, `<StarfieldBackdrop />`, `navigateWithTransition(navigate, to)`, `useWorkspaceTabs(userId)`, `.oc-eyebrow`, `.oc-pane`, `.oc-pane-head`, `.oc-role-badge`, `.oc-ribbon`, `.oc-ledger`, `.oc-mosaic`.

- [ ] **Step 1:** Write `frontend/src/styles/overclock-tokens.css`, update fonts in `frontend/index.html`, `frontend/tailwind.config.js`, `frontend/src/index.css` (with compatibility aliases, `.cv-auto`, `overflow-x: clip`, `.react-flow` opaque dark overrides), and `design-system/gostate/MASTER.md`.
- [ ] **Step 2:** Implement `StarfieldBackdrop.tsx`, `TechnicalDialog.tsx`, `popover="manual"` Toast, `viewTransition.ts`, and `workspaceTabs.ts`.
- [ ] **Step 3:** Remodel T0 (`LoginPage.tsx`), T1 (`Layout.tsx`, `DashboardPage.tsx`, `ReportsPage.tsx`, `AgentsPage.tsx`), and T4 shell/ledger pages (`ProjectsPage`, `ProjectDetailPage`, `ProjectWorkspace`, `Collections`, `TestPlans`, `Environments`, `Integrations`, `Scheduler`, `ProjectMembers`, `Users`, `Profile`, `Audit`).
- [ ] **Step 4:** After Task 3 completes, verify zero `purple|violet|indigo`, `npx.cmd tsc --noEmit`, and `npm.cmd run build --prefix frontend`.

---

### Task 3: ADE Studio, CRT Broadcast, Multi-Watch 2x2 & QA Mosaic (`@frontend-qa-exec`)

**Files:**
- Modify: `frontend/src/pages/TestCaseEditorPage.tsx`, `frontend/src/pages/ScriptsPage.tsx`, `frontend/src/pages/TestCaseCatalogPage.tsx`, `frontend/src/pages/EssenceCatalogPage.tsx`, `frontend/src/pages/ExecutionsPage.tsx`, `frontend/src/pages/ExecutionDetailPage.tsx`
- Modify features: `frontend/src/features/editor/*`, `frontend/src/features/qa-authoring/*`, `frontend/src/features/executions/*`, `frontend/src/features/ephemeral-environments/*`, `frontend/src/features/qa-hub/*`, `frontend/src/features/evidence/*`, `frontend/src/features/cicd/*`, `frontend/src/features/shared/*`

**Interfaces:**
- Consumes `TechnicalDialog`, `navigateWithTransition`, `.oc-*` utility classes, `exec:watch` / `exec:unwatch` contracts.
- Preserves all E2E selectors listed in Global Constraints.

- [ ] **Step 1:** Remodel T2 (`TestCaseEditorPage.tsx`, `GuidedModePanel`, `EssenceRoutinesDrawer`, `SelectorInspectorPanel`, `CaseValidationPanel`, `VisualFlowCanvas`, `FlowNodes` opaque `--deep`, `StepsCodePanel`, `RunsHistoryTab`, `ScriptsPage.tsx` IDE). Wire `window.__gostateEditorDirty`.
- [ ] **Step 2:** Remodel T3 (`ExecutionDetailPage.tsx`, `EphemeralExecutionDetail.tsx`, `RerunWithBaseModal.tsx`, `EphemeralContainersPage.tsx`) with opaque `#050505` CRT stage (`role="tab"` switcher) + add **Multi-Watch 2x2** (`exec:watch` `{ includeScript: false }`, `exec:unwatch` on leave/visibilitychange, exact `socket.off('exec:live', handler)`, `rAF` coalescing) to `ExecutionsPage.tsx`.
- [ ] **Step 3:** Remodel T4 Mosaic/Ledger (`QaHubPage.tsx`, `EvidenceCenterPage.tsx`, `CicdPipelinesPage.tsx`, `TestCaseCatalogPage.tsx`, `EssenceCatalogPage.tsx`, `Lightbox.tsx`).
- [ ] **Step 4:** Run static purple scan and signal `@frontend-shell` for final Portal build.

---

### Task 4: Admin Hardware Tower `GOSTATE // TORRE _` (`@admin-console`)

**Files:**
- Create: `admin/src/styles/overclock-tokens.css` (exact SHA-256 parity with `frontend/src/styles/overclock-tokens.css`), `admin/src/components/StarfieldBackdrop.tsx`, `admin/src/components/TechnicalDialog.tsx`
- Modify: `admin/index.html`, `admin/tailwind.config.js`, `admin/src/index.css`, `admin/src/App.tsx`, `admin/src/components/GoStateLogo.tsx`, `admin/src/components/Toast.tsx`
- Modify pages: `admin/src/pages/LoginPage.tsx`, `DashboardPage.tsx`, `AgentsPage.tsx`, `ContainersPage.tsx`, `UsersPage.tsx`, `ArtifactsPage.tsx`, `LogsPage.tsx`, `ApiTokensPage.tsx`

- [ ] **Step 1:** Mirror `overclock-tokens.css` from `frontend/src/styles/overclock-tokens.css`, update `admin/index.html`, `admin/tailwind.config.js` (`darkMode: 'class'`), `admin/src/index.css`, `Toast.tsx`, `TechnicalDialog.tsx`, `StarfieldBackdrop.tsx`, `GoStateLogo.tsx`.
- [ ] **Step 2:** Remodel `App.tsx` (Horizontal Hardware Topbar at `lg:` >= 1024px, `<dialog>` drawer < 1024px, zero sidebar on desktop, theme button `aria-label` containing `"tema"`).
- [ ] **Step 3:** Remodel `LoginPage.tsx` (fix placeholder `admin@gostate.dev`), `DashboardPage.tsx` (Telemetry Ribbons + `VOL ▮▮▮▮▯▯` matrix meters replacing truncated micro-cards), `AgentsPage.tsx`, `ContainersPage.tsx`, `UsersPage.tsx` (quick-create `<dialog>` with role presets), `ArtifactsPage.tsx` (`#ai-validation` switchboard), `LogsPage.tsx`, `ApiTokensPage.tsx`.
- [ ] **Step 4:** Verify `npx.cmd tsc --noEmit` + `npm.cmd run build --prefix admin`.

---

### Task 5: Rebuild Kiri Stack, Chrome DevTools/Playwright E2E Audit, Code Review, Updated Docs/GIFs/PDF & Git Push (`@verifier-e2e`)

- [ ] **Step 1:** Verify `overclock-tokens.css` SHA-256 parity, zero `purple|violet|indigo`, run all 4 builds and `26+` unit/integration tests (`backend` under Node 22 + `agent`).
- [ ] **Step 2:** Recreate Kiri Compose stack (`kiri compose up -d --build --force-recreate`), verify `:4000/api/health`, `:5173`, `:4001` (`HTTP 200`), run `POST /api/qa-hub/sync`.
- [ ] **Step 3:** Execute Playwright + Chrome DevTools audit across `1920x1080`, `1366x768`, `1024x768`, `768x1024`, `360x800` (Dark `#000000` + Light `#fafafa` Portal & Admin): `0` console/page errors, `0` horizontal overflows, verify `Ctrl+B`, `Alt+1..2`, Multi-Watch `2x2` + `exec:unwatch`, ReactFlow opaque dark controls, CRT `.webm` (`videoWidth > 0`), Torre Admin horizontal nav + readable telemetry.
- [ ] **Step 4:** Run CodeRabbit CLI review (`coderabbit review --agent` if available/authenticated; report exact CLI status otherwise) + full static security/quality audit of diff.
- [ ] **Step 5:** Update `scripts/generate-full-docs-and-pdf.mjs`, `scripts/lib/manual-chapters.mjs`, `scripts/lib/manual-renderers.mjs` with **Wave 4 · Overclock ADE Cockpit** visual identity, run `node scripts/generate-full-docs-and-pdf.mjs`, update `README.md`, clean any temp files, commit & push `master`.
