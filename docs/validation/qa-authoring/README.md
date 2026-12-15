# Validação da autoria QA adaptativa — 08/12/2026

## Backend

Build TypeScript concluído. Dez testes Node do backend passaram, incluindo validação dos modelos, protocolo/credencial em endereço, expectativa vazia e serialização. Um teste adicional do frontend verifica substituição do design ativo com preservação de notas livres: total 11/11.

## Frontend e responsividade

Build TypeScript/Vite concluído. Edge headless validou formulário e prévia em 1366 e 360 px, ausência de overflow horizontal, aplicação, salvamento e reabertura. A edição fica bloqueada durante a prévia; regressão com requisição deliberadamente retida passou. Capturas neste diretório mostram apenas fixtures locais. Estilo existente mantido; o trabalho visual permanece com Antigravity.

## API

`POST /api/qa-authoring/preview`: contratos 200/422 e negações 401/403 conferidos. Medições locais de 3 ms em cada chamada do último ensaio, sem SLO inferido. Detalhes em `results.json`. Prévia não alterou o caso. Persistência permanece autorizada pelas rotas existentes de caso/projeto.

## Executor no Kiri

Dois casos gerados passaram no agente: consulta de saúde com status/JSON e página com texto visível. O segundo foi criado pelo formulário, salvo e reaberto antes de executar. Evidência de métricas da consulta presente. Projeto Compose, rede, portas 14000/15173 e volume próprios; nenhuma chamada ao Essence ou serviço externo.

## Quality gate do QA fonte

O gate do `essence-qa-automation` foi executado em container descartável, com fonte montada somente para leitura e cópia temporária dos scripts com finais de linha LF (Bash local indisponível; scripts originais CRLF). Resultado: **reprovado**, com uma categoria bloqueadora de esperas fixas preexistentes e três avisos, incluindo logs, possíveis segredos em fixtures upstream e audit não executado por ausência de lockfile. Nenhuma baseline foi criada/alterada. O QA fonte não foi modificado. Esse resultado confirma que importar helpers/specs sem adaptação seria inadequado. Não há aprovação global do QA nem da remodelação completa.

## Revisão independente

Dois achados importantes corrigidos: prévia desatualizada durante edição e mistura de design antigo com passos substituídos. Regressões inicialmente falharam e passaram após correção. Pequena correção documental incorporada: o histórico legado ainda não versiona descrição/design, apenas passos/comentário/autoria; snapshots completos pertencem a E2.

## Instância principal

Recorte sincronizado e backend/frontend reconstruídos no Kiri. Verificação autenticada confirmou saúde, resposta da prévia e formulário visível no editor em `http://localhost:5173`, sem alterar casos existentes. Quatro serviços em execução; backend e agent saudáveis. O ambiente isolado foi parado e seu volume preservado.

## Reprodução

Na raiz do goState, com PowerShell, Node, dependências backend/frontend/agent e Edge instalados:

```powershell
./scripts/start-qa-authoring-verification.ps1
npm.cmd run build --prefix backend
node --test backend/tests/*.test.cjs scripts/test-guided-description.cjs
node scripts/verify-qa-authoring.cjs
```

Credenciais isoladas são geradas em `.verification/.env`, ignorado pelo Git, sem copiar o `.env` principal. Não publicar esse arquivo. Para encerrar a instância de ensaio, usar `Kiri/bin/docker.exe --context kiri compose --project-name gostate-qa-adaptativo --env-file .verification/.env -f compose.qa-authoring.yml down` pelo executável do Kiri; não usar remoção de volumes. O ensaio não altera o projeto normal.
