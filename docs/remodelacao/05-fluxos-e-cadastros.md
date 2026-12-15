# 05 — Fluxos e cadastros de todas as áreas

## Padrão comum de interação

Toda lista oferece título, propósito, contexto, filtros claros, ordenação, total autorizado, paginação e criação direta quando permitida. Toda criação oferece campos essenciais primeiro, validação associada ao campo, rascunho quando fizer sentido e confirmação que informa o que foi criado e a próxima ação possível.

**Salvar**, **Publicar**, **Executar**, **Arquivar** e **Excluir definitivamente** têm efeitos diferentes. Não usar “Salvar” para iniciar execução nem executar automaticamente após publicar. Atalhos “Salvar e executar” podem existir se explícitos e transacionais quanto ao conteúdo selecionado.

Páginas de detalhe começam com identidade, contexto, situação e resumo dos fatos. Informações extensas seguem em seções identificadas, com links diretos para registros relacionados. Painel lateral/modal é adequado para edição pequena; configuração extensa ou compartilhável tem página própria. Não empilhar modais e não exigir navegação por abas para completar uma tarefa.

## Fluxos principais

```mermaid
flowchart LR
    R[Requisito ou objetivo] --> C[Caso em rascunho]
    C --> V[Validar e publicar revisão]
    V --> P[Selecionar em plano ou rodada avulsa]
    P --> A[Conferir ambiente e configurações]
    A --> E[Executar rodada]
    E --> I[Investigar itens e evidências]
    I --> Q[Emitir parecer autorizado]
    Q --> H[Consultar e comparar histórico]
```

## 1. Visão geral

**Pergunta que responde:** o que precisa da minha atenção agora?

Mostrar projeto/período, trabalhos ativos, itens bloqueados, falhas que precisam de investigação, revisões pendentes e pareceres aguardando responsável. Cada quantidade abre a lista com os mesmos filtros. Uma fila de ações é mais útil que um conjunto de números sem destino.

Leitor vê escopo permitido; executor vê seus trabalhos e os compartilhados; gestor vê resumo autorizado da equipe. Falha em carregar um indicador não transforma seu valor em zero. Não duplicar fórmulas de Relatórios.

**Orientação de layout:** distinguir contexto, prioridades e visão resumida; ordem e semântica antes de escolher gráficos ou cartões.

## 2. Projetos

**Criar:** nome, propósito, responsáveis e política inicial. Código/identificador automático deve ser explicado. Configurações avançadas são opcionais e possuem defaults documentados.

**Consultar:** resumo, responsáveis, situação, referências e indicadores rastreáveis. Casos/planos/ambientes aparecem como quantidades com links filtrados, não submenus. Editar projeto altera seus dados, não o histórico dos resultados.

**Arquivar:** informar efeitos sobre novas execuções/agendamentos e preservar acesso histórico. Transferir propriedade exige responsável elegível e auditoria.

**Aceite:** criar projeto e seguir para criar caso, configurar ambiente ou convidar equipe sem perder o contexto; cada uma dessas tarefas também possui entrada própria no menu.

## 3. Casos de teste e editor

**Criar diretamente:** selecionar projeto; título, objetivo/regra, pré-condições, dados e resultado esperado. Coleção é opcional. Informar referência de requisito/chamado por link/ID, sem exigir conector.

**Preparar automação:** escolher modo guiado ou implementação em script. Guiado oferece ações tipadas, seleção estável de elemento, espera por estado e expectativa explícita. Campos técnicos devem ter instrução no momento de uso. Segredos são escolhidos por referência; não ficam em exemplos preenchidos.

Lista e Canvas representam o mesmo conteúdo canônico. Troca de modo preserva semântica ou informa incompatibilidade antes de qualquer perda. Histórico de revisões é consulta própria e não interfere no conteúdo aberto. Mudança concorrente exige resolução explícita com versão esperada; não vale “última gravação vence”.

**Publicar:** resumo de pendências, verificação de grafo, expectativas, variáveis e capacidade. Rascunho inválido pode ser salvo, mas fica identificado e não é executável. Preview do que será validado deve ser compreensível sem ler código.

**Detalhe completo:** objetivo, revisão publicada, autor, dados necessários, regra vinculada, coleções/planos que usam o caso e últimas rodadas. Botão Executar abre pré-validação/configuração, não dispara imediatamente.

**Aceite:** uma pessoa cria uma verificação API sem JavaScript e entende o retorno esperado; um mantenedor identifica a revisão exata que originou uma evidência.

## 4. Automações em script e acervo legado

Script é uma implementação versionada associada ao caso e a um pacote de dependências permitido. Oferecer documentação de entradas, variáveis, runner, bibliotecas e evidências. Conteúdo não é reescrito automaticamente por regex para “corrigir” imports/await/screenshots sem confirmação e comparação.

Na transição, Automações legadas mostra itens ainda não associados, origem e capacidade de execução. A conversão para caso exibe um preview e mantém vínculo com o original. Não criar aprovação ou requisito imaginários ao importar um script.

**Aceite:** importação com helpers/fixtures recebe validação de pacote ou explicação objetiva de incompatibilidade; copiar um arquivo isolado não é apresentado como importação completa.

## 5. Coleções

**Criar:** projeto, nome, propósito e seleção opcional de casos. Adicionar caso existente por busca e filtros, sem duplicá-lo. Criar caso a partir da coleção preenche projeto e vínculo, mas usa o mesmo cadastro principal.

**Consultar:** casos com revisão/situação, critérios do agrupamento e onde é utilizado. Membership é independente da vida do caso. Ordem é organizacional; dependência de execução precisa estar declarada em outro mecanismo.

**Aceite:** um caso participa de duas coleções sem duas identidades; remover de uma preserva o caso e seus resultados.

## 6. Planos de teste

**Criar:** projeto, nome/objetivo, escopo, responsáveis, requisitos, seleção de casos/revisões, configurações e critérios de encerramento. Seleção por filtro ou coleção mostra a política; a rodada sempre guarda os itens efetivamente resolvidos.

**Consultar:** versão do plano, cobertura, pendências, responsáveis e rodadas relacionadas. Mostrar “3 rodadas” quando forem três rodadas, não a contagem de tentativas internas. Ações: editar nova revisão, preparar rodada, duplicar e arquivar.

**Executar:** abrir prévia do escopo e ambiente; alterações relevantes exigem nova confirmação do snapshot. Não iniciar todos os casos de uma coleção por uma mudança invisível no filtro.

**Aceite:** alterar plano após uma rodada não muda o escopo nem o relatório anterior.

## 7. Ambientes

**Criar:** projeto, nome, finalidade/tipo, base URL ou conjunto de alvos, política de operações e variáveis. URLs passam por validação e disponibilidade pode ser verificada por uma ação explícita, sem executar operações de negócio.

Separar variáveis comuns, segredos, dados de massa e credenciais de serviço. Mostrar quem pode utilizar/alterar, última validação e revisão. “Mascarado” não significa “cifrado”; o backend deve assegurar o requisito de armazenamento.

**Aceite:** copiar ambiente exige confirmar novos alvos e política; nunca copiar implicitamente autorização de produção ou revelar segredos pelo formulário/exportação.

## 8. Execuções: rodadas, itens e tentativas

**Nova rodada:** projeto → origem (plano ou seleção de casos) → ambiente/configurações → pré-validação → resumo de escopo e permissões → iniciar. Preservar rascunho da seleção sem reservar agentes prematuramente.

Pré-validação mostra o que pode executar, o que está bloqueado e por quê. Para executar apenas a parte válida, exigir escolha explícita; não omitir casos silenciosamente.

**Lista:** rodada identificada por nome/ID, projeto, origem, ambiente, versão, criador, situação, progresso e resultado agregado. Filtros distinguem ciclo operacional de resultado técnico e parecer.

**Detalhe unificado:** resumo do escopo, configurações, contagens, itens com seus motivos e responsável. Cada item oferece tentativas em ordem e evidências com timestamps, mantendo resultado inicial e retries. Logs técnicos são seção consultável, não o único conteúdo apresentado ao usuário.

**Reexecutar:** distinguir “nova rodada com a mesma seleção”, “revalidar apenas itens escolhidos” e “retry técnico permitido”. Mostrar que uma nova execução pode gerar efeitos no alvo; verificar isolamento de dados.

**Cancelar:** mostrar solicitação em processamento, confirmação e motivo de exceção; não oferecer falso botão de pausa. Conclusão de um runner e indisponibilidade do agente aparecem como fatos distintos.

**Aceite:** sem consultar logs, uma pessoa identifica o que foi testado, o que falhou, o que não executou e onde está a evidência.

## 9. Agendamentos

**Criar:** nome, projeto, plano/seleção versionada, ambiente, fuso, calendário, política de sobreposição, tratamento de ocorrência perdida e limites. Oferecer linguagem compreensível e prévia das próximas ocorrências. Expressão CRON é opção avançada da mesma regra, não uma segunda implementação.

**Consultar:** próxima ocorrência calculada no servidor, última ocorrência, situação e histórico de ocorrências. Cada ocorrência referencia a rodada gerada ou o motivo de não gerar trabalho. Alterar fuso, verão/calendário, plano ou ambiente exige mostrar o efeito previsto.

Ativar/desativar não apaga ocorrências passadas. Pausar agendamento não cancela automaticamente rodadas já iniciadas. Retry de ocorrência falha não duplica uma rodada já criada.

**Aceite:** horário exibido, execução efetiva e exportação concordam no fuso escolhido, incluindo transições de calendário.

## 10. Agentes

**Consulta operacional:** nome, capacidade real, runner/protocolo, localização autorizada, heartbeat, trabalhos ativos, slots livres e situação. Usuário comum pode entender indisponibilidade sem ver segredos/configuração de infraestrutura.

**Administração:** registrar, emitir token de uso único/rotacionável, instalar conforme runtime suportado, validar conexão e capacidades. Separar agente conectado, apto a executar e com capacidade livre. Desativar usa drenagem; não interrompe trabalho sem escolha explícita.

Kiri continua uma opção operacional local. Futuro runtime implementa o mesmo contrato do executor, sem obrigar UI ou domínio a reconhecer comandos de cada fornecedor.

**Aceite:** indicar por que um agente não é elegível para um trabalho; não prometer Firefox/WebKit se não instalados.

## 11. Relatórios

Entrada principal apresenta finalidade de cada relatório, projeto/período e último contexto usado. Abrir relatório mostra resumo, base de cálculo, tabela detalhada e acesso aos registros de origem. Exportação recebe os mesmos filtros e universo, independente da página exibida.

Não oferecer “todos os dados” com limite implícito nem esconder falhas de consulta como vazio. Consulta grande mostra estado da geração e permite retomar download. Detalhes de fórmulas e tipos estão no documento 06.

## 12. Evidências

Busca por projeto, rodada, caso, tentativa, tipo e período. Mostrar origem, relação, autoria técnica, momento, tamanho, integridade e retenção. Preview é adequado ao tipo; download deve ser autorizado e auditado conforme política.

Uma evidência expirada permanece como referência histórica identificada. Comparação de capturas indica contexto/configuração e diferença de versão; não declarar regressão só por imagens de ambientes diferentes. Upload manual precisa de autoria e classificação, distinto de captura automática.

**Aceite:** abrir mídia a partir de um relatório e retornar ao contexto original; acesso direto continua protegido.

## 13. Integrações

**Preparação da plataforma:** listar adaptadores efetivamente instalados e suas capacidades. “Nova conexão” escolhe provedor disponível, escopo, credencial por referência, permissões e mapeamentos.

**Validar conexão** verifica credencial/capacidade de forma não destrutiva. **Enviar teste** é ação separada que explica o destino e o efeito. Entregas têm situação, correlação, motivo, tentativa e ação de recuperação autorizada.

Nesta remodelação não criar conexão real com o Essence ou qualquer outro provedor. O aceite inicial usa adaptador de referência e simulador local. Fornecedores futuros passam pelo contrato do documento 07.

## 14. Equipe e usuários

Equipe do projeto é entrada direta: escolher projeto, listar membros, atribuições, convites e responsável. Convidar exige pessoa/identidade existente ou fluxo de convite aprovado, papel e escopo. Mostrar diferença entre acesso de leitura e capacidade de executar/editar.

Usuários na administração trata identidade, situação e acesso organizacional. Remover pessoa de projeto não exclui resultados que ela criou. Inativar conta revoga sessão/token e agenda atribuições para reavaliação, preservando autoria histórica.

**Aceite:** o administrador explica a permissão efetiva sem comparar duas telas contraditórias de usuários.

## 15. Auditoria e operação da plataforma

Auditoria responde quem fez o quê, em qual escopo, quando e com qual resultado/correlação. Não misturar com stdout de teste ou log de sistema. Filtros e exportações obedecem às mesmas permissões.

Operação mostra saúde, fila, capacidade, armazenamento, retenção, versões e incidentes operacionais. Limpeza exige prévia do alcance e confirmação conforme política; não pode estar ao lado de ação cotidiana sem distinção de efeito.

**Aceite:** investigar entrega duplicada ou cancelamento sem acessar dados de outros projetos.

## 16. Minha conta e tokens

Exibir identidade, origem da autenticação, sessões e preferências. Tokens pessoais têm nome, scopes, validade, último uso e revogação. Valor completo aparece uma vez e não retorna em listagem. Credencial de serviço pertence à conexão/organização, não ao perfil pessoal de quem a cadastrou.

Autenticação federada é capacidade futura, não pressuposto do Essence. Alteração do método de login não pode mudar o ID de autoria histórica.

## Estados obrigatórios em cada fluxo

Carregando; primeiro uso sem dados; busca sem correspondência; acesso negado; registro arquivado; conflito de edição; erro recuperável; dependência indisponível; operação em processamento; sucesso com próxima ação; resultado parcial explicitamente identificado. Rascunho deve sobreviver a erro de rede conforme política de dados, sem gravar segredos em armazenamento inseguro do browser.

Para acessibilidade, mensagens, rótulos e erros devem ser associados ao campo/ação e utilizáveis por teclado, com referência às [orientações W3C para instruções](https://www.w3.org/WAI/WCAG22/Understanding/labels-or-instructions.html). A aparência será definida pelo Antigravity; esses comportamentos compõem o contrato funcional.
