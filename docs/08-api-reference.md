# 08 — Referência da API REST

Inventário gerado das rotas do código em 08/12/2026. Base local: `http://localhost:4000`. Consulte os schemas Zod nos arquivos vinculados para todos os campos.

## Autenticação e regras

- `POST /api/auth/login`: `{email,password}`; 200 devolve `{token,user}`; credenciais inválidas retornam 401.
- Demais recursos usam `Authorization: Bearer <token>`. Saúde (`GET /api/health`) é pública.
- Escritas por viewer são negadas. Recursos com projeto exigem associação; criação de projetos e administração exigem admin.
- Upload e status aceitam `X-Agent-Token` somente do agente atribuído à execução.
- Artefatos aceitam autorização do projeto ou `artifact_token` assinado, restrito ao arquivo por uma hora. `/data/artifacts` não é público.

## Casos e execução

Caso: `title`, `description`, `steps`, `tags`, `priority`, `status`, `type`. `steps` aceita array ou `{editorMode:"canvas",nodes:[],edges:[]}`. Campos de API: `method`, `url`, `expectedStatus`, `expectedBody` (JSON textual), `body`, `headers`, `timeout`. Canvas inválido retorna 400 ao salvar. Caso vazio pode ser rascunhado, mas sua execução termina em erro.

`POST /api/executions` recebe `test_case_id` ou `script_id`, `environment_id`, `browsers`, `timeout`, `video_enabled`, `screenshot_enabled`. Devolve 201 com `execution`; o resultado é assíncrono. Timeout e conteúdo avulso são persistidos para retomadas. `GET /api/executions/:id` devolve `execution`, `steps`, `artifacts`, `comments`, `interventions`.

`GET /api/health`: 200 com `status:"ok"`, `db:"ok"`, `timestamp`, `uptime` e `version`; falha de banco retorna 503. Agendamentos aceitam CRON de cinco campos e `environment_id`.

## Rotas

| Método | Caminho | Implementação e schemas |
|---|---|---|
| DELETE | `/api/admin/artifacts` | [admin.routes.ts](../backend/src/modules/admin/admin.routes.ts) |
| GET | `/api/agents` | [agents.routes.ts](../backend/src/modules/agents/agents.routes.ts) |
| POST | `/api/agents` | [agents.routes.ts](../backend/src/modules/agents/agents.routes.ts) |
| GET | `/api/agents/:id` | [agents.routes.ts](../backend/src/modules/agents/agents.routes.ts) |
| GET | `/api/agents/:id/token` | [agents.routes.ts](../backend/src/modules/agents/agents.routes.ts) |
| POST | `/api/agents/:id/regenerate-token` | [agents.routes.ts](../backend/src/modules/agents/agents.routes.ts) |
| PUT | `/api/agents/:id` | [agents.routes.ts](../backend/src/modules/agents/agents.routes.ts) |
| PUT | `/api/agents/:id/deploy-config` | [agents.routes.ts](../backend/src/modules/agents/agents.routes.ts) |
| GET | `/api/agents/:id/install-command` | [agents.routes.ts](../backend/src/modules/agents/agents.routes.ts) |
| POST | `/api/agents/:id/check-status` | [agents.routes.ts](../backend/src/modules/agents/agents.routes.ts) |
| DELETE | `/api/agents/:id` | [agents.routes.ts](../backend/src/modules/agents/agents.routes.ts) |
| GET | `/api/me/tokens` | [api-tokens.routes.ts](../backend/src/modules/api-tokens/api-tokens.routes.ts) |
| POST | `/api/me/tokens` | [api-tokens.routes.ts](../backend/src/modules/api-tokens/api-tokens.routes.ts) |
| DELETE | `/api/me/tokens/:id` | [api-tokens.routes.ts](../backend/src/modules/api-tokens/api-tokens.routes.ts) |
| GET | `/api/audit` | [audit.routes.ts](../backend/src/modules/audit/audit.routes.ts) |
| POST | `/api/auth/login` | [auth.routes.ts](../backend/src/modules/auth/auth.routes.ts) |
| GET | `/api/auth/me` | [auth.routes.ts](../backend/src/modules/auth/auth.routes.ts) |
| GET | `/api/projects/:projectId/environments` | [environments.routes.ts](../backend/src/modules/environments/environments.routes.ts) |
| GET | `/api/projects/:projectId/environments/:envId` | [environments.routes.ts](../backend/src/modules/environments/environments.routes.ts) |
| POST | `/api/projects/:projectId/environments` | [environments.routes.ts](../backend/src/modules/environments/environments.routes.ts) |
| PUT | `/api/projects/:projectId/environments/:envId` | [environments.routes.ts](../backend/src/modules/environments/environments.routes.ts) |
| DELETE | `/api/projects/:projectId/environments/:envId` | [environments.routes.ts](../backend/src/modules/environments/environments.routes.ts) |
| GET | `/api/executions` | [executions.routes.ts](../backend/src/modules/executions/executions.routes.ts) |
| POST | `/api/executions` | [executions.routes.ts](../backend/src/modules/executions/executions.routes.ts) |
| GET | `/api/executions/:id` | [executions.routes.ts](../backend/src/modules/executions/executions.routes.ts) |
| GET | `/api/executions/:id/logs` | [executions.routes.ts](../backend/src/modules/executions/executions.routes.ts) |
| POST | `/api/executions/:id/cancel` | [executions.routes.ts](../backend/src/modules/executions/executions.routes.ts) |
| POST | `/api/executions/:id/artifacts` | [executions.routes.ts](../backend/src/modules/executions/executions.routes.ts) |
| POST | `/api/executions/:id/comments` | [executions.routes.ts](../backend/src/modules/executions/executions.routes.ts) |
| POST | `/api/executions/:id/interventions` | [executions.routes.ts](../backend/src/modules/executions/executions.routes.ts) |
| PATCH | `/api/executions/:id/interventions/:interventionId` | [executions.routes.ts](../backend/src/modules/executions/executions.routes.ts) |
| PATCH | `/api/executions/:id/status` | [executions.routes.ts](../backend/src/modules/executions/executions.routes.ts) |
| GET | `/api/integrations` | [integrations.routes.ts](../backend/src/modules/integrations/integrations.routes.ts) |
| POST | `/api/integrations` | [integrations.routes.ts](../backend/src/modules/integrations/integrations.routes.ts) |
| PATCH | `/api/integrations/:id` | [integrations.routes.ts](../backend/src/modules/integrations/integrations.routes.ts) |
| GET | `/api/integrations/:id/deliveries` | [integrations.routes.ts](../backend/src/modules/integrations/integrations.routes.ts) |
| DELETE | `/api/integrations/:id` | [integrations.routes.ts](../backend/src/modules/integrations/integrations.routes.ts) |
| POST | `/api/integrations/:id/test` | [integrations.routes.ts](../backend/src/modules/integrations/integrations.routes.ts) |
| GET | `/api/projects/:projectId/members` | [project-members.routes.ts](../backend/src/modules/projects/project-members.routes.ts) |
| POST | `/api/projects/:projectId/members` | [project-members.routes.ts](../backend/src/modules/projects/project-members.routes.ts) |
| PUT | `/api/projects/:projectId/members/:memberId` | [project-members.routes.ts](../backend/src/modules/projects/project-members.routes.ts) |
| DELETE | `/api/projects/:projectId/members/:memberId` | [project-members.routes.ts](../backend/src/modules/projects/project-members.routes.ts) |
| GET | `/api/projects` | [projects.routes.ts](../backend/src/modules/projects/projects.routes.ts) |
| POST | `/api/projects` | [projects.routes.ts](../backend/src/modules/projects/projects.routes.ts) |
| GET | `/api/projects/:id` | [projects.routes.ts](../backend/src/modules/projects/projects.routes.ts) |
| PUT | `/api/projects/:id` | [projects.routes.ts](../backend/src/modules/projects/projects.routes.ts) |
| DELETE | `/api/projects/:id` | [projects.routes.ts](../backend/src/modules/projects/projects.routes.ts) |
| GET | `/api/schedules` | [schedules.routes.ts](../backend/src/modules/schedules/schedules.routes.ts) |
| POST | `/api/schedules` | [schedules.routes.ts](../backend/src/modules/schedules/schedules.routes.ts) |
| PATCH | `/api/schedules/:id` | [schedules.routes.ts](../backend/src/modules/schedules/schedules.routes.ts) |
| DELETE | `/api/schedules/:id` | [schedules.routes.ts](../backend/src/modules/schedules/schedules.routes.ts) |
| GET | `/api/scripts` | [scripts.routes.ts](../backend/src/modules/scripts/scripts.routes.ts) |
| POST | `/api/scripts` | [scripts.routes.ts](../backend/src/modules/scripts/scripts.routes.ts) |
| GET | `/api/scripts/:id` | [scripts.routes.ts](../backend/src/modules/scripts/scripts.routes.ts) |
| PUT | `/api/scripts/:id` | [scripts.routes.ts](../backend/src/modules/scripts/scripts.routes.ts) |
| DELETE | `/api/scripts/:id` | [scripts.routes.ts](../backend/src/modules/scripts/scripts.routes.ts) |
| GET | `/api/stats` | [stats.routes.ts](../backend/src/modules/stats/stats.routes.ts) |
| GET | `/api/projects/:projectId/suites` | [suites.routes.ts](../backend/src/modules/suites/suites.routes.ts) |
| POST | `/api/projects/:projectId/suites` | [suites.routes.ts](../backend/src/modules/suites/suites.routes.ts) |
| PUT | `/api/projects/:projectId/suites/:suiteId` | [suites.routes.ts](../backend/src/modules/suites/suites.routes.ts) |
| DELETE | `/api/projects/:projectId/suites/:suiteId` | [suites.routes.ts](../backend/src/modules/suites/suites.routes.ts) |
| GET | `/api/test-plans` | [test-plans.routes.ts](../backend/src/modules/test-plans/test-plans.routes.ts) |
| GET | `/api/test-plans/:id` | [test-plans.routes.ts](../backend/src/modules/test-plans/test-plans.routes.ts) |
| POST | `/api/test-plans` | [test-plans.routes.ts](../backend/src/modules/test-plans/test-plans.routes.ts) |
| PUT | `/api/test-plans/:id` | [test-plans.routes.ts](../backend/src/modules/test-plans/test-plans.routes.ts) |
| DELETE | `/api/test-plans/:id` | [test-plans.routes.ts](../backend/src/modules/test-plans/test-plans.routes.ts) |
| POST | `/api/test-plans/:id/runs` | [test-plans.routes.ts](../backend/src/modules/test-plans/test-plans.routes.ts) |
| GET | `/api/test-plans/:id/runs/latest` | [test-plans.routes.ts](../backend/src/modules/test-plans/test-plans.routes.ts) |
| POST | `/api/test-plans/:id/runs/retry` | [test-plans.routes.ts](../backend/src/modules/test-plans/test-plans.routes.ts) |
| GET | `/api/suites/:suiteId/testcases` | [testcases.routes.ts](../backend/src/modules/testcases/testcases.routes.ts) |
| POST | `/api/suites/:suiteId/testcases` | [testcases.routes.ts](../backend/src/modules/testcases/testcases.routes.ts) |
| GET | `/api/suites/:suiteId/testcases/:tcId` | [testcases.routes.ts](../backend/src/modules/testcases/testcases.routes.ts) |
| POST | `/api/suites/:suiteId/testcases/:tcId/suggest-steps` | [testcases.routes.ts](../backend/src/modules/testcases/testcases.routes.ts) |
| PUT | `/api/suites/:suiteId/testcases/:tcId` | [testcases.routes.ts](../backend/src/modules/testcases/testcases.routes.ts) |
| DELETE | `/api/suites/:suiteId/testcases/:tcId` | [testcases.routes.ts](../backend/src/modules/testcases/testcases.routes.ts) |
| POST | `/api/suites/:suiteId/testcases/:tcId/duplicate` | [testcases.routes.ts](../backend/src/modules/testcases/testcases.routes.ts) |
| PATCH | `/api/suites/:suiteId/testcases/:tcId/move` | [testcases.routes.ts](../backend/src/modules/testcases/testcases.routes.ts) |
| GET | `/api/suites/:suiteId/testcases/:tcId/versions` | [testcases.routes.ts](../backend/src/modules/testcases/testcases.routes.ts) |
| GET | `/api/users` | [users.routes.ts](../backend/src/modules/users/users.routes.ts) |
| POST | `/api/users` | [users.routes.ts](../backend/src/modules/users/users.routes.ts) |
| GET | `/api/users/:id` | [users.routes.ts](../backend/src/modules/users/users.routes.ts) |
| PUT | `/api/users/:id` | [users.routes.ts](../backend/src/modules/users/users.routes.ts) |
| DELETE | `/api/users/:id` | [users.routes.ts](../backend/src/modules/users/users.routes.ts) |

## Verificação reproduzível

Execute `node scripts/verify-local.cjs` a partir da raiz com o Kiri ativo. O relatório em `docs/validation/local-results.json` registra status e duração das requisições locais exercitadas. A presença nesta tabela não implica teste de todos os endpoints.
