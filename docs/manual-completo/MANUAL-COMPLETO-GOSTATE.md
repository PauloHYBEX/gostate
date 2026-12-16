# Manual Completo de Arquitetura, Operação e Usabilidade — goState Platform (Wave 4 · Overclock ADE)

**Versão Documentada:** Wave 4 · Overclock ADE Cockpit (Topologias T0–T5, Obsidian #000000 & Swiss Light #fafafa, Workspace Tabs Alt+1..8, Rail Zen Ctrl+B, Multi-Watch 2×2, Torre Admin :4001, Containers Efêmeros c/ Vídeo .webm e Hub Essence)  
**Data de Validação E2E:** 2026-12-16  
**Ambiente Validado:** Kiri Compose (`:5173` Portal · `:4001` Admin · `:4000` API + Socket.IO)  

---

## Mapa de Leitura por Perfil (Personas)

| Perfil | Objetivo Principal | Rotinas Cobertas | Capítulos Recomendados |
|---|---|---|---|
| **Usuário Leigo / Negócios** | Criar e acompanhar validações sem escrever uma linha de código. | Login, Busca Ctrl+K, Modo Guiado em Português, Rotinas Essence 1-Clique, Parecer de Homologação Humana e Vídeo .webm. | Caps. 2, 3, 5, 6, 9, 10 e 12 |
| **Analista de QA Funcional** | Organizar catálogos, re-executar cenários com variações e consolidar evidências. | Coleções, Planos, Inspetor de Seletores Reais, Qualidade & IA, Base Editável (Fiel vs. Regressão) e Relatórios. | Caps. 4, 6, 7, 9, 11, 12 e 13 |
| **Engenheiro SDET / Automação** | Desenhar fluxos visuais avançados, depurar scripts Playwright e analisar APIs. | Fluxo Visual Orange-style, Passos & Código, Scripts, Comparação de Execuções e Métricas de API (ms). | Caps. 7, 8, 9, 11 e 18 |
| **Engenheiro DevOps / CI/CD** | Integrar portões de qualidade em pipelines e escalar execução isolada. | Tokens CI/CD escopados, GitHub/GitLab/Jenkins, JUnit XML, Badges SVG e Containers Efêmeros Kiri/Docker. | Caps. 1, 10, 13, 14 e 18 |
| **Administrador da Plataforma** | Governar acessos, frota de agentes, imagens customizadas, rate limits e IA. | Console Admin (:4001), Balanceamento de Carga, Builder Kiri, Provedor de IA Configurável e Auditoria. | Caps. 15, 16, 17 e 18 |

---

## Sumário dos 18 Capítulos

- **Capítulo 01 — [Visão Geral, Arquitetura Modular e Perfis de Uso](#cap-01)** (`Stack Kiri Compose (:5173 · :4001 · :4000 · Agent)`)
- **Capítulo 02 — [Acesso Seguro (T0), Workspace Tabs (Alt+1..8), Rail Zen (Ctrl+B) e Busca (Ctrl+K)](#cap-02)** (`/login · Barra 2-Strips OS · Workspace Tabs · Paleta Ctrl+K`)
- **Capítulo 03 — [Dashboard Dinâmico e Gestão de Projetos](#cap-03)** (`/dashboard · /projects · /projects/:projectId`)
- **Capítulo 04 — [Catálogo de Casos, Coleções (Suítes) e Planos de Teste](#cap-04)** (`/app/test-cases · /app/test-collections · /app/test-plans`)
- **Capítulo 05 — [Modo Guiado: Criando Testes Automatizados em Português Natural](#cap-05)** (`/suites/:suiteId/testcases/:tcId/editor (Aba Modo Guiado)`)
- **Capítulo 06 — [Rotinas Essence QA em 1 Clique: Criação Baseada em Fluxos Mapeados](#cap-06)** (`/app/test-cases · /editor (Sub-aba Rotinas Essence QA)`)
- **Capítulo 07 — [Inspetor de Seletores Reais ao Vivo e Validador com IA Configurável](#cap-07)** (`/editor (Inspetor de Seletores + Gaveta Qualidade & IA)`)
- **Capítulo 08 — [Estúdio ADE (T2): Fluxo Visual Opaco (Orange-style), Passos & Código e IDE /scripts](#cap-08)** (`/editor (Fluxo Visual · Passos & Código) · /scripts`)
- **Capítulo 09 — [Execuções ao Vivo, Multi-Watch 2×2, Lotes Paralelos e Homologação Humana](#cap-09)** (`/executions (Lista Hairline ⇄ Multi-Watch 2×2) · /executions/:execId`)
- **Capítulo 10 — [Ambientes Efêmeros Autodestrutivos (Kiri/Docker), Stream Ao Vivo e Vídeo .webm](#cap-10)** (`/executions/:execId · /app/containers`)
- **Capítulo 11 — [Re-execução Fiel e Alteração de Base da Automação em Tempo Real](#cap-11)** (`/executions/:execId (Modal Alterar Base & Re-executar · Aba Código & Base)`)
- **Capítulo 12 — [Hub QA Essence (qa-playwright) e Central Unificada de Evidências](#cap-12)** (`/app/qa-hub · /app/evidence`)
- **Capítulo 13 — [Agendamentos, Ambientes, Integrações Webhook e Relatórios Executivos](#cap-13)** (`/scheduler · /app/environments · /integrations · /reports · /agents`)
- **Capítulo 14 — [Pipelines de Integração CI/CD, JUnit XML e Badges Dinâmicos SVG](#cap-14)** (`/app/cicd`)
- **Capítulo 15 — [Equipe do Projeto, Perfil, Tokens Pessoais e Trilha de Auditoria](#cap-15)** (`/app/team · /account · /app/audit`)
- **Capítulo 16 — [Torre Admin (GOSTATE // TORRE _): Topbar Horizontal, Matrix Meters e IA Configurável](#cap-16)** (`http://localhost:4001 (/dashboard · /agents · /users · /containers · /artifacts · /logs · /api-tokens)`)
- **Capítulo 17 — [Responsividade (5 Viewports: 1920px a 360px), WCAG AA e Hardening](#cap-17)** (`Portal (:5173) & Torre Admin (:4001) em 5 Viewports · Dark & Light`)
- **Capítulo 18 — [Benchmarks de Stress/Carga, Validação Wave 4, Endpoints e Troubleshooting](#cap-18)** (`scripts/stress-load-suite.mjs · /api/* · Socket.IO exec:watch/unwatch`)

---

## Indicadores Reais Verificados na Entrega

- **Acervo Essence QA Sincronizado:** `68 specs` ativas, `70 rodadas`, `504 evidências`, `7 sprints`, `21 docs`, `13 componentes`
- **Carga & Stress (0% 5xx):** Autoria/IA `36/36` (58.75 req/s) · Leitura `120/120` (234.6 req/s) · Lote Playwright `8/8` · Efêmeros c/ Vídeo `2/2` (`0` órfãos)
- **Qualidade UI & Suítes:** `27/27` testes automatizados (`20` backend + `7` agent), `0` erros de console, `0` overflows horizontais em `1920x1080`, `1366x768`, `1024x768`, `768x1024` e `360x800`

---

<a id="cap-01"></a>
## Capítulo 01 — Visão Geral, Arquitetura Modular e Perfis de Uso

> **Rota / Serviço:** `Stack Kiri Compose (:5173 · :4001 · :4000 · Agent)` · **Público:** Todos os perfis (Arquitetura, QA, DevOps e Gestão)  
> **Objetivo:** Compreender como os quatro serviços orquestrados cooperam em tempo real para eliminar gargalos de automação, falhas intermitentes e polling desnecessário.

O goState foi projetado como uma plataforma única de engenharia de qualidade que atende simultaneamente quem nunca programou um teste automatizado e equipes avançadas de SDET e DevOps. Em vez de fragmentar evidências em pastas locais, pipelines externos e planilhas manuais, o sistema unifica autoria guiada, execução paralela, streaming ao vivo de containers efêmeros e governança administrativa em uma única topologia orientada a eventos.

A camada visual segue o sistema de design Overclock ADE Cockpit: modos Obsidian Dark (#000000 / #050505) e Swiss Technical Light (#fafafa) com contraste WCAG AA, acentos Signal Crimson (#ef4444 / #dc2626 / #b91c1c), zero classes roxo/violeta/índigo, tipografia técnica Geist + Geist Mono e 6 topologias dedicadas (T0 Hero Auth, T1 Cockpit OS, T2 Estúdio ADE, T3 Broadcast CRT + Multi-Watch 2×2, T4 Mosaic/Ledger e T5 Torre Admin :4001).

### Mapa dos 4 Serviços Orquestrados

| Serviço | Porta / Canal | Stack Tecnológica | Responsabilidade Operacional |
| --- | --- | --- | --- |
| Backend API & Gateway | :4000 (HTTP + WS) | Node.js 22, Express, TypeScript, SQLite (WAL + mmap), Socket.IO | Persistência relacional v26, compilador determinístico, balanceamento de carga, Engine API Kiri/Docker via /var/run/docker.sock, Hub Essence e motor de autoria/IA. |
| Portal Principal | :5173 (Nginx SPA) | React 18, Vite, TanStack Query, Tailwind CSS, Recharts, React Flow | Cockpit ADE (T0–T4): Workspace Tabs (Alt+1..8), Rail Zen (Ctrl+B), Construtor Guiado, Canvas Opaco --deep, Multi-Watch 2×2, Broadcast CRT .webm e Hub Essence. |
| Console Administrativo (Torre) | :4001 (Nginx SPA) | React 18, Vite, TanStack Query, Nginx Hardened | Topologia T5 (GOSTATE // TORRE _) com barra superior horizontal >=1024px, matrix meters (.oc-meter), gestão de usuários, frota, builder Kiri/Docker, rate limits e IA. |
| Agente Executor Playwright | Socket.IO + HTTP | Node.js, Playwright Chromium, Semáforo Concorrente | Execução multi-slot (AGENT_MAX_CONCURRENT) ou efêmera one-shot (AGENT_EPHEMERAL_ONCE), inspetor DOM remoto, stream JPEG 350ms e upload de vídeo .webm. |

> **Por que existem dois portais separados (:5173 e :4001)?:** O Portal Principal (:5173) foca produtividade em QA e entrega contínua sem distrações de infraestrutura. Já o Console Administrativo (:4001) isola operações sensíveis (reinício de containers, criação de imagens base, chaves de API de IA e bloqueio de usuários) em uma interface dedicada acessível a administradores.

> **Economia de rede por arquitetura orientada a eventos:** Diferente de painéis legados que bombardeiam o servidor com requisições a cada segundo, o goState utiliza uma única conexão WebSocket compartilhada com invalidação seletiva (useThrottledQueryInvalidation) e leitura consolidada /api/pulse.

---

<a id="cap-02"></a>
## Capítulo 02 — Acesso Seguro (T0), Workspace Tabs (Alt+1..8), Rail Zen (Ctrl+B) e Busca (Ctrl+K)

> **Rota / Serviço:** `/login · Barra 2-Strips OS · Workspace Tabs · Paleta Ctrl+K` · **Público:** Usuário Leigo, QA Funcional, SDET e Administrador  
> **Objetivo:** Autenticar-se no palco T0 com Starfield, navegar por abas persistidas (Alt+1..8), recolher o rail até o Modo Zen (Ctrl+B) e localizar qualquer recurso com Ctrl+K.

Ao acessar o Portal goState na porta 5173, a tela T0 exibe um palco dividido com Starfield animado (pausado automaticamente fora de foco ou em prefers-reduced-motion), rotador de métricas em âmbar, pílula ao vivo de /api/health e cartão terminal de autenticação com proteção estrita contra força bruta via JWT.

Uma vez autenticado, a barra superior em 2 faixas (34px de Workspace Tabs + 40px de barra operacional) oferece até 8 abas fecháveis persistidas por usuário (Alt+1..8, mantendo /dashboard fixo e proteção contra perda de alterações via window.__gostateEditorDirty), além do seletor de projeto (?projectId=), contadores /api/pulse (AO VIVO e SLOTS), paleta Ctrl+K em <dialog> nativo, alternância de tema Obsidian/Swiss, atalho direto para a Torre Admin (:4001) e controle do Rail Lateral via Ctrl+B (188px → 52px → 0px Modo Zen mantendo Projeto e Sair sempre visíveis).

### Rotina Passo a Passo: Login, Workspace Tabs e Rail Zen

| Passo | Onde Clicar / Atalho | Ação do Usuário | Resultado Esperado na Tela |
| --- | --- | --- | --- |
| 1 | Página /login (T0) | Informe e-mail (ex.: admin@gostate.dev) e senha no cartão terminal. | Campos validados e envio protegido sem expor credenciais na URL. |
| 2 | Botão Entrar | Clique no botão primário Signal Crimson (#dc2626) ou pressione Enter. | Redirecionamento automático para /dashboard com sessão persistida. |
| 3 | Faixa Superior (Workspace Tabs) · Alt+1..8 | Navegue entre rotas e alterne abas pelo teclado (Alt+1..8) ou feche abas secundárias. | Abas mantêm contexto rápido entre Dashboard, QA Hub, Execuções e Estúdio ADE. |
| 4 | Atalho Ctrl+B (Rail Lateral) | Pressione Ctrl+B para ciclar entre expandido (188px), compacto (52px) e Zen (0px). | Área útil maximizada preservando Seletor de Projeto e botão Sair na barra superior. |
| 5 | Teclas Ctrl+K (ou botão Buscar...) | Digite qualquer termo (ex.: "2127", "pedidos" ou "containers"). | A Paleta <TechnicalDialog> consulta GET /api/search com navegação por teclado. |
| 6 | Ícone Sol/Lua na Barra Superior | Clique para alternar entre Obsidian Dark (#000000) e Swiss Technical Light (#fafafa). | Toda a interface adapta tokens Overclock ADE preservando contraste WCAG AA. |

> **Dica para usuários iniciantes com a Paleta Ctrl+K:** Não é necessário decorar em qual menu fica cada funcionalidade. Pressione Ctrl+K (ou Cmd+K no Mac), digite "IA", "Efêmero", "Pipelines" ou o código de um chamado/pedido (como "2127") e pressione Enter para navegar diretamente.

![Figura 2.1 — Palco de autenticação T0 (/login) com Starfield animado, status da API e identidade Overclock ADE.](assets/png/01-login-portal.png)
*Figura 2.1 — Palco de autenticação T0 (/login) com Starfield animado, status da API e identidade Overclock ADE.*

![Figura 2.2a — Paleta Ctrl+K em <TechnicalDialog> filtrando specs via GET /api/search.](assets/png/04-command-palette-ctrlk.png)
*Figura 2.2a — Paleta Ctrl+K em <TechnicalDialog> filtrando specs via GET /api/search.*

![Figura 2.2b — Workspace Tabs (Alt+1..8) com Rail compacto/Zen via Ctrl+B.](assets/png/04b-workspace-tabs-rail-zen.png)
*Figura 2.2b — Workspace Tabs (Alt+1..8) com Rail compacto/Zen via Ctrl+B.*

---

<a id="cap-03"></a>
## Capítulo 03 — Dashboard Dinâmico e Gestão de Projetos

> **Rota / Serviço:** `/dashboard · /projects · /projects/:projectId` · **Público:** Gestão, Usuário Leigo e Analista de QA  
> **Objetivo:** Interpretar a saúde dos testes nos últimos 7 dias, alternar temas conforme luminosidade do ambiente e estruturar projetos e suítes.

O Dashboard Operacional é a primeira visão após o login. Ele foi reorganizado para apresentar informação densa sem ruído visual: quatro cartões principais com números tabulares alinhados (Taxa de Aprovação, Duração Média, Execuções Ativas e Saúde da Frota), o gráfico evolutivo dos últimos 7 dias e um resumo direto do catálogo Essence QA sincronizado.

Para equipes que estão começando um novo produto, uma faixa de "Início Rápido em 3 Passos" orienta o fluxo natural: (1) Selecionar ou criar um Projeto, (2) Escolher ou gerar um Caso de Teste no Construtor Guiado e (3) Disparar a execução local ou efêmera com acompanhamento ao vivo.

### Rotina Passo a Passo: Leitura do Dashboard e Criação de Projetos

| Passo | Onde Clicar / Atalho | Ação do Usuário | Resultado Esperado na Tela |
| --- | --- | --- | --- |
| 1 | Menu Lateral → Dashboard | Analise o cartão "Taxa de Aprovação" e o gráfico de barras de 7 dias. | Identificação imediata de quedas de qualidade ou picos de latência. |
| 2 | Botão Tema Claro / Escuro | Alterne entre Obsidian Dark (#000000) e Swiss Technical Light (#fafafa). | Ambos os modos mantêm contraste WCAG AA, faixas hairline 1px (.oc-ribbon) e tipografia Geist Mono. |
| 3 | Menu Lateral → Projetos | Clique em "+ Novo Projeto" e informe nome (ex.: "Portal Cliente") e descrição. | Projeto criado via POST /api/projects e disponível no seletor global. |
| 4 | Cartão do Projeto → Abrir | Acesse /projects/:projectId para visualizar métricas, suítes e execuções recentes. | Visão consolidada do projeto com acesso direto às suas coleções e planos. |

> **Isolamento de consultas por projeto:** Quando você está fora do Dashboard, os gráficos pesados de 7 dias não ficam sendo recarregados em segundo plano, reduzindo drasticamente leituras desnecessárias no banco SQLite.

![Figura 3.1a — Dashboard Operacional (T1) em Obsidian Dark (#000000).](assets/png/02-dashboard-dark.png)
*Figura 3.1a — Dashboard Operacional (T1) em Obsidian Dark (#000000).*

![Figura 3.1b — Dashboard Operacional (T1) em Swiss Technical Light (#fafafa).](assets/png/03-dashboard-light.png)
*Figura 3.1b — Dashboard Operacional (T1) em Swiss Technical Light (#fafafa).*

![Figura 3.2a — Catálogo de Projetos (/projects) com visão resumida de suítes e saúde.](assets/png/05-projects-list.png)
*Figura 3.2a — Catálogo de Projetos (/projects) com visão resumida de suítes e saúde.*

![Figura 3.2b — Visão detalhada do projeto Essence QA (/projects/:id).](assets/png/06-project-detail.png)
*Figura 3.2b — Visão detalhada do projeto Essence QA (/projects/:id).*

---

<a id="cap-04"></a>
## Capítulo 04 — Catálogo de Casos, Coleções (Suítes) e Planos de Teste

> **Rota / Serviço:** `/app/test-cases · /app/test-collections · /app/test-plans` · **Público:** Analista de QA Funcional e Líder Técnico  
> **Objetivo:** Organizar cenários por domínio de negócio, agrupar suítes temáticas e montar planos de regressão com execução em lote.

À medida que o número de cenários cresce, manter todos os casos misturados dificulta a triagem. O goState resolve isso em três níveis claros: o Catálogo Global de Casos de Teste (/app/test-cases) oferece busca unificada e filtro por projeto/prioridade/tipo; as Coleções (/app/test-collections) agrupam casos relacionados (por exemplo, Login, Pedidos 2127 ou Financeiro) por projeto; e os Planos de Teste (/app/test-plans) reúnem múltiplas suítes ou casos selecionados para disparo coordenado em releases.

Todas as rotas de contexto por projeto (Coleções, Planos, Ambientes e Equipe) compartilham um cabeçalho seletor consistente: caso o usuário entre diretamente pelo menu lateral sem filtro ativo, basta escolher o projeto no seletor superior para carregar o workspace correspondente.

### Rotina Passo a Passo: Estruturando Suítes e Planos de Regressão

| Passo | Onde Clicar / Atalho | Ação do Usuário | Resultado Esperado na Tela |
| --- | --- | --- | --- |
| 1 | Menu → Casos de Teste | Filtre por nome, tag, prioridade (Alta/Média/Baixa) ou tipo (Web/API/Efêmero). | Tabela responsiva exibindo status de validação e atalhos para Editor/Execução. |
| 2 | Menu → Coleções | Selecione o projeto no seletor superior e clique em "+ Nova Suíte". | Criação de agrupamento lógico para cenários de um módulo específico. |
| 3 | Dentro de uma Coleção | Clique em "+ Novo Caso de Teste" ou "Gerar de Rotina Essence QA". | Inclusão direta do cenário na suíte com abertura opcional no Editor. |
| 4 | Menu → Planos de Teste | Crie um Plano de Regressão e marque os casos/suítes que compõem o ciclo. | Botão de execução em lote fica pronto para rodar todo o plano em paralelo. |

> **Boas práticas de nomenclatura:** Adote prefixos objetivos como "[Checkout] Validar cupom expirado" ou "[API-Pedidos] Garantir status 200 abaixo de 500ms". Isso torna os relatórios JUnit, badges e a busca Ctrl+K imediatamente compreensíveis.

![Figura 4.1 — Catálogo Global de Casos de Teste (/app/test-cases) com filtros e atalho de geração rápida.](assets/png/07-test-cases-catalog.png)
*Figura 4.1 — Catálogo Global de Casos de Teste (/app/test-cases) com filtros e atalho de geração rápida.*

![Figura 4.2a — Gestão de Coleções e Suítes no contexto do projeto.](assets/png/08-collections-suites.png)
*Figura 4.2a — Gestão de Coleções e Suítes no contexto do projeto.*

![Figura 4.2b — Planos de Teste para orquestração de ciclos e regressões.](assets/png/09-test-plans.png)
*Figura 4.2b — Planos de Teste para orquestração de ciclos e regressões.*

---

<a id="cap-05"></a>
## Capítulo 05 — Modo Guiado: Criando Testes Automatizados em Português Natural

> **Rota / Serviço:** `/suites/:suiteId/testcases/:tcId/editor (Aba Modo Guiado)` · **Público:** Usuário Leigo, PO / Analista de Negócio e QA Júnior  
> **Objetivo:** Permitir que qualquer usuário monte um teste Playwright real preenchendo apenas campos em linguagem natural, com pré-visualização e compilação automática.

O Construtor Guiado elimina a barreira técnica da sintaxe de programação. Ao abrir qualquer caso no Editor e selecionar a aba "Modo Guiado", o usuário escolhe um modelo de intenção de negócio — por exemplo, "Verificar Página e Texto", "Preencher Formulário e Validar Mensagem", "Validar Contrato de API e Tempo de Resposta (ms)" ou "Fluxo Completo E2E".

A cada campo preenchido (URL da página, texto que deve estar visível, rótulo do botão, valor do campo de entrada), o painel exibe em tempo real uma prévia legível em português ("Quando eu acessar..., preencher..., clicar em... e garantir que...") enquanto gera, nos bastidores, os passos estruturados que o Agente Playwright executará em navegador real.

### Rotina Passo a Passo: Montando um Teste no Construtor Guiado

| Passo | Onde Clicar / Atalho | Ação do Usuário | Resultado Esperado na Tela |
| --- | --- | --- | --- |
| 1 | Editor → Aba "Modo Guiado" | Selecione a sub-aba "Construtor Guiado". | Exibe cartões de modelos em português e formulário sem código técnico. |
| 2 | Seletor de Modelo Guiado | Escolha "Página / Texto", "Formulário" ou "API Contrato + Latência ms". | Os campos do formulário se adaptam para pedir somente os dados necessários. |
| 3 | Campos de Endereço e Ação | Informe a URL alvo e o rótulo ou seletor amigável do campo/botão. | A prévia legível à direita se atualiza instantaneamente traduzindo cada etapa. |
| 4 | Botão "Aplicar ao Caso" | Confirme para adicionar os passos gerados à lista oficial do caso de teste. | Os passos são salvos de forma determinística (sem interpolação insegura de strings). |
| 5 | Barra Superior → Salvar / Executar | Salve as alterações e dispare o teste em modo Padrão ou Efêmero. | Execução real em Chromium headless com screenshots e métricas capturadas. |

> **Segurança na compilação dos passos:** Todos os passos gerados no Construtor Guiado são validados e compilados no backend pelo compilador determinístico usando serialização JSON estruturada — evitando injeção de código JavaScript arbitrário nos scripts executados pelo agente.

![Figura 5.1 — Editor de Caso de Teste no Modo Guiado em português, com modelos pré-estruturados e prévia legível.](assets/png/10-editor-guided-mode.png)
*Figura 5.1 — Editor de Caso de Teste no Modo Guiado em português, com modelos pré-estruturados e prévia legível.*

---

<a id="cap-06"></a>
## Capítulo 06 — Rotinas Essence QA em 1 Clique: Criação Baseada em Fluxos Mapeados

> **Rota / Serviço:** `/app/test-cases · /editor (Sub-aba Rotinas Essence QA)` · **Público:** Analista de QA, Usuário Leigo e Equipe Essence  
> **Objetivo:** Gerar instantaneamente novos casos de teste completos (passos Playwright, especificação Gherkin e automation_base) a partir das rotinas já mapeadas do ecossistema Essence.

Equipes de QA perdem horas recriando fluxos recorrentes (login, criação de pedidos, totalizadores do dashboard, encaminhamento de entrega, chamados financeiros e checagem responsiva). Para resolver isso, o goState integra um catálogo vivo de Rotinas Essence QA acessado via GET /api/qa-authoring/essence-routines e materializado via POST /api/qa-authoring/from-essence-routine.

Cada rotina já traz a contagem de specs correlatas sincronizadas no QA Hub, tags de negócio, pontos de verificação (checkpoints), critérios Gherkin em português, sequência completa de passos e uma automation_base editável pronta para rodar contra a aplicação ou fixture.

### Rotina Passo a Passo: Gerando um Teste Completo a partir de uma Rotina Essence

| Passo | Onde Clicar / Atalho | Ação do Usuário | Resultado Esperado na Tela |
| --- | --- | --- | --- |
| 1 | Modo Guiado → "Rotinas Essence QA" | Abra a aba de rotinas mapeadas dentro do Editor ou no Catálogo de Casos. | Exibe cartões das 6 rotinas principais (Login, Pedidos 2127, Dashboard, Entregas, Chamados, Responsividade). |
| 2 | Cartão da Rotina Desejada | Revise a descrição, checkpoints e tags do cartão escolhido. | Visão prévia dos pontos validados pelo fluxo antes mesmo de gerar. |
| 3 | Campo URL Base / Ambiente | Mantenha o endereço padrão ou ajuste para o ambiente alvo (Staging / Fixture). | Todas as navegações geradas herdam a URL base informada. |
| 4 | Botão "Gerar Caso da Rotina" | Clique para materializar passos, Gherkin e script Playwright no caso atual. | Caso é populado em 1 clique pronto para validação por IA e execução imediata. |

> **Por que usar rotinas antes de editar código?:** Além de acelerar a cobertura em minutos, os cenários gerados já nascem com asserts explícitos (expect_text, expect_status, validação de latência em ms) e sem esperas fixas (sleep), obtendo notas altas (A/B) na auditoria automática.

![Figura 6.1 — Sub-aba Rotinas Essence QA (1 Clique) listando os fluxos mapeados com checkpoints e geração imediata.](assets/png/11-editor-essence-routines.png)
*Figura 6.1 — Sub-aba Rotinas Essence QA (1 Clique) listando os fluxos mapeados com checkpoints e geração imediata.*

---

<a id="cap-07"></a>
## Capítulo 07 — Inspetor de Seletores Reais ao Vivo e Validador com IA Configurável

> **Rota / Serviço:** `/editor (Inspetor de Seletores + Gaveta Qualidade & IA)` · **Público:** Analista de QA Funcional e Engenheiro SDET  
> **Objetivo:** Capturar seletores reais e estáveis diretamente do DOM renderizado pelo Chromium e auditar a qualidade do teste antes mesmo da primeira execução.

Um dos maiores motivos de quebra em testes E2E é o uso de seletores frágeis copiados manualmente (como div > div:nth-child(4) > span). O Inspetor de Seletores Reais do goState envia uma chamada RPC via Socket.IO (agent:inspect_url) para o agente conectado abrir a página no Chromium real, mapear os elementos interativos visíveis, calcular suas caixas delimitadoras e ranquear candidatos com pontuação de estabilidade (0 a 100): data-testid > role > label > placeholder > #id > CSS.

Em seguida, a gaveta "Qualidade & IA" analisa todo o caso (POST /api/qa-authoring/validate-case + ai-validate): identifica seletores posicionais, ausência de asserções, uso de waitForTimeout/sleep ou erros de sintaxe, calcula a nota (A–F) e oferece botões de Auto-Fix em 1 clique — funcionando tanto de forma determinística local (local-heuristic) quanto conectada ao provedor de IA configurado no Console Admin (OpenAI, Gemini, Anthropic ou Ollama).

### Rotina Passo a Passo: Capturar Seletores e Validar com IA

| Passo | Onde Clicar / Atalho | Ação do Usuário | Resultado Esperado na Tela |
| --- | --- | --- | --- |
| 1 | Modo Guiado → "Inspetor de Seletores Reais" | Digite a URL da página a inspecionar (e opcionalmente um filtro ou seletor customizado). | Campo pronto para disparo de análise real no agente Chromium ou fallback HTTP. |
| 2 | Botão "Capturar Seletores" | Aguarde o retorno da inspeção via agente conectado. | Lista elementos reais da tela ranqueados de 0 a 100 com tag de estratégia e quantidade de matches. |
| 3 | Botão "Usar Seletor" | Clique no candidato escolhido (preferencialmente score >= 85). | Injeta o seletor resiliente diretamente no passo alvo sem erros de digitação. |
| 4 | Barra do Editor → "Qualidade & IA" | Abra a gaveta lateral de auditoria de qualidade e cognitiva. | Exibe nota geral (A–F), checklist de boas práticas, recomendações da IA e botões Auto-Fix. |
| 5 | Botão "Aplicar Correção" | Clique nos itens com sugestão automática disponível. | O caso é higienizado instantaneamente e reavaliado aumentando a pontuação. |

> **Proteção SSRF incorporada no Inspetor:** O inspetor valida o esquema HTTP/HTTPS e bloqueia automaticamente endereços de metadados em nuvem e faixas link-local sensíveis (como 169.254.169.254), permitindo com segurança URLs de aplicação e fixtures internas autorizadas.

![Figura 7.1 — Inspetor de Seletores Reais exibindo locators capturados no Chromium com estratégia e pontuação de estabilidade.](assets/png/12-editor-selector-inspector.png)
*Figura 7.1 — Inspetor de Seletores Reais exibindo locators capturados no Chromium com estratégia e pontuação de estabilidade.*

![Figura 7.2 — Gaveta Auditoria de Qualidade & IA exibindo diagnóstico, nota A–F e recomendações acionáveis.](assets/png/13-editor-quality-ai.png)
*Figura 7.2 — Gaveta Auditoria de Qualidade & IA exibindo diagnóstico, nota A–F e recomendações acionáveis.*

### Figura 7.3 — Storyboard do Fluxo Completo (GIF 01): Rotinas Essence, Captura de Seletores e Auditoria com IA

![Quadro 1: Abertura do Construtor Guiado sem código.](assets/png/storyboards/sb-gif1-1.png)
*Quadro 1: Abertura do Construtor Guiado sem código.*

![Quadro 2: Seleção de Rotina Essence QA mapeada.](assets/png/storyboards/sb-gif1-2.png)
*Quadro 2: Seleção de Rotina Essence QA mapeada.*

![Quadro 3: Captura ao vivo de seletores estáveis (0–100).](assets/png/storyboards/sb-gif1-3.png)
*Quadro 3: Captura ao vivo de seletores estáveis (0–100).*

![Quadro 4: Nota e recomendações da Auditoria & IA.](assets/png/storyboards/sb-gif1-4.png)
*Quadro 4: Nota e recomendações da Auditoria & IA.*

---

<a id="cap-08"></a>
## Capítulo 08 — Estúdio ADE (T2): Fluxo Visual Opaco (Orange-style), Passos & Código e IDE /scripts

> **Rota / Serviço:** `/editor (Fluxo Visual · Passos & Código) · /scripts` · **Público:** Analista de QA e Engenheiro SDET  
> **Objetivo:** Desenhar topologias em nós ReactFlow opacos (--deep), aproveitar auto-compactação do rail (<1536px) e operar a IDE de 3 colunas em /scripts.

Na topologia T2 (Estúdio ADE), o editor recolhe automaticamente o rail lateral para 52px em notebooks (< 1536px) maximizando o espaço de trabalho com painéis numerados ([01] Widgets | [02] Canvas | [03] Inspetor). Os nós ReactFlow utilizam fundo opaco --deep (#050505 no escuro / #f4f4f5 no claro) sobre grade hairline var(--hair), badges inline de validação e zero sobreposição visual.

Já o modo "Passos & Código" e a biblioteca "/scripts" — agora estruturada como IDE 3 colunas ([01] Explorador | [02] Editor Mono | [03] Recorder & Diagnóstico) com modais nativos <TechnicalDialog> — atendem o SDET que deseja revisar Gherkin, código Playwright ou gravar scripts reutilizáveis.

### Rotina Passo a Passo: Edição no Canvas Visual e Modo Passos & Código

| Passo | Onde Clicar / Atalho | Ação do Usuário | Resultado Esperado na Tela |
| --- | --- | --- | --- |
| 1 | Editor → Aba "Fluxo Visual" | Clique em "Converter para Canvas Editável" (se aplicável). | Os passos do caso aparecem como nós conectados com badges de validação inline. |
| 2 | Paleta Lateral Esquerda | Escolha um bloco por categoria (ex.: Validação → Garantir Texto). | Novo nó é inserido e conectado ao fluxo preservando ordem de execução. |
| 3 | Clique em um Nó do Canvas | Edite URL, seletor ou timeout no Inspetor Lateral Acoplado à direita. | O badge do nó reflete imediatamente a validade da configuração aplicada. |
| 4 | Editor → "Passos & Código" | Alterne para visualizar lista tabular, script gerado e editor de código. | Sincronização bidirecional garantindo que tudo permaneça coerente ao salvar. |
| 5 | Menu Lateral → Scripts | Consulte ou crie scripts standalone vinculados ao projeto ativo. | Biblioteca centralizada pronta para disparo rápido ou agendamento. |

> **Por que adotar padrões do Orange Data Mining e Checkly?:** Em ferramentas consolidadas de fluxo visual como Orange Data Mining, o usuário vê no próprio nó se há algo inconsistente antes de rodar o pipeline. Unir esse sinal inline ao inspetor acoplado reduz tentativas e erros em fluxos longos.

![Figura 8.1 — Canvas Visual Espacial (estilo Orange Data Mining) com paleta categorizada, badges nos nós e inspetor acoplado.](assets/png/14-editor-visual-canvas.png)
*Figura 8.1 — Canvas Visual Espacial (estilo Orange Data Mining) com paleta categorizada, badges nos nós e inspetor acoplado.*

![Figura 8.2a — Aba Passos & Código para edição estruturada e revisão técnica.](assets/png/15-editor-steps-code.png)
*Figura 8.2a — Aba Passos & Código para edição estruturada e revisão técnica.*

![Figura 8.2b — Biblioteca de Scripts (/scripts) centralizando automações standalone.](assets/png/16-scripts-library.png)
*Figura 8.2b — Biblioteca de Scripts (/scripts) centralizando automações standalone.*

---

<a id="cap-09"></a>
## Capítulo 09 — Execuções ao Vivo, Multi-Watch 2×2, Lotes Paralelos e Homologação Humana

> **Rota / Serviço:** `/executions (Lista Hairline ⇄ Multi-Watch 2×2) · /executions/:execId` · **Público:** QA Funcional, SDET e Homologador  
> **Objetivo:** Monitorar até 4 streams simultâneos no Multi-Watch 2×2, disparar lotes paralelos (1x–10x), inspecionar o palco CRT #050505 e registrar parecer humano.

A central de Execuções (/executions) introduz na Wave 4 o alternador "Lista Hairline ⇄ Multi-Watch 2×2". Ao ativar o Multi-Watch 2×2, até 4 execuções ativas ou fixadas (via botão Pin independente da comparação) transmitem quadros simultaneamente em uma grade 2×2, utilizando exec:watch ({ includeScript: false }), limite FIFO de 4 salas no gateway Socket.IO, limpeza automática via exec:unwatch ao ocultar/sair da aba e coalescing via requestAnimationFrame.

Ao abrir uma execução específica (/executions/:execId), a topologia T3 apresenta o palco Broadcast CRT opaco (#050505 em proporção 58fr / 42fr) com badge ● REC .WEBM, cartão de Parecer de Homologação Humana, comparação em <TechnicalDialog>, Timeline de Passos, Métricas de API (ms), Console Logs sob demanda e Código & Base.

### Rotina Passo a Passo: Multi-Watch 2×2, Disparo Paralelo e Homologação

| Passo | Onde Clicar / Atalho | Ação do Usuário | Resultado Esperado na Tela |
| --- | --- | --- | --- |
| 1 | Menu → Execuções | Use filtros de Status, "Somente Efêmeras" ou o alternador Multi-Watch 2×2. | Grade 2×2 abre até 4 canais ao vivo com cap FIFO de 4 salas no Socket.IO. |
| 2 | Botão Pin na Lista → Multi-Watch 2×2 | Fixe execuções específicas sem afetar os itens selecionados para comparação. | Canais [01]..[04] renderizam streams ou status em tempo real com rAF coalescing. |
| 3 | Botão "Execução em Lote (Paralela)" | Selecione os cenários, o navegador e o fator de concorrência (1x–10x). | Lote criado e acompanhado em barra de progresso ao vivo via WebSocket. |
| 4 | Clique em uma Execução (/executions/:id) | Alterne entre Stream Ao Vivo, Vídeo Gravado (.webm), Timeline e Métricas API. | Palco CRT #050505 reproduz .webm e carrega Console Logs apenas sob demanda. |
| 5 | Painel "Parecer de Homologação Humana" | Selecione Aprovado / Ressalva / Reprovado, registre justificativa e salve. | Auditoria humana fica gravada em definitivo junto às evidências automáticas. |

> **Medição obrigatória de APIs alteradas (ms):** Na aba "Métricas API", toda requisição capturada durante o teste exibe método, endpoint, status HTTP e duração exata em milissegundos, permitindo comprovar SLAs de endpoints modificados.

![Figura 9.1a — Central de Execuções (/executions) no modo Lista Hairline.](assets/png/17-executions-parallel-hub.png)
*Figura 9.1a — Central de Execuções (/executions) no modo Lista Hairline.*

![Figura 9.1b — Grade Multi-Watch 2×2 para até 4 streams simultâneos (cap FIFO=4).](assets/png/17b-executions-multiwatch-2x2.png)
*Figura 9.1b — Grade Multi-Watch 2×2 para até 4 streams simultâneos (cap FIFO=4).*

---

<a id="cap-10"></a>
## Capítulo 10 — Ambientes Efêmeros Autodestrutivos (Kiri/Docker), Stream Ao Vivo e Vídeo .webm

> **Rota / Serviço:** `/executions/:execId · /app/containers` · **Público:** QA Funcional, SDET e DevOps  
> **Objetivo:** Garantir testes 100% isolados em containers descartáveis com transmissão visual ao vivo (350ms), gravação integral em .webm e remoção automática sem resíduos.

Testes em agentes compartilhados podem sofrer interferência de cache, cookies ou sessões residuais. Quando uma execução é lançada no modo Efêmero, o Orquestrador (ephemeral-orchestrator.ts) conversa diretamente com o socket do Engine Kiri/Docker (/var/run/docker.sock) e instancia um container dedicado nomeado gostate-eph-<id> com endurecimento de segurança (no-new-privileges:true, limite de processos e memória configurados e variável AGENT_EPHEMERAL_ONCE=true).

Enquanto o Playwright executa os passos dentro do container efêmero, frames JPEG são transmitidos a cada 350ms (qualidade 52) via Socket.IO exec:live para a aba "Stream Ao Vivo" com contador de FPS/frames. Ao terminar, o backend coordena o flush completo de screenshots e do vídeo .webm (janela dedicada de sincronização antes da destruição), garantindo que toda evidência esteja salva na base SQLite/disco antes que o container seja destruído (orphansRemaining = 0).

### Rotina Passo a Passo: Acompanhando Execução Efêmera em Vídeo

| Passo | Onde Clicar / Atalho | Ação do Usuário | Resultado Esperado na Tela |
| --- | --- | --- | --- |
| 1 | Disparo ou Modal de Execução | Ative "Execução Efêmera (Container Isolado)" e marque "Gravar Vídeo (.webm)". | Um novo container gostate-eph-* é provisionado em segundos para o caso. |
| 2 | Detalhe da Execução → Badge Superior | Observe o selo identificando o container efêmero (ex.: gostate-eph-60d49817-ebb1). | Confirma isolamento exclusivo daquela execução até seu encerramento. |
| 3 | Aba "Stream Ao Vivo" | Acompanhe os quadros chegando em tempo real com contador de FPS e frames. | Visualização imediata do navegador remoto enquanto o teste interage com a tela. |
| 4 | Aba "Vídeo Gravado (.webm)" | Após a conclusão e flush automático, reproduza o vídeo HTML5 completo. | Gravação integral disponível mesmo depois de o container já ter sido destruído. |
| 5 | Menu → Containers (/app/containers) | Consulte as abas Containers / Imagens / Ciclo Efêmero. | Comprova status "destroyed" e tempo de vida exato de cada container efêmero. |

> **Por que o vídeo continua disponível após a autodestruição?:** Antes de encerrar o processo one-shot, o agente realiza o upload dos arquivos .webm e .png para o backend (exec_artifacts). Somente após o término do upload (ou janela de sincronização) o container é destruído com force=1&v=1.

![Figura 10.1 — Detalhe de Execução Efêmera com seletor Stream Ao Vivo | Vídeo Gravado (.webm) | Screenshots e player .webm consolidado.](assets/png/18-ephemeral-video-player.png)
*Figura 10.1 — Detalhe de Execução Efêmera com seletor Stream Ao Vivo | Vídeo Gravado (.webm) | Screenshots e player .webm consolidado.*

![Figura 10.2 — Painel de Containers & Ciclo Efêmero no Portal (/app/containers) mostrando estado do Engine e histórico autodestruído.](assets/png/19-portal-containers-ephemeral.png)
*Figura 10.2 — Painel de Containers & Ciclo Efêmero no Portal (/app/containers) mostrando estado do Engine e histórico autodestruído.*

### Figura 10.3 — Storyboard do Fluxo Completo (GIF 02): Disparo Efêmero, Stream, Vídeo .webm e Autodestruição

![Quadro 1: Execução efêmera criada com badge dedicado.](assets/png/storyboards/sb-gif2-1.png)
*Quadro 1: Execução efêmera criada com badge dedicado.*

![Quadro 2: Reprodução do vídeo .webm consolidado pós-execução.](assets/png/storyboards/sb-gif2-2.png)
*Quadro 2: Reprodução do vídeo .webm consolidado pós-execução.*

![Quadro 3: Galeria de screenshots e evidências vinculadas.](assets/png/storyboards/sb-gif2-3.png)
*Quadro 3: Galeria de screenshots e evidências vinculadas.*

![Quadro 4: Auditoria do ciclo de vida efêmero em /app/containers.](assets/png/storyboards/sb-gif2-4.png)
*Quadro 4: Auditoria do ciclo de vida efêmero em /app/containers.*

---

<a id="cap-11"></a>
## Capítulo 11 — Re-execução Fiel e Alteração de Base da Automação em Tempo Real

> **Rota / Serviço:** `/executions/:execId (Modal Alterar Base & Re-executar · Aba Código & Base)` · **Público:** Analista de QA Funcional e Engenheiro SDET  
> **Objetivo:** Reproduzir exatamente uma falha/aprovação anterior ou editar parâmetros da base da automação para validar cenários alternativos e regressões simuladas.

Muitas vezes um QA precisa responder duas perguntas rápidas: "Se eu rodar este exato caso de novo agora, o resultado se mantém?" e "Se a resposta da API mudar ou uma regra falhar, meu teste realmente detecta o defeito?". O goState responde às duas na mesma tela através dos botões "Re-executar Agora" e "Alterar Base & Re-executar".

No modal "Alterar Base & Re-executar" (RerunWithBaseModal), você edita diretamente o JSON da base da automação (automation_base — como URL alvo, HTTP status esperado, flags como simulateRegression ou passos), escolhe rodar em agente padrão ou container efêmero com vídeo .webm, e cria instantaneamente uma nova execução rastreável mantendo intacta a execução original para comparação lado a lado.

### Rotina Passo a Passo: Re-executando com Base Original vs. Base Alterada

| Passo | Onde Clicar / Atalho | Ação do Usuário | Resultado Esperado na Tela |
| --- | --- | --- | --- |
| 1 | Detalhe da Execução → "Re-executar Agora" | Dispara nova execução mantendo exatamente a mesma base e passos salvos. | Nova execução reproduz fielmente o cenário anterior para confirmação. |
| 2 | Botão "Alterar Base & Re-executar" | Abre o modal RerunWithBaseModal com o editor da automation_base atual. | Permite customizar payload, endpoint esperado ou regra antes de rodar. |
| 3 | Opções de Ambiente no Modal | Ative "Container Efêmero" e marque "Gravar Vídeo (.webm)" caso deseje. | Garante ambiente limpo e vídeo completo da simulação alternativa. |
| 4 | Botão "Salvar / Re-executar" | Confirme o disparo e acompanhe a nova execução gerada. | Exibe resultado alternativo (ex.: failed quando simulateRegression: true) com evidência visual real. |
| 5 | Aba "Código & Base" | Inspecione o diff ou os metadados técnicos vinculados àquela rodada. | Rastreabilidade completa de qual base gerou qual veredito. |

> **68/68 specs Essence prontas para re-execução imediata:** Todas as 68 especificações importadas do repositório essence-qa-automation possuem automation_base executável persistida (zero bloqueios por steps "reference"), permitindo re-execução fiel ou parametrizada a qualquer momento.

![Figura 11.1 — Modal Alterar Base & Re-executar permitindo editar automation_base, escolher container efêmero e habilitar vídeo .webm.](assets/png/20-rerun-modal-editable-base.png)
*Figura 11.1 — Modal Alterar Base & Re-executar permitindo editar automation_base, escolher container efêmero e habilitar vídeo .webm.*

![Figura 11.2 — Aba Código & Base no Detalhe da Execução exibindo a base compilada associada à rodada.](assets/png/21-execution-code-and-base.png)
*Figura 11.2 — Aba Código & Base no Detalhe da Execução exibindo a base compilada associada à rodada.*

---

<a id="cap-12"></a>
## Capítulo 12 — Hub QA Essence (qa-playwright) e Central Unificada de Evidências

> **Rota / Serviço:** `/app/qa-hub · /app/evidence` · **Público:** Todos os perfis (Negócios, QA, Auditoria e Gestão)  
> **Objetivo:** Explorar as 7 sprints, 68 specs, 70 rodadas e 504 evidências importadas de qa-playwright com carregamento inteligente, Lightbox com zoom e filtro de vídeos efêmeros.

O Hub QA Essence (/app/qa-hub) traduz toda a documentação, specs e evidências históricas que viviam apenas em pastas locais do repositório essence-qa-automation para uma interface visual pesquisável. São 7 sprints estruturadas, 68 specs ativas, 70 histórico de rodadas, 504 evidências gráficas, 21 documentos Markdown e 13 componentes mapeados — sem nunca alterar nenhum arquivo do repositório original (sincronização idempotente em modo somente leitura).

Complementarmente, a Central de Evidências (/app/evidence) centraliza todos os vídeos .webm e screenshots gerados tanto pelo acervo histórico quanto pelas novas execuções efêmeras e paralelas, usando carregamento sob demanda via IntersectionObserver (carrega apenas as miniaturas visíveis na tela) e Lightbox interativo para inspeção detalhada.

### Rotina Passo a Passo: Navegando no Hub QA e Filtrando Evidências

| Passo | Onde Clicar / Atalho | Ação do Usuário | Resultado Esperado na Tela |
| --- | --- | --- | --- |
| 1 | Menu → QA Hub | Navegue pelas abas de Sprints, Specs, Documentos ou Componentes. | Visualização completa da documentação Essence integrada ao portal. |
| 2 | Lista de Specs → Selecionar Spec | Clique em um caso que contenha evidências (ex.: Totalizador / Pedido 2127). | Painel à direita carrega histórico de rodadas, código base e galeria. |
| 3 | Aba Evidências → Clique na Miniatura | Abra o Lightbox em tela cheia com navegação e zoom. | Permite inspecionar detalhes de layout, tooltips e mensagens capturadas. |
| 4 | Menu → Evidências (/app/evidence) | Ative filtros por tipo (Vídeo .webm / Screenshot) ou "Somente Efêmeras". | Localiza instantaneamente gravações recentes sem sobrecarregar a rede. |

> **Preservação total do repositório de origem:** A sincronização de qa-playwright (/api/qa-hub/sync) opera exclusivamente em leitura sobre o acervo Essence, mantendo o repositório original 100% íntegro enquanto indexa tudo no SQLite do goState.

![Figura 12.1 — Hub QA Essence (/app/qa-hub) com 68 specs, 504 evidências e Lightbox interativo aberto.](assets/png/22-qa-hub-essence-lightbox.png)
*Figura 12.1 — Hub QA Essence (/app/qa-hub) com 68 specs, 504 evidências e Lightbox interativo aberto.*

![Figura 12.2 — Central de Evidências (/app/evidence) com lazy-loading por IntersectionObserver e filtros rápidos.](assets/png/23-evidence-center.png)
*Figura 12.2 — Central de Evidências (/app/evidence) com lazy-loading por IntersectionObserver e filtros rápidos.*

### Figura 12.3 — Storyboard do Fluxo Completo (GIF 03): Hub QA, Base Editável, Execuções e Evidências

![Quadro 1: Listagem de specs e sprints no Hub QA Essence.](assets/png/storyboards/sb-gif3-1.png)
*Quadro 1: Listagem de specs e sprints no Hub QA Essence.*

![Quadro 2: Zoom de evidência histórica no Lightbox.](assets/png/storyboards/sb-gif3-2.png)
*Quadro 2: Zoom de evidência histórica no Lightbox.*

![Quadro 3: Revisão da automation_base antes de re-executar.](assets/png/storyboards/sb-gif3-3.png)
*Quadro 3: Revisão da automation_base antes de re-executar.*

![Quadro 4: Consolidação na Central de Evidências.](assets/png/storyboards/sb-gif3-4.png)
*Quadro 4: Consolidação na Central de Evidências.*

---

<a id="cap-13"></a>
## Capítulo 13 — Agendamentos, Ambientes, Integrações Webhook e Relatórios Executivos

> **Rota / Serviço:** `/scheduler · /app/environments · /integrations · /reports · /agents` · **Público:** QA Funcional, Gestão e DevOps  
> **Objetivo:** Automatizar baterias recorrentes por cron, parametrizar variáveis de ambiente (Homologação/Produção), notificar times externos e extrair relatórios gerenciais.

Para rotinas de regressão noturnas ou smoke tests a cada hora, a tela de Agendamentos (/scheduler) gerencia tarefas recorrentes via expressão cron associadas a suítes, scripts ou planos inteiros. Os valores sensíveis ou URLs específicas de cada ambiente (Dev, Homologação, Produção) ficam isolados em Ambientes (/app/environments) vinculados ao projeto selecionado.

Já em Integrações (/integrations) e Relatórios (/reports), as equipes conectam webhooks para Slack, Microsoft Teams ou sistemas internos e acompanham tendências de aprovação, casos instáveis (flaky) e exportação de dados executivos, mantendo também visibilidade direta da Frota de Agentes (/agents) dentro do Portal.

### Rotina Passo a Passo: Configurando Agendamentos, Ambientes e Relatórios

| Passo | Onde Clicar / Atalho | Ação do Usuário | Resultado Esperado na Tela |
| --- | --- | --- | --- |
| 1 | Menu → Agendamentos (/scheduler) | Clique em "+ Novo Agendamento", escolha suíte e defina o cron (ex.: 0 2 * * *). | Job persistido com próxima execução prevista exibida em horário local. |
| 2 | Menu → Ambientes | Selecione o projeto e cadastre variáveis BASE_URL, TIMEOUT ou credenciais de teste. | Casos reutilizam variáveis entre ambientes sem alterar o código dos testes. |
| 3 | Menu → Integrações | Cadastre endpoint de webhook e eventos desejados (ex.: execução reprovada). | Notificações automáticas em tempo real ao ocorrer regressão crítica. |
| 4 | Menu → Relatórios & Agentes | Analise métricas consolidadas em /reports e status online/slots em /agents. | Visão executiva de qualidade acompanhada pela capacidade real de execução. |

> **Evite dados hardcoded nos casos de teste:** Sempre que possível, defina a URL base do sistema no módulo Ambientes e referencie nas rotinas para poder apontar o mesmo pacote de testes contra Staging ou Preview sem duplicar casos.

![Figura 13.1a — Agendamentos Recorrentes (/scheduler) por expressão cron.](assets/png/24-scheduler-page.png)
*Figura 13.1a — Agendamentos Recorrentes (/scheduler) por expressão cron.*

![Figura 13.1b — Parametrização de Ambientes e Variáveis (/app/environments).](assets/png/25-environments-page.png)
*Figura 13.1b — Parametrização de Ambientes e Variáveis (/app/environments).*

![Figura 13.2a — Integrações e Webhooks (/integrations).](assets/png/26-integrations-page.png)
*Figura 13.2a — Integrações e Webhooks (/integrations).*

![Figura 13.2b — Relatórios Executivos de Qualidade (/reports).](assets/png/27-reports-analytics.png)
*Figura 13.2b — Relatórios Executivos de Qualidade (/reports).*

![Figura 13.3 — Frota de Agentes Conectados e Slots Disponíveis no Portal (/agents).](assets/png/28-portal-agents-fleet.png)
*Figura 13.3 — Frota de Agentes Conectados e Slots Disponíveis no Portal (/agents).*

---

<a id="cap-14"></a>
## Capítulo 14 — Pipelines de Integração CI/CD, JUnit XML e Badges Dinâmicos SVG

> **Rota / Serviço:** `/app/cicd` · **Público:** Engenheiro DevOps e Engenheiro SDET  
> **Objetivo:** Conectar qualquer esteira de deploy (GitHub Actions, GitLab CI, Jenkins, Azure DevOps, Bitbucket, CircleCI ou cURL) com portão de qualidade real no goState.

A Central de Pipelines CI/CD (/app/cicd) elimina a configuração manual de integrações. O usuário gera um Token CI dedicado com escopos mínimos (ci:trigger para disparar baterias e read:reports para consultar status e baixar artefatos), copia o snippet pronto para a plataforma de preferência e configura seu pipeline para aguardar o veredito do lote.

Quando o pipeline chama POST /api/cicd/trigger, o goState agenda todas as execuções do lote em paralelo (respeitando max_parallel), retorna o batchId imediatamente e disponibiliza dois artefatos padrão da indústria: GET /api/cicd/batches/:batchId/junit.xml (para exibição nativa nos painéis de testes de PRs) e GET /api/cicd/badges/:projectId.svg (badge dinâmico incorporável em READMEs e portais internos).

### Rotina Passo a Passo: Integrando um Pipeline CI/CD em 4 Minutos

| Passo | Onde Clicar / Atalho | Ação do Usuário | Resultado Esperado na Tela |
| --- | --- | --- | --- |
| 1 | Menu → CI/CD & Pipelines | Escolha o projeto alvo e selecione o provedor na barra de templates. | Gera código YAML/Groovy/Shell já parametrizado com projectId e endpoints reais. |
| 2 | Seção Tokens CI/CD → Gerar Token | Informe um rótulo (ex.: "GitHub Main Deploy") e marque os escopos necessários. | Exibe o token uma única vez (armazenado com hash SHA-256 seguro no banco). |
| 3 | Pipeline Externo → Executar Trigger | Faça POST /api/cicd/trigger enviando Bearer token e optionally max_parallel. | Lote paralelo inicia imediatamente e retorna batchId para polling ou webhook. |
| 4 | Coleta de Artefatos | Consulte GET /api/cicd/batches/:id/junit.xml e incorpore o badge SVG no README. | Pipeline aprova ou bloqueia merge com rastreabilidade ligada ao vídeo .webm no portal. |

> **Plataformas suportadas nativamente no gerador de snippets:** O hub entrega templates prontos para GitHub Actions, GitLab CI, Jenkins Pipeline, Azure DevOps, Bitbucket Pipelines, CircleCI e scripts cURL / PowerShell compatíveis com qualquer runner Linux ou Windows.

![Figura 14.1 — Hub CI/CD (/app/cicd) com templates multiplataforma, gestão de tokens escopados, JUnit XML e Badges SVG.](assets/png/29-cicd-pipelines.png)
*Figura 14.1 — Hub CI/CD (/app/cicd) com templates multiplataforma, gestão de tokens escopados, JUnit XML e Badges SVG.*

---

<a id="cap-15"></a>
## Capítulo 15 — Equipe do Projeto, Perfil, Tokens Pessoais e Trilha de Auditoria

> **Rota / Serviço:** `/app/team · /account · /app/audit` · **Público:** Líder de QA, Administrador e Auditoria  
> **Objetivo:** Controlar quem acessa cada projeto, gerenciar tokens pessoais e credenciais, e rastrear alterações críticas com trilha auditável imutável.

Dentro do Portal Principal, a governança operacional é dividida por escopo: em Equipe do Projeto (/app/team?projectId=...) gerenciam-se os membros autorizados a editar ou disparar casos daquele projeto específico; em Perfil & Tokens (/account), cada usuário atualiza seus dados, altera sua senha com segurança e gera tokens de acesso; e na Auditoria (/app/audit, restrita a administradores), todas as ações relevantes — logins, edições de casos, re-execuções com base alterada, disparos CI/CD e operações de containers — ficam registradas com ator, timestamp e payload resumido.

### Rotina Passo a Passo: Governança e Consulta de Auditoria no Portal

| Passo | Onde Clicar / Atalho | Ação do Usuário | Resultado Esperado na Tela |
| --- | --- | --- | --- |
| 1 | Menu → Equipe do Projeto | Selecione o projeto e adicione ou ajuste o papel dos membros. | Segregação clara entre leitura, edição de testes e administração. |
| 2 | Menu → Perfil & Tokens (/account) | Gerencie sua sessão pessoal, preferência de tema e chaves pessoais. | Controle autônomo do usuário sem depender de chamado para trocar senha. |
| 3 | Menu → Auditoria (/app/audit) | Filtre eventos por usuário, recurso ou janela temporal (apenas Admin). | Rastreabilidade completa de conformidade para auditorias internas e externas. |

> **Proteção de rotas administrativas no Portal:** Se um usuário comum tentar navegar diretamente para /app/audit, a rota exibe aviso explícito de acesso restrito sem vazar nenhum dado da API.

![Figura 15.1a — Equipe e papéis por projeto (/app/team).](assets/png/30-project-team-governance.png)
*Figura 15.1a — Equipe e papéis por projeto (/app/team).*

![Figura 15.1b — Perfil do Usuário & Tokens (/account).](assets/png/31-profile-tokens.png)
*Figura 15.1b — Perfil do Usuário & Tokens (/account).*

![Figura 15.2 — Trilha de Auditoria no Portal (/app/audit) com histórico de ações críticas.](assets/png/32-portal-audit-trail.png)
*Figura 15.2 — Trilha de Auditoria no Portal (/app/audit) com histórico de ações críticas.*

---

<a id="cap-16"></a>
## Capítulo 16 — Torre Admin (GOSTATE // TORRE _): Topbar Horizontal, Matrix Meters e IA Configurável

> **Rota / Serviço:** `http://localhost:4001 (/dashboard · /agents · /users · /containers · /artifacts · /logs · /api-tokens)` · **Público:** Administrador, SRE e DevOps  
> **Objetivo:** Operar frota, containers Kiri/Docker, usuários, load balancing, rate limits e provedores de IA na topologia T5 com barra horizontal e matrix meters.

O Console Administrativo na porta 4001 adotou na Wave 4 a topologia T5 (GOSTATE // TORRE _), com identidade Overclock ADE idêntica em SHA-256 ao Portal (:5173), barra superior horizontal dedicada em telas >= 1024px (substituindo a antiga barra lateral em desktop e liberando largura total para tabelas e métricas), indicador WS ON/OFF, alternador de tema, atalho "Portal :5173" e gaveta <TechnicalDialog> abaixo de 1024px:

• Dashboard Torre (/dashboard): exibe 4 KPIs em faixa hairline (.oc-ribbon) com matrix meters (.oc-meter de 10 segmentos), saúde do Runtime Kiri/Docker, Cache Hit-Rate (%), limitadores de taxa, QA Hub Sync e parâmetros globais.
• Agentes (/agents) & Usuários (/users): telemetria em tempo real via WebSocket e criação rápida / reset de senha de contas via <TechnicalDialog> nativo.
• Containers, Imagens & Efêmeros (/containers): conexão direta ao Engine via /var/run/docker.sock para gerenciar containers, construir imagens com allowlist segura, configurar templates efêmeros e auditar histórico autodestruído.
• Operações & IA (/artifacts): alterna balanceamento (weighted_least_loaded, round_robin, resource_aware) e configura Validação por IA (local-heuristic, OpenAI, Gemini, Anthropic, Ollama) com botão "Testar Conexão".
• Auditoria Global (/logs) e API Tokens (/api-tokens): inspeção detalhada em <TechnicalDialog>, exportação CSV e criação/revogação de chaves.

### Rotina Passo a Passo: Configurando IA e Gerenciando Containers no Admin (:4001)

| Passo | Onde Clicar / Atalho | Ação do Usuário | Resultado Esperado na Tela |
| --- | --- | --- | --- |
| 1 | Admin :4001 → Login Administrativo | Entre com conta role="admin" (ex.: admin@gostate.dev). | Acesso liberado exclusivamente a administradores com redirecionamento para /dashboard. |
| 2 | Menu → Containers & Efêmeros | Verifique Engine conectado; crie container gerenciado, imagem ou revise templates. | Controle total de infraestrutura isolada diretamente pela web sem usar CLI. |
| 3 | Menu → Operações & Config (/artifacts) | Escolha a estratégia de balanceamento de carga adequada à sua frota. | Distribuirá lotes futuros conforme peso, rodada ou carga de CPU/memória. |
| 4 | Painel "Validação com IA Configurável" | Ative o toggle se desejar LLM externo, escolha provedor/modelo/baseUrl e API Key. | Chaves salvas no servidor e retornadas sempre mascaradas (ex.: sk-••••1234). |
| 5 | Botão "Testar Conexão" → "Salvar Config" | Execute o teste de conectividade antes de salvar para todo o time. | Banner exibe latência em ms e confirmação; sem chave externa, local-heuristic permanece ativo. |
| 6 | Menu → Auditoria (/logs) & API Tokens | Revogue chaves antigas ou revise eventos administrativos recentes. | Governança fechada com atalho direto de retorno para o Portal Principal (:5173). |

> **Resiliência automática na Validação por IA:** Mesmo quando um provedor externo (OpenAI, Gemini, Anthropic ou Ollama) está desligado ou sofre falha de rede, o endpoint POST /api/qa-authoring/ai-validate aplica fallback automático para o motor local-heuristic garantindo zero bloqueios ao time de QA.

![Figura 16.1a — Admin Dashboard (/dashboard) com Cache Hit-Rate, Rate Limits e status de IA.](assets/png/33-admin-dashboard.png)
*Figura 16.1a — Admin Dashboard (/dashboard) com Cache Hit-Rate, Rate Limits e status de IA.*

![Figura 16.1b — Agentes & Frota (/agents) com telemetria de slots e saúde.](assets/png/34-admin-agents.png)
*Figura 16.1b — Agentes & Frota (/agents) com telemetria de slots e saúde.*

![Figura 16.2a — Gestão Global de Usuários (/users).](assets/png/35-admin-users.png)
*Figura 16.2a — Gestão Global de Usuários (/users).*

![Figura 16.2b — Containers, Builder de Imagens Kiri e Templates Efêmeros (/containers).](assets/png/36-admin-containers-builder.png)
*Figura 16.2b — Containers, Builder de Imagens Kiri e Templates Efêmeros (/containers).*

![Figura 16.3 — Admin Operações & Config (/artifacts): Load Balancing e Validação com IA Configurável testada ao vivo.](assets/png/37-admin-operations-ai-config.png)
*Figura 16.3 — Admin Operações & Config (/artifacts): Load Balancing e Validação com IA Configurável testada ao vivo.*

![Figura 16.4 — Admin Trilha Global de Auditoria (/logs) e controle de API Tokens.](assets/png/38-admin-audit-tokens.png)
*Figura 16.4 — Admin Trilha Global de Auditoria (/logs) e controle de API Tokens.*

### Figura 16.5 — Storyboard do Fluxo Completo (GIF 04): Administração, Containers Kiri e IA Configurável

![Quadro 1: Visão geral de telemetria no Admin Dashboard.](assets/png/storyboards/sb-gif4-1.png)
*Quadro 1: Visão geral de telemetria no Admin Dashboard.*

![Quadro 2: Gestão de containers e templates efêmeros Kiri.](assets/png/storyboards/sb-gif4-2.png)
*Quadro 2: Gestão de containers e templates efêmeros Kiri.*

![Quadro 3: Teste de conexão e ajuste do provedor de IA.](assets/png/storyboards/sb-gif4-3.png)
*Quadro 3: Teste de conexão e ajuste do provedor de IA.*

![Quadro 4: Monitoramento de agentes conectados na frota.](assets/png/storyboards/sb-gif4-4.png)
*Quadro 4: Monitoramento de agentes conectados na frota.*

---

<a id="cap-17"></a>
## Capítulo 17 — Responsividade (5 Viewports: 1920px a 360px), WCAG AA e Hardening

> **Rota / Serviço:** `Portal (:5173) & Torre Admin (:4001) em 5 Viewports · Dark & Light` · **Público:** QA de Interface, Segurança e Usuários Móveis  
> **Objetivo:** Comprovar ausência total de quebras visuais ou overflow horizontal nos 5 viewports (1920×1080, 1366×768, 1024×768, 768×1024, 360×800) nos temas Obsidian Dark e Swiss Light.

Na Wave 4, toda a superfície do Portal (:5173) e da Torre Admin (:4001) foi auditada sistematicamente nos dois temas (Obsidian Dark #000000 e Swiss Technical Light #fafafa) em 5 resoluções de referência: Desktop Full HD (1920×1080), Notebook Padrão (1366×768), Tablet Paisagem / Topbar Torre (1024×768), Tablet Retrato (768×1024) e Smartphone Compacto (360×800).

No aspecto de segurança, as respostas Nginx aplicam X-Content-Type-Options: nosniff, X-Frame-Options: SAMEORIGIN, Referrer-Policy: strict-origin-when-cross-origin e compressão gzip; o backend aplica rate limits granulares por camada (autenticação 10/15min, mutações pesadas 120/min, leituras 600/min), assinaturas HMAC/JWT para mídia de evidências e sanitização automática de variáveis sensíveis (JWT_SECRET, AGENT_TOKEN) antes de iniciar processos filhos do Playwright.

### Checklist de Responsividade e Segurança Validado Automaticamente

| Critério Auditado | Escopo Coberto | Mecanismo Implementado | Status Verificado |
| --- | --- | --- | --- |
| Zero Overflow Horizontal | 1920×1080 · 1366×768 · 1024×768 · 768×1024 · 360×800 (Dark + Light) | Rail Ctrl+B, Topbar T5 >=1024px, gavetas <TechnicalDialog> e overflow-x: clip. | 0 overflows detectados |
| Zero Erros em Runtime | Console do navegador + Exceções JS não tratadas | Limpeza de memória, cache TanStack Query e Socket.IO com exec:unwatch. | 0 console errors · 0 pageerrors |
| Paleta & Acessibilidade | Obsidian Dark (#000000) + Swiss Light (#fafafa) | Tokens Overclock ADE idênticos (SHA-256), WCAG AA, zero roxo/violeta/índigo. | 100% conforme |
| Hardening de Mídia & API | Fixtures QA, Streams, Artefatos e Containers | Zero innerHTML dinâmico nas fixtures, URIs assinadas e no-new-privileges:true. | 100% conforme |

> **Navegação mobile sem cortes:** Em telas de 360px, a barra lateral transforma-se em gaveta deslizante acessível pelo botão de menu no topo, mantendo acessíveis todas as rotinas do Portal e do Admin.

![Figura 17.1a — Portal Principal goState em viewport 360×800 sem overflow.](assets/png/39-mobile-portal-360.png)
*Figura 17.1a — Portal Principal goState em viewport 360×800 sem overflow.*

![Figura 17.1b — Console Administrativo goState em viewport 360×800 sem overflow.](assets/png/40-mobile-admin-360.png)
*Figura 17.1b — Console Administrativo goState em viewport 360×800 sem overflow.*

---

<a id="cap-18"></a>
## Capítulo 18 — Benchmarks de Stress/Carga, Validação Wave 4, Endpoints e Troubleshooting

> **Rota / Serviço:** `scripts/stress-load-suite.mjs · /api/* · Socket.IO exec:watch/unwatch` · **Público:** Engenheiro SDET, DevOps, SRE e Arquitetura  
> **Objetivo:** Apresentar os números reais obtidos sob carga em Kiri Compose, consolidar os contratos REST/Socket.IO (incluindo cap FIFO=4 do Multi-Watch) e orientar diagnósticos.

Para comprovar que o goState opera com estabilidade sob pressão real, a suíte automatizada scripts/stress-load-suite.mjs executou rajadas simultâneas de autoria guiada, inspeção de seletores e validação por IA, rajadas concorrentes de leitura (QA Hub, rotinas Essence, busca global e pulse), saturação paralela Playwright em múltiplos slots e disparo simultâneo de containers efêmeros com gravação de vídeo .webm e streaming ao vivo.

Na Wave 4 (Overclock ADE Cockpit), a bateria de verificação adicionou testes reais Engine.IO v4 de cap FIFO (máximo 4 salas exec:watch por socket e exec:unwatch), paridade SHA-256 de tokens entre Portal e Torre Admin, e auditoria E2E nos 5 viewports em Obsidian Dark e Swiss Light com zero erros de runtime.

### Resultados Reais da Campanha de Stress, Carga e Validação Wave 4

| Campanha / Suíte | Volume / Carga Executada | Taxa de Aprovação / 5xx | Métricas Reais Coletadas |
| --- | --- | --- | --- |
| Autoria, Seletores & IA sob Carga | 36 requisições concorrentes (inspect-selectors, validate-case, ai-validate, preview) | 36/36 HTTP 2xx · 0 erros 5xx | p50: 105.77 ms · p95: 606.03 ms · 58.75 req/s |
| Leituras Concorrentes (Portal & Hub) | 120 requisições concorrentes (essence-routines, qa-hub/summary, search, pulse) | 120/120 HTTP 2xx · 0 erros 5xx | p50: 230.49 ms · p95: 457.04 ms · 234.6 req/s |
| Saturação Paralela Playwright | 8 execuções Web + API concorrentes (lote paralelo 3x) | 8/8 aprovadas · 0 falhas | Wall time: 12224 ms · Média/execução: 3951 ms |
| Efêmeros Simultâneos c/ Vídeo .webm | 2 containers gostate-eph-* com video_enabled: true | 100% aprovados · 0 órfãos restantes | Wall: 6270 ms · Frames ao vivo recebidos · Auto-destruídos: true |
| Testes Unitários & Integração (Wave 4) | 20 testes backend (incl. wave4-socket.test.cjs) + 7 testes agent (Node v22.16.0) | 27/27 aprovados (100%) | Builds TypeScript/Vite dos 4 pacotes: exit 0 |
| Auditoria E2E em Browser Real (Wave 4) | Portal (:5173) + Torre Admin (:4001) em 5 viewports × 2 temas + Vídeo .webm | 0 erros console · 0 overflows · Vídeo HTTP 200 (videoWidth=800px) | 42 capturas reais + 16 storyboards + 4 GIFs animados válidos |

> **Guia rápido de endpoints essenciais (REST + Socket.IO):** Autoria & IA: POST /api/qa-authoring/inspect-selectors, POST /api/qa-authoring/validate-case, GET|PUT /api/qa-authoring/ai-config, POST /api/qa-authoring/ai-validate, GET /api/qa-authoring/essence-routines, POST /api/qa-authoring/from-essence-routine. Execução & Efêmeros: POST /api/executions, POST /api/batches, GET /api/executions/:id (com ephemeral_name), GET /api/containers, Socket.IO exec:watch ({ execId, includeScript }) / exec:unwatch / exec:live / agent:inspect_url. CI/CD & Hub: POST /api/cicd/trigger, GET /api/cicd/batches/:id/junit.xml, GET /api/cicd/badges/:projectId.svg, POST /api/qa-hub/sync.

> **Troubleshooting rápido para operadores:** Se nenhum agente aparecer online, verifique "kiri compose ps" e garanta que iniciar-kiri.ps1 está ativo. Em caso de manutenção no banco SQLite local na máquina host, utilize Node v22 LTS para compatibilidade ABI nativa com better-sqlite3.

---

## Fluxos Animados Reais (GIFs em `docs/manual-completo/assets/`)

1. `01-criacao-guiada-seletores-ia.gif` — Criação guiada, rotinas Essence, inspetor DOM e IA
![GIF 01](assets/01-criacao-guiada-seletores-ia.gif)

2. `02-execucao-efemera-video-ao-vivo.gif` — Execução efêmera, stream ao vivo e vídeo `.webm`
![GIF 02](assets/02-execucao-efemera-video-ao-vivo.gif)

3. `03-reexecucao-base-paralela-evidencias.gif` — QA Hub, base editável, lotes paralelos e evidências
![GIF 03](assets/03-reexecucao-base-paralela-evidencias.gif)

4. `04-admin-ia-containers-operacao.gif` — Administração, containers Kiri e IA configurável
![GIF 04](assets/04-admin-ia-containers-operacao.gif)

*Ativos animados verificados:* 01-criacao-guiada-seletores-ia.gif (494 KB · 5 quadros) · 02-execucao-efemera-video-ao-vivo.gif (452 KB · 5 quadros) · 03-reexecucao-base-paralela-evidencias.gif (512 KB · 5 quadros) · 04-admin-ia-containers-operacao.gif (357 KB · 4 quadros)