# Remodelação do goState — plano diretor

**Data:** 08/12/2026 · **Entrega:** plano e execução gradual · **Estado:** início dos ajustes autorizado; primeiro recorte de autoria QA em implementação. Etapas não verificadas permanecem abertas.

O objetivo é tornar o goState compreensível para quem cria testes, acompanha qualidade, administra a plataforma ou mantém o código. A remodelação inclui regras, arquitetura, dados, navegação e relatórios. A definição visual ficará com o Antigravity utilizando UI/UX Pro Max.

**Escopo confirmado após a correção do Paulo:** planejar a remodelação e a modularização do goState, preparando contratos e pontos de extensão para integrações futuras. Não implementar integração ou incorporação ao Essence. O Essence será apenas um cenário de compatibilidade para avaliar a arquitetura; não uma dependência ou etapa obrigatória desta remodelação. Os detalhes técnicos abaixo são recomendações deste plano, não decisões já homologadas de produto.

## O que muda na proposta

- Organização por módulos de negócio com responsabilidades e contratos explícitos.
- Acesso direto a casos, coleções, planos, ambientes, equipe e demais áreas; nenhuma funcionalidade principal dependerá de submenus dentro de uma página.
- Criações orientadas à tarefa, com contexto de projeto, rascunho, validação e próxima ação claros.
- Separação entre definição de teste, rodada, item executado, tentativa, resultado e parecer de homologação.
- Relatórios completos e reconciliáveis, calculados no servidor, com filtros e fórmulas publicados.
- Integrações por adaptadores versionados, sem regras do Essence espalhadas pelo núcleo.
- Migração gradual, com preservação de dados, compatibilidade temporária e retorno à versão anterior por etapa.

## Documentação executável

| Ler | Documento | Uso |
|---|---|---|
| 1 | [Diagnóstico e referências](docs/remodelacao/00-diagnostico-e-referencias.md) | Distinguir código atual, evidência e recomendação |
| 2 | [Produto e regras de negócio](docs/remodelacao/01-produto-e-regras.md) | Vocabulário, responsabilidades, estados e permissões |
| 3 | [Arquitetura modular e código](docs/remodelacao/02-arquitetura-e-codigo.md) | Limites, dependências, organização e legibilidade |
| 4 | [Dados e execução confiável](docs/remodelacao/03-dados-e-execucao.md) | Versões, rodadas, fila, concorrência e retenção |
| 5 | [Menus e rotas](docs/remodelacao/04-menus-e-rotas.md) | Estrutura de navegação e migração dos acessos atuais |
| 6 | [Fluxos de todos os módulos](docs/remodelacao/05-fluxos-e-cadastros.md) | O que cada usuário vê, cria, altera e consulta |
| 7 | [Relatórios e indicadores](docs/remodelacao/06-relatorios-e-indicadores.md) | Regras de contagem, consultas completas e exportações |
| 8 | [Preparação para integrações](docs/remodelacao/07-integracoes-e-essence.md) | Contratos e conectores; Essence somente como cenário futuro |
| 9 | [Etapas de execução](docs/remodelacao/08-etapas-e-entregas.md) | Dependências, entregáveis, aceite e rollback de cada etapa |
| 10 | [Instruções para Antigravity](docs/remodelacao/09-handoff-antigravity.md) | Adaptação de layout por etapa, sem redesenhar regras |
| 11 | [Testes, migração e aceite](docs/remodelacao/10-validacao-e-migracao.md) | Provar preservação e comportamento antes de liberar |
| 12 | [Decisões, riscos e backlog](docs/remodelacao/11-decisoes-e-backlog.md) | ADRs, prioridades, dúvidas reais e limites |
| 13 | [QA Automation adaptativo](docs/remodelacao/12-qa-automation-adaptativo.md) | Criação amigável, capacidades reutilizáveis e adaptação do QA existente, além dos dados |
| 14 | [Entrega para o Antigravity](docs/remodelacao/13-entrega-para-antigravity.md) | Mensagem pronta, sequência de telas e critérios para acompanhar a refatoração |

## Sequência recomendada

Diagnóstico e contratos → módulos e permissões → dados e versões → navegação direta → criação de testes → execução confiável → relatórios → pontos de extensão → validação final da modularização.

Cada etapa entrega um recorte funcional completo: regra, API, dados, fluxo, instrução de layout, testes e migração. O Antigravity recebe o contrato da etapa antes de adaptar a interface. Não se recomenda remodelar todas as telas antes de estabilizar o significado dos dados.

## Limites desta entrega

O planejamento inicial foi seguido de autorização para iniciar os ajustes e incluir a adaptação do QA. O documento 12 distingue o primeiro recorte implementado dos recursos ainda planejados. A definição visual permanece com o Antigravity. Sem commit/push; alterações anteriores preservadas.

Volume, orçamento, equipe, SLO e política de retenção precisam ser definidos com responsáveis antes das respectivas etapas; não foram inventados para tornar o plano aparentemente fechado. Contratos e eventuais regras de escrita no Essence pertencem a um projeto futuro de integração, fora desta remodelação.

## Conferência da documentação

O núcleo do plano contém 38 regras, 11 relatórios, 10 etapas, 29 cenários e 36 itens de backlog; o documento 12 acrescenta RN-39–42 e CT-30–35 para adaptação do QA. Checks documentais não substituem evidência de implementação; consultar o plano de execução e seus resultados.
