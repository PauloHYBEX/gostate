# 11 — Decisões, riscos e backlog

## Registro de decisões propostas

Somente a restrição de escopo está confirmada pelo usuário. As recomendações arquiteturais precisam ser aceitas na E0/E1 antes de implementação. ADRs definitivos deverão registrar contexto, alternativas, decisão, responsável, data e consequências observadas.

| ADR proposto | Recomendação | Alternativa descartada/adiada e motivo |
|---|---|---|
| ADR-01 | Backend como monólito modular e agente separado | Microserviços por domínio agora aumentam operação sem escala comprovada |
| ADR-02 | Separar caso/revisão/plano/rodada/item/tentativa/parecer | Um único registro execution não representa planejamento e histórico com precisão |
| ADR-03 | Menu com acesso direto e contexto global | Módulos escondidos no detalhe de projeto criam dependência de navegação |
| ADR-04 | Contratos e adaptadores explícitos | Condicionais de fornecedor no núcleo dificultam manutenção e teste |
| ADR-05 | Fila durável e outbox; transporte em tempo real não é autoridade | Socket.IO + fila somente em memória não garante recuperação |
| ADR-06 | SQLite transitório; avaliar PostgreSQL como alvo compartilhado em entrega própria | Troca imediata de banco junto com todos os fluxos dificulta reconciliação |
| ADR-07 | Agregações e exportações no servidor com métrica versionada | Cálculo sobre uma página/amostra no browser pode omitir dados |
| ADR-08 | Organização interna separada de negócio/loja externa | Equiparar NegocioId a tenant cria regra de autorização não confirmada |
| ADR-09 | Lista/Canvas compartilham representação; scripts são implementação versionada | Conversões por regex e catálogos concorrentes perdem semântica |
| ADR-10 | Preservar identidade/histórico e indicar legado desconhecido | Reconstrução por título/horário gera falsa certeza |
| ADR-11 | Consolidar responsabilidades entre frontend/admin antes de unir bundles | Reescrever ambas as aplicações não resolve contrato duplicado por si só |
| ADR-12 | Integrações reais fora do escopo; provar extensão por referência local | Incorporar Essence ou conectar outros sistemas agora contradiz o pedido |

## Backlog inicial com dependências

Prioridade é por risco/dependência, não promessa de prazo. Cada linha deve virar um item revisável, detalhado pelo contrato e CTs da etapa. P0 bloqueia remodelação segura; P1 completa o fluxo-alvo; P2 evolui capacidades sem ser pré-requisito indevido.

| ID | Entrega | Prioridade | Depende de | Aceite principal |
|---|---|---|---|---|
| GS-001 | Inventário e caracterização por perfil | P0 | — | Fluxos/rotas/dados classificados |
| GS-002 | Homologar glossário e regras RN | P0 | GS-001 | Mesma definição entre UI, API e relatórios |
| GS-003 | Composição e configuração validadas | P0 | GS-002 | Bootstrap previsível e falha explícita |
| GS-004 | Políticas de acesso comuns | P0 | GS-002 | CT-01/25, sem vazamento lateral |
| GS-005 | Contratos HTTP/eventos e boundary-check | P0 | GS-003/004 | Imports e compatibilidade verificáveis |
| GS-006 | Caso ligado a projeto e membership de coleção | P0 | GS-005 | CT-03/06 |
| GS-007 | Revisões imutáveis e concorrência de edição | P0 | GS-006 | CT-04/26 |
| GS-008 | Modelo explícito de rodada/item/tentativa | P0 | GS-007 | Identidade histórica e estados separados |
| GS-009 | Bootstrap de organização, migrações fail-fast, dry-run e reconciliação | P0 | GS-006/008 | CT-24/29, acesso preservado e restauração ensaiada |
| GS-010 | Shell, contexto e rotas diretas | P1 | GS-005 | CT-02/27 |
| GS-011 | Listas próprias de Casos/Coleções/Planos/Ambientes/Equipe | P1 | GS-010 | Sem submenu de módulo em Projeto |
| GS-012 | Formulário e publicação de caso | P1 | GS-007/011 | Objetivo e expectativa obrigatórios ao publicar |
| GS-013 | Representação de automação e editor preservável | P1 | GS-012 | CT-13/26 |
| GS-014 | Pacotes/scripts e mapeamento do acervo legado | P1 | GS-013 | CT-28 sem reescrita silenciosa |
| GS-015 | Planos e seleção congelada | P1 | GS-008/011 | CT-04/05 |
| GS-016 | Ambientes e referências seguras de segredo | P0 | GS-004/009 | CT-02/25 |
| GS-017 | Jobs/outbox/leases e reservas atômicas | P0 | GS-008/016 | CT-08/09/10/11 |
| GS-018 | Agente dividido por responsabilidade e protocolo | P0 | GS-017 | Isolamento e contrato de tentativa |
| GS-019 | Cancelamento confirmado e retry auditável | P0 | GS-018 | CT-12/15 |
| GS-020 | Pré-validação e visão completa da rodada | P1 | GS-015/019 | CT-07 e investigação sem logs obrigatórios |
| GS-021 | Ocorrências de agendamento e calendário único | P1 | GS-017 | CT-16 |
| GS-022 | EvidenceStore e retenção com manifesto | P1 | GS-018 | CT-17 |
| GS-023 | Auditoria, credenciais e operação coerentes | P0 | GS-004/021/022 | CT-25 e manutenção com prévia |
| GS-024 | Catálogo de métricas e consultas completas | P1 | GS-008/020 | CT-18/19 |
| GS-025 | Relatórios de cobertura, rodada e falhas | P1 | GS-024 | REL-01 a REL-04 reconciliáveis |
| GS-026 | Relatórios de retries, capacidade e APIs | P1 | GS-024 | REL-05 a REL-07 com contexto e unidade |
| GS-027 | Comparação, evidências, entregas e auditoria | P1 | GS-022/024; REL-10 também exige GS-030/031 | REL-08/09/11 na E7; REL-10 concluído na E8, sem inferência falsa |
| GS-028 | Exportações e pareceres versionados | P1 | GS-025/026 | CT-18/20 |
| GS-029 | Contratos e descritores de adaptadores | P1 | GS-005/018 | Interfaces independentes de fornecedor |
| GS-030 | Inbox/outbox e entrega recuperável | P1 | GS-017/029 | CT-21/22 |
| GS-031 | Adaptador local e suíte de conformidade | P1 | GS-030 | CT-21/22/23, sem serviço real |
| GS-032 | Guia de integração e pacote de referência | P1 | GS-014/031 | Desenvolvedor adiciona adapter sem mudar domínio |
| GS-033 | Consolidação funcional de admin/conta | P1 | GS-011/023 | Sem ações e permissões contraditórias |
| GS-034 | Atualização de runtime/dependências por risco | P0 | GS-001 | Versões mantidas e regressão dos usos reais |
| GS-035 | Avaliar/migrar PostgreSQL em recorte próprio | P1 condicionado | GS-009/017 | Benefício aprovado e reconciliação validada |
| GS-036 | Liberação do recorte, guias e rollback | P0 | Itens do recorte | E9 e matriz de CTs aceitas |

O trabalho de layout do Antigravity acompanha GS-010 a GS-033 conforme a etapa, sempre após o contrato funcional correspondente. Não é uma fila paralela para redesenhar tudo antes dos dados.

## Riscos e tratamento

| Risco | Tratamento no plano | Evidência para aceitar |
|---|---|---|
| Migração apagar/alterar histórico | Mapeamento, revisões, dry-run e reconciliação | Contagens/IDs/hashes e CT-24 |
| Modularização só de pastas | Propriedade de dados e checks de imports | Caso de uso sem SQL/SDK de outro módulo |
| Plataforma extensível demais e ilegível | Interfaces pequenas por necessidade; referência local | Adapter realista implementável sem metaprogramação |
| Novo menu ficar extenso/confuso | Agrupamento fixo, permissão/capacidade e teste de tarefas | Usuário encontra destinos sem entrar em Projeto |
| UX bonita omitir dados | Contratos de informação e relato completo | Drill-down, tabelas e exportações reconciliadas |
| Retry repetir efeitos no alvo | Isolamento, idempotência e política explícita | Ensaios de interrupção e CT-11/15 |
| Runner acessar credencial do agente | Separar plano de controle e ambiente da tentativa | Teste de isolamento e revisão de ameaça |
| Relatório reinterpretar passado | Métrica/política/snapshot versionados | Comparação de relatório fechado antes/depois |
| Conector ativar escrita indevida | Scopes por capacidade, simulador e deny-by-default | CT-23 e auditoria |
| Duas aplicações divergirem | Responsabilidade canônica e contratos comuns | Mesmo recurso não possui duas regras de permissão |
| Dependência de pessoa específica | Glossário, README por módulo, exemplos e runbooks | Mantenedor novo conclui tarefa guiado pela documentação |

## Decisões ainda necessárias na execução

- Quem aprova revisão de caso e quem pode emitir parecer? Haverá dupla aprovação em algum projeto?
- Uma organização pode conter vários produtos e lojas? Como projetos serão delegados sem presumir o modelo de outro sistema?
- Quais resultados bloqueiam encerramento de uma rodada/plano? Qual tratamento de item bloqueado ou não executado?
- Qual política de retenção por tipo de evidência e qual necessidade de auditoria imutável?
- Qual a política de ocorrências perdidas/sobrepostas, retry e timeout de fila?
- Quais usuários podem executar scripts e em qual grau de confiança/isolamento?
- Quais volumes/SLOs justificam PostgreSQL e outro mecanismo de fila/armazenamento?
- Quais exportações, dispositivos e idiomas serão efetivamente suportados?

Essas perguntas não bloqueiam a conclusão deste plano. Elas são gates das entregas que precisam dessas escolhas; manter valor “não definido” e risco visível é mais profissional que inventar uma regra.

## Conclusão do escopo planejado

## Adição autorizada — QA adaptativo

Consultar o [documento 12](12-qa-automation-adaptativo.md). Itens adicionais, sem marcar E0–E9 como concluídas:

| ID | Entrega | Situação |
|---|---|---|
| GS-37 | Autoria guiada determinística e prévia de passos nativos | Recorte web/texto e API/GET implementado e validado localmente |
| GS-38 | Inventário seguro e prévia de importação dos specs/helpers existentes | Planejado, antes de importar/rodar scripts |
| GS-39 | Catálogo versionado de páginas, ações, autenticação e contexto | Planejado E2/E4; sem lógica Essence no núcleo |
| GS-40 | Adaptador ESM com manifesto, política de execução e dependências | Planejado E5/E6 |
| GS-41 | Documentação MD/HTML/JSON derivada da rodada canônica | Planejado E7 |
| GS-42 | Design estruturado e snapshots completos, menu Casos e Biblioteca diretos | Planejado E2/E3; descrição atual é compatibilidade temporária |

A remodelação estará completa quando o recorte aprovado tiver módulos verificáveis, dados e relatórios confiáveis, tarefas diretas e compreensíveis, migração comprovada e interfaces de integração com conformance. Conectar qualquer fornecedor, especialmente Essence, continuará sendo um projeto posterior explicitamente autorizado.
