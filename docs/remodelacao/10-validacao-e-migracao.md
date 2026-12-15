# 10 — Validação, migração e critérios de aceite

## Separar plano de evidência

Os cenários deste documento são requisitos de testes para a execução futura. Não foram executados nesta entrega documental. Os resultados de `docs/validation` pertencem à revisão anterior e não comprovam a arquitetura proposta.

Não recriar baseline para tornar uma etapa verde. Falha conhecida deve ser classificada com origem/risco; gate incompleto deve informar o que não executou. Não exigir testes de stacks ausentes nem instalar Ruby, Karate ou outra estrutura somente por constarem em um catálogo de skills.

## Estratégia por camada

| Camada | O que prova | Forma proposta |
|---|---|---|
| Domínio | Invariantes, transições, fórmulas e autorização | Testes puros com clock/IDs controlados |
| Caso de uso | Orquestração, transação e efeitos declarados | Repositórios/ports controlados e testes de integração |
| Persistência | Constraints, concorrência e migrações | Banco real da etapa e fixtures históricas anonimizadas |
| HTTP e eventos | Status, payload/schema, erros e compatibilidade | Contratos versionados, testes reais e cenários negativos |
| Runner/agente | Recepção, execução, cancelamento, isolamento e coleta | Processo real e alvos locais controlados |
| UI | Tarefa completa, navegação, validação, contexto e acessibilidade | E2E com Page Objects/helpers, seletores estáveis e espera por estado |
| Conectores | Capacidades e falhas externas | Suite de conformidade em simulador/adaptador de referência |
| Operação | Reinício, restauração, expiração e recuperação | Ensaios com falhas controladas e runbook |

Medir status, contrato/payload e tempos em ms dos endpoints alterados e exercitados em cada entrega. Isso não autoriza carga em produção nem cria um SLO automático.

## Casos de aceite prioritários

| ID | Cenário e resultado esperado | Regras | Etapa |
|---|---|---|---|
| CT-01 | Usuário de outro projeto não obtém registro, contagem, busca, exportação ou evento | RN-01,02,04,05 | E1 |
| CT-02 | Trocar contexto não reutiliza ambiente/segredo incompatível; URL preserva filtros autorizados | RN-03 | E3/E4 |
| CT-03 | Criar caso pela entrada principal sem coleção, publicar revisão e associar a duas coleções | RN-06,07 | E4 |
| CT-04 | Editar/publicar nova revisão não muda conteúdo/resultado de rodada antiga | RN-08,09,15 | E2/E5 |
| CT-05 | Rastrear requisito → caso → item → tentativa → evidência → parecer, e voltar | RN-10,25,29 | E2/E7 |
| CT-06 | Arquivar projeto/caso/coleção preserva histórico; duplicação mantém linhagem e escopo | RN-11,12 | E2/E4 |
| CT-07 | Pré-validação identifica tudo que não pode executar; usuário confirma subconjunto válido | RN-13,20,38 | E5 |
| CT-08 | Repetir solicitação com a mesma chave retorna a mesma operação, sem segundo efeito | RN-14 | E5 |
| CT-09 | Entregar job/evento duplicado ou fora de ordem não duplica tentativa nem altera terminal | RN-16,19 | E5 |
| CT-10 | Duas reservas concorrentes respeitam os limites de projeto/rodada/agente | RN-17 | E5 |
| CT-11 | Queda de rede/agente/servidor recupera fila conforme lease sem aprovar teste interrompido | RN-16,18,23 | E5 |
| CT-12 | Cancelar em corrida com conclusão preserva fatos e libera recurso pela política | RN-18,23,24 | E5 |
| CT-13 | JSON/status divergentes reprovam; variável ausente e capacidade não instalada geram motivo explícito | RN-20,21 | E4/E5 |
| CT-14 | Latência sem SLO é registrada; timeout ou regra explícita não é ignorado | RN-21,22 | E5/E7 |
| CT-15 | Retry preserva primeira tentativa; instabilidade não vira aprovação limpa no relatório | RN-18,19,27 | E5/E7 |
| CT-16 | CRON, fuso e prévia concordam; duplicidade e ocorrência perdida seguem política aprovada | RN-14,16,17 | E6 |
| CT-17 | Expirar arquivo mantém referência e motivo; link direto/temporário respeita acesso | RN-25,26,37 | E6 |
| CT-18 | Total de mais de 500 registros coincide entre resumo, páginas e exportação | RN-27,28 | E7 |
| CT-19 | Denominador zero, ausência de permissão, atraso e falha de consulta são distintos | RN-02,27,28 | E7 |
| CT-20 | Parecer exige responsável/justificativa e não muda o resultado técnico registrado | RN-29,30 | E7 |
| CT-21 | Evento externo repetido/reordenado é deduplicado e não cruza organização/projeto | RN-31,32,33,34 | E8 |
| CT-22 | Conector offline não impede testes locais; falha de notificação não reprova o produto | RN-32,33,38 | E8 |
| CT-23 | Nenhum adaptador real/Essence é ativado pela migração, importação ou layout | RN-32,35,36,38 | E8/E9 |
| CT-24 | Dry-run mostra conflitos, rejeições e lacunas; retomar migração não duplica dados | RN-11,31,36 | E2/E9 |
| CT-25 | Conta/token revogado perde HTTP, evento e ação; log/exportação não expõem segredos | RN-04,05,37 | E1/E6/E8 |
| CT-26 | Canvas/lista/histórico preservam semântica; concorrência de edição exige resolução | RN-07,08,20 | E4 |
| CT-27 | Todas as áreas principais são acessadas pelo menu; voltar/recarregar preserva contexto | RN-03,38 | E3/E9 |
| CT-28 | Importar/exportar pacote preserva referências e evidencia capacidade não suportada | RN-15,31,36 | E4/E8 |
| CT-29 | Bootstrap/migração cria organização e gestor aprovados, preserva autoria e permissões, e identifica órfãos | RN-01,02,04,05,36 | E0/E2 |

Casos negativos e fronteiras devem ser detalhados a partir dos contratos da etapa: limites de tamanho, campos nulos/vazios, IDs inexistentes, paginação, timestamps, seleção parcialmente autorizada, revogação no meio do fluxo e concorrência. Nenhum valor limite é inferido de um componente visual.

## Migração segura por recorte

### Antes

Inventariar versão do código/schema, contratos usados, volume de dados, arquivos, usuários, jobs ativos, agendamentos e conexões. Produzir backup consistente e provar restauração em ambiente isolado. Remover dados sensíveis das fixtures e impedir saída de notificações.

### Durante

Usar expand/contract: adicionar estruturas compatíveis, executar backfill idempotente com checkpoints, conferir relacionamentos e somente então mudar leitores/escritores. Evitar dual-write improvisado; se necessário, definir transação, reconciliação e autoridade de cada lado.

Não remover tabela/coluna antiga enquanto houver consumidor. Jobs ativos precisam ser drenados ou reconciliados; não ligar dois dispatchers para a mesma seleção. Importação de planos/agendamentos deve manter execução suspensa até verificação explícita.

### Depois

Comparar contagens por projeto, IDs, revisões, vínculos, resultados e hashes de arquivos. Verificar órfãos, relações cross-project e lacunas. Executar contratos/jornadas do recorte e observar métricas operacionais. Registrar relatório com itens convertidos, rejeitados e pendentes.

Dados legados sem revisão/configuração recuperável devem continuar identificados assim. Não fabricar runId por agrupamento temporal nem alterar resultado para encaixar no modelo novo.

## Retorno à versão anterior

Rollback de interface por flag não é rollback de banco. Para cada release, especificar: quais versões de código ainda leem o schema; se novos dados podem ser interpretados pela versão antiga; quais consumidores precisam parar; se é possível retorno por código ou se exige restauração/reconciliação.

Restauração que perderia escritas recentes precisa de procedimento e decisão explícitos. Ensaiar reentrada de jobs para evitar executar operação no alvo duas vezes. “Restaurar backup” sozinho não resolve efeitos externos já produzidos.

## Aceite de layout e experiência

Validar somente telas/componentes remodelados no recorte, usando os briefs do documento 09. Exercitar tarefas por perfil, teclado/foco, erros, leitura completa, persistência de contexto e acesso direto. Comparar capturas reais em desktop/mobile; screenshots sem comportamento testado não comprovam aceite.

Para relatórios, validar leitura de dados grandes/compridos, unidades, tabela, exportação e estados vazios/parciais. Para editor, verificar perda de conteúdo, conexões, painel de parâmetros e responsividade sem compressão/corte.

## Evidência exigida para encerrar uma etapa

- Versão/commit e configurações usadas, sem segredos.
- Regras/CTs cobertos, resultados e limites do ensaio.
- Requisições dos endpoints alterados com status, validação e ms.
- Antes/depois dos dados e relatório de migração quando aplicável.
- Capturas/trace pertinentes ao fluxo remodelado.
- Confirmação de compatibilidade/redirects e de ausência de conexões reais indevidas.
- Runbook e rollback ensaiados para operações de risco.
- Pendências explicitamente aceitas pelo responsável, sem renomear erro como observação para passar o gate.

## Comandos existentes e comandos futuros

O projeto já dispõe de builds por módulo, testes em `backend/tests` e verificações locais em `scripts/verify-*.cjs`. Eles caracterizam a base anterior. Etapas futuras deverão atualizar a suíte de forma coerente com novas rotas, entidades e protocolo, preservando cobertura de regressões relevantes.

Os comandos novos de conformance, boundary-check, migração/dry-run e testes de relatório só serão documentados como executáveis quando os respectivos scripts existirem. Não apresentar pseudocomando de plano como ferramenta já instalada.
