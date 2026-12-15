# Suíte 2127 no goState — Campos obrigatórios

Adaptação da suíte de lançamento de pedidos do QA do Essence. Origem no repositório `essence-qa-automation`, em `qa-playwright/suites/chamados_dez_2026/08_go_lancamento_campos_obrigatorios_2127.spec.mjs`. O design de referência está em `qa-playwright/design-de-teste/chamado-2127-lancamento-campos-obrigatorios.md`.

Os quatro casos desse arquivo foram portados para uma única suíte Playwright. O agente executa cada cenário em uma página nova, prepara as pré-condições dentro do próprio cenário e grava os resultados com os IDs de origem. O formulário simulado acompanha o script, usa dados fictícios e bloqueia requisições externas. O piloto valida o fluxo de execução e as asserções no goState. A homologação no Essence requer o ambiente local autenticado, a massa aprovada e a validação dos seletores no formulário real.

| Caso | Verificação simulada | Resultado local |
|---|---|---|
| 2127-CT01 | Asteriscos em Cliente, Tipo de entrada e Coleta ou entrega, além de OS quando exigida | Passou |
| 2127-CT02 | Modal com a lista de pendências, destaque dos campos e botão habilitado após fechar | Passou |
| 2127-CT03 | Cliente preenchido sai da lista de pendências ao tentar novamente sem recarregar | Passou |
| 2127-CT04 | Correção de tipo e coleta ou entrega remove os avisos, mantém o botão habilitado e não gera erros JavaScript ou requisições na simulação | Passou |

## Reexecutar no goState

1. Abra **Scripts** e selecione o projeto **Essence QA — Piloto 2127 simulado**.
2. Abra `essence-2127-campos-obrigatorios-simulacao.spec.js`.
3. Clique em **Executar**, selecione Chromium e deixe a opção de capturas marcada. A execução usa o agente disponível no Kiri.
4. Abra os detalhes para consultar os passos marcados com CT01 a CT04 e as evidências.

O [registro local](resultado-local.json) contém o ID da execução e os quatro resultados. A aba de artefatos exibiu a [captura do modal](ct02-modal.png) na [interface do goState](execucao-gostate.png). A execução isolada ficou registrada em [resultado separado](resultado-isolado.json).

## Reinstalação e manutenção

`node scripts/register-essence-2127.cjs` valida a composição e os IDs sem gravar dados. Acrescente `--install` para registrar localmente e `--run` para executar. O comando reutiliza o projeto e o script quando o conteúdo coincide. Caso detecte uma versão editada no goState, preserva essa versão e solicita conciliação.

O [arquivo de testes](../../../qa-adapters/essence/2127/validacao-pedidos.spec.cjs) tem as ações de página e as asserções. A [página simulada](../../../qa-adapters/essence/2127/formulario-simulado.html) fica separada na origem e é incorporada no registro do script. O piloto funciona com o executor existente e não exige alteração das imagens do Kiri.

O gate da automação original do Essence continua reprovado pela categoria de esperas fixas já presente na fonte. Foi executado em cópia temporária com a origem montada somente para leitura. O repositório de origem e a baseline foram preservados. Não houve mudança de endpoint nesta entrega.
