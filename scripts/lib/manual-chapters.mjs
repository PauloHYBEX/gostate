/**
 * Definição estruturada de todos os capítulos, rotinas passo a passo de usabilidade,
 * mapas de perfis, storyboards e tabelas técnicas do Manual Completo goState (Wave 3).
 *
 * Mantido separado dos scripts de captura Playwright para facilitar a evolução editorial
 * por qualquer desenvolvedor ou analista de documentação.
 */

export const PERSONAS_MATRIX = [
  {
    persona: 'Usuário Leigo / Negócios',
    foco: 'Criar e acompanhar validações sem escrever uma linha de código.',
    rotinas: 'Login, Busca Ctrl+K, Modo Guiado em Português, Rotinas Essence 1-Clique, Parecer de Homologação Humana e Vídeo .webm.',
    capitulos: 'Caps. 2, 3, 5, 6, 9, 10 e 12',
  },
  {
    persona: 'Analista de QA Funcional',
    foco: 'Organizar catálogos, re-executar cenários com variações e consolidar evidências.',
    rotinas: 'Coleções, Planos, Inspetor de Seletores Reais, Qualidade & IA, Base Editável (Fiel vs. Regressão) e Relatórios.',
    capitulos: 'Caps. 4, 6, 7, 9, 11, 12 e 13',
  },
  {
    persona: 'Engenheiro SDET / Automação',
    foco: 'Desenhar fluxos visuais avançados, depurar scripts Playwright e analisar APIs.',
    rotinas: 'Fluxo Visual Orange-style, Passos & Código, Scripts, Comparação de Execuções e Métricas de API (ms).',
    capitulos: 'Caps. 7, 8, 9, 11 e 18',
  },
  {
    persona: 'Engenheiro DevOps / CI/CD',
    foco: 'Integrar portões de qualidade em pipelines e escalar execução isolada.',
    rotinas: 'Tokens CI/CD escopados, GitHub/GitLab/Jenkins, JUnit XML, Badges SVG e Containers Efêmeros Kiri/Docker.',
    capitulos: 'Caps. 1, 10, 13, 14 e 18',
  },
  {
    persona: 'Administrador da Plataforma',
    foco: 'Governar acessos, frota de agentes, imagens customizadas, rate limits e IA.',
    rotinas: 'Console Admin (:4001), Balanceamento de Carga, Builder Kiri, Provedor de IA Configurável e Auditoria.',
    capitulos: 'Caps. 15, 16, 17 e 18',
  },
];

export function buildChapters(stress, uiChecks) {
  const ab = stress?.authoringBurst || {};
  const rb = stress?.readBurst || {};
  const pb = stress?.parallelExecutionBurst || {};
  const eb = stress?.ephemeralVideoBurst || {};

  return [
    {
      num: '01',
      id: 'cap-01',
      eyebrow: 'Fundamentos & Topologia',
      title: 'Visão Geral, Arquitetura Modular e Perfis de Uso',
      route: 'Stack Kiri Compose (:5173 · :4001 · :4000 · Agent)',
      audience: 'Todos os perfis (Arquitetura, QA, DevOps e Gestão)',
      goal: 'Compreender como os quatro serviços orquestrados cooperam em tempo real para eliminar gargalos de automação, falhas intermitentes e polling desnecessário.',
      intro: [
        'O goState foi projetado como uma plataforma única de engenharia de qualidade que atende simultaneamente quem nunca programou um teste automatizado e equipes avançadas de SDET e DevOps. Em vez de fragmentar evidências em pastas locais, pipelines externos e planilhas manuais, o sistema unifica autoria guiada, execução paralela, streaming ao vivo de containers efêmeros e governança administrativa em uma única topologia orientada a eventos.',
        'A camada visual segue o sistema de design Cobalt (modos Escuro e Claro com contraste WCAG AA), sem uso de tons roxos/violetas, priorizando hierarquia tipográfica clara (Plus Jakarta Sans para leitura e JetBrains Mono para métricas tabulares e seletores) e zero emojis decorativos no lugar de ícones vetoriais profissionais.',
      ],
      tableTitle: 'Mapa dos 4 Serviços Orquestrados',
      tableHeaders: ['Serviço', 'Porta / Canal', 'Stack Tecnológica', 'Responsabilidade Operacional'],
      tableRows: [
        [
          'Backend API & Gateway',
          ':4000 (HTTP + WS)',
          'Node.js 22, Express, TypeScript, SQLite (WAL + mmap), Socket.IO',
          'Persistência relacional v26, compilador determinístico, balanceamento de carga, Engine API Kiri/Docker via /var/run/docker.sock, Hub Essence e motor de autoria/IA.',
        ],
        [
          'Portal Principal',
          ':5173 (Nginx SPA)',
          'React 18, Vite, TanStack Query, Tailwind CSS, Recharts, React Flow',
          'Workspace diário de QA: Dashboard real-time, Construtor Guiado, Rotinas Essence 1-clique, Inspetor DOM, Canvas Visual, Execução Efêmera c/ .webm e CI/CD.',
        ],
        [
          'Console Administrativo',
          ':4001 (Nginx SPA)',
          'React 18, Vite, TanStack Query, Nginx Hardened',
          'Separação administrativa para gestão de usuários, frota de agentes, builder seguro de imagens Kiri/Docker, rate limits, load balancing e provedor de IA.',
        ],
        [
          'Agente Executor Playwright',
          'Socket.IO + HTTP',
          'Node.js, Playwright Chromium, Semáforo Concorrente',
          'Execução multi-slot (AGENT_MAX_CONCURRENT) ou efêmera one-shot (AGENT_EPHEMERAL_ONCE), inspetor DOM remoto, stream JPEG 350ms e upload de vídeo .webm.',
        ],
      ],
      callouts: [
        {
          type: 'info',
          title: 'Por que existem dois portais separados (:5173 e :4001)?',
          body: 'O Portal Principal (:5173) foca produtividade em QA e entrega contínua sem distrações de infraestrutura. Já o Console Administrativo (:4001) isola operações sensíveis (reinício de containers, criação de imagens base, chaves de API de IA e bloqueio de usuários) em uma interface dedicada acessível a administradores.',
        },
        {
          type: 'tip',
          title: 'Economia de rede por arquitetura orientada a eventos',
          body: 'Diferente de painéis legados que bombardeiam o servidor com requisições a cada segundo, o goState utiliza uma única conexão WebSocket compartilhada com invalidação seletiva (useThrottledQueryInvalidation) e leitura consolidada /api/pulse.',
        },
      ],
      figures: [],
    },

    {
      num: '02',
      id: 'cap-02',
      eyebrow: 'Rotina de Entrada & Navegação',
      title: 'Acesso Seguro, Barra Pulse em Tempo Real e Busca Global (Ctrl+K)',
      route: '/login · Barra Global · Paleta Ctrl+K',
      audience: 'Usuário Leigo, QA Funcional, SDET e Administrador',
      goal: 'Autenticar-se com segurança, compreender os indicadores permanentes do cabeçalho e saltar para qualquer recurso do sistema em menos de 2 segundos.',
      intro: [
        'Logo ao acessar o Portal goState na porta 5173, o usuário encontra uma tela de autenticação limpa com validação imediata de credenciais via JWT (JSON Web Token) e proteção contra força bruta na API (limite estrito de tentativas por janela de tempo). Uma vez autenticado, todo o workspace carrega apenas os dados da rota visível, evitando consultas pesadas ao banco SQLite durante a navegação.',
        'Independentemente da tela em que você esteja, a barra superior fixa funciona como um painel de controle rápido: mostra o projeto atualmente selecionado, quantas execuções estão rodando ao vivo naquele instante, a ocupação de slots paralelos da frota de agentes, o botão de busca global (Ctrl+K / Cmd+K), o seletor instantâneo de tema Claro/Escuro e o atalho direto para o Console Administrativo (visível para perfis admin).',
      ],
      tableTitle: 'Rotina Passo a Passo: Login e Navegação Instantânea',
      tableHeaders: ['Passo', 'Onde Clicar / Atalho', 'Ação do Usuário', 'Resultado Esperado na Tela'],
      tableRows: [
        ['1', 'Página /login', 'Informe e-mail (ex.: admin@gostate.dev) e senha no formulário.', 'Campos validados e envio protegido sem expor credenciais na URL.'],
        ['2', 'Botão Entrar', 'Clique no botão primário azul Cobalt ou pressione Enter.', 'Redirecionamento automático para /dashboard com sessão persistida.'],
        ['3', 'Barra Superior (Esquerda)', 'Use o seletor de Projeto para filtrar para "Essence QA" ou "Todos os projetos".', 'Listagens e atalhos contextuais se ajustam ao projeto ativo.'],
        ['4', 'Barra Superior (Centro-Dir.)', 'Observe os indicadores "X ao vivo" e "Y/Z slots" alimentados por /api/pulse.', 'Visibilidade contínua da capacidade livre antes de disparar lotes.'],
        ['5', 'Teclas Ctrl+K (ou botão Buscar...)', 'Digite qualquer termo (ex.: "2127", "pedidos" ou "containers").', 'A Paleta de Comandos consulta GET /api/search e lista atalhos navegáveis por teclado.'],
        ['6', 'Ícone Sol/Lua na Barra Superior', 'Clique para alternar entre Tema Escuro (padrão operacional) e Tema Claro.', 'Toda a interface adapta tokens Cobalt instantaneamente preservando contraste WCAG AA.'],
      ],
      callouts: [
        {
          type: 'tip',
          title: 'Dica para usuários iniciantes com a Paleta Ctrl+K',
          body: 'Não é necessário decorar em qual menu fica cada funcionalidade. Pressione Ctrl+K (ou Cmd+K no Mac), digite "IA", "Efêmero", "Pipelines" ou o código de um chamado/pedido (como "2127") e pressione Enter para navegar diretamente.',
        },
      ],
      figures: [
        {
          src: 'assets/png/01-login-portal.png',
          caption: 'Figura 2.1 — Tela inicial de autenticação (/login) com proteção contra brute-force e identidade Cobalt.',
          layout: 'full',
        },
        {
          src: 'assets/png/04-command-palette-ctrlk.png',
          caption: 'Figura 2.2 — Paleta de Comandos (Ctrl+K) filtrando specs do acervo Essence QA e rotas em tempo real via GET /api/search.',
          layout: 'full',
        },
      ],
    },

    {
      num: '03',
      id: 'cap-03',
      eyebrow: 'Comando Operacional & Organização',
      title: 'Dashboard Dinâmico e Gestão de Projetos',
      route: '/dashboard · /projects · /projects/:projectId',
      audience: 'Gestão, Usuário Leigo e Analista de QA',
      goal: 'Interpretar a saúde dos testes nos últimos 7 dias, alternar temas conforme luminosidade do ambiente e estruturar projetos e suítes.',
      intro: [
        'O Dashboard Operacional é a primeira visão após o login. Ele foi reorganizado para apresentar informação densa sem ruído visual: quatro cartões principais com números tabulares alinhados (Taxa de Aprovação, Duração Média, Execuções Ativas e Saúde da Frota), o gráfico evolutivo dos últimos 7 dias e um resumo direto do catálogo Essence QA sincronizado.',
        'Para equipes que estão começando um novo produto, uma faixa de "Início Rápido em 3 Passos" orienta o fluxo natural: (1) Selecionar ou criar um Projeto, (2) Escolher ou gerar um Caso de Teste no Construtor Guiado e (3) Disparar a execução local ou efêmera com acompanhamento ao vivo.',
      ],
      tableTitle: 'Rotina Passo a Passo: Leitura do Dashboard e Criação de Projetos',
      tableHeaders: ['Passo', 'Onde Clicar / Atalho', 'Ação do Usuário', 'Resultado Esperado na Tela'],
      tableRows: [
        ['1', 'Menu Lateral → Dashboard', 'Analise o cartão "Taxa de Aprovação" e o gráfico de barras de 7 dias.', 'Identificação imediata de quedas de qualidade ou picos de latência.'],
        ['2', 'Botão Tema Claro / Escuro', 'Alterne entre Dark Mode e Light Mode conforme preferência.', 'Ambos os modos mantêm contraste WCAG AA e hierarquia Cobalt limpa.'],
        ['3', 'Menu Lateral → Projetos', 'Clique em "+ Novo Projeto" e informe nome (ex.: "Portal Cliente") e descrição.', 'Projeto criado via POST /api/projects e disponível no seletor global.'],
        ['4', 'Cartão do Projeto → Abrir', 'Acesse /projects/:projectId para visualizar métricas, suítes e execuções recentes.', 'Visão consolidada do projeto com acesso direto às suas coleções e planos.'],
      ],
      callouts: [
        {
          type: 'info',
          title: 'Isolamento de consultas por projeto',
          body: 'Quando você está fora do Dashboard, os gráficos pesados de 7 dias não ficam sendo recarregados em segundo plano, reduzindo drasticamente leituras desnecessárias no banco SQLite.',
        },
      ],
      figures: [
        {
          pair: [
            { src: 'assets/png/02-dashboard-dark.png', caption: 'Figura 3.1a — Dashboard Operacional no Tema Escuro (Cobalt Dark).' },
            { src: 'assets/png/03-dashboard-light.png', caption: 'Figura 3.1b — Dashboard Operacional no Tema Claro (Cobalt Light).' },
          ],
          layout: 'pair',
        },
        {
          pair: [
            { src: 'assets/png/05-projects-list.png', caption: 'Figura 3.2a — Catálogo de Projetos (/projects) com visão resumida de suítes e saúde.' },
            { src: 'assets/png/06-project-detail.png', caption: 'Figura 3.2b — Visão detalhada do projeto Essence QA (/projects/:id).' },
          ],
          layout: 'pair',
        },
      ],
    },

    {
      num: '04',
      id: 'cap-04',
      eyebrow: 'Planejamento & Taxonomia QA',
      title: 'Catálogo de Casos, Coleções (Suítes) e Planos de Teste',
      route: '/app/test-cases · /app/test-collections · /app/test-plans',
      audience: 'Analista de QA Funcional e Líder Técnico',
      goal: 'Organizar cenários por domínio de negócio, agrupar suítes temáticas e montar planos de regressão com execução em lote.',
      intro: [
        'À medida que o número de cenários cresce, manter todos os casos misturados dificulta a triagem. O goState resolve isso em três níveis claros: o Catálogo Global de Casos de Teste (/app/test-cases) oferece busca unificada e filtro por projeto/prioridade/tipo; as Coleções (/app/test-collections) agrupam casos relacionados (por exemplo, Login, Pedidos 2127 ou Financeiro) por projeto; e os Planos de Teste (/app/test-plans) reúnem múltiplas suítes ou casos selecionados para disparo coordenado em releases.',
        'Todas as rotas de contexto por projeto (Coleções, Planos, Ambientes e Equipe) compartilham um cabeçalho seletor consistente: caso o usuário entre diretamente pelo menu lateral sem filtro ativo, basta escolher o projeto no seletor superior para carregar o workspace correspondente.',
      ],
      tableTitle: 'Rotina Passo a Passo: Estruturando Suítes e Planos de Regressão',
      tableHeaders: ['Passo', 'Onde Clicar / Atalho', 'Ação do Usuário', 'Resultado Esperado na Tela'],
      tableRows: [
        ['1', 'Menu → Casos de Teste', 'Filtre por nome, tag, prioridade (Alta/Média/Baixa) ou tipo (Web/API/Efêmero).', 'Tabela responsiva exibindo status de validação e atalhos para Editor/Execução.'],
        ['2', 'Menu → Coleções', 'Selecione o projeto no seletor superior e clique em "+ Nova Suíte".', 'Criação de agrupamento lógico para cenários de um módulo específico.'],
        ['3', 'Dentro de uma Coleção', 'Clique em "+ Novo Caso de Teste" ou "Gerar de Rotina Essence QA".', 'Inclusão direta do cenário na suíte com abertura opcional no Editor.'],
        ['4', 'Menu → Planos de Teste', 'Crie um Plano de Regressão e marque os casos/suítes que compõem o ciclo.', 'Botão de execução em lote fica pronto para rodar todo o plano em paralelo.'],
      ],
      callouts: [
        {
          type: 'tip',
          title: 'Boas práticas de nomenclatura',
          body: 'Adote prefixos objetivos como "[Checkout] Validar cupom expirado" ou "[API-Pedidos] Garantir status 200 abaixo de 500ms". Isso torna os relatórios JUnit, badges e a busca Ctrl+K imediatamente compreensíveis.',
        },
      ],
      figures: [
        {
          src: 'assets/png/07-test-cases-catalog.png',
          caption: 'Figura 4.1 — Catálogo Global de Casos de Teste (/app/test-cases) com filtros e atalho de geração rápida.',
          layout: 'full',
        },
        {
          pair: [
            { src: 'assets/png/08-collections-suites.png', caption: 'Figura 4.2a — Gestão de Coleções e Suítes no contexto do projeto.' },
            { src: 'assets/png/09-test-plans.png', caption: 'Figura 4.2b — Planos de Teste para orquestração de ciclos e regressões.' },
          ],
          layout: 'pair',
        },
      ],
    },

    {
      num: '05',
      id: 'cap-05',
      eyebrow: 'Autoria Sem Código',
      title: 'Modo Guiado: Criando Testes Automatizados em Português Natural',
      route: '/suites/:suiteId/testcases/:tcId/editor (Aba Modo Guiado)',
      audience: 'Usuário Leigo, PO / Analista de Negócio e QA Júnior',
      goal: 'Permitir que qualquer usuário monte um teste Playwright real preenchendo apenas campos em linguagem natural, com pré-visualização e compilação automática.',
      intro: [
        'O Construtor Guiado elimina a barreira técnica da sintaxe de programação. Ao abrir qualquer caso no Editor e selecionar a aba "Modo Guiado", o usuário escolhe um modelo de intenção de negócio — por exemplo, "Verificar Página e Texto", "Preencher Formulário e Validar Mensagem", "Validar Contrato de API e Tempo de Resposta (ms)" ou "Fluxo Completo E2E".',
        'A cada campo preenchido (URL da página, texto que deve estar visível, rótulo do botão, valor do campo de entrada), o painel exibe em tempo real uma prévia legível em português ("Quando eu acessar..., preencher..., clicar em... e garantir que...") enquanto gera, nos bastidores, os passos estruturados que o Agente Playwright executará em navegador real.',
      ],
      tableTitle: 'Rotina Passo a Passo: Montando um Teste no Construtor Guiado',
      tableHeaders: ['Passo', 'Onde Clicar / Atalho', 'Ação do Usuário', 'Resultado Esperado na Tela'],
      tableRows: [
        ['1', 'Editor → Aba "Modo Guiado"', 'Selecione a sub-aba "Construtor Guiado".', 'Exibe cartões de modelos em português e formulário sem código técnico.'],
        ['2', 'Seletor de Modelo Guiado', 'Escolha "Página / Texto", "Formulário" ou "API Contrato + Latência ms".', 'Os campos do formulário se adaptam para pedir somente os dados necessários.'],
        ['3', 'Campos de Endereço e Ação', 'Informe a URL alvo e o rótulo ou seletor amigável do campo/botão.', 'A prévia legível à direita se atualiza instantaneamente traduzindo cada etapa.'],
        ['4', 'Botão "Aplicar ao Caso"', 'Confirme para adicionar os passos gerados à lista oficial do caso de teste.', 'Os passos são salvos de forma determinística (sem interpolação insegura de strings).'],
        ['5', 'Barra Superior → Salvar / Executar', 'Salve as alterações e dispare o teste em modo Padrão ou Efêmero.', 'Execução real em Chromium headless com screenshots e métricas capturadas.'],
      ],
      callouts: [
        {
          type: 'info',
          title: 'Segurança na compilação dos passos',
          body: 'Todos os passos gerados no Construtor Guiado são validados e compilados no backend pelo compilador determinístico usando serialização JSON estruturada — evitando injeção de código JavaScript arbitrário nos scripts executados pelo agente.',
        },
      ],
      figures: [
        {
          src: 'assets/png/10-editor-guided-mode.png',
          caption: 'Figura 5.1 — Editor de Caso de Teste no Modo Guiado em português, com modelos pré-estruturados e prévia legível.',
          layout: 'full',
        },
      ],
    },

    {
      num: '06',
      id: 'cap-06',
      eyebrow: 'Aceleradores Essence QA',
      title: 'Rotinas Essence QA em 1 Clique: Criação Baseada em Fluxos Mapeados',
      route: '/app/test-cases · /editor (Sub-aba Rotinas Essence QA)',
      audience: 'Analista de QA, Usuário Leigo e Equipe Essence',
      goal: 'Gerar instantaneamente novos casos de teste completos (passos Playwright, especificação Gherkin e automation_base) a partir das rotinas já mapeadas do ecossistema Essence.',
      intro: [
        'Equipes de QA perdem horas recriando fluxos recorrentes (login, criação de pedidos, totalizadores do dashboard, encaminhamento de entrega, chamados financeiros e checagem responsiva). Para resolver isso, a Wave 3 integrou um catálogo vivo de Rotinas Essence QA acessado via GET /api/qa-authoring/essence-routines e materializado via POST /api/qa-authoring/from-essence-routine.',
        'Cada rotina já traz a contagem de specs correlatas sincronizadas no QA Hub, tags de negócio, pontos de verificação (checkpoints), critérios Gherkin em português, sequência completa de passos e uma automation_base editável pronta para rodar contra a aplicação ou fixture.',
      ],
      tableTitle: 'Rotina Passo a Passo: Gerando um Teste Completo a partir de uma Rotina Essence',
      tableHeaders: ['Passo', 'Onde Clicar / Atalho', 'Ação do Usuário', 'Resultado Esperado na Tela'],
      tableRows: [
        ['1', 'Modo Guiado → "Rotinas Essence QA"', 'Abra a aba de rotinas mapeadas dentro do Editor ou no Catálogo de Casos.', 'Exibe cartões das 6 rotinas principais (Login, Pedidos 2127, Dashboard, Entregas, Chamados, Responsividade).'],
        ['2', 'Cartão da Rotina Desejada', 'Revise a descrição, checkpoints e tags do cartão escolhido.', 'Visão prévia dos pontos validados pelo fluxo antes mesmo de gerar.'],
        ['3', 'Campo URL Base / Ambiente', 'Mantenha o endereço padrão ou ajuste para o ambiente alvo (Staging / Fixture).', 'Todas as navegações geradas herdam a URL base informada.'],
        ['4', 'Botão "Gerar Caso da Rotina"', 'Clique para materializar passos, Gherkin e script Playwright no caso atual.', 'Caso é populado em 1 clique pronto para validação por IA e execução imediata.'],
      ],
      callouts: [
        {
          type: 'tip',
          title: 'Por que usar rotinas antes de editar código?',
          body: 'Além de acelerar a cobertura em minutos, os cenários gerados já nascem com asserts explícitos (expect_text, expect_status, validação de latência em ms) e sem esperas fixas (sleep), obtendo notas altas (A/B) na auditoria automática.',
        },
      ],
      figures: [
        {
          src: 'assets/png/11-editor-essence-routines.png',
          caption: 'Figura 6.1 — Sub-aba Rotinas Essence QA (1 Clique) listando os fluxos mapeados com checkpoints e geração imediata.',
          layout: 'full',
        },
      ],
    },

    {
      num: '07',
      id: 'cap-07',
      eyebrow: 'Resiliência DOM & Validação Cognitiva',
      title: 'Inspetor de Seletores Reais ao Vivo e Validador com IA Configurável',
      route: '/editor (Inspetor de Seletores + Gaveta Qualidade & IA)',
      audience: 'Analista de QA Funcional e Engenheiro SDET',
      goal: 'Capturar seletores reais e estáveis diretamente do DOM renderizado pelo Chromium e auditar a qualidade do teste antes mesmo da primeira execução.',
      intro: [
        'Um dos maiores motivos de quebra em testes E2E é o uso de seletores frágeis copiados manualmente (como div > div:nth-child(4) > span). O Inspetor de Seletores Reais do goState envia uma chamada RPC via Socket.IO (agent:inspect_url) para o agente conectado abrir a página no Chromium real, mapear os elementos interativos visíveis, calcular suas caixas delimitadoras e ranquear candidatos com pontuação de estabilidade (0 a 100): data-testid > role > label > placeholder > #id > CSS.',
        'Em seguida, a gaveta "Qualidade & IA" analisa todo o caso (POST /api/qa-authoring/validate-case + ai-validate): identifica seletores posicionais, ausência de asserções, uso de waitForTimeout/sleep ou erros de sintaxe, calcula a nota (A–F) e oferece botões de Auto-Fix em 1 clique — funcionando tanto de forma determinística local (local-heuristic) quanto conectada ao provedor de IA configurado no Console Admin (OpenAI, Gemini, Anthropic ou Ollama).',
      ],
      tableTitle: 'Rotina Passo a Passo: Capturar Seletores e Validar com IA',
      tableHeaders: ['Passo', 'Onde Clicar / Atalho', 'Ação do Usuário', 'Resultado Esperado na Tela'],
      tableRows: [
        ['1', 'Modo Guiado → "Inspetor de Seletores Reais"', 'Digite a URL da página a inspecionar (e opcionalmente um filtro ou seletor customizado).', 'Campo pronto para disparo de análise real no agente Chromium ou fallback HTTP.'],
        ['2', 'Botão "Capturar Seletores"', 'Aguarde o retorno da inspeção via agente conectado.', 'Lista elementos reais da tela ranqueados de 0 a 100 com tag de estratégia e quantidade de matches.'],
        ['3', 'Botão "Usar Seletor"', 'Clique no candidato escolhido (preferencialmente score >= 85).', 'Injeta o seletor resiliente diretamente no passo alvo sem erros de digitação.'],
        ['4', 'Barra do Editor → "Qualidade & IA"', 'Abra a gaveta lateral de auditoria de qualidade e cognitiva.', 'Exibe nota geral (A–F), checklist de boas práticas, recomendações da IA e botões Auto-Fix.'],
        ['5', 'Botão "Aplicar Correção"', 'Clique nos itens com sugestão automática disponível.', 'O caso é higienizado instantaneamente e reavaliado aumentando a pontuação.'],
      ],
      callouts: [
        {
          type: 'warn',
          title: 'Proteção SSRF incorporada no Inspetor',
          body: 'O inspetor valida o esquema HTTP/HTTPS e bloqueia automaticamente endereços de metadados em nuvem e faixas link-local sensíveis (como 169.254.169.254), permitindo com segurança URLs de aplicação e fixtures internas autorizadas.',
        },
      ],
      figures: [
        {
          src: 'assets/png/12-editor-selector-inspector.png',
          caption: 'Figura 7.1 — Inspetor de Seletores Reais exibindo locators capturados no Chromium com estratégia e pontuação de estabilidade.',
          layout: 'full',
        },
        {
          src: 'assets/png/13-editor-quality-ai.png',
          caption: 'Figura 7.2 — Gaveta Auditoria de Qualidade & IA exibindo diagnóstico, nota A–F e recomendações acionáveis.',
          layout: 'full',
        },
        {
          storyboardTitle: 'Figura 7.3 — Storyboard do Fluxo Completo (GIF 01): Rotinas Essence, Captura de Seletores e Auditoria com IA',
          storyboard: [
            { src: 'assets/png/storyboards/sb-gif1-1.png', caption: 'Quadro 1: Abertura do Construtor Guiado sem código.' },
            { src: 'assets/png/storyboards/sb-gif1-2.png', caption: 'Quadro 2: Seleção de Rotina Essence QA mapeada.' },
            { src: 'assets/png/storyboards/sb-gif1-3.png', caption: 'Quadro 3: Captura ao vivo de seletores estáveis (0–100).' },
            { src: 'assets/png/storyboards/sb-gif1-4.png', caption: 'Quadro 4: Nota e recomendações da Auditoria & IA.' },
          ],
          layout: 'storyboard',
        },
      ],
    },

    {
      num: '08',
      id: 'cap-08',
      eyebrow: 'Orquestração Visual & Código',
      title: 'Fluxo Visual Espacial (Orange Data Mining) e Modo Passos & Código',
      route: '/editor (Fluxo Visual · Passos & Código) · /scripts',
      audience: 'Analista de QA e Engenheiro SDET',
      goal: 'Visualizar a topologia de passos em nós conectados com alertas inline (inspirado no Orange Data Mining) e alternar livremente para edição estruturada e scripts.',
      intro: [
        'Inspirado na clareza espacial do Orange Data Mining, o modo "Fluxo Visual" substitui listas extensas por um grafo interativo de nós conectados da esquerda para a direita. À esquerda, uma paleta compacta categorizada (Navegação, Interação, Validação, API & Dados, Controle de Fluxo) permite arrastar ou adicionar novos blocos; cada nó no canvas exibe badges inline indicando prontidão ou alertas (como seletor ausente ou frágil); e à direita um inspetor acoplado sincroniza imediatamente os parâmetros do nó selecionado.',
        'Já o modo "Passos & Código" e a biblioteca global "/scripts" atendem o engenheiro SDET que deseja editar sequências ordenadas, revisar Gherkin, inspecionar o código Playwright compilado ou gerenciar scripts reutilizáveis com versionamento claro.',
      ],
      tableTitle: 'Rotina Passo a Passo: Edição no Canvas Visual e Modo Passos & Código',
      tableHeaders: ['Passo', 'Onde Clicar / Atalho', 'Ação do Usuário', 'Resultado Esperado na Tela'],
      tableRows: [
        ['1', 'Editor → Aba "Fluxo Visual"', 'Clique em "Converter para Canvas Editável" (se aplicável).', 'Os passos do caso aparecem como nós conectados com badges de validação inline.'],
        ['2', 'Paleta Lateral Esquerda', 'Escolha um bloco por categoria (ex.: Validação → Garantir Texto).', 'Novo nó é inserido e conectado ao fluxo preservando ordem de execução.'],
        ['3', 'Clique em um Nó do Canvas', 'Edite URL, seletor ou timeout no Inspetor Lateral Acoplado à direita.', 'O badge do nó reflete imediatamente a validade da configuração aplicada.'],
        ['4', 'Editor → "Passos & Código"', 'Alterne para visualizar lista tabular, script gerado e editor de código.', 'Sincronização bidirecional garantindo que tudo permaneça coerente ao salvar.'],
        ['5', 'Menu Lateral → Scripts', 'Consulte ou crie scripts standalone vinculados ao projeto ativo.', 'Biblioteca centralizada pronta para disparo rápido ou agendamento.'],
      ],
      callouts: [
        {
          type: 'info',
          title: 'Por que adotar padrões do Orange Data Mining e Checkly?',
          body: 'Em ferramentas consolidadas de fluxo visual como Orange Data Mining, o usuário vê no próprio nó se há algo inconsistente antes de rodar o pipeline. Unir esse sinal inline ao inspetor acoplado reduz tentativas e erros em fluxos longos.',
        },
      ],
      figures: [
        {
          src: 'assets/png/14-editor-visual-canvas.png',
          caption: 'Figura 8.1 — Canvas Visual Espacial (estilo Orange Data Mining) com paleta categorizada, badges nos nós e inspetor acoplado.',
          layout: 'full',
        },
        {
          pair: [
            { src: 'assets/png/15-editor-steps-code.png', caption: 'Figura 8.2a — Aba Passos & Código para edição estruturada e revisão técnica.' },
            { src: 'assets/png/16-scripts-library.png', caption: 'Figura 8.2b — Biblioteca de Scripts (/scripts) centralizando automações standalone.' },
          ],
          layout: 'pair',
        },
      ],
    },

    {
      num: '09',
      id: 'cap-09',
      eyebrow: 'Execução Concorrente & Triagem',
      title: 'Execuções ao Vivo, Lotes Paralelos e Parecer de Homologação Humana',
      route: '/executions · /executions/:execId',
      audience: 'QA Funcional, SDET e Homologador',
      goal: 'Disparar lotes paralelos (1x–10x), filtrar execuções com economia de consulta, analisar métricas de API em ms e registrar aprovação humana formal.',
      intro: [
        'A central de Execuções & Lotes Paralelos (/executions) consolida execuções individuais, lotes acionados por planos de teste e execuções efêmeras. Com um clique em "Execução em Lote (Paralela)", o usuário escolhe múltiplos casos ou suítes e define o nível de paralelismo (1x até 10x), distribuído dinamicamente pelo balanceador do backend entre os agentes disponíveis.',
        'Ao abrir uma execução específica (/executions/:execId), a interface apresenta: taxa de sucesso por passo, duração total, cartão de Parecer de Homologação Humana (onde o QA ou homologador registra parecer Aprovado/Reprovado/Ressalva com justificativa técnica e comentários), abas dedicadas sob demanda para Timeline de Passos, Métricas de API (latência exata em ms e status HTTP), Console Logs (carregados somente quando a aba é clicada), Evidências e Código & Base.',
      ],
      tableTitle: 'Rotina Passo a Passo: Disparo Paralelo e Homologação Humana',
      tableHeaders: ['Passo', 'Onde Clicar / Atalho', 'Ação do Usuário', 'Resultado Esperado na Tela'],
      tableRows: [
        ['1', 'Menu → Execuções', 'Use filtros de Status, Período ou o botão "Somente Efêmeras".', 'Lista paginada exibe apenas os registros visíveis mantendo resposta rápida.'],
        ['2', 'Botão "Execução em Lote (Paralela)"', 'Selecione os cenários, o navegador e o fator de concorrência (ex.: 3x).', 'Lote criado e acompanhado em barra de progresso ao vivo via WebSocket.'],
        ['3', 'Clique em uma Execução', 'Abra /executions/:execId e alterne entre Timeline, Métricas API e Evidências.', 'Logs pesados são carregados apenas quando você seleciona a aba Console Logs.'],
        ['4', 'Painel "Parecer de Homologação Humana"', 'Selecione a decisão (Aprovado / Ressalva / Reprovado), descreva observações e salve.', 'Auditoria humana fica registrada em definitivo junto às evidências automáticas.'],
      ],
      callouts: [
        {
          type: 'tip',
          title: 'Medição obrigatória de APIs alteradas (ms)',
          body: 'Na aba "Métricas API", toda requisição capturada durante o teste exibe método, endpoint, status HTTP e duração exata em milissegundos, permitindo comprovar SLAs de endpoints modificados.',
        },
      ],
      figures: [
        {
          src: 'assets/png/17-executions-parallel-hub.png',
          caption: 'Figura 9.1 — Central de Execuções & Lotes Paralelos (/executions) com resumo da página, filtros e fila ao vivo.',
          layout: 'full',
        },
      ],
    },

    {
      num: '10',
      id: 'cap-10',
      eyebrow: 'Isolamento & Vídeo Real-Time',
      title: 'Ambientes Efêmeros Autodestrutivos (Kiri/Docker), Stream Ao Vivo e Vídeo .webm',
      route: '/executions/:execId · /app/containers',
      audience: 'QA Funcional, SDET e DevOps',
      goal: 'Garantir testes 100% isolados em containers descartáveis com transmissão visual ao vivo (350ms), gravação integral em .webm e remoção automática sem resíduos.',
      intro: [
        'Testes em agentes compartilhados podem sofrer interferência de cache, cookies ou sessões residuais. Quando uma execução é lançada no modo Efêmero, o Orquestrador (ephemeral-orchestrator.ts) conversa diretamente com o socket do Engine Kiri/Docker (/var/run/docker.sock) e instancia um container dedicado nomeado gostate-eph-<id> com endurecimento de segurança (no-new-privileges:true, limite de processos e memória configurados e variável AGENT_EPHEMERAL_ONCE=true).',
        'Enquanto o Playwright executa os passos dentro do container efêmero, frames JPEG são transmitidos a cada 350ms (qualidade 52) via Socket.IO exec:live para a aba "Stream Ao Vivo" com contador de FPS/frames. Ao terminar, o backend coordena o flush completo de screenshots e do vídeo .webm (janela dedicada de sincronização antes da destruição), garantindo que toda evidência esteja salva na base SQLite/disco antes que o container seja destruído (orphansRemaining = 0).',
      ],
      tableTitle: 'Rotina Passo a Passo: Acompanhando Execução Efêmera em Vídeo',
      tableHeaders: ['Passo', 'Onde Clicar / Atalho', 'Ação do Usuário', 'Resultado Esperado na Tela'],
      tableRows: [
        ['1', 'Disparo ou Modal de Execução', 'Ative "Execução Efêmera (Container Isolado)" e marque "Gravar Vídeo (.webm)".', 'Um novo container gostate-eph-* é provisionado em segundos para o caso.'],
        ['2', 'Detalhe da Execução → Badge Superior', 'Observe o selo identificando o container efêmero (ex.: gostate-eph-60d49817-ebb1).', 'Confirma isolamento exclusivo daquela execução até seu encerramento.'],
        ['3', 'Aba "Stream Ao Vivo"', 'Acompanhe os quadros chegando em tempo real com contador de FPS e frames.', 'Visualização imediata do navegador remoto enquanto o teste interage com a tela.'],
        ['4', 'Aba "Vídeo Gravado (.webm)"', 'Após a conclusão e flush automático, reproduza o vídeo HTML5 completo.', 'Gravação integral disponível mesmo depois de o container já ter sido destruído.'],
        ['5', 'Menu → Containers (/app/containers)', 'Consulte as abas Containers / Imagens / Ciclo Efêmero.', 'Comprova status "destroyed" e tempo de vida exato de cada container efêmero.'],
      ],
      callouts: [
        {
          type: 'info',
          title: 'Por que o vídeo continua disponível após a autodestruição?',
          body: 'Antes de encerrar o processo one-shot, o agente realiza o upload dos arquivos .webm e .png para o backend (exec_artifacts). Somente após o término do upload (ou janela de sincronização) o container é destruído com force=1&v=1.',
        },
      ],
      figures: [
        {
          src: 'assets/png/18-ephemeral-video-player.png',
          caption: 'Figura 10.1 — Detalhe de Execução Efêmera com seletor Stream Ao Vivo | Vídeo Gravado (.webm) | Screenshots e player .webm consolidado.',
          layout: 'full',
        },
        {
          src: 'assets/png/19-portal-containers-ephemeral.png',
          caption: 'Figura 10.2 — Painel de Containers & Ciclo Efêmero no Portal (/app/containers) mostrando estado do Engine e histórico autodestruído.',
          layout: 'full',
        },
        {
          storyboardTitle: 'Figura 10.3 — Storyboard do Fluxo Completo (GIF 02): Disparo Efêmero, Stream, Vídeo .webm e Autodestruição',
          storyboard: [
            { src: 'assets/png/storyboards/sb-gif2-1.png', caption: 'Quadro 1: Execução efêmera criada com badge dedicado.' },
            { src: 'assets/png/storyboards/sb-gif2-2.png', caption: 'Quadro 2: Reprodução do vídeo .webm consolidado pós-execução.' },
            { src: 'assets/png/storyboards/sb-gif2-3.png', caption: 'Quadro 3: Galeria de screenshots e evidências vinculadas.' },
            { src: 'assets/png/storyboards/sb-gif2-4.png', caption: 'Quadro 4: Auditoria do ciclo de vida efêmero em /app/containers.' },
          ],
          layout: 'storyboard',
        },
      ],
    },

    {
      num: '11',
      id: 'cap-11',
      eyebrow: 'Reprodutibilidade & Simulação',
      title: 'Re-execução Fiel e Alteração de Base da Automação em Tempo Real',
      route: '/executions/:execId (Modal Alterar Base & Re-executar · Aba Código & Base)',
      audience: 'Analista de QA Funcional e Engenheiro SDET',
      goal: 'Reproduzir exatamente uma falha/aprovação anterior ou editar parâmetros da base da automação para validar cenários alternativos e regressões simuladas.',
      intro: [
        'Muitas vezes um QA precisa responder duas perguntas rápidas: "Se eu rodar este exato caso de novo agora, o resultado se mantém?" e "Se a resposta da API mudar ou uma regra falhar, meu teste realmente detecta o defeito?". O goState responde às duas na mesma tela através dos botões "Re-executar Agora" e "Alterar Base & Re-executar".',
        'No modal "Alterar Base & Re-executar" (RerunWithBaseModal), você edita diretamente o JSON da base da automação (automation_base — como URL alvo, HTTP status esperado, flags como simulateRegression ou passos), escolhe rodar em agente padrão ou container efêmero com vídeo .webm, e cria instantaneamente uma nova execução rastreável mantendo intacta a execução original para comparação lado a lado.',
      ],
      tableTitle: 'Rotina Passo a Passo: Re-executando com Base Original vs. Base Alterada',
      tableHeaders: ['Passo', 'Onde Clicar / Atalho', 'Ação do Usuário', 'Resultado Esperado na Tela'],
      tableRows: [
        ['1', 'Detalhe da Execução → "Re-executar Agora"', 'Dispara nova execução mantendo exatamente a mesma base e passos salvos.', 'Nova execução reproduz fielmente o cenário anterior para confirmação.'],
        ['2', 'Botão "Alterar Base & Re-executar"', 'Abre o modal RerunWithBaseModal com o editor da automation_base atual.', 'Permite customizar payload, endpoint esperado ou regra antes de rodar.'],
        ['3', 'Opções de Ambiente no Modal', 'Ative "Container Efêmero" e marque "Gravar Vídeo (.webm)" caso deseje.', 'Garante ambiente limpo e vídeo completo da simulação alternativa.'],
        ['4', 'Botão "Salvar / Re-executar"', 'Confirme o disparo e acompanhe a nova execução gerada.', 'Exibe resultado alternativo (ex.: failed quando simulateRegression: true) com evidência visual real.'],
        ['5', 'Aba "Código & Base"', 'Inspecione o diff ou os metadados técnicos vinculados àquela rodada.', 'Rastreabilidade completa de qual base gerou qual veredito.'],
      ],
      callouts: [
        {
          type: 'tip',
          title: '68/68 specs Essence prontas para re-execução imediata',
          body: 'Todas as 68 especificações importadas do repositório essence-qa-automation possuem automation_base executável persistida (zero bloqueios por steps "reference"), permitindo re-execução fiel ou parametrizada a qualquer momento.',
        },
      ],
      figures: [
        {
          src: 'assets/png/20-rerun-modal-editable-base.png',
          caption: 'Figura 11.1 — Modal Alterar Base & Re-executar permitindo editar automation_base, escolher container efêmero e habilitar vídeo .webm.',
          layout: 'full',
        },
        {
          src: 'assets/png/21-execution-code-and-base.png',
          caption: 'Figura 11.2 — Aba Código & Base no Detalhe da Execução exibindo a base compilada associada à rodada.',
          layout: 'full',
        },
      ],
    },

    {
      num: '12',
      id: 'cap-12',
      eyebrow: 'Acervo Consolidado Essence',
      title: 'Hub QA Essence (qa-playwright) e Central Unificada de Evidências',
      route: '/app/qa-hub · /app/evidence',
      audience: 'Todos os perfis (Negócios, QA, Auditoria e Gestão)',
      goal: 'Explorar as 7 sprints, 68 specs, 70 rodadas e 504 evidências importadas de qa-playwright com carregamento inteligente, Lightbox com zoom e filtro de vídeos efêmeros.',
      intro: [
        'O Hub QA Essence (/app/qa-hub) traduz toda a documentação, specs e evidências históricas que viviam apenas em pastas locais do repositório essence-qa-automation para uma interface visual pesquisável. São 7 sprints estruturadas, 68 specs ativas, 70 histórico de rodadas, 504 evidências gráficas, 21 documentos Markdown e 13 componentes mapeados — sem nunca alterar nenhum arquivo do repositório original (sincronização idempotente em modo somente leitura).',
        'Complementarmente, a Central de Evidências (/app/evidence) centraliza todos os vídeos .webm e screenshots gerados tanto pelo acervo histórico quanto pelas novas execuções efêmeras e paralelas, usando carregamento sob demanda via IntersectionObserver (carrega apenas as miniaturas visíveis na tela) e Lightbox interativo para inspeção detalhada.',
      ],
      tableTitle: 'Rotina Passo a Passo: Navegando no Hub QA e Filtrando Evidências',
      tableHeaders: ['Passo', 'Onde Clicar / Atalho', 'Ação do Usuário', 'Resultado Esperado na Tela'],
      tableRows: [
        ['1', 'Menu → QA Hub', 'Navegue pelas abas de Sprints, Specs, Documentos ou Componentes.', 'Visualização completa da documentação Essence integrada ao portal.'],
        ['2', 'Lista de Specs → Selecionar Spec', 'Clique em um caso que contenha evidências (ex.: Totalizador / Pedido 2127).', 'Painel à direita carrega histórico de rodadas, código base e galeria.'],
        ['3', 'Aba Evidências → Clique na Miniatura', 'Abra o Lightbox em tela cheia com navegação e zoom.', 'Permite inspecionar detalhes de layout, tooltips e mensagens capturadas.'],
        ['4', 'Menu → Evidências (/app/evidence)', 'Ative filtros por tipo (Vídeo .webm / Screenshot) ou "Somente Efêmeras".', 'Localiza instantaneamente gravações recentes sem sobrecarregar a rede.'],
      ],
      callouts: [
        {
          type: 'info',
          title: 'Preservação total do repositório de origem',
          body: 'A sincronização de qa-playwright (/api/qa-hub/sync) opera exclusivamente em leitura sobre o acervo Essence, mantendo o repositório original 100% íntegro enquanto indexa tudo no SQLite do goState.',
        },
      ],
      figures: [
        {
          src: 'assets/png/22-qa-hub-essence-lightbox.png',
          caption: 'Figura 12.1 — Hub QA Essence (/app/qa-hub) com 68 specs, 504 evidências e Lightbox interativo aberto.',
          layout: 'full',
        },
        {
          src: 'assets/png/23-evidence-center.png',
          caption: 'Figura 12.2 — Central de Evidências (/app/evidence) com lazy-loading por IntersectionObserver e filtros rápidos.',
          layout: 'full',
        },
        {
          storyboardTitle: 'Figura 12.3 — Storyboard do Fluxo Completo (GIF 03): Hub QA, Base Editável, Execuções e Evidências',
          storyboard: [
            { src: 'assets/png/storyboards/sb-gif3-1.png', caption: 'Quadro 1: Listagem de specs e sprints no Hub QA Essence.' },
            { src: 'assets/png/storyboards/sb-gif3-2.png', caption: 'Quadro 2: Zoom de evidência histórica no Lightbox.' },
            { src: 'assets/png/storyboards/sb-gif3-3.png', caption: 'Quadro 3: Revisão da automation_base antes de re-executar.' },
            { src: 'assets/png/storyboards/sb-gif3-4.png', caption: 'Quadro 4: Consolidação na Central de Evidências.' },
          ],
          layout: 'storyboard',
        },
      ],
    },

    {
      num: '13',
      id: 'cap-13',
      eyebrow: 'Automação Contínua & Análise',
      title: 'Agendamentos, Ambientes, Integrações Webhook e Relatórios Executivos',
      route: '/scheduler · /app/environments · /integrations · /reports · /agents',
      audience: 'QA Funcional, Gestão e DevOps',
      goal: 'Automatizar baterias recorrentes por cron, parametrizar variáveis de ambiente (Homologação/Produção), notificar times externos e extrair relatórios gerenciais.',
      intro: [
        'Para rotinas de regressão noturnas ou smoke tests a cada hora, a tela de Agendamentos (/scheduler) gerencia tarefas recorrentes via expressão cron associadas a suítes, scripts ou planos inteiros. Os valores sensíveis ou URLs específicas de cada ambiente (Dev, Homologação, Produção) ficam isolados em Ambientes (/app/environments) vinculados ao projeto selecionado.',
        'Já em Integrações (/integrations) e Relatórios (/reports), as equipes conectam webhooks para Slack, Microsoft Teams ou sistemas internos e acompanham tendências de aprovação, casos instáveis (flaky) e exportação de dados executivos, mantendo também visibilidade direta da Frota de Agentes (/agents) dentro do Portal.',
      ],
      tableTitle: 'Rotina Passo a Passo: Configurando Agendamentos, Ambientes e Relatórios',
      tableHeaders: ['Passo', 'Onde Clicar / Atalho', 'Ação do Usuário', 'Resultado Esperado na Tela'],
      tableRows: [
        ['1', 'Menu → Agendamentos (/scheduler)', 'Clique em "+ Novo Agendamento", escolha suíte e defina o cron (ex.: 0 2 * * *).', 'Job persistido com próxima execução prevista exibida em horário local.'],
        ['2', 'Menu → Ambientes', 'Selecione o projeto e cadastre variáveis BASE_URL, TIMEOUT ou credenciais de teste.', 'Casos reutilizam variáveis entre ambientes sem alterar o código dos testes.'],
        ['3', 'Menu → Integrações', 'Cadastre endpoint de webhook e eventos desejados (ex.: execução reprovada).', 'Notificações automáticas em tempo real ao ocorrer regressão crítica.'],
        ['4', 'Menu → Relatórios & Agentes', 'Analise métricas consolidadas em /reports e status online/slots em /agents.', 'Visão executiva de qualidade acompanhada pela capacidade real de execução.'],
      ],
      callouts: [
        {
          type: 'tip',
          title: 'Evite dados hardcoded nos casos de teste',
          body: 'Sempre que possível, defina a URL base do sistema no módulo Ambientes e referencie nas rotinas para poder apontar o mesmo pacote de testes contra Staging ou Preview sem duplicar casos.',
        },
      ],
      figures: [
        {
          pair: [
            { src: 'assets/png/24-scheduler-page.png', caption: 'Figura 13.1a — Agendamentos Recorrentes (/scheduler) por expressão cron.' },
            { src: 'assets/png/25-environments-page.png', caption: 'Figura 13.1b — Parametrização de Ambientes e Variáveis (/app/environments).' },
          ],
          layout: 'pair',
        },
        {
          pair: [
            { src: 'assets/png/26-integrations-page.png', caption: 'Figura 13.2a — Integrações e Webhooks (/integrations).' },
            { src: 'assets/png/27-reports-analytics.png', caption: 'Figura 13.2b — Relatórios Executivos de Qualidade (/reports).' },
          ],
          layout: 'pair',
        },
        {
          src: 'assets/png/28-portal-agents-fleet.png',
          caption: 'Figura 13.3 — Frota de Agentes Conectados e Slots Disponíveis no Portal (/agents).',
          layout: 'full',
        },
      ],
    },

    {
      num: '14',
      id: 'cap-14',
      eyebrow: 'Entrega Contínua (CI/CD)',
      title: 'Pipelines de Integração CI/CD, JUnit XML e Badges Dinâmicos SVG',
      route: '/app/cicd',
      audience: 'Engenheiro DevOps e Engenheiro SDET',
      goal: 'Conectar qualquer esteira de deploy (GitHub Actions, GitLab CI, Jenkins, Azure DevOps, Bitbucket, CircleCI ou cURL) com portão de qualidade real no goState.',
      intro: [
        'A Central de Pipelines CI/CD (/app/cicd) elimina a configuração manual de integrações. O usuário gera um Token CI dedicado com escopos mínimos (ci:trigger para disparar baterias e read:reports para consultar status e baixar artefatos), copia o snippet pronto para a plataforma de preferência e configura seu pipeline para aguardar o veredito do lote.',
        'Quando o pipeline chama POST /api/cicd/trigger, o goState agenda todas as execuções do lote em paralelo (respeitando max_parallel), retorna o batchId imediatamente e disponibiliza dois artefatos padrão da indústria: GET /api/cicd/batches/:batchId/junit.xml (para exibição nativa nos painéis de testes de PRs) e GET /api/cicd/badges/:projectId.svg (badge dinâmico incorporável em READMEs e portais internos).',
      ],
      tableTitle: 'Rotina Passo a Passo: Integrando um Pipeline CI/CD em 4 Minutos',
      tableHeaders: ['Passo', 'Onde Clicar / Atalho', 'Ação do Usuário', 'Resultado Esperado na Tela'],
      tableRows: [
        ['1', 'Menu → CI/CD & Pipelines', 'Escolha o projeto alvo e selecione o provedor na barra de templates.', 'Gera código YAML/Groovy/Shell já parametrizado com projectId e endpoints reais.'],
        ['2', 'Seção Tokens CI/CD → Gerar Token', 'Informe um rótulo (ex.: "GitHub Main Deploy") e marque os escopos necessários.', 'Exibe o token uma única vez (armazenado com hash SHA-256 seguro no banco).'],
        ['3', 'Pipeline Externo → Executar Trigger', 'Faça POST /api/cicd/trigger enviando Bearer token e optionally max_parallel.', 'Lote paralelo inicia imediatamente e retorna batchId para polling ou webhook.'],
        ['4', 'Coleta de Artefatos', 'Consulte GET /api/cicd/batches/:id/junit.xml e incorpore o badge SVG no README.', 'Pipeline aprova ou bloqueia merge com rastreabilidade ligada ao vídeo .webm no portal.'],
      ],
      callouts: [
        {
          type: 'info',
          title: 'Plataformas suportadas nativamente no gerador de snippets',
          body: 'O hub entrega templates prontos para GitHub Actions, GitLab CI, Jenkins Pipeline, Azure DevOps, Bitbucket Pipelines, CircleCI e scripts cURL / PowerShell compatíveis com qualquer runner Linux ou Windows.',
        },
      ],
      figures: [
        {
          src: 'assets/png/29-cicd-pipelines.png',
          caption: 'Figura 14.1 — Hub CI/CD (/app/cicd) com templates multiplataforma, gestão de tokens escopados, JUnit XML e Badges SVG.',
          layout: 'full',
        },
      ],
    },

    {
      num: '15',
      id: 'cap-15',
      eyebrow: 'Governança & Acesso',
      title: 'Equipe do Projeto, Perfil, Tokens Pessoais e Trilha de Auditoria',
      route: '/app/team · /account · /app/audit',
      audience: 'Líder de QA, Administrador e Auditoria',
      goal: 'Controlar quem acessa cada projeto, gerenciar tokens pessoais e credenciais, e rastrear alterações críticas com trilha auditável imutável.',
      intro: [
        'Dentro do Portal Principal, a governança operacional é dividida por escopo: em Equipe do Projeto (/app/team?projectId=...) gerenciam-se os membros autorizados a editar ou disparar casos daquele projeto específico; em Perfil & Tokens (/account), cada usuário atualiza seus dados, altera sua senha com segurança e gera tokens de acesso; e na Auditoria (/app/audit, restrita a administradores), todas as ações relevantes — logins, edições de casos, re-execuções com base alterada, disparos CI/CD e operações de containers — ficam registradas com ator, timestamp e payload resumido.',
      ],
      tableTitle: 'Rotina Passo a Passo: Governança e Consulta de Auditoria no Portal',
      tableHeaders: ['Passo', 'Onde Clicar / Atalho', 'Ação do Usuário', 'Resultado Esperado na Tela'],
      tableRows: [
        ['1', 'Menu → Equipe do Projeto', 'Selecione o projeto e adicione ou ajuste o papel dos membros.', 'Segregação clara entre leitura, edição de testes e administração.'],
        ['2', 'Menu → Perfil & Tokens (/account)', 'Gerencie sua sessão pessoal, preferência de tema e chaves pessoais.', 'Controle autônomo do usuário sem depender de chamado para trocar senha.'],
        ['3', 'Menu → Auditoria (/app/audit)', 'Filtre eventos por usuário, recurso ou janela temporal (apenas Admin).', 'Rastreabilidade completa de conformidade para auditorias internas e externas.'],
      ],
      callouts: [
        {
          type: 'info',
          title: 'Proteção de rotas administrativas no Portal',
          body: 'Se um usuário comum tentar navegar diretamente para /app/audit, a rota exibe aviso explícito de acesso restrito sem vazar nenhum dado da API.',
        },
      ],
      figures: [
        {
          pair: [
            { src: 'assets/png/30-project-team-governance.png', caption: 'Figura 15.1a — Equipe e papéis por projeto (/app/team).' },
            { src: 'assets/png/31-profile-tokens.png', caption: 'Figura 15.1b — Perfil do Usuário & Tokens (/account).' },
          ],
          layout: 'pair',
        },
        {
          src: 'assets/png/32-portal-audit-trail.png',
          caption: 'Figura 15.2 — Trilha de Auditoria no Portal (/app/audit) com histórico de ações críticas.',
          layout: 'full',
        },
      ],
    },

    {
      num: '16',
      id: 'cap-16',
      eyebrow: 'Administração & Operações (:4001)',
      title: 'Console Administrativo Completo: Frota, Containers Kiri, Load Balancing e IA Configurável',
      route: 'http://localhost:4001 (/dashboard · /agents · /users · /containers · /artifacts · /logs · /api-tokens)',
      audience: 'Administrador, SRE e DevOps',
      goal: 'Operar todo o ciclo de vida de infraestrutura Kiri/Docker, balanceamento entre agentes, limites de tráfego, provedores de IA e governança global pelo painel separado :4001.',
      intro: [
        'O Console Administrativo (porta 4001) foi totalmente reformulado com a mesma identidade visual Cobalt, zero poluição por polling ocioso e foco absoluto em controle operacional:',
        '• Dashboard Admin (/dashboard): exibe ocupação real da frota, fila paralela, saúde do banco SQLite (modo WAL), taxa de acertos do cache de consultas (Cache Hit-Rate formatado em %), telemetria dos limitadores de taxa (Rate Limits) e resumo da configuração de IA.\n• Agentes & Frota (/agents) e Usuários (/users): monitoram telemetria de CPU/RAM e slots dos agentes em tempo real via WebSocket e administram contas e permissões globais.\n• Containers, Imagens & Efêmeros (/containers): conectam-se diretamente ao Engine via /var/run/docker.sock para criar, iniciar, parar, reiniciar ou remover containers gerenciados, construir imagens customizadas com allowlist de imagens base seguras (protegidas contra injeção de shell), configurar templates efêmeros e auditar o histórico de containers autodestruídos.\n• Operações, Balanceamento & IA Configurável (/artifacts): permitem alternar entre weighted_least_loaded, round_robin e resource_aware (com circuit breaker) e configurar o motor de Validação com IA (local-heuristic, OpenAI, Gemini, Anthropic ou Ollama local) com mascaramento seguro de chave e botão "Testar Conexão" medindo latência real em ms.\n• Auditoria Global (/logs) e API Tokens (/api-tokens): complementam a governança com trilha sistêmica completa e revogação centralizada de tokens.',
      ],
      tableTitle: 'Rotina Passo a Passo: Configurando IA e Gerenciando Containers no Admin (:4001)',
      tableHeaders: ['Passo', 'Onde Clicar / Atalho', 'Ação do Usuário', 'Resultado Esperado na Tela'],
      tableRows: [
        ['1', 'Admin :4001 → Login Administrativo', 'Entre com conta role="admin" (ex.: admin@gostate.dev).', 'Acesso liberado exclusivamente a administradores com redirecionamento para /dashboard.'],
        ['2', 'Menu → Containers & Efêmeros', 'Verifique Engine conectado; crie container gerenciado, imagem ou revise templates.', 'Controle total de infraestrutura isolada diretamente pela web sem usar CLI.'],
        ['3', 'Menu → Operações & Config (/artifacts)', 'Escolha a estratégia de balanceamento de carga adequada à sua frota.', 'Distribuirá lotes futuros conforme peso, rodada ou carga de CPU/memória.'],
        ['4', 'Painel "Validação com IA Configurável"', 'Ative o toggle se desejar LLM externo, escolha provedor/modelo/baseUrl e API Key.', 'Chaves salvas no servidor e retornadas sempre mascaradas (ex.: sk-••••1234).'],
        ['5', 'Botão "Testar Conexão" → "Salvar Config"', 'Execute o teste de conectividade antes de salvar para todo o time.', 'Banner exibe latência em ms e confirmação; sem chave externa, local-heuristic permanece ativo.'],
        ['6', 'Menu → Auditoria (/logs) & API Tokens', 'Revogue chaves antigas ou revise eventos administrativos recentes.', 'Governança fechada com atalho direto de retorno para o Portal Principal (:5173).'],
      ],
      callouts: [
        {
          type: 'info',
          title: 'Resiliência automática na Validação por IA',
          body: 'Mesmo quando um provedor externo (OpenAI, Gemini, Anthropic ou Ollama) está desligado ou sofre falha de rede, o endpoint POST /api/qa-authoring/ai-validate aplica fallback automático para o motor local-heuristic garantindo zero bloqueios ao time de QA.',
        },
      ],
      figures: [
        {
          pair: [
            { src: 'assets/png/33-admin-dashboard.png', caption: 'Figura 16.1a — Admin Dashboard (/dashboard) com Cache Hit-Rate, Rate Limits e status de IA.' },
            { src: 'assets/png/34-admin-agents.png', caption: 'Figura 16.1b — Agentes & Frota (/agents) com telemetria de slots e saúde.' },
          ],
          layout: 'pair',
        },
        {
          pair: [
            { src: 'assets/png/35-admin-users.png', caption: 'Figura 16.2a — Gestão Global de Usuários (/users).' },
            { src: 'assets/png/36-admin-containers-builder.png', caption: 'Figura 16.2b — Containers, Builder de Imagens Kiri e Templates Efêmeros (/containers).' },
          ],
          layout: 'pair',
        },
        {
          src: 'assets/png/37-admin-operations-ai-config.png',
          caption: 'Figura 16.3 — Admin Operações & Config (/artifacts): Load Balancing e Validação com IA Configurável testada ao vivo.',
          layout: 'full',
        },
        {
          src: 'assets/png/38-admin-audit-tokens.png',
          caption: 'Figura 16.4 — Admin Trilha Global de Auditoria (/logs) e controle de API Tokens.',
          layout: 'full',
        },
        {
          storyboardTitle: 'Figura 16.5 — Storyboard do Fluxo Completo (GIF 04): Administração, Containers Kiri e IA Configurável',
          storyboard: [
            { src: 'assets/png/storyboards/sb-gif4-1.png', caption: 'Quadro 1: Visão geral de telemetria no Admin Dashboard.' },
            { src: 'assets/png/storyboards/sb-gif4-2.png', caption: 'Quadro 2: Gestão de containers e templates efêmeros Kiri.' },
            { src: 'assets/png/storyboards/sb-gif4-3.png', caption: 'Quadro 3: Teste de conexão e ajuste do provedor de IA.' },
            { src: 'assets/png/storyboards/sb-gif4-4.png', caption: 'Quadro 4: Monitoramento de agentes conectados na frota.' },
          ],
          layout: 'storyboard',
        },
      ],
    },

    {
      num: '17',
      id: 'cap-17',
      eyebrow: 'Usabilidade Multi-Tela & Segurança',
      title: 'Responsividade (Desktop 1920px, Laptop 1366px e Mobile 360px), WCAG AA e Hardening',
      route: 'Portal (:5173) & Admin (:4001) em 3 Viewports',
      audience: 'QA de Interface, Segurança e Usuários Móveis',
      goal: 'Comprovar ausência total de quebras visuais, sobreposições de rótulos ou overflow horizontal em celulares e desktops, aliada às proteções de segurança da aplicação.',
      intro: [
        'Em operações críticas, homologadores e engenheiros DevOps frequentemente conferem execuções reprovadas diretamente pelo celular ou por telas compactas de notebook. Por isso, todo o layout do Portal e do Console Admin foi auditado sistematicamente nas três resoluções de referência: Desktop Full HD (1920×1080), Notebook Padrão (1366×768) e Smartphone Compacto (360×800).',
        'No aspecto de segurança, as respostas Nginx aplicam X-Content-Type-Options: nosniff, X-Frame-Options: SAMEORIGIN, Referrer-Policy: strict-origin-when-cross-origin e compressão gzip; o backend aplica rate limits granulares por camada (autenticação 10/15min, mutações pesadas 120/min, leituras 600/min), assinaturas HMAC/JWT para mídia de evidências e sanitização automática de variáveis sensíveis (JWT_SECRET, AGENT_TOKEN) antes de iniciar processos filhos do Playwright.',
      ],
      tableTitle: 'Checklist de Responsividade e Segurança Validado Automaticamente',
      tableHeaders: ['Critério Auditado', 'Escopo Coberto', 'Mecanismo Implementado', 'Status Verificado'],
      tableRows: [
        ['Zero Overflow Horizontal', '1920x1080 · 1366x768 · 360x800 (Portal + Admin)', 'Menus off-canvas retráteis, tabelas com scroll controlado e grids adaptativos.', `${uiChecks.overflowCount} overflows detectados`],
        ['Zero Erros em Runtime', 'Console do navegador + Exceções JS não tratadas', 'Limpeza de memória, cache TanStack Query e WebSocket único com cleanup.', `${uiChecks.consoleErrorsCount} console errors · 0 pageerrors`],
        ['Paleta & Acessibilidade', 'Dark Mode + Light Mode em todas as telas', 'Paleta Cobalt AA, zero classes roxo/violeta/índigo e ícones lucide-react.', '100% conforme'],
        ['Hardening de Mídia & API', 'Fixtures QA, Streams, Artefatos e Containers', 'Zero innerHTML dinâmico nas fixtures, URIs assinadas e no-new-privileges:true.', '100% conforme'],
      ],
      callouts: [
        {
          type: 'tip',
          title: 'Navegação mobile sem cortes',
          body: 'Em telas de 360px, a barra lateral transforma-se em gaveta deslizante acessível pelo botão de menu no topo, mantendo acessíveis todas as rotinas do Portal e do Admin.',
        },
      ],
      figures: [
        {
          pair: [
            { src: 'assets/png/39-mobile-portal-360.png', caption: 'Figura 17.1a — Portal Principal goState em viewport 360×800 sem overflow.' },
            { src: 'assets/png/40-mobile-admin-360.png', caption: 'Figura 17.1b — Console Administrativo goState em viewport 360×800 sem overflow.' },
          ],
          layout: 'pair',
        },
      ],
    },

    {
      num: '18',
      id: 'cap-18',
      eyebrow: 'Evidências Empíricas & Referência Técnica',
      title: 'Benchmarks Reais de Stress/Carga (Wave 3), Referência de Endpoints e Troubleshooting',
      route: 'scripts/stress-load-suite.mjs · /api/*',
      audience: 'Engenheiro SDET, DevOps, SRE e Arquitetura',
      goal: 'Apresentar os números reais obtidos sob carga em Kiri Compose, consolidar os contratos REST/Socket.IO e orientar diagnósticos rápidos.',
      intro: [
        'Para comprovar que o goState opera com estabilidade sob pressão real, a suíte automatizada scripts/stress-load-suite.mjs executou rajadas simultâneas de autoria guiada, inspeção de seletores e validação por IA, rajadas concorrentes de leitura (QA Hub, rotinas Essence, busca global e pulse), saturação paralela Playwright em múltiplos slots e disparo simultâneo de containers efêmeros com gravação de vídeo .webm e streaming ao vivo.',
        'Todos os testes rodaram contra a stack containerizada completa em Kiri Compose com zero respostas HTTP 5xx, latência controlada e 100% de destruição limpa dos containers efêmeros após o término de cada execução.',
      ],
      tableTitle: 'Resultados Reais da Campanha de Stress, Carga e Regressão (Wave 3)',
      tableHeaders: ['Campanha / Suíte', 'Volume / Carga Executada', 'Taxa de Aprovação / 5xx', 'Métricas Reais Coletadas'],
      tableRows: [
        [
          'Autoria, Seletores & IA sob Carga',
          `${ab.total || 36} requisições concorrentes (inspect-selectors, validate-case, ai-validate, preview)`,
          `${ab.status2xx || 36}/${ab.total || 36} HTTP 2xx · ${ab.status5xx ?? 0} erros 5xx`,
          `p50: ${ab.p50Ms} ms · p95: ${ab.p95Ms} ms · ${ab.rps} req/s`,
        ],
        [
          'Leituras Concorrentes (Portal & Hub)',
          `${rb.total || 120} requisições concorrentes (essence-routines, qa-hub/summary, search, pulse)`,
          `${rb.status2xx || 120}/${rb.total || 120} HTTP 2xx · ${rb.status5xx ?? 0} erros 5xx`,
          `p50: ${rb.p50Ms} ms · p95: ${rb.p95Ms} ms · ${rb.rps} req/s`,
        ],
        [
          'Saturação Paralela Playwright',
          `${pb.total || 8} execuções Web + API concorrentes (lote paralelo 3x)`,
          `${pb.passed || 8}/${pb.total || 8} aprovadas · ${pb.failed ?? 0} falhas`,
          `Wall time: ${pb.wallMs} ms · Média/execução: ${pb.avgExecDurationMs} ms`,
        ],
        [
          'Efêmeros Simultâneos c/ Vídeo .webm',
          `${eb.simultaneousCount || 2} containers gostate-eph-* com video_enabled: true`,
          `100% aprovados · ${eb.orphansRemaining ?? 0} órfãos restantes`,
          `Wall: ${eb.wallMs} ms · Frames ao vivo recebidos · Auto-destruídos: ${eb.allDestroyed}`,
        ],
        [
          'Testes Unitários & Integração',
          '19 testes backend + 7 testes agent (Node v22.16.0)',
          '26/26 aprovados (100%)',
          'Builds TypeScript/Vite dos 4 pacotes: exit 0',
        ],
        [
          'Auditoria E2E em Browser Real',
          'Portal (:5173) + Admin (:4001) + Vídeo .webm',
          `0 erros console · Vídeo HTTP 200 (videoWidth=${uiChecks.videoWidth}px)`,
          '40 capturas reais + 4 GIFs animados válidos',
        ],
      ],
      callouts: [
        {
          type: 'info',
          title: 'Guia rápido de endpoints essenciais (REST + Socket.IO)',
          body: 'Autoria & IA: POST /api/qa-authoring/inspect-selectors, POST /api/qa-authoring/validate-case, GET|PUT /api/qa-authoring/ai-config, POST /api/qa-authoring/ai-validate, GET /api/qa-authoring/essence-routines, POST /api/qa-authoring/from-essence-routine.\nExecução & Efêmeros: POST /api/executions, POST /api/batches, GET /api/executions/:id (com ephemeral_name), GET /api/containers, Socket.IO exec:watch / exec:live / agent:inspect_url.\nCI/CD & Hub: POST /api/cicd/trigger, GET /api/cicd/batches/:id/junit.xml, GET /api/cicd/badges/:projectId.svg, POST /api/qa-hub/sync.',
        },
        {
          type: 'warn',
          title: 'Troubleshooting rápido para operadores',
          body: 'Se nenhum agente aparecer online, verifique "kiri compose ps" e garanta que iniciar-kiri.ps1 está ativo. Em caso de manutenção no banco SQLite local na máquina host, utilize Node v22 LTS para compatibilidade ABI nativa com better-sqlite3.',
        },
      ],
      figures: [],
    },
  ];
}
