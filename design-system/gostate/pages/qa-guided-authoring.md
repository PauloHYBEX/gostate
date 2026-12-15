# QA Guided Authoring — Page Overrides

> **PROJECT:** goState
> **Updated:** 2026-12-09
> **Scope:** Entrega 1 — Criação guiada QA no editor (`GuidedCaseForm.tsx` + integração em `TestCaseEditorPage.tsx`)

> ⚠️ **IMPORTANT:** Rules in this file **override** the Master file (`design-system/gostate/MASTER.md`) for the QA Guided Authoring flow. Tokens are scoped to this feature using existing CSS custom properties (`--surface-1`, `--surface-2`, `--border`, `--text`, `--text-muted`, `--primary`, `--success`, `--warning`, `--error`) so both Dark and Light themes remain consistent without impacting other routes.

---

## Page-Specific Rules

### Layout & Information Hierarchy

Follow the canonical authoring sequence from `09-handoff-antigravity.md` and `12-qa-automation-adaptativo.md`:
1. **Contexto & Separação de etapas:** Cabeçalho com estágios explícitos (`1. Prévia`, `2. Rascunho`, `3. Salvar/Executar`).
2. **Modelo de verificação:** Seleção clara entre modelos suportados (`web-text` e `api-contract`). Modelos não implementados não aparecem como ações.
3. **Objetivo, regra e pré-condições:** Agrupados em bloco semântico de design de teste.
4. **Alvo e expectativa:** URL/variáveis de ambiente + expectativa explícita (texto visível ou status HTTP + JSON), com aviso de segurança sobre segredos.
5. **Prévia e confirmação:** Painel dedicado (coluna direita em `lg:` 12-col split 7/5; empilhado em mobile/360px) exibindo resumo do design, passos nativos ordenados, origem (`qa-authoring/1`) e confirmação explícita quando houver conteúdo existente no rascunho.

### Color & Accessibility Overrides

- **No Purple/Violet:** Strictly forbidden. Use precision Blue (`--primary`) for authoring actions, Emerald (`--success`) for ready preview/execution readiness, Amber (`--warning`) for draft/replacement caution, Crimson (`--error`) for validation/API errors.
- **Dual-Mode Contrast:** Every surface, border, badge, and helper text maintains ≥ 4.5:1 contrast in both Dark (`:root`) and Light (`:root[data-theme="light"]`) modes.
- **No Color-Only Signals:** Every status, warning, and validation error pairs a Lucide SVG icon with explicit text.
- **Keyboard & Focus:** Visible `focus-visible:ring-2` rings on all interactive controls; hints placed above inputs; `aria-invalid="false"` initially and synced to `"true"` with dynamic `aria-describedby` only after interaction (`blur` or failed submit).
- **Motion:** Subtle `150-200ms` color/border transitions only; no layout-shifting hover scales; `motion-reduce:transition-none` respected.
- **Responsive:** Zero horizontal overflow from `360px` through `1920px`.
