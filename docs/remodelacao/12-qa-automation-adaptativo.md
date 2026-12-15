# 12 — QA Automation adaptativo dentro do goState

## Decisão e limites

O início dos ajustes foi autorizado pelo Paulo em 08/12/2026. O repositório irmão `essence-qa-automation` passa a ser referência de capacidades de autoria, execução e documentação, além de fonte de casos existentes. Isto não autoriza integração ao produto Essence: login compartilhado, incorporação, acesso ao banco e chamadas aos ambientes do Essence permanecem fora do escopo.

O goState deve permitir criar novos testes a partir das mesmas práticas do QA, com formulários guiados, componentes reutilizáveis e resultados verificáveis. Não haverá geração por IA, interpretação livre de requisitos nem promessa de converter qualquer script automaticamente. O scaffold do QA original permanece preservado; a adaptação acontece por contratos no goState.

## Inventário e destino das capacidades

| Fonte no QA | Adaptação no goState | Condição de aceite |
|---|---|---|
| Design de testes e critérios de aceite | Objetivo, regra, pré-condições, massa, expectativa e técnica explícitos | Caso tem rastreabilidade e expectativa antes de ativar |
| `core/browser.mjs` | Contrato de sessão do executor, navegador provisionado na imagem | Sem caminho Windows no teste; mesma revisão executada em ambiente isolado |
| `core/auth.mjs` | Blocos de autenticação/contexto fornecidos por adaptador | Credenciais resolvidas por ambiente; nada de login Essence embutido no núcleo |
| `pages/*.mjs` e `helpers/ui-actions.helper.mjs` | Biblioteca de páginas, alvos semânticos e ações com nomes de negócio | Formulário escolhe página/ação; locators e esperas ficam no adaptador versionado |
| `helpers/safety-guard.helper.mjs` | Política explícita de ambiente e operações permitidas | Sem herdar exceções de autenticação ou regex específicas do Essence; diagnóstico sem corpo sensível |
| `core/assertions.mjs` | Expectativas e evidências estruturadas por passo | Passo sem assert não prova resultado; resultado técnico separado de parecer humano |
| `runner/run-suite.mjs` | Seleção de coleção/plano e execução por agente | Revisões fixadas; tentativas e falhas preservadas |
| `core/reporter.mjs` | Relatórios canônicos, exportadores e documentação | JSON/Markdown/HTML derivados da mesma rodada; nenhum resultado inferido de arquivo ausente |
| Specs ESM `.mjs` | Importação assistida e, quando necessário, adaptador de execução ESM | Dependências declaradas, sandbox/política e prévia de compatibilidade antes da execução |
| Skills e playbook | Regras convertidas em validações, ajuda e modelos revisados | Não executar prompts/skills como regra dinâmica do produto |

Problemas observados na fonte precisam de adaptação: configuração acoplada ao ambiente, caminhos locais e esperas fixas em helpers/pages. Não copiar esses comportamentos. O guard existente documenta banco compartilhado com dados reais; a adaptação não deve testar nem escrever nesse ambiente.

## Jornada de criação amigável

1. Acessar **Casos** diretamente, selecionar projeto e escolher **Criar teste**.
2. Escolher objetivo/modelo: consulta de API, conteúdo de página, formulário, permissão ou fluxo composto. Exibir apenas modelos implementados e compatíveis com o agente.
3. Informar objetivo de negócio, regra, pré-condições e dados sintéticos. Campos possuem exemplos e validação, sem solicitar código.
4. Selecionar ambiente e páginas/ações disponíveis no catálogo. Exibir variáveis necessárias e suas ausências, nunca valores secretos.
5. Definir resultados esperados; não inventar status, mensagens, regras de aprovação ou SLO.
6. Conferir prévia de passos, dados, política e dependências. Aplicar no rascunho sem executar. Substituição de passos existentes exige escolha explícita e histórico preservado ao salvar.
7. Salvar revisão e executar no agente preparado. Consultar resultado por passo e evidência; retornar ao contexto de origem.

**Recortes implementados:** o menu Casos abre o catálogo direto e o editor oferece modelos de consulta GET/status/JSON, página/texto visível e aviso de campo de texto obrigatório. A autoria gera passos nativos e registra objetivo, regra, pré-condições, expectativa e origem em um bloco da descrição atual que preserva notas livres. O histórico existente versiona passos, comentário e autoria. Os snapshots do design, a autenticação, os formulários compostos, a importação ESM e a biblioteca de páginas continuam no roteiro. [Validação do modelo de formulário](../validation/e4-campo-obrigatorio/README.md)

**Suíte 2127 e ambiente real.** Os casos CT01 a CT03 estão vinculados ao pipe do perfil efêmero. O frontend usa a branch real e o trabalhador aproveita a conta e a loja existentes na pasta QA, sem seed. O painel recebe o retorno do trabalhador. A API local ainda precisa estar disponível e confirmar a revisão antes da execução dos cenários. [Etapas e evidências do pipe](../validation/essence-ephemeral/PIPE-2127.md)

## Contratos e modularidade

`qa-authoring/domain` define resultado tipado; `application/build-guided-case` transforma entrada validada em passos sem banco, filesystem ou rede; `http` apenas recebe/retorna e traduz erros de validação. `frontend/features/qa-authoring` contém a interação sem regras do Essence. Persistência e execução usam os contratos existentes de caso/revisão e compilador.

Contrato inicial: `POST /api/qa-authoring/preview`, autenticado, com permissão de escrita vigente; resposta 200 com `type`, `description`, `steps`, `source`, ou 422 com `error`. Não persiste, resolve segredos, acessa URL nem executa teste. API GET é o único método oferecido neste modelo. Timeout técnico de 30 segundos não é SLO. Métricas em ms pertencem ao executor e não devem ser confundidas com latência da prévia.

Modelos novos devem implementar contrato versionado e testes independentes. O núcleo não importa `ENV`, `loginGo`, nome de loja ou paths do QA. Integrações futuras fornecem blocos pelo catálogo; não ganham acesso arbitrário ao banco/segredos. Compatibilidade é declarada por capacidade, versão e política, não pelo nome do fornecedor.

## Execução por etapas e dependências

| Etapa | Trabalho acrescentado | Verificação e retorno |
|---|---|---|
| E0 | Inventariar arquivos/exportações, dependências, licenças, risco e dados do QA | Inventário sem conteúdo sensível; nenhuma cópia/execução automática |
| E1 | Criar módulo de autoria e contrato de prévia puro | Testes de validação/serialização; remover rota/feature sem migrar dados |
| E2 | Design estruturado, proveniência e versão dos blocos/modelos | Migração expand/contract e histórico reconciliado; preservar descrição legada |
| E3 | Casos e Biblioteca com acesso direto e contexto de projeto | Sem submenu obrigatório; links legados preservados e autorizados |
| E4 | Ampliar criação guiada: páginas, formulários, permissões, massa e fluxos compostos | Casos gerados equivalem aos padrões revisados; nenhuma expectativa inventada |
| E5 | Adaptador ESM e manifesto de dependências para scripts existentes | Rodar fixtures locais de sucesso/falha/timeout; sem `eval` de imports ou dependências não declaradas |
| E6 | Aplicar política de ambiente, segredos e evidência a todos os caminhos | Guard da UI não substitui política do executor/API; negar operação incompatível |
| E7 | Exportar documentação MD/HTML/JSON a partir da rodada canônica | Totais e status conciliados; aprovação humana nunca inferida |
| E8 | Publicar contratos para adaptadores futuros | Conector de referência local, sem ativar Essence/Kiwi/Evo/WhatsApp |
| E9 | Ensaiar importação com prévia, duplicidade e reconciliação | Nenhuma perda silenciosa; casos incompatíveis permanecem identificados |

## Regras adicionais e aceite

- **RN-39:** adaptação inclui criação de testes novos a partir de capacidades do QA; importar registros isoladamente não atende o escopo.
- **RN-40:** toda conversão mostra suporte, dependências, risco, versão de origem e lacunas. Conversão parcial não fica marcada como plenamente executável.
- **RN-41:** autoria guiada exige intenção e expectativa explícitas; nenhuma IA, chamada externa ou execução ocorre ao gerar prévia.
- **RN-42:** configuração sensível e particularidades do Essence ficam fora do núcleo e dos modelos genéricos.
- **CT-30:** gerar cenário API com status e JSON explícitos, persistir/reabrir e executar contra fixture local; medir endpoint da prévia e validar payload.
- **CT-31:** gerar cenário web com aspas/texto especial, conferir texto visível, salvar e executar sem espera fixa.
- **CT-32:** rejeitar campos vazios, JSON inválido/expectativa vazia, status fora do intervalo e URL com protocolo executável/credencial.
- **CT-33:** prévia não altera caso; aplicar não executa; substituição de passos exige escolha; falha de salvamento permanece visível.
- **CT-34:** negar acesso anônimo e operação de usuário somente leitura; salvar continua sujeito ao escopo do caso/projeto.
- **CT-35:** importação futura não executa specs nem importa configurações/segredos por descoberta; incompatibilidades explícitas e rastreabilidade de origem.

## Instruções ao Antigravity / UI UX Pro Max

Preservar ordem objetivo → contexto → ações → expectativa → conferência → salvar/executar. Não expor código como requisito do fluxo comum. Separar prévia de execução; indicar rascunho e passos que serão substituídos. Modelos indisponíveis não devem aparecer como ações funcionais. Mensagens de validação devem explicar o campo e a correção. Criar layout responsivo para o formulário, prévia e biblioteca, mantendo navegação direta e contexto. Não mudar contratos, permissões ou resultados para acomodar layout. Validar somente telas alteradas, inclusive 360 px, sem overflow, compressão de campos ou sobreposição.
