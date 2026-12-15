# Implementação inicial — autoria QA adaptativa

Autorizada pelo usuário; execução inline em worktree isolada. Sem commit, push ou integração Essence.

## Design de teste

| Regra | Técnica | Caso | Camada |
|---|---|---|---|
| Intenção e expectativa obrigatórias | Partição válida/inválida e limites | Objetivo vazio, status 99/200/600, JSON inválido/vazio/válido | Unidade/API |
| Prévia não executa | Transição de estado | Prévia → aplicar rascunho → salvar → executar | API/E2E |
| Texto e entrada são dados | Valores especiais | Aspas, texto semelhante a código e URL executável | Unidade/E2E |
| Histórico e escopo preservados | Tabela de decisão | Editor autorizado, anônimo, somente leitura, passos existentes | API/E2E |
| Usabilidade do trecho alterado | Partição de viewport | Desktop e 360 px com formulário/prévia | E2E |

## Recorte e arquivos

- [x] Registrar escopo completo no documento 12 e atualizar plano diretor/etapas.
- [x] Teste inicialmente falhando pela ausência de `buildGuidedCase`.
- [x] Implementar domínio/caso de uso puro/rota em `backend/src/modules/qa-authoring`.
- [x] Formulário isolado em `frontend/src/features/qa-authoring` e adaptação mínima do editor existente.
- [x] Validar contratos HTTP, permissão, persistência e execução local.
- [x] Revisão final independente e documentação de evidências.
- [x] Sincronização dos arquivos próprios e início da instância principal com o recorte verificado.

## Registro de execução

Arquitetura original e alterações anteriores foram preservadas por sobreposição em worktree isolada. QA fonte somente lido. Backend e frontend compilam. Dez testes backend passaram, incluindo três de autoria. A adaptação completa do QA e E0–E9 permanecem em andamento; este recorte não declara essas etapas concluídas.

Final: fixed prévia desatualizada — edição bloqueada durante resposta retida, E2E RED→GREEN; suíte 11/11 e dois casos gerados aprovados pelo agente.

Final: fixed mistura de design ativo — teste trocar modelo mantém notas livres e somente um design ativo RED→GREEN; suíte 11/11.

Final: correção documental incorporada — histórico legado não versiona descrição/design; limite registrado até E2. Sem achados menores pendentes desta revisão. Sem commit/push por instrução explícita do usuário; ledger mantido em arquivo.

Instância principal: backend/frontend reconstruídos e iniciados no Kiri, volume original preservado. Smoke autenticado confirmou saúde, prévia e formulário no editor existente, sem alterar casos. Admin/agent continuam em execução; agent/backend saudáveis. Instância isolada de ensaio parada, volume preservado. Arquivos próprios sincronizados com backup das versões anteriores na worktree.
