# 06 — Relatórios completos e indicadores compreensíveis

## Problema a resolver

Hoje [ReportsPage](../../frontend/src/pages/ReportsPage.tsx) consulta até 500 execuções e filtra/calcula resultados no navegador. O usuário pode interpretar uma amostra truncada como total do período. [Stats](../../backend/src/modules/stats/stats.routes.ts) implementa outros cálculos. A remodelação precisa garantir uma fonte semântica única, não apenas trocar gráficos.

## Contrato de consulta proposto

Toda consulta define organização autorizada, projetos permitidos, período, fuso, unidade de análise, filtros, versão de métrica e instante de referência dos dados. Identificar ambiente/configuração quando necessário para comparação.

O servidor calcula agregados sobre **todo o conjunto filtrado**. A tabela detalhada é paginada; seus totais não são calculados somando a página aberta. Exportação usa o mesmo contrato/snapshot, informando se o conjunto mudou e como foi congelado.

Datas são armazenadas em UTC; limites de período são convertidos a partir do fuso escolhido. Usar intervalo inicial inclusivo e final exclusivo para evitar sobreposição. Definir qual timestamp filtra cada relatório: criação da rodada, início da tentativa ou finalização. Não misturá-los sem explicação.

Estados de resposta: gerando, completo, vazio, parcial identificado, indisponível e sem acesso. Quando houver agregação atrasada, mostrar o watermark/atualizado até. Não usar zero para esconder erro, atraso ou falta de permissão.

## Catálogo de relatórios

| ID | Relatório | Pergunta | Detalhe verificável e ação |
|---|---|---|---|
| REL-01 | Resumo de qualidade | Qual o resultado do escopo escolhido? | Rodadas, itens e pareceres, separados; abrir origem de cada total |
| REL-02 | Cobertura de requisitos | O que foi planejado e efetivamente validado? | Regra/requisito → revisão do caso → item/resultado → evidência; mostrar lacunas |
| REL-03 | Resultado de planos e rodadas | O escopo foi concluído? | Seleção congelada, responsáveis, configurações, bloqueios e conclusão |
| REL-04 | Falhas e bloqueios | O que precisa de investigação? | Separar asserção, erro de runner, pré-requisito e cancelamento; atribuir responsável |
| REL-05 | Revalidações e instabilidade | O resultado foi consistente? | Todas as tentativas e classificações, sem apagar a primeira falha |
| REL-06 | Duração e capacidade | Onde o trabalho está aguardando ou consumindo tempo? | Fila, preparação, execução, envio e capacidade efetiva de agentes |
| REL-07 | APIs e tempos de resposta | Quais endpoints exercitados cumpriram expectativas? | Método, rota normalizada, status, contrato, duração e contexto da tentativa |
| REL-08 | Comparação entre rodadas | O comportamento mudou em contexto comparável? | Revisões, seleção/configuração iguais ou diferenças explicitadas |
| REL-09 | Evidências e retenção | Os resultados têm comprovação acessível? | Artefatos disponíveis, ausentes, expirados e integridade |
| REL-10 | Integrações e entregas | O que foi recebido/enviado e o que está pendente? | Correlação, destino, resultado, retries e recuperação |
| REL-11 | Auditoria de qualidade | Quem publicou, executou e decidiu? | Autoria, permissões, mudanças de revisão e pareceres |

Não gerar “índice de qualidade” único somando métricas sem base aprovada. Uma rodada com muitos testes simples não equivale a cobertura de regras críticas.

REL-10 recebe seu contrato e modelo de consulta na E7, mas seu aceite completo depende da infraestrutura de entregas e do adaptador de referência da E8. Enquanto essa base não existir, informar capacidade indisponível; não simular dados nem exigir conector real. Os demais relatórios da E7 não dependem de integração externa.

## Dicionário inicial de métricas

| Métrica | Definição proposta | Exclusões/cuidados |
|---|---|---|
| Casos no catálogo | Casos distintos no escopo; separar rascunho/publicado/arquivado | Não contar revisões e scripts como novos casos |
| Rodadas | IDs de TestRun distintos | Nunca contar tentativas como rodadas |
| Itens planejados | RunItems do snapshot selecionado | Preservar mesmo se o caso for arquivado depois |
| Progresso operacional | Itens encerrados ÷ itens planejados | Encerrado não significa aprovado; detalhar bloqueado/cancelado/não executado |
| Aprovação técnica | Itens cuja política técnica terminou aprovada ÷ itens avaliados tecnicamente | Denominador proposto: aprovado + reprovado; erros técnicos/bloqueios/cancelados exibidos separadamente |
| Conclusão avaliável | Itens avaliados tecnicamente ÷ itens planejados | Evita taxa alta de aprovação quando parte do escopo não executou |
| Cobertura planejada | Requisitos elegíveis com caso publicado selecionado ÷ requisitos elegíveis | Sem catálogo de requisitos confiável, informar indisponibilidade, não 100% |
| Cobertura executada | Requisitos elegíveis com itens avaliados no contexto escolhido ÷ requisitos elegíveis | Distinguir cobertura de aprovação; revisão e contexto precisam ser compatíveis |
| Sucesso após retry | Itens aprovados somente após tentativa anterior reprovada na mesma cadeia | Mostrar junto da primeira tentativa, nunca substituí-la |
| Flaky do runner | Falha inicial seguida de aprovação no retry sob mesma revisão/configuração | Não confundir com qualquer alternância em rodadas de versões diferentes |
| Tempo em fila | claimAt − queuedAt | Não atribuir à aplicação testada |
| Preparação | runningAt − claimedAt | Incluir instalação/preparação conforme classificação publicada |
| Duração da tentativa | finishedAt − runningAt | Separar pausas segundo política e registrar duração de parede |
| Duração da rodada | instante final − instante de aceitação | Não somar durações paralelas como tempo decorrido |
| Latência de API | Tempo observado por requisição no passo API | Não misturar fila, setup, screenshots e upload |
| Cumprimento de SLO | Observações elegíveis que cumprem a política ÷ observações elegíveis | Sem política configurada, mostrar “não avaliado” |
| Entregas com sucesso | Entregas confirmadas ÷ entregas encerradas no destino | Não medir qualidade do produto pelo sucesso do webhook |

As fórmulas são propostas a homologar na etapa REL, especialmente o que conta como item encerrado/bloqueado. Toda métrica exibe unidade, numerador, denominador, exclusões e versão. Mudanças não recalculam relatórios históricos fechados sem nova versão identificada.

O uso de classificação de retries considera o comportamento documentado do [Playwright](https://playwright.dev/docs/test-retries). Um indicador próprio de alternância histórica, se mantido, deve receber outro nome e contexto comparável.

## Regras para API e desempenho

Guardar observações estruturadas ligadas à tentativa: método, endpoint normalizado, status observado/esperado, validação de contrato, durationMs, instante, versão e ambiente. Não registrar headers secretos, payload sensível ou parâmetros identificáveis por padrão.

Normalização de rota precisa de contrato: `/clientes/{id}` só é usada quando a rota é conhecida; não presumir que qualquer número no caminho é ID. Percentis e médias agrupam amostras comparáveis e mostram quantidade de observações. Não comparar endpoints, massas e ambientes diferentes como se fossem equivalentes.

Relatório de latência não é ensaio de carga. Teste de carga futuro exige perfil/volume/SLO autorizados e um runner apropriado; essa capacidade não será anunciada como disponível pelo simples registro de ms.

## Exportação e completude

- CSV/XLSX/PDF/JSON e visão na tela devem compartilhar consulta e regras; cada formato pode ter apresentação própria.
- Exportação inclui filtros, fuso, instante de referência, versão do relatório, quantidade total e indicação de cortes quando existir limitação explícita.
- Para volume grande, criar tarefa de exportação autorizada com progresso, expiração e download protegido. Definir limite após medir dados/custo.
- CSV/XLSX neutralizam fórmulas injetadas por campos de texto e preservam tipos/unidades necessários.
- Comparação traz revisão/configuração e diferenças de escopo. Não marcar caso retirado da seleção como aprovado ou “corrigido”.
- Resultado de integração/parecer pode chegar depois do runner. Mostrar atualização e histórico sem alterar fatos técnicos anteriores.

## Parecer de homologação

Exibir contexto, requisitos, escopo validado, pendências, evidências, responsável e conclusão. Permitir aprovado, aprovado com ressalvas, reprovado e inconclusivo, com justificativas obrigatórias conforme regra. Vínculo do parecer é com snapshot de rodada/requisitos, não somente com o “último resultado do caso”.

No futuro, um adaptador pode exportar para o formato do QA Essence, Kiwi ou outro TCMS. O significado técnico e a autoria não podem ser perdidos na conversão; incompatibilidade deve aparecer num relatório de mapeamento.

## Critérios verificáveis

1. Com mais de 500 registros no período, total e indicadores continuam corretos.
2. A contagem obtida pela tabela paginada, pela exportação e por uma consulta de referência coincide para o mesmo snapshot.
3. Alterar timezone preserva definição correta dos limites de dia; horário de verão é testado quando aplicável.
4. Dois retries não viram três casos nem três rodadas.
5. Rodada concluída com erros não aparece como homologação aprovada.
6. Sem dados ou denominador zero, exibir “sem base para cálculo”, não porcentagem enganosa.
7. Leitor de outro projeto não acessa valores via agregado, exportação ou cache.
8. Cada valor resumido tem drill-down compatível e um identificador de consulta/correlação.

## Orientação de layout

Para cada relatório, o Antigravity deve organizar: finalidade → escopo/período → resumo com base de cálculo → detalhamento completo → evidências/fontes → exportação. Filtros persistem no link. Gráficos são escolha de apresentação posterior e não substituem tabelas ou explicações de dados ausentes.
