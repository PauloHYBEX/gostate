# 08 — Etapas e entregas da remodelação

**O início dos ajustes foi autorizado em 08/12/2026.** As caixas permanecem abertas até existir evidência do aceite. Nenhuma etapa exige conexão ou incorporação ao Essence. A adaptação de autoria, execução e documentação do QA acompanha E0–E9 conforme o [documento 12](12-qa-automation-adaptativo.md); importar dados isoladamente não atende ao escopo.

## Como executar

Trabalhar em recortes pequenos e revisáveis, preservando o fluxo atual até existir substituto validado. Para cada etapa: confirmar regra/contrato → escrever testes de risco → implementar domínio/API/dados → entregar contrato de interação ao Antigravity → adaptar layout → validar fluxo completo → ensaiar migração/retorno → liberar mediante política do projeto.

Não colocar todas as mudanças num único PR. Não migrar esquema, framework, autenticação e interface inteira simultaneamente. Commit/push/publicação continuam sujeitos à autorização do responsável; o plano não os concede.

## E0 — Baseline funcional e decisões de produto

**Entrada:** revisão anterior, código atual e documentação deste plano.

- [ ] Inventariar rotas, contratos HTTP/Socket.IO, dados, tarefas, integrações existentes e links legados.
- [ ] Homologar glossário, RN-01 a RN-38, perfis/permissões, definições de rodada e parecer.
- [ ] Aprovar bootstrap da organização inicial, gestor e mapa de projetos/usuários/recursos, com comparação de permissões anteriores e futuras.
- [ ] Medir volume, tamanho de evidências, duração, concorrência e consultas; identificar usuários/equipe reais, sem fixar SLO fictício.
- [ ] Criar fixtures anonimizadas e testes de caracterização dos fluxos existentes a preservar.

**Fontes:** App/Layout, `backend/src/modules`, gateway, schema, agent e verificações em `scripts/`/`backend/tests`.

**Entrega:** inventário e decisões aceitas; conjunto inicial de regressão e política de uso de dados.

**Aceite:** cada comportamento preservado, alterado ou retirado tem destino e motivo; não há módulo “esquecido” na navegação. **Layout para Antigravity:** somente mapa de tarefas e inventário; não redesenhar telas ainda. **Retorno:** nenhuma mudança de dados; revisar documentação.

## E1 — Fronteiras dos módulos, contratos e segurança

**Depende de:** E0.

- [ ] Introduzir composição explícita e configuração validada, mantendo entrypoints atuais.
- [ ] Extrair casos de uso de access/projects/test-catalog e autorização reutilizável por transporte.
- [ ] Definir contratos HTTP/eventos e erros; planejar namespace novo como `/api/v2` se a incompatibilidade exigir, mantendo adaptadores legados.
- [ ] Adicionar checks de imports, scopes em consultas/exportações e testes de permissão cruzada.

**Fontes:** `app.ts`, `server.ts`, middlewares, rotas de usuários/projetos/casos e `shared/types.ts`.

**Entrega:** módulos com propriedade clara, contratos tipados e adapters finos, sem troca de framework.

**Aceite:** mesma ação chega ao mesmo caso de uso por HTTP/Socket.IO; dados de outro escopo não aparecem em busca, total, evento ou exportação. **Layout:** especificar contexto global, nomenclatura e estados de acesso/erro; nenhuma definição de cor/tema. **Retorno:** manter contratos antigos chamando os casos de uso extraídos, sem dupla regra de negócio.

## E2 — Dados, revisões e migrações

**Depende de:** E1 e regras de histórico aceitas.

- [ ] Separar caso/projeto de membership de coleção; criar revisões imutáveis e referências de requisito.
- [ ] Criar modelos explícitos de plano/revisão, rodada/item/tentativa e mapeamentos legados.
- [ ] Versionar migrações; tornar falha de migração impeditiva com relatório seguro e backup/restore ensaiados.
- [ ] Encapsular SQLite e aprovar, se necessário, a entrega separada de PostgreSQL com testes do repositório e backfill.

**Fontes:** schema, rotas de casos/suítes/scripts/planos/execuções e histórico existente.

**Entrega:** dicionário de dados, migrations e importador legado com dry-run/reconciliação.

**Aceite:** contagens/relacionamentos conferem; lacunas ficam identificadas; alterar catálogo não muda rodadas antigas; organização inicial possui gestor aprovado e usuários mantêm o acesso autorizado sem privilégio adicional. **Layout:** instruir apresentação de revisão, linhagem e estados legados, sem inventar dados faltantes. **Retorno:** estratégia expand/contract; manter colunas/IDs de compatibilidade até estabilizar. Restauração só em procedimento consistente, com suspensão controlada de escrita.

## E3 — Navegação e acesso direto

**Primeira entrega, 09/12/2026.** Catálogo acessível pelo menu Casos de teste em `/app/test-cases`. Projeto e coleção vêm da URL. O catálogo abre casos e cria rascunhos no editor atual. Consulte o [pacote para o Antigravity](13-entrega-para-antigravity.md). A etapa permanece aberta para os demais módulos e filtros previstos.

**Segunda entrega, 09/12/2026.** Planos de teste, Ambientes e Equipe do projeto ganharam entradas próprias. O seletor mantém `projectId` na URL e compartilha o contexto ao trocar de área. As rotas antigas redirecionam para as novas. Coleções, demais filtros e a revisão dos acessos administrativos continuam na E3. [Validação e capturas](../validation/e3-navegacao/README.md)

**Terceira entrega, 09/12/2026.** Coleções ganhou acesso direto em `/app/test-collections`. A busca e a tag ficam na URL. O detalhe do projeto oferece um link contextual, e cada coleção abre o catálogo de casos com projeto e coleção preenchidos. O vínculo e o armazenamento seguem no modelo atual. Ainda faltam os demais filtros previstos e a revisão dos acessos administrativos. [Validação e capturas](../validation/e3-navegacao/README.md)

**Quarta entrega.** Casos de teste ganhou filtros de título, tipo e situação na URL e retorno validado do editor. A Auditoria ganhou rota canônica, redirecionamento de `/audit` e filtros e página na URL. O [mapa administrativo](04-menus-e-rotas.md) registra os destinos de Usuários, Agentes, Tokens e Operação. A consolidação do painel separado e os destinos restantes continuam na E3. [Validação e capturas](../validation/e3-navegacao/README.md)

**Depende de:** E1; pode preparar rotas sobre adapters antes de concluir todo E2.

- [ ] Publicar destinos canônicos do documento 04, mantendo redirecionamentos autorizados.
- [ ] Extrair listas de Casos, Coleções, Planos, Ambientes e Equipe do detalhe de projeto.
- [ ] Persistir contexto/filtros na URL e retorno ao registro de origem.
- [ ] Definir responsabilidade única para agentes, usuários, auditoria e tokens hoje duplicados; manter bundles separados durante a transição se necessário.

**Fontes:** App/Layout e páginas de projeto/planos/ambientes/equipe, frontend e admin.

**Entrega:** navegação funcional sem submenus de módulo dentro das páginas.

**Aceite:** usuário autorizado acessa qualquer área principal diretamente; bookmarks antigos mantêm destino; criar caso não exige entrar em projeto/coleção. **Layout:** aplicar o mapa completo de hierarquia e contexto do handoff; Antigravity adapta shell/navegação com UI/UX Pro Max. **Retorno:** feature flag de rotas/menus, sem apagar páginas antigas antes da equivalência.

## E4 — Criação e manutenção do catálogo

**Entrega incremental, 09/12/2026.** A criação guiada do editor ganhou o modelo Campo obrigatório para formulários de teste. O usuário informa o nome do campo de texto, o botão e a mensagem esperada. O modelo gera passos editáveis que verificam seu aparecimento após a tentativa de envio. As dependências para o catálogo e a publicação integral de E4 permanecem no roteiro. [Validação e capturas](../validation/e4-campo-obrigatorio/README.md)

**Depende de:** E2 e E3.

- [ ] Entregar formulários compartilhados de caso, coleção, plano e ambiente, com rascunho e publicação separados.
- [ ] Implementar representação canônica de automação e editores sem conversão destrutiva.
- [ ] Separar implementação em script de caso e preservar acervo legado/importações.
- [ ] Adicionar revisão otimista, validação por campo, preview de comportamento e referências de segredos.

**Fontes:** TestCaseEditorPage, ScriptsPage, ProjectDetailPage, planos, ambientes e compilador.

**Entrega:** jornada de autoria sem IA e com conteúdo legível por quem não programa.

**Aceite:** publicação exige expectativa; criação direta, consulta, edição e versionamento funcionam sem perder contexto ou conteúdo. **Layout:** definir sequência dos campos, essencial/avançado, modo de edição e estados de salvamento; não esconder funções principais em tabs. **Retorno:** manter revisões anteriores e editor antigo em leitura/compatibilidade até o teste de equivalência.

## E5 — Orquestração confiável e agentes

**Recorte do Essence.** O perfil 2127 aceita o disparo pelo painel, fixa os commits, cria o frontend da branch no Kiri e recebe o resultado por cenário do trabalhador. A API Windows segue como pré-requisito local enquanto o provisionamento por execução estiver pendente. [Etapas e evidências](../validation/essence-ephemeral/PIPE-2127.md)

**Depende de:** E2, E4 e modelo de estados homologado.

- [ ] Persistir solicitação de rodada, itens, snapshots, jobs e outbox transacionalmente.
- [ ] Extrair dispatch/cron/gateway para casos de uso comuns; implementar leases, capacidade e deduplicação.
- [ ] Separar transporte, isolamento, runner e evidências no agente; retirar credenciais de transporte do ambiente do teste.
- [ ] Implementar cancelamento confirmado, recuperação, política de retry e capacidade de pausa somente quando comprovada.

**Fontes:** dispatch, gateway, execução, cron, agent, compilador e reporter.

**Entrega:** uma rodada rastreável do pedido ao resultado, com regras de falha explícitas.

**Aceite:** entrega duplicada não duplica tentativa; reinício não perde fila; limites reais de concorrência são respeitados; estado terminal não é apagado por evento atrasado. **Layout:** especificar pré-validação, resumo de rodada, progresso, bloqueios e visão completa de tentativas/evidências. **Retorno:** desativar novo dispatch antes de alternar; drenar ou reconciliar trabalhos ativos, nunca executar pelos dois caminhos simultaneamente.

## E6 — Agendamentos, evidências e governança

**Depende de:** E5.

- [ ] Modelar ocorrência de agendamento, fuso, próxima execução, sobreposição e ocorrência perdida.
- [ ] Criar interface de EvidenceStore, manifesto de captura e estado de expiração.
- [ ] Unificar retenção, redaction, trilha de auditoria e consulta operacional.
- [ ] Oferecer rotação/revogação de credenciais e drenagem de agentes conforme políticas.

**Entrega:** histórico operacional verificável e manutenção sem apagar o significado dos resultados.

**Aceite:** ocorrência é idempotente; prévia e execução concordam; expirar mídia não remove item/parecer; limpeza é auditada e escopada. **Layout:** páginas próprias de Agendamentos, Evidências, Auditoria e Operação, com prévias de impacto e estados distintos. **Retorno:** suspender novos consumidores de ocorrência/limpeza; preservar metadados e procedimentos de restauração.

## E7 — Relatórios, cobertura e pareceres

**Depende de:** E2, E5 e E6.

- [ ] Implementar consultas/projeções no servidor para REL-01 a REL-09 e REL-11 em entregas separadas; definir o contrato do REL-10, cujo aceite depende da E8.
- [ ] Versionar catálogo de métricas, filtros/fuso e universo de dados; eliminar cálculos divergentes de frontend/stats.
- [ ] Implementar exportação completa/autorizada e comparação por contexto.
- [ ] Separar parecer humano de resultado técnico, com autoria e revisão.

**Fontes:** ReportsPage, DashboardPage, stats, planos, execuções e exporters.

**Entrega:** relatório cujo resumo coincide com detalhes e exportação.

**Aceite:** mais de 500 registros continuam corretos; filtros/paginação não alteram denominador; retry não infla casos/rodadas; parecer não é inventado pelo runner. **Layout:** para cada relatório, fornecer finalidade, escopo, fórmula, detalhe, origem e ação; visualizações ficam a critério do Antigravity dentro desse contrato. **Retorno:** manter consultas antigas identificadas como legadas, sem misturar números de versões semânticas diferentes.

## E8 — Pontos de extensão e testes de conformidade

**Depende de:** E1, E5 e contratos necessários de E7.

- [ ] Publicar interfaces/descritores do documento 07 e registro explícito de adaptadores confiáveis.
- [ ] Implementar adaptadores locais de referência, simuladores e contratos de importação/exportação.
- [ ] Persistir inbox/outbox, mapeamentos e entregas com recuperação independente do resultado técnico.
- [ ] Escrever guia para um desenvolvedor adicionar um adaptador sem alterar o núcleo.
- [ ] Concluir REL-10 com entregas do adaptador de referência, reconciliando resumo e detalhe, sem dados externos reais.

**Entrega:** plataforma preparada para integração, sem conexão real com Essence ou outro fornecedor.

**Aceite:** adaptador de referência atende à conformidade; desativá-lo não quebra autoria/execução/consulta; duplicidade e falha de destino são tratadas. **Layout:** especificar conexão, scopes, validação não destrutiva e histórico de entregas usando somente referências/simuladores. **Retorno:** desativar capacidade/worker, preservar registros e descartar efeito externo apenas conforme política; não apagar outbox silenciosamente.

## E9 — Consolidação, documentação e liberação

**Depende de:** etapas anteriores aceitas para o recorte de release.

- [ ] Ensaiar migração/rollback na cópia, reconciliar IDs/arquivos e testar restauração.
- [ ] Executar jornadas por perfil, contratos, falhas de infraestrutura, relatórios e responsividade das partes alteradas.
- [ ] Atualizar guias de usuário/desenvolvedor/operador e ADRs; remover compatibilidade obsoleta só após uso e dependências inventariados.
- [ ] Consolidar pendências, riscos aceitos, observabilidade e responsáveis operacionais.

**Entrega:** recorte liberável com critérios comprovados e instruções para quem não participou do desenvolvimento.

**Aceite:** matriz de rastreabilidade satisfeita, dados preservados, navegação sem dependência de submenus e nenhuma integração real ativada por acidente. **Layout:** auditoria final de consistência e tarefas completas; alterações de estilo não dispensam aceite funcional. **Retorno:** seguir runbook ensaiado do recorte, com compatibilidade de schema claramente informada.

## Dependências e tamanho dos recortes

`E0 → E1 → E2`; `E1 → E3`; `E2 + E3 → E4 → E5 → E6 → E7`; `E1 + E5 + contratos de E7 → E8`; `recorte aceito → E9`.

E7 pode entregar um relatório por vez; E3, uma área navegável por vez; E4, um formulário/fluxo por vez. Não usar essa decomposição para liberar metade de uma regra (por exemplo, criar rodada sem seu resultado histórico).

Prazo e responsáveis nominais serão preenchidos ao planejar execução, com capacidade real. Papéis necessários: responsável de produto/QA, mantenedor backend, mantenedor frontend/Antigravity, responsável por operação/dados e revisor. Uma pessoa pode assumir vários papéis, mantendo critérios de revisão claros.
