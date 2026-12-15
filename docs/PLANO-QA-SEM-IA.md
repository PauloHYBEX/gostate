# goState: QA visual sem IA e execução no Kiri

Proposta de 08/12/2026, baseada no código existente. Aprovada pelo Paulo nesta conversa.

## Objetivo

Permitir que QA crie casos, configure ambientes e execute validações pelo editor existente, sem modelos de IA, preservando scripts Playwright para casos avançados. Manter projetos, suítes, planos, histórico e evidências.

## Abordagens avaliadas

1. Evoluir o editor atual: preserva os dados e a interface, corrige o contrato entre editor e executor. Escolhida pelo Paulo.
2. Priorizar importação de suítes existentes: acelera execução de código, mas mantém dependência de conhecimentos técnicos. Compatibilidade futura; as suítes ESM com helpers do Essence não são importáveis como um único script.
3. Substituir o produto por outro editor: implica migração desnecessária e foi descartada nesta proposta.

## Decisões técnicas propostas

- Preservar o monorepo React/Express/agente Playwright e SQLite para uma instância interna. Não declarar suporte a múltiplos backends ou escala ilimitada.
- Aceitar e validar o formato Canvas na API; usar uma resolução comum de casos e ambientes nos disparos manuais, agendados e retomados.
- Não aprovar teste vazio nem ignorar silenciosamente passos ou navegadores indisponíveis.
- Adicionar campos guiados para status HTTP, corpo JSON esperado, headers e timeout, com medição em milissegundos e evidência de API. Não inventar SLO de latência.
- Remover espera fixa do catálogo de novos passos e orientar esperas por estado, variáveis de ambiente e seletores estáveis.
- Corrigir evidências de falha, opções de vídeo e formatos realmente publicados; manter documentação fiel ao executor.
- Operar via `kiri compose`, com imagens OCI construídas a partir dos Dockerfiles existentes, dados persistentes e credenciais locais geradas. Kiri é o motor; o formato Compose/Dockerfile continua válido.
- Corrigir incompatibilidades das imagens, incluindo a dependência local do admin e bibliotecas exigidas pelo agente.
- Revisar permissões entre projetos e comandos Socket.IO, registrando limitações que não forem eliminadas nesta entrega. Scripts devem ser tratados como código confiável; regex não é sandbox.
- Não importar dados de testes nem executar contra produção. Não enviar notificações externas. Não fazer commit/push.

## Fluxo do usuário

Projeto → suíte → caso → passos visuais → ambiente → executar → resultado com verificações e evidências. Para API, informar URL parametrizada, método, status e JSON esperado. Scripts continuam opcionais.

## Critérios de aceite

- Quatro serviços sob Kiri: API saudável, frontend e admin acessíveis, agente conectado.
- Criar, salvar, reabrir e executar caso Canvas e caso em lista sem perda de dados.
- Teste vazio e navegador ausente produzem erro; resposta HTTP ou payload divergentes reprovam.
- API registra status, tempo e resultado da comparação do JSON; cenários de sucesso e falha exercitados em alvo local controlado.
- Builds dos quatro módulos e testes de regressão das correções passam, com limitações declaradas.
- Documentação tem links locais válidos, portas e variáveis corretas; imagens ausentes não aparecem como evidências reais.
- Layout das telas alteradas validado em desktop e mobile.

## Limites

Não é possível converter automaticamente regras de negócio desconhecidas em testes confiáveis. O editor oferece ações e expectativas explícitas; QA define o resultado esperado a partir do requisito. A equivalência completa com MD/HTML/Kiwi do Essence precisa de integração própria, e não será declarada pronta sem validação. O banco existente e volumes de outros projetos serão preservados.

## Detalhes definidos na revisão técnica

JSON esperado compara parcialmente objetos e compara arrays exatamente. Resposta que deveria ser JSON e não é deve reprovar. Variáveis `{{VAR}}` resolvem no agente e ausência gera erro. Canvas deve rejeitar ciclos, desconexões e tipos desconhecidos; conversão para lista deve preservar fluxos simples e bloquear perda de condições. Retenção preserva evidências de sucesso. Os caminhos de execução devem manter ambiente e timeout. O scheduler deve respeitar os campos CRON, em vez de aproximar por intervalo. Imagens locais da documentação precisam existir e representar a tela real, ou devem ser marcadas como pendentes. Isolamento entre projetos deve ser testado em HTTP e Socket.IO; limitações remanescentes devem constar no relatório.
