# Fluxogramas, dashboard e manutenção de projetos

## Uma definição por caso

O editor usa os mesmos passos para executar um caso sequencial, montar seu fluxograma e exibir a lista editável. Selecione um nó do fluxograma para abrir o passo correspondente. A criação guiada gera uma prévia e, ao aplicar, atualiza o mesmo rascunho. Alterne entre Fluxograma e Passos sem criar uma versão. Salvar registra a nova versão.

Casos previamente modelados com ramificações mantêm nós, arestas e saídas condicionais. A lista mostra a estrutura do fluxo e abre a configuração original do bloco selecionado.

## Fluxos do acervo do Essence

O script `scripts/backfill-essence-flows.cjs` preenche somente casos em rascunho, pertencentes ao projeto de origem, que ainda têm a matriz de passos vazia. Cada alteração gera uma versão. A preparação usou 67 relatórios e as marcações do Playwright para o caso sem relatório com passos. A conversão para ações executáveis acontece no editor, em **Adaptar para uma ação**. O relatório, a origem e o status histórico continuam associados às referências. A pipeline do chamado 2127 executa o Playwright original no Kiri e mantém seu histórico em **Execuções**.

## Dashboard e navegação

O dashboard consulta o estado atual do goState. **Atividade recente** reúne as execuções comuns e as pipelines efêmeras, com links para detalhes. **Histórico importado** mostra os resultados e evidências registrados no acervo. Em **Projetos**, a descrição e a edição ficam no cabeçalho e as configurações ficam em **Manutenção**.


## Verificação no Kiri

A API retornou 68 casos com 466 passos de referência, 70 resultados históricos e 504 evidências. Em duas consultas locais autenticadas, o dashboard respondeu HTTP 200 em 13 e 23 ms. A gravação WebM da execução 2127 respondeu HTTP 206 em uma requisição parcial. No Edge, foram conferidos a sincronização entre Criação guiada, Passos e Fluxograma, o alinhamento dos filtros em desktop e a ausência de rolagem horizontal a 390 px nas páginas verificadas.

O quality gate do acervo original apontou esperas fixas como bloqueador. Os arquivos de automação do Essence permanecem na estrutura original.

Capturas disponíveis em [docs/validation/fluxos-dashboard](../validation/fluxos-dashboard).
