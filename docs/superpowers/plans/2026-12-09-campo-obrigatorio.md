# E4 — Campo obrigatório na criação guiada

Adapta o padrão do caso 2127-CT02 do QA para formulários web de teste. O usuário informa o nome acessível do campo de texto, o nome do botão e a mensagem esperada. A prévia gera passos existentes e registra a intenção na descrição do caso.

| Regra | Técnica | Verificação |
|---|---|---|
| A tentativa parte de um campo vazio | Partição de equivalência | Limpar o campo, verificar o valor vazio e clicar no botão nomeado |
| A ação dispara o aviso previsto | Transição de estado | Aprovar com aviso novo e reprovar com aviso ausente ou previamente visível |
| A autoria exige alvos e mensagem | Entradas válidas e inválidas | Rejeitar campos vazios e serializar aspas sem ambiguidade |

O recorte verifica a transição visível em formulários de teste. A confirmação de ausência de gravação no servidor exige um critério dedicado e pertence a outra extensão do modelo. Sessões autenticadas e outros tipos de campo entram em blocos próprios.

Implementação em `backend/src/modules/qa-authoring` e `frontend/src/features/qa-authoring`. Validação pelo compilador existente, prévia HTTP, editor e agente Kiri usando dados fictícios.
