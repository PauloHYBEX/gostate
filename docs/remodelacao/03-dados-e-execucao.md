# 03 — Dados, histórico e execução confiável

## Modelo conceitual proposto

```mermaid
erDiagram
    ORGANIZATION ||--o{ PROJECT : contem
    PROJECT ||--o{ MEMBERSHIP : autoriza
    PROJECT ||--o{ TEST_CASE : possui
    TEST_CASE ||--|{ CASE_REVISION : versiona
    TEST_COLLECTION ||--o{ COLLECTION_ITEM : agrupa
    TEST_CASE ||--o{ COLLECTION_ITEM : participa
    TEST_PLAN ||--|{ PLAN_REVISION : versiona
    PLAN_REVISION ||--o{ PLAN_ITEM : seleciona
    TEST_RUN ||--|{ RUN_ITEM : congela
    CASE_REVISION ||--o{ RUN_ITEM : fundamenta
    RUN_ITEM ||--o{ EXECUTION_ATTEMPT : executa
    EXECUTION_ATTEMPT ||--o{ STEP_RESULT : observa
    EXECUTION_ATTEMPT ||--o{ EVIDENCE : comprova
    TEST_RUN ||--o{ QUALITY_REVIEW : recebe
    INTEGRATION_CONNECTION ||--o{ EXTERNAL_MAPPING : mapeia
```

Diagrama resumido, não esquema pronto para migração. Todas as relações relevantes carregam/validam o escopo do projeto e da organização. PKs globais não substituem isolamento; incluir constraints que impeçam vínculos cruzados mesmo quando o caso de uso falhar.

## Registros fundamentais

| Registro | Campos/relacionamentos essenciais | Invariante |
|---|---|---|
| Caso | ID estável, código humano no projeto, título, objetivo, responsável, ciclo de vida | Não depende de coleção para existir |
| Revisão do caso | conteúdo canônico, critérios, automação, schemaVersion, autor, instante e hash | Conteúdo publicado imutável |
| Coleção | projeto, nome, propósito; membership ordenado em tabela própria | Remover caso da coleção não o exclui |
| Plano/revisão | objetivo, referências, seleção/política, responsáveis e critérios | Rodada guarda a seleção resolvida |
| Ambiente/revisão | alvo, tipo de ambiente, variáveis e referências de segredo | Alteração não muda snapshot histórico |
| Rodada | runId, origem, seleção, projeto, criador, revisão do plano e chave de solicitação | Uma solicitação idempotente cria uma rodada |
| Item | caso/revisão + ambiente/configuração resolvidos | Resultado não depende do catálogo atual |
| Tentativa | ordinal, runner, lease, agentId, timestamps, resultado e versão do protocolo | Novo retry tem novo attemptId |
| Evidência | attemptId, stepId, storageKey, tipo, hash, tamanho, instante e retenção | Ausência/expiração aparece explicitamente |
| Parecer | responsável, escopo, conclusão, justificativa e links | Substituição mantém versão anterior |
| Mapeamento externo | conexão, externalType, externalId, ID local, versão/checkpoint | Repetição não duplica entidade |
| Entrega/outbox/inbox | eventId, destino, deduplicação, próxima tentativa e erro sanitizado | Efeito externo recuperável sem repetir teste |

Código humano facilita comunicação; UUID/ID técnico mantém identidade. O formato do código humano e a política de numeração precisam de decisão de produto, sem copiar a numeração do Essence para identidade interna.

## Organização inicial e preservação do acesso

Antes de exigir `organizationId`, a E0 aprova um mapa de provisionamento: organização inicial, identificador estável, responsável elegível e associação dos projetos/identidades atuais. Não escolher “primeiro admin encontrado” como proprietário nem deduzir organização a partir de loja, e-mail ou header externo.

O backfill cria ou reutiliza a organização pelo identificador do registro de migração, associa explicitamente cada projeto e preserva as identidades/autorias. Contas de serviço, agentes e conexões recebem proprietário/escopo conforme o mapa. Usuários sem associação válida e registros órfãos entram no relatório de pendências; não são apagados nem recebem acesso global para contornar a inconsistência.

Comparar permissões efetivas antes e depois para cada perfil representativo. O bootstrap só pode ser concluído quando um gestor aprovado consegue administrar a organização e cada usuário mantém o acesso autorizado aos projetos migrados. Provisionamento de organizações adicionais será uma capacidade administrativa específica; não exige criar um menu extra nesta primeira transição.

## Catálogo canônico e implementações

Definir uma representação versionada do comportamento: ações tipadas, expectativas, parâmetros, referências a dados e controle de fluxo. Lista e Canvas são projeções/editors dessa representação, sem conversão que descarte condições. Script é uma implementação alternativa explicitamente vinculada à revisão.

Não tentar converter qualquer código arbitrário em Canvas por regex. Importação de script preserva arquivo/origem e informa quais capacidades podem ser inspecionadas. Bibliotecas de passos, Page Objects e fixtures são dependências versionadas de um pacote de automação, não texto colado e modificado silenciosamente.

## Três dimensões de estado

Separar o ciclo operacional da observação técnica e da decisão de homologação:

| Dimensão | Valores propostos | Quem altera |
|---|---|---|
| Ciclo da rodada | rascunho, validando, na fila, em execução, cancelamento solicitado, concluída, cancelada | Casos de uso de orquestração |
| Situação do item | pendente, bloqueado, em execução, finalizado, não executado, cancelado | Orquestração, com motivo |
| Resultado da tentativa | aprovado, reprovado, erro técnico, cancelado, ignorado | Runner, validado pelo backend |
| Conclusão da homologação | pendente, aprovado, aprovado com ressalvas, reprovado, inconclusivo | Pessoa responsável autorizada |

“Concluída” não significa “aprovada”. Rodada pode terminar com itens reprovados/bloqueados. “Instável” é uma classificação derivada com regra definida, não um estado que apaga tentativas.

### Transições de tentativa

`queued → claimed → starting → running → finished` compõe o ciclo técnico. `finished` carrega resultado. `cancel_requested` é uma solicitação registrada; deve receber confirmação ou motivo de expiração. Não inventar “cancelamento bem-sucedido” sem confirmação do runner.

Eventos usam `attemptId`, `leaseId`, número de sequência e versão esperada quando necessário. Eventos duplicados são reconhecidos; obsoletos ficam registrados/descartados com motivo. Transição terminal só muda por correção administrativa formal que não apague a observação original.

O agregador da rodada é determinístico sobre os itens, com versão da política. Pausa será capacidade opcional; se não houver suporte comprovado, não oferecer a ação. Retomada após falha de processo cria tentativa nova, não finge continuidade da tentativa interrompida.

## Fila e alocação duráveis

1. Pré-validar seleção e permissão, sem enviar trabalho.
2. Na mesma transação, persistir rodada, itens, snapshot e solicitações duráveis de trabalho.
3. Confirmar a transação antes de emitir evento ou chamar agente.
4. Dispatcher reserva capacidade e lease atomicamente, respeitando todos os limites configurados.
5. Agente confirma recebimento e início usando attemptId/leaseId. Entrega repetida é idempotente.
6. Heartbeat renova lease e informa utilização real; “online” não equivale a “sem trabalhos”.
7. Resultado é persistido antes de liberar capacidade e publicar evento correspondente.
8. Lease expirado inicia recuperação conforme política; registrar incerteza sobre efeitos no alvo. Não repetir automaticamente operação mutável sem garantir isolamento/idempotência.

Sem prometer exactly-once: falhas distribuídas exigem entrega pelo menos uma vez com deduplicação e compensação quando aplicável. O banco é a autoridade sobre jobs; Socket.IO transporta atualizações e não é a fila.

## Concorrência e dependências

Um limite por rodada controla quantos itens dela estão realmente ativos, independentemente de quantos agentes foram escolhidos. Limites de organização/projeto, capacidade do agente e locks de recurso também precisam estar livres. A reserva deve ser transacional e testada sob disputa.

Casos independentes podem executar em paralelo. Dependência de estado deve ser declarada como fixture/setup controlado ou sequência do mesmo cenário. Não depender da ordem incidental de uma coleção. Isolar contas/dados quando tentativas paralelas poderiam alterar o mesmo registro.

Fila cheia, recurso indisponível e browser ausente têm mensagens e próximos passos próprios. Políticas de prioridade, starvation, timeout de fila e expiração precisam ser configuradas; seus valores não são presumidos neste plano.

## Armazenamento e evolução

**Transição:** manter SQLite atrás dos repositórios, com um único backend escritor e migrações versionadas/fail-fast. Não adicionar ORM como solução automática para as regras atuais.

**Alvo recomendado para operação compartilhada:** PostgreSQL, quando as etapas de jobs duráveis, concorrência e administração multiusuário exigirem suas garantias. Aprovar a mudança de banco como entrega própria, com ensaio e comparação de dados. Não exigir Redis/Kafka inicialmente: a decisão da fila deve considerar a necessidade medida; interface de queue permite evolução posterior.

**Evidências:** interface de armazenamento com adaptador local inicial e capacidade futura de objeto remoto. Banco guarda metadados e políticas, não blobs grandes por padrão. URL temporária não é identidade do artefato; identidade é evidenceId/storageKey.

**Segredos:** guardar referência e versão; resolver somente no limite autorizado de execução. Separar segredo do alvo de credencial de transporte do agente. Cifragem, rotação de chave, revogação e redaction são requisitos da plataforma; implementação deve ser testada, não inferida pela existência de `secret: true`.

## Migração dos dados atuais

| Origem | Transformação proposta |
|---|---|
| `suites` | Coleções, com tabela de correspondência de IDs |
| `test_cases.suite_id` | Derivar projeto validado e criar membership da coleção original |
| `test_cases.steps`/versões | Importar conteúdo com schema/origem; criar revisão observada, marcando lacunas históricas |
| `scripts` | Vincular a caso/implementação ou manter entrada legada identificada até revisão humana |
| `test_plans.test_case_ids` | Itens e versão inicial de plano; validar inexistentes/cross-project |
| `executions` | Preservar identity/legacyId e importar tentativa; agrupar rodada somente onde existir evidência confiável |
| Lotes inferidos por timestamps | Não reconstruir identidade exata por suposição; registrar agrupamento legado incerto |
| `exec_steps`/`exec_artifacts` | Referenciar tentativa importada, preservar arquivos e hashes quando disponíveis |
| Variáveis de ambientes | Migrar com marcação de segredo/referência; não anexar valores ao log de migração |
| Entregas/webhooks legados | Preservar histórico; impedir reenvio automático durante backfill |

Toda migração produz relatório de contagens, relações, rejeições e correspondências. Backfill é idempotente, retomável e executado em cópia antes de atingir dados usados. Retorno ao código anterior só é garantido enquanto o esquema/dados continuarem compatíveis ou houver restauração consistente aprovada.
