# 09 — Handoff para Antigravity com UI/UX Pro Max

Consulte a [mensagem pronta e a ordem de entrega das telas](13-entrega-para-antigravity.md) para iniciar pela criação guiada e acompanhar cada refatoração.

## Mandato

Transformar os contratos funcionais deste plano em layout e interação claros. A presente entrega não desenha telas nem escolhe paleta, tipografia, ícones, tema, espaçamento ou animações. O Antigravity será responsável por essas decisões quando cada etapa for autorizada para implementação.

Layout deve servir à sequência de trabalho e à completude dos dados. Não alterar estado, fórmula, permissão, contrato de API ou fronteira de módulo para acomodar uma escolha estética. Quando houver conflito, registrar proposta e resolver com responsável do contrato antes de seguir.

## Preparação existente

O repositório contém o workflow [ui-ux-pro-max](../../.agent/workflows/ui-ux-pro-max.md) e o script `.agent/.shared/ui-ux-pro-max/scripts/search.py`, verificados nesta leitura. Não foram executados para produzir design nesta entrega.

Ao iniciar o trabalho visual autorizado, confirmar a versão/instruções disponíveis e, conforme o workflow, gerar/persistir um design system para o goState. Comando de referência do workflow, para execução futura:

```powershell
python .agent/.shared/ui-ux-pro-max/scripts/search.py "test management quality assurance operational platform" --design-system --persist -p "goState"
```

Não executar esse comando como parte da conclusão documental. O resultado é orientação de apresentação e não substitui os contratos deste plano. Não instalar ferramentas, publicar site ou conectar serviços externos por inferência.

## Pacote que cada etapa deve entregar ao Antigravity

1. Objetivo da tarefa e perfil que a executa.
2. Rota principal, contexto, entradas possíveis e destino após concluir/cancelar.
3. Ação principal e ações secundárias, com permissão e efeito.
4. Dados de entrada e leitura, campos obrigatórios, validação, exemplos fictícios e classificação de segredo.
5. Estados: inicial, vazio, filtrado vazio, carregando, parcial, erro, bloqueio, conflito, sucesso, arquivado e sem acesso.
6. Contratos de API/eventos e forma de atualização; o que é confirmado no servidor.
7. Hierarquia de informação, sem especificar estilo: contexto → objetivo → ação → fatos/detalhes → relações/próxima tarefa.
8. Critérios funcionais, de acessibilidade e de responsividade; fixtures de teste.

Um pacote incompleto é uma pendência de análise. O designer não precisa deduzir regra de negócio a partir de um endpoint ou inventar dados que o backend ainda não entrega.

## Matriz de adaptação por etapa

| Etapa | Trabalho de layout/interação a especificar e executar depois | Não pode regredir |
|---|---|---|
| E0 | Inventário, linguagem e mapa de tarefas; ainda sem remodelação visual | Escopo e funções existentes inventariados |
| E1 | Contexto de organização/projeto, mensagens de erro/permissão e identificação de operação | Autoridade de escopo no servidor |
| E2 | Revisões, linhagem, rótulos de legado e indicação de dado desconhecido | Imutabilidade e histórico |
| E3 | Navegação principal direta, grupos fixos, URLs e retorno com filtros | Nenhum módulo principal escondido dentro de página |
| E4 | Formulários de casos/coleções/planos/ambientes, rascunho/publicação e editor | Resultado esperado e preservação do conteúdo |
| E5 | Pré-validação, confirmação, visão de rodada, itens/tentativas e ações de cancelamento | Estados reais e distinção entre falha, erro e bloqueio |
| E6 | Calendário/fuso/ocorrências, evidências, retenção e operação | Prévia de impacto e histórico acessível |
| E7 | Catálogo de relatórios, filtros, resumo, tabelas e exportação | Universo completo, fórmulas e origem de cada número |
| E8 | Fluxo de conexão, capacidades/scopes e entregas usando adaptador de referência | Nenhuma conexão/ação externa ativada implicitamente |
| E9 | Coerência entre áreas, percurso por perfil e revisão dos estados excepcionais | Tarefa inteira e dados acessíveis no desktop e mobile |

## Brief por conjunto de telas

### Navegação e contexto

Usar o documento 04 como fonte. Mostrar projeto atual em toda tarefa que depende dele. Não colocar Planos, Ambientes ou Equipe novamente como abas do Projeto. Breadcrumb orienta localização; links relacionados abrem registros, não substituem o menu de módulos.

Validar busca pelo destino, navegação por teclado, estado ativo e retorno. Em mobile, menu pode recolher, mas deve preservar nomes acessíveis, contexto e todas as tarefas autorizadas.

### Listagens e criação

Organizar filtro, contagem total, resultados e ação de criação de forma previsível entre áreas. Criar a partir da listagem global e a partir de um contexto relacionado deve usar o mesmo contrato de formulário.

Campos avançados podem ser progressivamente apresentados, mas resultado esperado, ambiente, situação e pendência não podem ficar escondidos. Criar dependência simples no contexto deve voltar ao ponto de origem com o vínculo preenchido. Não encadear várias janelas sobrepostas.

### Detalhes e edição

Priorizar identidade, contexto, situação e efeito das ações. Exibir fatos essenciais juntos; logs extensos ou versões têm links/seções próprias. Remover abas usadas como menu de dados fundamentais. Edição técnica e consulta de histórico não compartilham estado destrutivo.

Modo Lista/Canvas é escolha de representação do mesmo conteúdo. Não usar animação/conversão para ocultar perda de controle de fluxo ou de parâmetros. Preview deve explicar ações e expectativas sem exigir conhecimento de JavaScript.

### Rodadas, erros e investigação

Mostrar o que foi solicitado, o que efetivamente entrou no escopo, o que está ativo e o que não executou. Item com falha oferece expectativa, observação, tentativa e evidência; erro de infraestrutura oferece causa técnica sanitizada e ação possível.

Não usar o mesmo rótulo “Falhou” para tudo. Não tornar verde uma rodada com itens não avaliados só porque os executados passaram. Retries permanecem visíveis. Cancelamento em processamento não aparece como finalizado antes da confirmação/política.

### Relatórios e evidências

Organizar por pergunta de negócio. Mostrar unidade, período, fuso, quantidade de dados e fórmula acessível. Gráfico tem tabela/detalhe equivalente. Filtro e exportação se referem ao mesmo universo; downloads grandes mostram tarefa, progresso e prazo de acesso.

Evidência informa origem e retenção. Indisponibilidade de arquivo não vira um espaço vazio sem explicação. Conteúdo grande precisa de leitura, busca/download quando autorizado e contexto ao retornar.

### Administração e integrações

Separar operação cotidiana de manutenção destrutiva. Distinguir usuário, equipe de projeto, agente, credencial pessoal e conta de serviço. Não exibir segredo por padrão nem prometer recuperar valor que só é mostrado uma vez.

Conexão possui validação não destrutiva e teste de envio separados. O futuro provedor Essence só será apresentado quando houver adaptador implementado e projeto de integração autorizado. Não criar menu, wizard ou mock de “Essence conectado” nesta remodelação documental.

## Definição de pronto de layout por entrega

- Sem sobreposição, rótulos/tooltips cortados, campo comprimido ou overflow horizontal não intencional.
- Teclado, foco, erros associados e nomes acessíveis funcionam nas ações principais.
- Dados obrigatórios legíveis; cor não é o único indicador de situação.
- Texto usa o glossário e ações explícitas; não mostra termos de infraestrutura para orientar uma tarefa de QA comum.
- Mesmas permissões e informações em desktop/mobile; tabela ampla oferece adaptação deliberada, não ocultação arbitrária de colunas importantes.
- URLs diretas, voltar, recarregar e link compartilhado preservam contexto.
- Capturas reais e testes das telas/componentes alterados em viewports representativos; não homologar só por imagem de um design proposto.
- Comparar com contratos do backend; nenhum cálculo/regra criado exclusivamente no componente.

As referências de acessibilidade estão no documento 00. Os viewports já usados no QA — 1920, 1366, 1024, 412, 375 e 360 px — servem de base local; a lista final de dispositivos suportados deve ser acordada no produto.

## Prompt de entrada para uma etapa futura

> Leia PLANO-REMODELACAO-GOSTATE.md, os contratos e o brief da etapa autorizada. Use o workflow UI/UX Pro Max existente para definir a apresentação. Preserve regras RN, permissões, unidades, fórmulas, contextos e rotas. Remova navegação de módulo escondida dentro de páginas; não substitua por outros submenus. Antes de implementar, apresente o fluxo da tarefa com estados e dados necessários. Não conecte Essence nem outro serviço externo. Entregue a adaptação com evidências reais, testes do fluxo e responsividade apenas das partes alteradas. Registre divergências de contrato em vez de resolvê-las por suposição.

Esse prompt orienta uma execução futura; não é uma instrução para iniciar implementação automaticamente ao encontrar o documento.
