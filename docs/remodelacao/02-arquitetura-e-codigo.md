# 02 — Arquitetura modular e código legível

## Direção recomendada

Adotar um **monólito modular para o backend**, mantendo o agente executor como processo separado. Cada módulo representa uma responsabilidade de negócio e possui contratos públicos pequenos. Integrações e armazenamento ficam atrás de interfaces, sem espalhar particularidades de fornecedores pelo domínio.

Essa organização não está implementada por este documento. Não substituir Express, React, Vite ou Socket.IO apenas para reorganizar pastas. Primeiro separar responsabilidades e provar compatibilidade; mudanças de framework precisam de justificativa própria.

| Alternativa | Vantagem | Custo e decisão proposta |
|---|---|---|
| Manter rotas grandes e helpers compartilhados | Menor mudança imediata | Preserva acoplamento e regras duplicadas; somente transição |
| Monólito modular + executor separado | Limites claros, transações locais, operação simples | Exige disciplina de imports e contratos; recomendação inicial |
| Microserviços por domínio | Autonomia de implantação | Consistência distribuída, operação e observabilidade mais complexas; adiar até haver necessidade comprovada |

Preparar extração futura significa reduzir dependências e explicitar contratos. Não significa criar uma rede de serviços antecipadamente.

## Mapa de módulos proposto

| Módulo | Proprietário dos dados/regras | Contratos públicos | Não deve fazer |
|---|---|---|---|
| `access` | Identidade local/federada, sessão, papéis e autorização | `authorize`, `resolveActor`, revogação | Confiar em projeto informado pelo browser |
| `projects` | Organização, projeto, associação da equipe e políticas do projeto | contexto e política autorizados | Conhecer detalhes de Playwright |
| `test-catalog` | Casos, revisões, coleções e referências de requisitos | publicar revisão, consultar catálogo | Despachar processos ou escrever resultado de execução |
| `planning` | Planos e seleções versionadas, critérios e responsáveis | resolver seleção para rodada | Inferir lote por minuto ou sobrescrever histórico |
| `execution` | Rodadas, itens, tentativas, fila, leases e transições | iniciar, cancelar, registrar evento/resultado | Conter código de webhook de fornecedor |
| `resources` | Ambientes, referências de segredos, agentes e capacidades | obter configuração segura, reservar capacidade | Entregar credencial de transporte ao script de teste |
| `scheduling` | Agendamentos, fuso, ocorrências e política de concorrência | emitir solicitação identificada de rodada | Executar SQL de catálogo ou duplicar despacho |
| `evidence` | Metadados, acesso, integridade, retenção e exportação de arquivos | registrar, consultar, acessar, expirar | Decidir resultado de um caso |
| `insights` | Consultas e projeções de relatório; pareceres com autoria | indicadores, cobertura, relatório, parecer | Modificar tentativas ou calcular resultado na tela |
| `integrations` | Conexões, mapeamentos, entregas, inbox/outbox e adaptadores | sincronização e capacidades | Tornar fornecedor externo obrigatório ao núcleo |
| `governance` | Auditoria, retenção e operações administrativas | registrar ação, executar política autorizada | Ser depósito de regras que não encontraram módulo |

Módulos podem começar com poucos arquivos. A tabela define propriedade, não exige onze serviços, onze bancos ou dezenas de classes vazias. Se `resources` crescer com responsabilidades independentes, separar agentes de ambientes por uma decisão registrada.

## Fluxo de dependências

```mermaid
flowchart LR
    UI[Interfaces HTTP e Socket.IO] --> UC[Casos de uso]
    JOB[Agendador e consumidores] --> UC
    UC --> D[Regras de domínio]
    UC --> P[Interfaces de persistência e serviços]
    AD[Adaptadores: banco, arquivos, fila, conectores] -. implementam .-> P
    CR[Inicialização e composição] --> UI
    CR --> UC
    CR --> AD
```

Domínio não importa Express, React, Socket.IO, SQL, filesystem ou SDK de fornecedor. Casos de uso não recebem `Request`/`Response`. Adaptadores convertem entrada/saída; não criam regras alternativas. A inicialização conecta implementações explicitamente, sem exigir container de injeção por reflexão.

Uma chamada entre módulos usa seu contrato público. Não importar repositório, tabela ou entidade interna do módulo vizinho. Consultas de relatório usam projeções/publicações controladas; não transformar esse isolamento em dezenas de chamadas por linha de tabela.

## Estrutura proposta dentro dos serviços existentes

```text
backend/src/
  bootstrap/                 # configuração validada, composição, início e encerramento
  modules/<dominio>/
    domain/                  # estados, políticas e invariantes puras
    application/             # casos de uso e interfaces que eles consomem
    infrastructure/          # persistência, consumidores e adaptadores desse domínio
    http/                    # rotas, schemas de entrada e presenters
    public.ts                # superfície pública deliberada
  platform/                  # logger, clock, IDs, transações, erros e transporte

frontend/src/
  app/                       # rotas, sessão, contexto e composição da navegação
  features/<dominio>/
    pages/                   # páginas ligadas às rotas
    components/              # peças específicas da tarefa
    hooks/                   # carregamento/comandos do domínio
    api/                     # cliente tipado e adaptação de contrato
    model/                   # estado e validação locais da interação
  shared/                    # componentes realmente reutilizados e utilidades pequenas

agent/src/
  bootstrap/
  transport/                 # identidade do agente, conexão e protocolo
  jobs/                      # reserva, confirmação, cancelamento e recuperação
  runners/playwright/        # implementação inicial da interface de runner
  artifacts/                 # coleta, manifesto e envio de evidências
  isolation/                 # ciclo de vida do processo/ambiente de uma tentativa

contracts/                   # futura fonte de contratos versionados e geração
docs/adr/                    # futuras decisões efetivamente aprovadas
```

Somente criar diretórios/arquivos quando uma entrega precisar deles. `contracts/` poderá tornar-se pacote compartilhado depois de validar build e versionamento; não pressupor workspaces já existentes no monorepo.

## Regras para código “humanizado” e profissional

1. Nomes descrevem o trabalho: `StartTestRun`, `PublishTestCaseRevision`, `CancelExecutionAttempt`, `BuildCoverageReport`. Evitar `processData`, `handleAll`, siglas locais e abreviações sem glossário.
2. Código mantém inglês consistente com o repositório; interface e documentação funcional usam português. O glossário é a ponte, sem misturar `rodadaId` e `run_id` no mesmo contrato.
3. Uma função possui uma responsabilidade observável. Dividir quando validação, regra, persistência e transporte deixam de caber num raciocínio claro; limite de linhas é alerta, não justificativa para funções artificiais.
4. Tipar IDs, comandos, resultados e estados. `unknown` nas fronteiras até validar; `any` precisa de justificativa temporária rastreada. Não converter com `as` para esconder um contrato divergente.
5. Preferir objetos de configuração nomeados a listas de booleanos. Exemplo: `evidencePolicy` em vez de vários flags cuja combinação não é explicada.
6. Comentário explica motivo, restrição ou decisão. Não narra linha por linha nem conserva código morto comentado.
7. Erros têm código estável, mensagem compreensível, campo quando aplicável e ID de correlação. Detalhe técnico fica no log autorizado, não numa mensagem bruta de SQL.
8. Regras de autorização e transição são compartilhadas pelos casos de uso. Não reproduzir uma versão para HTTP e outra para Socket.IO ou CRON.
9. Não criar `BaseService`, `GenericRepository`, event bus ou mecanismo de plugins genérico sem uso concreto. Uma interface pequena por necessidade real é mais legível que uma abstração universal.
10. Separar sincronização de dados de efeito externo. Persistência concluída não depende de enviar e-mail, postar webhook ou renderizar PDF.
11. Validar configuração na inicialização; esconder defaults inseguros atrás do ambiente de desenvolvimento não torna produção segura.
12. Um módulo possui README curto: finalidade, entradas, saídas, dados que possui, invariantes e como executar seus testes.

## Exemplo de contrato, sem implementar nesta entrega

```ts
type StartTestRun = {
  actorId: string;
  organizationId: string;
  projectId: string;
  selection: { planRevisionId: string } | { caseRevisionIds: string[] };
  environmentRevisionId: string;
  configurationIds: string[];
  idempotencyKey: string;
};

interface TestRunRepository {
  findByRequestKey(projectId: string, key: string): Promise<TestRunSummary | null>;
  create(snapshot: AuthorizedRunSnapshot): Promise<TestRunSummary>;
}
```

Os tipos `TestRunSummary` e `AuthorizedRunSnapshot` serão definidos pelo contrato da etapa, com testes. Não adicionar esse exemplo ao produto sem completar as invariantes do documento 03. Interface não promete que qualquer banco ou runner seja substituível sem trabalho de adaptação.

## Mapa de extração do código atual

| Origem atual | Destino da responsabilidade |
|---|---|
| `app.ts`, `server.ts` | bootstrap e adaptadores HTTP; composição explícita |
| `shared/middleware/auth.ts`, `project-scope.ts` | políticas em access; adaptadores de transporte finos |
| `modules/testcases`, `suites`, `scripts` | catálogo e revisões; script como implementação de automação |
| `modules/test-plans` | planning; iniciar rodada delega a execution |
| `shared/dispatch.ts`, regras do gateway/cron | casos de uso execution; transportes chamam a mesma implementação |
| `shared/test-compiler.ts` | implementação de compilador versionado, consumida pelo caso de uso |
| `modules/environments`, `agents` | resources, com separação de identidade e alvo |
| `modules/stats`, cálculo em ReportsPage | insights/projeções e catálogo de indicadores |
| webhooks em rotas e helpers variados | integrations + entrega assíncrona |
| limpeza em server/cron | governance/evidence conforme proprietário da política |
| arquivo `agent.ts` | transport, jobs, runner, artifacts e isolation |
| `admin/` e frontend duplicados | clientes do mesmo caso de uso; consolidação funcional antes de eventual união dos bundles |

## Contratos verificáveis

HTTP deve ser descrito em OpenAPI e eventos em schema versionado. O padrão documenta a interface; ele não substitui teste de comportamento. A escolha de OpenAPI 3.1 ou 3.2 será confirmada pela compatibilidade da geração/validação adotada, sem exigir a versão mais nova por aparência. [Referência OpenAPI](https://spec.openapis.org/oas/v3.2.1.html).

Criar checks de dependência entre módulos, verificação de tipos, testes de contratos e regras contra imports internos. Um módulo extraído só está concluído quando as entradas antigas e novas produzem o mesmo resultado autorizado e seus efeitos transacionais estão documentados.
