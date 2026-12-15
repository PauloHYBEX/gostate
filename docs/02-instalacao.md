# 02 — Instalação e operação

## Kiri (ambiente local utilizado)

Requisitos: Kiri instalado com engine disponível, Git e PowerShell. Node/npm no Windows só são necessários para desenvolvimento e verificações locais; os serviços são construídos dentro dos containers.

1. Entre no clone do goState.
2. Execute `powershell -NoProfile -ExecutionPolicy Bypass -File .\iniciar-kiri.ps1`.
3. Aguarde `kiri compose ps` mostrar API saudável e agente conectado.
4. Acesse http://localhost:5173 e use as credenciais do `.env` local.

O script não sobrescreve `.env` existente. Variáveis obrigatórias: `JWT_SECRET`, `ADMIN_PASSWORD`, `DEFAULT_AGENT_TOKEN`. `ADMIN_EMAIL` define o usuário inicial. Os seeds não redefinem usuários/agentes existentes.

| Variável | Uso |
|---|---|
| `VITE_API_BASE` | URL da API acessível pelo navegador, definida no build |
| `INTERNAL_BACKEND_URL` | Backend acessível pelo agente, normalmente `http://backend:4000` |
| `CORS_ORIGIN` | Origem da aplicação, normalmente `http://localhost:5173` |
| `AGENT_MAX_CONCURRENT` | Slots do agente, padrão 3 |
| `ARTIFACT_RETENTION_DAYS` | Retenção de artefatos finalizados, padrão 30 dias |
| `TZ` | Fuso do scheduler, `America/Sao_Paulo` neste ambiente |
| `SEED_DEMO` | Somente `true` cria o exemplo externo Demoblaze; desligado por padrão |

Admin usa proxy Nginx para `/api` e `/socket.io`. Aplicação: porta 5173; administração: 4001; API: 4000. As portas do Compose estão limitadas a `127.0.0.1`.

## Persistência e manutenção

SQLite fica em `/app/data/gostate.db`, dentro do volume `gostate_backend_data`. Logs e artefatos compartilham o volume. Preserve o volume e faça backup consistente antes de mudanças de dados. Não há migração de banco Docker Desktop neste clone: na verificação inicial, o Kiri não tinha volumes do goState.

```powershell
kiri compose ps
kiri compose logs --tail 100 backend agent
kiri compose restart agent
kiri compose stop
kiri compose up -d
```

## Desenvolvimento no Windows

Instale dependências em cada módulo com `npm.cmd ci`. Execute `npm.cmd run dev --prefix backend`, `frontend`, `admin` e `agent` em processos separados. Backend lê variáveis do processo: um `backend/.env` sozinho não é carregado pelo servidor. Agente usa dotenv; frontend/admin leem `VITE_API_BASE` pelo Vite.

Para desenvolvimento, o Node precisa ser compatível com o módulo nativo `better-sqlite3` do lockfile. A imagem atual mantém Node 20; atualização do runtime e dependências é pendência registrada na revisão.

## Diagnóstico

- Saúde: `GET /api/health` deve responder 200 com `status: "ok"` e `db: "ok"`.
- Agente offline: compare o token configurado com o agente cadastrado; token completo só aparece na criação/regeneração.
- Browser ausente: reconstrua a imagem do agente; esta instala Chromium. Firefox/WebKit não são substituídos silenciosamente.
- Segredo ausente no Compose: preencha o `.env` local; não copie valores de exemplo para produção.
