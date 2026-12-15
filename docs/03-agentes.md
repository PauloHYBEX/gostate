# 03 — Agentes de Execução

## O que é um Agente?

Um agente é um processo Node.js que roda em um servidor (local ou remoto, via Kiri/containers) e executa os testes Playwright em nome do goState. Ele se conecta ao backend via Socket.IO, aguarda execuções, roda os testes e devolve logs e resultados.

**Características:**
- Execução paralela configurável (`AGENT_MAX_CONCURRENT`)
- Fila interna: se todos os slots estiverem ocupados, a próxima execução aguarda
- Reconexão automática ao backend
- Re-dispatch automático de execuções "Na fila" ao reconectar (últimos 30 min)
- Upload de artefatos (vídeos, traces, screenshots)

---

## Como Registrar um Agente

### Passo 1 — Acesse o painel Admin

Acesse http://localhost:4001 (ou a URL do seu admin) e faça login com conta de administrador.

![Screenshot: Tela de login do Admin](./screenshots/admin-login.png)

### Passo 2 — Navegue até "Gerenciar Agentes"

No menu lateral, clique em **Agentes**.

> Captura desta etapa ainda não disponível.

### Passo 3 — Criar novo agente

Clique em **"+ Novo Agente"**, informe um nome descritivo (ex: `agente-docker-01`) e clique em **Criar**.

> Captura desta etapa ainda não disponível.

O sistema gera automaticamente um **token único** para este agente.

### Passo 4 — Copiar o token

Após criar, use o wizard de instalação (botão "Conectar" no card do agente) para copiar o token e as instruções de deploy.

> Captura desta etapa ainda não disponível.

### Passo 5 — Configurar o docker-compose do agente

Edite o arquivo `agent/docker-compose.yml` com o token copiado:

```yaml
services:
  meu-agente:
    build: .
    restart: unless-stopped
    environment:
      AGENT_TOKEN: <cole-o-token-aqui>
      BACKEND_URL: http://host.docker.internal:4000
      NODE_ENV: production
      AGENT_MAX_CONCURRENT: 3
      PLAYWRIGHT_BROWSERS_PATH: /root/.cache/ms-playwright
    extra_hosts:
      - "host.docker.internal:host-gateway"
```

> **Atenção:** `host.docker.internal` é o hostname especial que o Docker usa para acessar o host (sua máquina). Se o backend estiver em outro servidor, substitua pelo IP/hostname real.

### Passo 6 — Subir o agente

```bash
cd agent
kiri compose up -d --build
```

Após alguns segundos, o card do agente no painel (prod e admin) deve mudar para **Online** 🟢.

---

## Capabilities do Agente

O cadastro no backend mantém as capabilities do agente. Confira se correspondem aos browsers instalados na imagem; a conexão não detecta automaticamente todos esses campos:

| Campo | Descrição | Exemplo |
|-------|-----------|---------|
| `browsers` | Browsers Playwright instalados | `["chromium"]` |
| `frameworks` | Frameworks disponíveis | `["playwright"]` |
| `max_concurrent` | Máximo de execuções paralelas | `3` |

> O Dockerfile padrão instala apenas **chromium** para manter a imagem leve. Para adicionar Firefox ou WebKit, edite o `Dockerfile`:
>
> ```dockerfile
> RUN npx playwright install --with-deps chromium firefox webkit
> ```

---

## Estados do Agente

| Status | Descrição |
|--------|-----------|
| 🟢 **Online** | Conectado e disponível para receber execuções |
| 🟡 **Executando** | Ocupado processando uma ou mais execuções |
| ⚫ **Offline** | Desconectado (sem heartbeat há mais de 45s) |

---

## Comportamento ao Reconectar

Quando um agente reconecta após queda:

1. **Execuções `running`** → marcadas como `error` (foram interrompidas)
2. **Execuções `queued`** dos últimos 30 minutos → **re-despachadas automaticamente** para o agente retomar

---

## Logs do Container

```bash
# Acompanhar logs em tempo real
kiri compose logs -f

# Logs das últimas 100 linhas
kiri compose logs --tail=100
```

Exemplo de log saudável:
```
[Agent] Conectando em http://host.docker.internal:4000... (paralelo máx: 3)
[Agent] Conectado ao backend (id=aBcDeF12)
[Agent] Recebida execução: abc123...
[Agent] Slot adquirido para abc123... (1/3 ativos)
[Agent] Iniciando execução abc123...
[Agent] Framework: playwright | Browsers: chromium
[Agent] Execução finalizada: PASSED (2436ms)
[Agent] Slot liberado (0/3 ativos)
```

---

## Solução de Problemas

### "Executable doesn't exist" no log
O browser não foi instalado corretamente na imagem. Reconstrua com:
```bash
kiri compose down
kiri compose build --no-cache
kiri compose up -d
```

### Agente aparece "Offline" mesmo rodando
Verifique se o `BACKEND_URL` está correto e acessível de dentro do container:
```bash
kiri compose exec meu-agente curl http://host.docker.internal:4000/api/health
```

### Execuções ficam "Na fila" indefinidamente
- Verifique se o agente está **Online** no painel
- Verifique se o agente tem o browser correto nas capabilities
- O watchdog do sistema marca como `error` execuções `queued` há mais de 5 minutos sem agente
