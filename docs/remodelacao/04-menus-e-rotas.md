# 04 — Menus, contexto e rotas

## Regra de navegação

Cada área principal tem entrada direta e URL própria. A página de projeto deixa de ser uma porta obrigatória para criar casos, acessar planos ou administrar ambientes/equipe. Não substituir os submenus atuais por outra sequência de abas, menus de reticências ou cartões que escondam os mesmos destinos.

Um registro pode ter links para seus relacionados e ações contextuais. Isso não é um submenu de módulo: “Abrir rodada R-123” navega para um registro; “Planos” não pode continuar escondido dentro de “Projeto”. Conteúdo extenso pode ter âncoras, mas o usuário não deve alternar abas para descobrir dados essenciais.

## Navegação principal proposta

Os grupos abaixo são rótulos fixos de orientação, não menus expansíveis. Links visíveis dependem de permissão e capacidade ativa. A quantidade deve ser validada com usuários; não esconder módulos para reduzir artificialmente a lista.

| Grupo fixo | Entrada | Destino canônico proposto | Contexto |
|---|---|---|---|
| Acompanhar | Visão geral | `/app/overview` | Resumo autorizado e pendências acionáveis |
| Organizar | Projetos | `/app/projects` | Todos os projetos permitidos |
| Preparar | Casos de teste | `/app/test-cases` | Catálogo direto |
| Preparar | Coleções | `/app/test-collections` | Agrupamentos de casos |
| Preparar | Planos de teste | `/app/test-plans` | Campanhas/seleções reutilizáveis |
| Preparar | Ambientes | `/app/environments` | Alvos e configuração autorizada |
| Executar | Execuções | `/app/test-runs` | Rodadas e acesso aos itens/tentativas |
| Executar | Agendamentos | `/app/schedules` | Ocorrências previstas e realizadas |
| Executar | Agentes | `/app/agents` | Disponibilidade/capacidades; gestão por permissão |
| Analisar | Relatórios | `/app/reports` | Catálogo de relatórios, filtros e detalhes |
| Analisar | Evidências | `/app/evidence` | Busca transversal de artefatos e vínculos |
| Conectar | Integrações | `/app/integrations` | Conexões, capacidades e entregas |
| Administrar | Equipe do projeto | `/app/team` | Associação e permissões do projeto selecionado |
| Administrar | Auditoria | `/app/audit` | Ações autorizadas; não confundir com log de execução |
| Administrar plataforma | Usuários | `/administration/users` | Identidades e situação da conta |
| Administrar plataforma | Operação da plataforma | `/administration/operations` | Saúde, armazenamento, fila e manutenção |
| Conta pessoal | Minha conta | `/account` | Identidade e preferências pessoais |
| Conta pessoal | Meus tokens de API | `/account/access-tokens` | Credenciais pessoais e scopes |

Scripts passam a ser uma implementação avançada do caso, não entrada operacional concorrente. Durante a migração, manter link explícito **Automações legadas** para o acervo ainda não associado a casos. Retirar essa entrada só após mapear todos os scripts e validar permissões, atalhos e exportações.

Requisitos externos não são um novo menu vazio: mostrar referências no catálogo e em relatórios. Uma área própria de requisitos só será criada se houver fluxo de gerenciamento local aprovado, não para antecipar uma integração.

## Contexto global

Na região persistente de navegação, exibir organização e seletor de projeto. “Todos os projetos permitidos” é válido para consulta e comparação; criação exige projeto explícito. A seleção fica na URL (`projectId`) e pode ser lembrada por pessoa, sem ser autoridade de segurança.

Filtros de período, busca, situação e ordenação também são serializáveis na URL. Voltar do detalhe restaura listagem/filtros/página. Breadcrumb informa localização e pai; não funciona como menu de administração escondido.

Ao compartilhar link, outra pessoa vê os dados apenas se autorizada. Se não tiver acesso, mensagem de acesso negado sem vazar título, contagem ou nomes de projetos. Favoritos não concedem permissão.

## Rotas de tarefa e registro

Padrão proposto: `/app/<recurso>`, `/new`, `/:id`, `/:id/edit`. Passos de um formulário longo ficam no mesmo fluxo de criação com rascunho; não viram lugares diferentes de navegação.

| Recurso | Criação/alteração direta | Detalhe e relações |
|---|---|---|
| Caso | `/app/test-cases/new`, `/:id/edit` | `/:id`, `/:id/revisions/:revisionId`; rodada é link relacionado |
| Coleção | `/app/test-collections/new`, `/:id/edit` | `/:id` mostra conteúdo, uso e histórico relevante |
| Plano | `/app/test-plans/new`, `/:id/edit` | `/:id`, `/:id/revisions/:revisionId` |
| Rodada | `/app/test-runs/new` | `/:runId`, `/:runId/items/:itemId/attempts/:attemptId` |
| Ambiente | `/app/environments/new`, `/:id/edit` | `/:id`; valores secretos permanecem mascarados |
| Agendamento | `/app/schedules/new`, `/:id/edit` | `/:id` mostra previsão e ocorrências |
| Integração | `/app/integrations/new`, `/:id/edit` | `/:id`, `/:id/deliveries/:deliveryId` |
| Evidência | Registro pelo executor/importação autorizada | `/app/evidence/:evidenceId` |
| Relatório | `/app/reports/:reportType` | URL com filtros; exportação é tarefa com ID próprio |

As rotas são propostas. Não remover as existentes até clientes, links salvos, e-mails e testes terem sido inventariados. Identidade de dados não deve depender do novo nome de rota.

## Destino dos acessos atuais

| Atual | Adaptação proposta |
|---|---|
| `/dashboard` | Redirecionar a Visão geral, mantendo bookmark |
| `/projects/:projectId` com suítes/atalhos | Resumo do projeto; links de registro e filtros rápidos, sem administração escondida |
| Suítes/criação de caso dentro do projeto | Listas globais de Coleções e Casos, filtradas pelo projeto |
| `/projects/:id/plans` | Lista principal de planos com `projectId=:id` |
| `/projects/:id/environments` | Lista principal de ambientes com o mesmo contexto |
| `/projects/:id/members` | Equipe do projeto com contexto explícito |
| `/suites/:suiteId/testcases/:tcId/editor` | Resolver caso por ID e abrir editor; validar escopo antes de redirecionar |
| `/scripts` | Automações legadas durante a transição; depois casos com implementação em script |
| `/executions/:execId` | Abrir tentativa legada mapeada; não inventar rodada quando não recuperável |
| `/reports` | Novo catálogo/relatório equivalente com filtros preservados |
| `/audit` rotulado Logs | Redireciona para `/app/audit` preservando filtros; logs de execução permanecem ligados à tentativa |
| `/logs` no admin | Auditoria: `admin/src/pages/LogsPage.tsx` consulta `/api/audit`; preservar filtros e redirecionar para `/app/audit` com escopo autorizado |
| Usuários/agentes duplicados em admin/frontend | Uma experiência funcional canônica por recurso, com ações conforme permissão |
| ProfilePage/ArtifactsPage sem entrada clara | Minha conta/Evidências, com rota e permissões efetivas |
| API Tokens no admin | Meus tokens na conta pessoal; tokens de serviço em Integrações com autorização própria |

Logs técnicos do backend/agente, diferentes dessas duas telas de auditoria, pertencem à Operação da plataforma. A consolidação deve preservar essa classificação e não encaminhar stdout para a trilha de ações humanas.

### Responsabilidade das áreas administrativas

| Recurso | Destino canônico previsto | Compatibilidade e trabalho restante |
|---|---|---|
| Auditoria de ações | `/app/audit`, administradores, dados de `/api/audit` | Alias `/audit` entregue. O painel administrativo separado ainda tem a própria consulta em `/logs` e requer migração de sessão e links. |
| Usuários da plataforma | `/administration/users`; Equipe em `/app/team` administra vínculos de projeto | Mapear ações duplicadas nas duas aplicações antes de consolidar Usuários. |
| Agentes | `/app/agents` para disponibilidade e capacidades; manutenção de plataforma em Operação | Mapear ações e escopos dos dois painéis e preservar acesso autorizado durante a migração. |
| Tokens | `/account/access-tokens` para credenciais pessoais; Integrações para credenciais de serviço | Publicar as rotas após mapear propriedade, criação, revogação e exposição de segredos. |
| Evidências e operação | `/app/evidence` para consulta ligada a testes; `/administration/operations` para manutenção | Preservar escopo de evidências e reserva das ações de retenção e limpeza para operação autorizada. |

## Critérios de navegação

- Acessar Casos, Coleções, Planos, Ambientes, Execuções, Relatórios e Equipe diretamente do menu autorizado.
- Criar caso sem passar por detalhe de projeto ou coleção; escolher contexto no formulário.
- Abrir resultado, contexto, evidências e motivo da conclusão numa visão compreensível, sem depender de abas para o essencial.
- Abrir links antigos e receber destino compatível ou explicação de legado, nunca tela errada silenciosa.
- Ações destrutivas não ficam misturadas com o fluxo principal de criação.
- Mobile mantém os mesmos destinos e capacidades; recolher navegação não remove funções.

Consistência de navegação e identificação de ações tem referência na [WCAG 2.2](https://www.w3.org/TR/WCAG22/#consistent-navigation). A estrutura acima é uma decisão de produto, não uma exigência literal da norma.
