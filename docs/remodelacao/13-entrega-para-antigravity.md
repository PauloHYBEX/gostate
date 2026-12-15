# Entrega de telas para o Antigravity

Use o [handoff por etapa](09-handoff-antigravity.md) como documento principal. Para cada tela, consulte [menus e rotas](04-menus-e-rotas.md), [fluxos e cadastros](05-fluxos-e-cadastros.md) e o contrato da entrega. Para autoria, consulte [QA adaptativo](12-qa-automation-adaptativo.md). Para relatórios, acrescente [indicadores e fórmulas](06-relatorios-e-indicadores.md).

## Mensagem para enviar ao Antigravity

> No repositório goState, use a skill UI/UX Pro Max indicada no documento 09. Comece pelo fluxo Criação guiada QA do editor, usando os modelos Web e API existentes. Organize objetivo, regra, pré-condições, expectativa, prévia e ações de aplicação e salvamento. Teste com o servidor local e dados fictícios. À medida que cada pacote funcional for liberado, atualize apenas as telas desse pacote. Preserve rotas e navegação, campos validados, permissões e separação entre prévia, salvamento e execução. Registre dúvidas de produto junto ao contrato da tela. Entregue a tela funcionando, com capturas e verificação de teclado, erros e responsividade.

## Ordem de trabalho

| Entrega | Trabalho do Antigravity | Quando pegar |
|---|---|---|
| Criação guiada QA | Modelos de texto Web, campo obrigatório e API, prévia, confirmação de substituição e ações do editor | Disponível no editor. Consulte as [evidências iniciais](../validation/qa-authoring/README.md) e as [capturas de campo obrigatório](../validation/e4-campo-obrigatorio/README.md) |
| Catálogo de casos | Seleção de projeto e coleção, filtros de título, tipo e situação, contagem, rascunho e retorno do editor | Disponível no menu Casos de teste. Consulte as [capturas](../validation/e3-navegacao/README.md) |
| Planos, ambientes e equipe | Seletor de projeto, listagens, ações e estados de acesso | Disponíveis no menu. Consulte as [capturas e rotas](../validation/e3-navegacao/README.md) |
| Coleções | Seletor de projeto, busca, listagem, criação, renomeio e vínculos | Disponível no menu. Consulte as [capturas e o contrato](../validation/e3-navegacao/README.md) |
| Auditoria | Identificação da trilha de ações, filtros, paginação e acesso restrito | Disponível em `/app/audit` para administradores. Consulte as [capturas](../validation/e3-navegacao/README.md) |
| Perfil e pipe efêmero | Revisões em Ambientes. Disparo, histórico, resultados e evidência em Execuções | O link em Ambientes abre Execuções com o projeto selecionado. Cada rodada tem um endereço para consulta. [Etapas e evidências](../validation/essence-ephemeral/PIPE-2127.md) |
| Execuções e evidências | Rodada, itens, tentativas, erros, cancelamento e links para evidências | Quando os estados e contratos dessas telas forem entregues |
| Relatórios e integrações | Filtros, tabela, exportação e fluxos de conexão de referência | Quando as fórmulas e capacidades estiverem implementadas |

## Contrato do catálogo de casos

A rota `/app/test-cases` recebe `projectId` e `suiteId`. O usuário pode escolher projeto e coleção, consultar os casos e abrir um deles em seu editor existente. O acesso direto usa as mesmas APIs e autorizações do fluxo anterior. A criação exige nome e coleção e envia um rascunho vazio ao editor, onde a criação guiada fica disponível.

Trate carregamento, erro de consulta, ausência de projeto, ausência de coleção, lista vazia, ausência de permissão de escrita e falha de salvamento. Ao voltar do editor, preserve projeto e coleção. Enquanto a coleção for obrigatória no modelo de dados, deixe-a explícita no formulário.

Os parâmetros `q`, `type` e `status` compõem o filtro. A contagem mostra resultados filtrados e o total da coleção. O estado «Nenhum caso corresponde aos filtros» permite limpar a filtragem sem perder o vínculo com projeto e coleção. Em Auditoria, preserve os parâmetros `entity`, `action`, `user_id` e `page` ao compartilhar a URL.

Em 09/12/2026, a validação em Kiri isolado e Edge confirmou navegação pelo menu, coleção vazia, criação do rascunho, acesso à criação guiada, retorno com filtros e recarga em 360 px. Um perfil somente leitura consultou a lista e recebeu 403 ao tentar gravar. O teste também verificou que uma coleção de outro projeto não aparece no catálogo selecionado.

## Como acompanhar cada refatoração

1. Pegue o pacote funcional entregue e confira rotas reais, demonstração local, campos, permissões e estados. Trabalhe no tema e na apresentação com o UI/UX Pro Max.
2. Combine os arquivos de cada rodada com quem mantém o contrato e faça a alteração visual em uma cópia de trabalho separada. Registre a revisão de origem. Antes de integrar, verifique as mudanças funcionais feitas depois dela.
3. Teste a tarefa inteira com dados fictícios. Confira navegação por teclado, foco, mensagens de erro, URLs diretas e retorno. Valide desktop e 360 px nas telas alteradas.
4. Entregue os arquivos alterados, as capturas, os fluxos testados e as dúvidas abertas. Alterações de regra, permissão ou dados entram no pacote funcional correspondente.
