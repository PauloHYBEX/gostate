# goState — Documentação

> Central de documentação técnica, operação e validação do **goState** — plataforma modular de automação Playwright, containers efêmeros autodestrutivos e observabilidade em tempo real.

## Guias de Referência

| # | Documento | Descrição |
|---|---|---|
| 01 | [Arquitetura](./01-arquitetura.md) | Visão geral, stack tecnológica e fluxo de dados |
| 02 | [Instalação e Setup](./02-instalacao.md) | Pré-requisitos, setup local e Kiri/containers |
| 03 | [Agentes de Execução](./03-agentes.md) | Como registrar, escalar e configurar agentes via Kiri/Docker |
| 04 | [Projetos, Scripts e Suítes](./04-projetos-scripts.md) | Organização dos casos, coleções e scripts no sistema |
| 05 | [Execuções](./05-execucoes.md) | Fluxo de execução, status, logs, vídeos e artefatos |
| 06 | [Agendamentos](./06-agendamentos.md) | Scheduler, CRON e histórico |
| 07 | [Integrações](./07-integracoes.md) | Discord, Slack, Teams, SMTP, Telegram, PagerDuty e webhooks |
| 08 | [Referência da API](./08-api-reference.md) | Endpoints REST completos com exemplos |
| 09 | [Guia do Usuário](./09-guia-usuario.md) | Passo a passo de uso da plataforma |

## Manual Consolidado & Relatórios Ativos

- **Manual Completo em PDF (45 páginas):** [goState-Documentacao-Completa.pdf](./goState-Documentacao-Completa.pdf)
- **Manual Completo (Markdown):** [MANUAL-COMPLETO-GOSTATE.md](./manual-completo/MANUAL-COMPLETO-GOSTATE.md)
- **Manual Completo (HTML):** [MANUAL-COMPLETO-GOSTATE.html](./manual-completo/MANUAL-COMPLETO-GOSTATE.html)
- **Relatório de Capacidade Paralela:** [AGENT-PARALLEL-CAPACITY-REPORT.md](./validation/AGENT-PARALLEL-CAPACITY-REPORT.md) ([dados JSON](./validation/agent-parallel-capacity-report.json))
- **Relatório de Stress e Carga:** [STRESS-LOAD-REPORT.md](./validation/STRESS-LOAD-REPORT.md) ([dados JSON](./validation/stress-load-report.json))
- **Validação Essence 1-a-1 ao Vivo (109/109):** [essence-one-by-one-live-report.json](./validation/essence-one-by-one-live-report.json) ([resultado paralelo](./validation/essence-parallel-run-result.json))

## Stack & Portas Padrão

| Componente | Porta | Tecnologia |
|---|---|---|
| **Portal Principal** | `5173` (`http://localhost:5173` · `http://127.0.0.1:5173`) | React 18, Vite, Tailwind CSS, TanStack Query, Nginx |
| **Torre Admin** | `4001` (`http://localhost:4001` · `http://127.0.0.1:4001`) | React 18, Vite, Tailwind CSS, TanStack Query, Nginx |
| **Backend API & WS** | `4000` (`http://localhost:4000/api/health`) | Node.js, Express, TypeScript, SQLite (WAL), Socket.IO |
| **Pacote Compartilhado** | Compartilhado (`@shared`) | `packages/shared-ui` (React, TypeScript, tokens CSS) |
| **Agente Executor** | Interno | Node.js, Playwright Chromium, Socket.IO Client |
