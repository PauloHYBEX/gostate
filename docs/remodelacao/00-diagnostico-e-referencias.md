# 00 — Diagnóstico e referências

## Leitura correta deste conjunto

**Atual** descreve código inspecionado. **Proposto** descreve a remodelação futura. **A confirmar** indica algo que depende de decisão ou contrato externo. Todo caminho da arquitetura futura é uma proposta; não significa que o arquivo já exista.

A entrega é documental. A aplicação continua na estrutura presente e com as alterações da revisão anterior. Não foram executadas novas operações no Essence, conectores ou banco de produção.

## Diagnóstico baseado no repositório

| Constatação atual | Fonte local | Efeito no plano |
|---|---|---|
| Quatro serviços: backend, frontend, admin e agente | [Compose](../../docker-compose.yml) e manifests de cada módulo | Preservar fronteira de execução; organizar responsabilidades sem reescrita geral |
| Rotas públicas de casos/planos/ambientes são majoritariamente dependentes de contexto indireto | [App](../../frontend/src/App.tsx), [projeto](../../frontend/src/pages/ProjectDetailPage.tsx) | Criar listas e formulários acessíveis pelo menu principal |
| Menu principal não oferece destinos próprios para coleções, casos, planos, ambientes e equipe | [Layout](../../frontend/src/components/Layout.tsx) | Tornar esses destinos explícitos e manter contexto global |
| Usuários e agentes aparecem em duas aplicações | [admin](../../admin/src/App.tsx), [frontend](../../frontend/src/App.tsx) | Definir uma responsabilidade canônica e eliminar duplicação progressivamente |
| Histórico, editor e detalhes usam abas com estados locais | [editor](../../frontend/src/pages/TestCaseEditorPage.tsx), [execução](../../frontend/src/pages/ExecutionDetailPage.tsx) | Separar edição de navegação; visão de resultado completa e links próprios |
| Relatório carrega até 500 execuções e filtra/calcula no navegador | [relatórios](../../frontend/src/pages/ReportsPage.tsx) | Agregação no servidor, consulta completa e exportação reconciliável |
| Indicadores globais também têm implementação própria | [stats](../../backend/src/modules/stats/stats.routes.ts) | Um catálogo de métricas e consultas compartilhadas |
| Plano armazena seleção de IDs em JSON e agrega lotes por janelas temporais | [planos](../../backend/src/modules/test-plans/test-plans.routes.ts) | Entidades explícitas de rodada e itens; nenhum lote inferido por horário |
| Gateway, rotas e cron misturam infraestrutura e decisões de negócio | [gateway](../../backend/src/realtime/gateway.ts), [cron](../../backend/src/scheduler/cron-runner.ts) | Casos de uso comuns para UI, agendador, API e conector |
| Contratos compartilhados ainda divergem dos schemas/estados executados | [tipos](../../backend/src/shared/types.ts), [compilador](../../backend/src/shared/test-compiler.ts) | Contrato canônico, geração e verificações de compatibilidade |
| Fila do agente é em memória e código de scripts não constitui sandbox | [agente](../../agent/src/agent.ts), [scripts](../../backend/src/modules/scripts/scripts.routes.ts) | Entrega durável, leases e executor com isolamento proporcional ao risco |
| Histórico detalhado de limitações já existe | [revisão anterior](../REVISAO-2026-12-08.md) | Usar como entrada; não tratar testes anteriores como cobertura da remodelação |

O inventário funcional inclui Dashboard, Projetos, detalhe de projeto/suítes, editor de caso, Scripts, Planos, Ambientes, Equipe, Execuções, detalhe de execução, Relatórios, Agendamentos, Integrações, Agentes, Usuários, Logs/Auditoria e acessos pessoais. Inclui também as páginas administrativas e páginas existentes sem entrada clara de navegação, como perfil e artefatos. O destino de cada área está nos documentos 04 e 05.

## Essence: evidência disponível e fronteira da descoberta

Foram inspecionados arquivos locais, não endpoints em produção:

- Frontend Angular no `sistema-web/package.json`.
- `sistema-web/src/app/modules/shared/services/auth.interceptor.ts`: contexto de autenticação e negócio transmitido por headers; não presumir compatibilidade de sessão com o goState.
- `Now/Now.Services.WebApi.FacilApp/Controllers/SugestaoBugController.cs`: o domínio de chamados já tem proprietário e regras próprias.
- `sistema-web/qa-playwright/core/reporter.mjs`: resultados do QA incluem pareceres de homologação distintos do resultado técnico do runner.
- `sistema-web/qa-playwright/core/kiwi-sync.mjs`, `generate-html-doc.mjs`, `helpers/safety-guard.helper.mjs`: cadeia existente a preservar por adaptadores, sem copiar credenciais ou automatizar escrita externa.

Esses caminhos são relativos à pasta `Hybex`, que contém os três repositórios. A presença de bearer token no código não comprova suporte a OIDC/SSO, token exchange, webhook ou API de integração específica. Esses contratos só serão levantados para implementação num projeto futuro de integração, fora desta remodelação.

## Referências externas e como são usadas

Não há uma regra única universal que determine o modelo de todo software de gestão de testes. O plano combina práticas documentadas do nicho com decisões explícitas do produto.

| Referência | Aplicação delimitada |
|---|---|
| [TestRail — Test Runs and Results](https://support.testrail.com/hc/en-us/articles/32784099933844-Best-Practices-Guide-Test-Runs-and-Results) | Referência de separação entre catálogo reutilizável, rodada e resultados históricos; não copiar o produto ou suas políticas de exclusão |
| [Playwright — Retries](https://playwright.dev/docs/test-retries) | Distinguir primeira tentativa, falha persistente e sucesso após retry; não ocultar tentativas anteriores |
| [OpenAPI 3.2.1](https://spec.openapis.org/oas/v3.2.1.html) | Descrever HTTP com contratos legíveis; a versão efetivamente adotada depende das ferramentas validadas na etapa de contratos |
| [CloudEvents](https://github.com/cloudevents/spec/blob/main/cloudevents/spec.md) | Envelope interoperável de eventos, com identidade e origem; não implica entrega exatamente uma vez |
| [WCAG 2.2](https://www.w3.org/TR/WCAG22/#consistent-navigation) e [instruções de formulário](https://www.w3.org/WAI/WCAG22/Understanding/labels-or-instructions.html) | Referência para consistência de navegação, rótulos e identificação textual de erros; conformidade exige avaliação própria |

Fontes consultadas em 08/12/2026. Regras de estados, permissões, cálculos e navegação deste plano são propostas locais identificadas por RN, não exigências atribuídas indevidamente a esses fornecedores.

## O que não foi presumido

Não foram fixados número de usuários, orçamento, cronograma, provedor de identidade, tecnologia de mensageria externa, volume de evidências, taxa de execução ou limite de latência. A arquitetura recomenda um caminho inicial e define condições para evolução; as metas operacionais serão aprovadas a partir de medição e necessidade real.
