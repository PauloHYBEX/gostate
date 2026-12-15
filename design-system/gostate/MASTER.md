# goState — Design System Master (`MASTER.md`)

> **Fonte de verdade visual e ergonômica do goState.**
> Todas as telas do Portal Principal (`:5173`), módulos em `frontend/src/features/*` e Console Administrativo (`:4001`) devem consumir este documento. Desvios específicos de fluxo ficam em `design-system/gostate/pages/[pagina].md`.

---

## 1. Identidade Visual e Estética Cognitiva

O goState adota uma estética técnica inspirada em ferramentas de engenharia de alta precisão (**Linear / Checkly / Playwright Trace Viewer**): superfícies neutras frias, bordas finas (`1px`), hierarquia tipográfica clara, métricas tabulares e ausência total de ruído decorativo.

- **Cor Primária (Azul Cobalto)**: `#3859DC` / `#2448BF` para ações primárias; `#A1B6FF` (escuro) e `#2448BF` (claro) para links, ícones ativos e foco.
- **PROIBIÇÃO ESTRITA DE ROXO/VIOLETA/ÍNDIGO**: É terminantemente proibido usar `purple-*`, `violet-*`, `indigo-*` ou equivalentes hexadecimais (`#8b5cf6`, `#6366f1`, etc.) em qualquer componente, gráfico, badge ou ilustração.
- **Zero Emojis na Interface**: Toda sinalização visual usa ícones `lucide-react` ou SVGs geométricos próprios (ex.: `GoStateIcon`), sempre acompanhados de rótulo textual ou `aria-label`.
- **Acessibilidade Dual-Mode (Escuro e Claro)**: Contraste mínimo **WCAG AA (≥ 4.5:1)** em ambos os temas, alternáveis pelo usuário e persistidos em `localStorage` (`gostate:theme`).

---

## 2. Tokens Semânticos (Escuro e Claro)

Definidos em `frontend/src/index.css` e `admin/src/index.css`:

| Variável | Escuro (`:root`) | Claro (`[data-theme="light"]`) | Uso |
|---|---|---|---|
| `--bg` | `#101624` | `#F2F5FB` | Fundo geral da aplicação |
| `--surface-1` | `#171F31` | `#FFFFFF` | Sidebar, header e cards principais |
| `--surface-2` | `#202A40` | `#F0F4FC` | Campos, áreas aninhadas e cabeçalhos de tabela |
| `--surface-3` | `#2B374F` | `#E5ECFA` | Hover, badges neutros e superfícies interativas |
| `--border` | `#33415D` | `#D2DCEF` | Divisórias, bordas de cards e inputs |
| `--text` | `#EFF3FF` | `#182644` | Texto principal |
| `--text-muted` | `#A9B7D2` | `#4C5D7C` | Texto secundário, subtítulos e metadados |
| `--primary` | `#A1B6FF` | `#2448BF` | Links, ícones ativos e contorno de foco |
| `--primary-dim` | `rgba(161, 182, 255, 0.14)` | `rgba(36, 72, 191, 0.10)` | Fundo suave de destaque em Cobalto |
| `--action` | `#3859DC` | `#2448BF` | Botões primários com texto `#FFFFFF` |
| `--primary-hover` | `#304EC9` | `#1D3AA3` | Hover de botão primário |
| `--success` | `#74DCB0` | `#146644` | Aprovação, online, 2xx |
| `--warning` | `#F3C875` | `#875008` | Fila, ressalvas, drenagem e avisos |
| `--error` | `#FF9BAF` | `#A72543` | Falha, erro de rede, offline e ações destrutivas |

### Tokens de Estado e Semântica Operacional
- Badges e indicadores devem usar `color-mix(in srgb, var(--success|--warning|--error|--primary) 13%, var(--surface-1))` para manter legibilidade em ambos os temas.
- Métricas, contadores, tempos (`ms`), percentuais e datas usam obrigatoriamente `tabular-nums`.

---

## 3. Tipografia

- **Interface e Títulos**: `'Plus Jakarta Sans', system-ui, -apple-system, sans-serif` (carregada via Google Fonts em `index.html`).
- **Dados Técnicos (URLs, tokens, endpoints, JSON, status HTTP, timestamps, IDs)**: `'JetBrains Mono', ui-monospace, monospace`.

| Papel | Classe Padrão | Uso |
|---|---|---|
| Eyebrow / Categoria | `text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]` | Rótulo de grupo/seção |
| Título de Página (`h1`) | `text-xl sm:text-2xl font-bold tracking-tight text-[var(--text)]` | Cabeçalho da tela |
| Subtítulo | `text-sm text-[var(--text-muted)] leading-relaxed` | Propósito objetivo da página |
| Título de Seção (`h2`/`h3`) | `text-sm sm:text-base font-semibold text-[var(--text)]` | Cards e painéis |
| Métrica KPI | `text-2xl sm:text-3xl font-bold tracking-tight tabular-nums` | Números de destaque |
| Código / Latência | `font-mono text-xs tabular-nums` | Endpoints, seletores e `ms` |

---

## 4. Arquitetura de Layout e Navegação

### 4.1 Containers de Página
- **Padrão (`.page-shell`)**: `max-w-6xl mx-auto w-full px-4 sm:px-8 py-6 sm:py-8 space-y-6 min-w-0` — formulários, detalhes de projeto, perfil/tokens, configurações.
- **Amplo (`.page-shell-wide`)**: `max-w-7xl mx-auto w-full px-4 sm:px-8 py-6 sm:py-8 space-y-6 min-w-0` — dashboards, tabelas densas, QA Hub, evidências, pipelines.
- **Full-bleed (Editor / Trace Viewer)**: `w-full min-w-0` com barras alinhadas.

### 4.2 Sidebar Agrupada (Sem Submenus Ocultos)
Toda navegação principal fica visível em grupos semânticos claros, sem esconder módulos autorizados em menus colapsados ou dropdowns ocultos:
1. **Comando**: `Dashboard` (`/dashboard`), `Projetos` (`/projects`)
2. **Catálogo & QA**: `QA Hub` (`/app/qa-hub`), `Casos de Teste` (`/app/test-cases`), `Coleções` (`/app/test-collections`), `Planos de Teste` (`/app/test-plans`), `Scripts` (`/scripts`)
3. **Execução & Tempo Real**: `Execuções` (`/executions`), `Centro de Evidências` (`/app/evidence`), `Agendamentos` (`/scheduler`), `Agentes` (`/agents`)
4. **Análise & DevOps**: `Relatórios` (`/reports`), `CI/CD & Pipelines` (`/app/cicd`), `Ambientes` (`/app/environments`), `Integrações` (`/integrations`)
5. **Governança**: `Equipe do Projeto` (`/app/team`), `Meu Perfil & Tokens` (`/account`), `Usuários` (`/users`, admin), `Auditoria` (`/app/audit`, admin)

- No desktop, o usuário pode recolher a sidebar para o modo compacto (`w-16`) preservando tooltips (`title` + `aria-label`).
- Em mobile (`< 768px`), a sidebar abre em drawer acessível com foco gerenciado e fechamento via `Escape`.

### 4.3 Top Context Bar
Presente acima da área principal em todas as rotas autenticadas:
- **Seletor Global de Projeto**: sincronizado com `?projectId=` na URL quando em rotas com escopo de projeto ou para contexto rápido.
- **Indicador de Capacidade da Frota (`X/Y slots`)**: mostra slots ativos vs capacidade total dos agentes online em tempo real via Socket.IO.
- **Pílula Pulsante de Testes Ao Vivo**: visível com destaque quando há execuções `running`/`queued`, ligando direto a `/executions`.
- **Gatilho Command Palette (`Ctrl+K` / `Cmd+K`)**: busca instantânea de projetos, rotas, QA Hub, execuções, CI/CD, alternância de tema e atalho para o Portal Admin.
- **Alternador de Tema** (`Escuro` / `Claro`) e link direto ao **Portal Admin (`:4001`)** visível para administradores.

---

## 5. Padrões Cognitivos de Tela

- **Dashboard Operacional**: banner de execuções ao vivo quando houver rodadas ativas, KPIs com `tabular-nums` (taxa de aprovação, latência média de API, execuções ativas, saúde da frota), gráfico interativo Recharts de tendência diária, resumo do **QA Hub** com acesso direto a `/app/qa-hub`, widget de flakiness e barra **Início Rápido (3 passos)** para usuários não técnicos.
- **ProjectDetailPage**: resumo limpo do projeto + links contextuais diretos em grade visível (sem menus `<details>` ocultos).
- **CommandPalette (`Ctrl+K`)**: modal acessível com navegação por teclado (`ArrowUp`, `ArrowDown`, `Enter`, `Escape`).

---

## 6. Padrões de Referência por Domínio (Wave 3)

Para manter unidade visual entre autoria, execução e telemetria sem poluição visual:

- **Fluxo Visual Espacial (referência Orange Data Mining)**:
  - Paleta lateral compacta agrupada por categoria (Navegação, Interação, Asserção, API & Rede, Evidência).
  - Cartões de nó com título curto, alvo resumido e **badge de validação/alerta diretamente no nó** (`ok`, `aviso`, `erro`), sem badges redundantes.
  - Inspetor de propriedades acoplado à direita reagindo à seleção do nó em tempo real.
- **Telemetria Operacional & Triagem (referência Checkly / Cypress Cloud)**:
  - Progresso de lotes em barra fina + contadores tabulares (`passed / failed / queued`).
  - Fila de triagem e parecer de homologação humana com status explícito e nota opcional.
  - Zero polling ocioso em listas e detalhes; atualizações via WebSocket compartilhado com throttling e pausa em abas ocultas.
- **Mídia, Vídeo & Seletores Resilientes (referência BrowserStack / Katalon)**:
  - Seletor explícito de mídia na execução: **Stream Ao Vivo** | **Vídeo Gravado (.webm)** | **Screenshots**.
  - Execuções efêmeras identificadas pelo badge do container (`gostate-eph-*`) e contador de quadros/FPS durante o stream ao vivo.
  - Inspetor de seletores ranqueando candidatos (`data-testid` > `role` > `label` > `placeholder` > `#id` > `css`) com pontuação de estabilidade (`0–100`) e injeção em 1 clique.

---

## 7. Checklist Obrigatório de Qualidade

- [ ] Contraste ≥ 4.5:1 nos modos **Escuro** e **Claro**.
- [ ] Zero roxo/violeta/índigo (`purple-*`, `violet-*`, `indigo-*`, `#8b5cf6`, etc.).
- [ ] Zero emojis como ícones de UI (apenas `lucide-react` e `GoStateIcon`).
- [ ] `tabular-nums` aplicado a métricas, latências (`ms`), contadores e horários.
- [ ] `cursor-pointer` e anel `focus-visible:ring-2` em todos os controles interativos.
- [ ] `motion-reduce:transition-none` respeitado.
- [ ] Zero overflow horizontal em **360px** (mobile) e **1366px** (desktop).
- [ ] Listas e grades extensas usam `.cv-auto` (`content-visibility: auto`) e imagens sob demanda usam `IntersectionObserver`.
