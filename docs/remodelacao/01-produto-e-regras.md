# 01 — Produto, vocabulário e regras de negócio

## Propósito e perfis de uso

goState organiza o que deve ser validado, como executar a validação e qual evidência sustenta uma decisão de qualidade. Um resultado técnico informa o que o teste observou; a decisão de homologação considera requisito, contexto e responsabilidade humana.

| Perfil funcional | Trabalho principal | O que precisa compreender |
|---|---|---|
| Autor de testes | Transformar requisito em caso verificável e mantê-lo | Objetivo, pré-condição, dados, ação, resultado esperado |
| Executor/analista | Preparar e executar uma rodada; investigar falhas | Escopo, ambiente, versão, bloqueios e evidências |
| Responsável pela qualidade | Planejar cobertura e emitir parecer | Requisitos cobertos, faltantes, resultados e riscos |
| Leitor interessado | Consultar progresso e conclusões | Situação, período, escopo e motivo das pendências |
| Administrador | Administrar acessos, recursos e conectores | Permissões, saúde, segurança, retenção e auditoria |

Perfil funcional não é automaticamente um papel de segurança. Uma pessoa pode exercer mais de um trabalho, mas só realiza ações autorizadas no projeto.

## Vocabulário canônico

| Termo de interface | Conceito técnico proposto | Significado |
|---|---|---|
| Organização | Organization | Fronteira de administração e isolamento; não equivale automaticamente a uma loja Essence |
| Projeto | Project | Produto/escopo de testes com equipe e políticas |
| Requisito / chamado vinculado | RequirementReference | Referência e critérios de aceite; fonte externa mantém sua autoridade |
| Caso de teste | TestCase | Verificação de uma regra; pertence a um projeto |
| Versão do caso | TestCaseRevision | Conteúdo imutável publicado em determinado momento |
| Coleção de testes | TestCollection | Agrupamento reutilizável; substitui o termo ambíguo Suíte na navegação |
| Plano de teste | TestPlan | Seleção, objetivo, responsáveis e critérios de uma campanha de validação |
| Ambiente | TestEnvironment | Alvo autorizado e contexto de execução; separado do endereço do agente |
| Rodada | TestRun | Instância de um plano ou seleção avulsa, com escopo congelado |
| Item da rodada | RunItem | Caso/versionamento/configuração selecionados dentro da rodada |
| Tentativa | ExecutionAttempt | Execução técnica de um item por um runner; retries criam novas tentativas |
| Evidência | Evidence | Artefato relacionado a item/tentativa/passo; tem contexto, integridade e retenção |
| Parecer de homologação | QualityReview | Decisão atribuída a responsável, com justificativa e escopo |
| Agente | Agent | Recurso que recebe trabalho; não é ambiente nem executor lógico do plano |
| Conector | IntegrationConnector | Adaptador de um sistema externo com capacidades declaradas |

Script e Canvas são formas de implementar a automação do mesmo caso. Não são catálogos de qualidade concorrentes. O usuário pode escrever um caso antes de decidir sua implementação. Execução manual futura será uma capacidade explícita; não anunciar que já existe.

## Regras propostas

### Identidade, contexto e acesso

- **RN-01:** todo recurso tem organização e projeto quando aplicável. IDs e filtros enviados pelo cliente nunca concedem acesso.
- **RN-02:** uma pessoa vê somente projetos autorizados; listas, totais, buscas, exportações, eventos e evidências usam o mesmo escopo.
- **RN-03:** contexto escolhido deve aparecer no formulário, URL e confirmação. Trocar projeto não reaproveita silenciosamente ambiente ou segredos do projeto anterior.
- **RN-04:** sessão, conta de serviço e agente têm identidades e permissões distintas; revogação alcança HTTP, Socket.IO, jobs ainda não autorizados e conectores.
- **RN-05:** separar gestor da organização, administrador do projeto, editor, executor e leitor. Atribuições explícitas substituem inferências pelo papel global; negar por padrão.

### Catálogo, planejamento e rastreabilidade

- **RN-06:** um caso pertence a um projeto; pode integrar zero ou várias coleções do mesmo projeto. Coleção não é pré-requisito para criar caso.
- **RN-07:** rascunho pode estar incompleto. Publicação exige objetivo, pré-condições quando aplicáveis, dados parametrizados e resultado esperado verificável. “Nenhuma pré-condição” precisa ser escolha explícita, não texto inventado.
- **RN-08:** alterar conteúdo publicado cria nova revisão. Histórico e rodadas anteriores não mudam retroativamente.
- **RN-09:** plano informa objetivo, seleção, responsáveis, ambiente/configurações e critérios de encerramento. Escopo dinâmico deve ser resolvido e registrado ao iniciar uma rodada.
- **RN-10:** requisito/chamado, regra, caso, revisão, rodada, item, tentativa, evidência e parecer devem ser rastreáveis em ambos os sentidos.
- **RN-11:** arquivar impede nova seleção operacional, mas preserva consultas históricas. Exclusão definitiva de dados referenciados requer política própria, autorização e auditoria; não é cascata comum de CRUD.
- **RN-12:** duplicar cria identidade e linhagem novas; mover não cruza projeto sem uma operação explícita de cópia/mapeamento validado.

### Execução

- **RN-13:** pré-validação identifica casos incompletos, ambiente inválido, capacidade ausente e conflitos de política antes de enviar trabalho.
- **RN-14:** uma solicitação aceita cria uma rodada durável e itens identificados; repetição com a mesma chave de idempotência não duplica a operação.
- **RN-15:** revisão do caso/plano, configuração efetiva, versão do runner/compilador e referências de credenciais são congeladas. Valores de segredos não são incorporados ao histórico; mudança de segredo gera nova revisão/metadado seguro.
- **RN-16:** cada tentativa tem identidade própria. Entrega repetida e eventos fora de ordem não iniciam a mesma tentativa novamente nem sobrescrevem um estado terminal.
- **RN-17:** concorrência é controlada globalmente e por organização, projeto, rodada e agente, conforme limites configurados. Quantidade de agentes não é sinônimo de limite de testes paralelos.
- **RN-18:** diferenciar falha de asserção do produto, erro de infraestrutura/automação, bloqueio de pré-requisito, cancelamento e item não executado. Falha de infraestrutura não comprova bug de negócio.
- **RN-19:** retry preserva tentativas anteriores. Uma nova rodada de revalidação aponta para a anterior; não limpa falhas passadas.
- **RN-20:** caso vazio, passo desconhecido, variável ausente, navegador não instalado ou grafo inválido nunca geram aprovação silenciosa.
- **RN-21:** API valida status e contrato/payload esperado e registra duração em ms dos endpoints exercitados. Limite de desempenho exige política explicitamente cadastrada; medição sem SLO não reprova por um número inventado.
- **RN-22:** esperas técnicas dependem de estado/evento e têm timeout. Espera deliberada de negócio só pode existir como passo tipado, com motivo e limite; não reintroduzir sleep genérico.
- **RN-23:** cancelar passa por solicitação e confirmação do executor ou expiração documentada. Recursos são liberados pela confirmação ou pelo lease; manter os fatos técnicos observados em corrida de cancelamento.
- **RN-24:** pausa só aparece se o runner comprovar suporte a suspender trabalho, recursos e orçamento de timeout de acordo com política. Não simular pausa apenas escondendo logs.

### Evidências, métricas e decisões

- **RN-25:** evidência referencia organização, projeto, rodada, item, tentativa e passo quando houver, com nome legível, tipo, instante, hash e política de acesso/retenção.
- **RN-26:** limpeza de mídia não apaga o fato do teste. Exibir “evidência expirada/removida pela política”, com autoria e motivo.
- **RN-27:** relatório usa todo o conjunto filtrado autorizado; paginação da tela não altera indicador nem exportação. Totais e fórmulas devem ser reconciliáveis.
- **RN-28:** zero dados, filtro inválido, falta de permissão e falha de consulta são estados distintos. Nenhum desses estados vira zero por conveniência.
- **RN-29:** parecer tem responsável, data, escopo, resultado, justificativa e referências. Automação pode sugerir fatos, não aprovar homologação em nome de uma pessoa.
- **RN-30:** “Aprovado com ressalvas” exige ressalva concreta e evidência; observação técnica sem impacto não reclassifica por si só o resultado. Parecer anulado ou substituído mantém histórico.

### Integrações e governança

- **RN-31:** cada dado externo tem sistema de origem e ID estável; não usar nome, título ou horário como chave de sincronização.
- **RN-32:** conector declara leitura, escrita, recebimento de eventos e outras capacidades suportadas. Instalar um conector não autoriza automaticamente todas elas.
- **RN-33:** notificações e sincronizações são assíncronas, idempotentes, auditáveis e recuperáveis. Falha de envio não muda teste aprovado para falho.
- **RN-34:** Essence mantém autoridade sobre chamados, negócios e usuários de sua origem; goState mantém casos, rodadas e evidências. Uma referência não copia automaticamente permissão.
- **RN-35:** produção Essence permanece somente leitura no fluxo autorizado atual. Escritas, integrações fiscais/financeiras e alterações no documento Evo não são ativadas por esta remodelação; precisam de autorização específica e política aprovada.
- **RN-36:** importação informa origem, validação, simulação prévia, conflitos e itens rejeitados. Ausência de informação histórica aparece como desconhecida, sem fabricar revisão ou evidência.
- **RN-37:** operações relevantes registram ator, escopo, ação, resultado e correlação, sem segredos. Leitura sensível e exportação possuem auditoria conforme política.
- **RN-38:** configuração indisponível não produz menu ou botão com promessa de funcionalidade. Recursos futuros aparecem na documentação; a interface só expõe capacidades utilizáveis.

## Permissões mínimas propostas

| Ação no projeto | Leitor | Executor | Editor | Admin do projeto | Gestor da organização |
|---|---|---|---|---|---|
| Ler catálogo/resultados | Sim, no escopo | Sim | Sim | Sim | Conforme atribuição |
| Criar/publicar casos | Não | Não | Sim | Sim | Conforme atribuição |
| Executar seleção publicada | Não | Sim | Sim | Sim | Conforme atribuição |
| Cancelar trabalho | Não | Próprio, conforme política | Próprio, conforme política | Do projeto | Capacidade administrativa explícita |
| Emitir parecer | Não | Se atribuído | Se atribuído | Se atribuído | Se atribuído |
| Gerir membros/ambientes | Não | Não | Sem segredos administrativos | Sim | Política da organização |
| Instalar conector/gerir credenciais | Não | Não | Não | Conectores do projeto autorizados | Sim, no escopo |
| Excluir dados/alterar retenção | Não | Não | Não | Solicitar/limites delegados | Conforme política auditada |

Papel de serviço não é uma coluna dessa matriz: cada integração recebe scopes mínimos. Administrador técnico global só tem acesso operacional quando explicitamente concedido; acesso excepcional deve ser temporário e auditado.

## Critério transversal de compreensão

Uma pessoa nova deve conseguir responder, em cada registro: o que é, a qual projeto pertence, qual sua situação, quem é responsável, quais dados sustentam essa situação e qual ação pode realizar em seguida. Esse é critério de aceite do produto, não preferência estética.
