# Navegação, execução ao vivo e acervo do Essence

## Decisões de produto

O plano diretor e a documentação original de execuções separam cadastro, execução, passos e artefatos. A navegação segue o trabalho habitual de QA com Projetos, Casos de teste, Execuções e Relatórios. Operações de configuração ficam agrupadas. Ambientes, equipe, suítes, scripts e planos são acessados a partir do projeto. A lista de projetos virou uma lista de linhas, com o nome por inteiro e ações acessíveis. O painel inicial abre em Projetos.

TestRail usa casos e suítes como entrada para a execução. Cypress Cloud reúne resultados, logs e artefatos na rodada. BrowserStack mostra a sessão e a gravação na mesma área. O goState adotou essas relações no fluxo e usa sua interface própria. [TestRail](https://support.testrail.com/hc/en-us/articles/7076838639892-Creating-new-test-runs) · [Cypress Cloud](https://docs.cypress.io/cloud/features/recorded-runs) · [BrowserStack](https://www.browserstack.com/docs/automate/playwright/debug-failed-tests)

## Da fila ao vídeo

Em **Projetos → Essence QA → Execuções**, selecione a pipeline do lançamento 2127. O detalhe da rodada acompanha fila, preparação e resultado. O navegador roda no Kiri e o painel exibe os quadros mais recentes durante os testes. A gravação WebM é finalizada quando o contexto Playwright encerra e fica disponível junto aos resultados e evidências. [Gravação no Playwright](https://playwright.dev/docs/videos)

O trabalhador do 2127 compartilha somente os arquivos de mídia do trabalho atual com o container. A tela ao vivo começa após a autenticação e a seleção da loja. O backend guarda o quadro recente em memória e verifica o acesso ao projeto em cada consulta. As execuções normais do agente enviam quadros temporários à sala da rodada e usam a publicação de artefatos existente para o vídeo. [Eventos voláteis no Socket.IO](https://socket.io/docs/v4/emitting-events/#volatile-events)

## Acervo e manutenção

Em **Projetos → Essence QA → Acervo do Essence**, busque a suíte por nome ou grupo. O painel abre o código, os passos registrados, os relatórios e os arquivos de evidência. Os componentes compartilhados ficam no acervo com o caminho de origem. O download usa acesso do projeto e o arquivo é servido como anexo.

O importador preserva 68 specs web Playwright em sete grupos, 70 resultados e 504 arquivos de evidência. Os casos correspondentes entram como rascunhos do editor guiado. Em **Suítes e coleções**, crie uma suíte e duplique os casos que pretende usar como referência. Para manter código Playwright, abra a spec no acervo e reaproveite os módulos originais de `core`, `helpers` e `pages`. As duas rodadas sem correspondência segura aparecem em **Resultados e evidências sem vínculo automático**.

A execução automática do 2127 usa o adaptador da branch e a conta de QA existente. Os demais specs foram importados como fonte e histórico. Cada adaptação executável depende de revisar o ambiente, os efeitos sobre a base e os componentes usados pelo spec. O importador exclui a configuração local de credenciais.

## Base limpa e recuperação

A instalação usa `GOSTATE_DATA_VOLUME=gostate_essence_qa_20261209` no Kiri. O volume anterior `gostate_backend_data` continua disponível para recuperação. O importador `scripts/import-essence-catalog.cjs` exige uma base vazia e monta a pasta original de QA em modo de leitura. Mudar a variável para o volume anterior e recriar o backend restaura a base anterior.

## Validação no Kiri

- A base ativa retornou um projeto. O acervo retornou 68 specs, 70 resultados e 504 evidências. A planilha de evidência abriu como download autenticado. A pasta QA do repositório de automação e a de sistema-web têm conteúdo idêntico nos diretórios de suítes, resultados, evidências, páginas, helpers, core e runner.
- Na execução `c9ceb114-4b73-4bfe-99f0-0ca2a199d490`, o painel exibiu quadros diferentes durante o teste e reproduziu a gravação final de 1.554.815 bytes. CT01 e CT02 passaram. CT03 falhou na verificação de Tipo de entrada na combinação parcial. [Verificação da rodada](../validation/live-e-acervo/validacao.json)
- O Kiri registrou a remoção automática do container do frontend cinco minutos após o resultado. A gravação e a evidência ficaram no volume do goState. [Evento de descarte](../validation/live-e-acervo/descarte.json)
- O caminho do agente de scripts também foi exercitado em uma instância isolada. A consulta real à saúde da API passou, emitiu quatro quadros distintos e gerou um WebM de 28.039 bytes. [Verificação do agente](../validation/live-e-acervo/agente-convencional.json)
- No Edge, a verificação de 16 telas a 390 px encontrou zero rolagem horizontal no corpo principal. O quality gate do repositório de QA continua sinalizando esperas fixas nas suítes originais.

[Projetos](../validation/live-e-acervo/projetos.png) · [Acervo](../validation/live-e-acervo/acervo.png) · [Ao vivo](../validation/live-e-acervo/execucao-ao-vivo.png) · [Gravação e cenário](../validation/live-e-acervo/video-e-evidencia.png)
