# 05 — Execuções

## O que é uma Execução?

Uma execução representa uma única rodada de testes no agente. Cada vez que um script, test case ou suíte é disparado, o sistema cria um registro de execução com status, logs, duração e artefatos.

---

## Estados de uma Execução

| Status | Cor | Descrição |
|--------|-----|-----------|
| `queued` | 🟡 Amarelo | Aguardando agente disponível |
| `running` | 🔵 Azul | Em andamento no agente |
| `passed` | 🟢 Verde | Todos os testes passaram |
| `failed` | 🔴 Vermelho | Um ou mais testes falharam |
| `error` | 🟠 Laranja | Erro inesperado (browser não encontrado, timeout, etc.) |
| `cancelled` | ⚫ Cinza | Cancelada manualmente |

---

## Fluxo de Status

```
queued → running → passed
                 → failed
                 → error
       → error   (watchdog: sem agente em 5min)
       → error   (agente desconectou)
```

---

## Página de Execuções

### Filtros disponíveis

- **Status:** Todas / Executando / Passou / Falhou / Na fila / Erro / Cancelado
- **Projeto:** filtrar por projeto específico
- **Busca:** por ID, nome do test case ou script

> Captura desta etapa ainda não disponível.

### Colunas da tabela

| Coluna | Descrição |
|--------|-----------|
| Status | Badge colorido com o status atual |
| Caso / Script | Nome do test case ou script executado |
| Projeto | Projeto ao qual pertence |
| Browser | Browser utilizado (chromium, firefox, webkit) |
| Agente | Nome do agente que processou |
| Duração | Tempo total de execução |
| Iniciado | Data e hora de criação |

---

## Detalhe de uma Execução

Clique em qualquer execução para ver o detalhe completo:

### Aba Logs

Exibe o output completo do Playwright em tempo real durante a execução, ou o log histórico após finalizar.

```
Running 1 test using 1 worker

[1/1] [chromium] › test.spec.js:2:1 › goState Test
  ✓ goState Test (1.2s)

1 passed (2.4s)

[goState Agent] Execução finalizada: PASSED (2436ms)
```

> Captura desta etapa ainda não disponível.

### Aba Steps

Exibe cada step do test case com status individual (passed/failed), duração e mensagem de erro (se houver).

> Captura desta etapa ainda não disponível.

### Aba Artefatos

Lista os arquivos gerados durante a execução:
- **Screenshots** (PNG) — capturadas em cada step de screenshot ou em falhas
- **Vídeo** (WebM) — gravação completa se habilitado
- **Métricas de API** (JSON) — status, duração e resultado da comparação do payload
- Trace está desativado e o relatório HTML interno não é publicado automaticamente como artefato.

Clique em qualquer artefato para download.

> Captura desta etapa ainda não disponível.

---

## Cancelar uma Execução

Execuções em status `queued` ou `running` podem ser canceladas:

1. Abra o detalhe da execução
2. Clique no botão **"Cancelar"** (ícone X)
3. O status muda para `cancelled`

> **Nota:** cancelar uma execução `running` envia sinal ao agente para encerrar o processo Playwright.

---

## Execução com Vídeo

As novas execuções manuais saem com gravação ativada por padrão. Em **Execuções**, abra a rodada para assistir ao navegador durante o teste. Na pipeline efêmera do Essence, o painel começa a exibir os quadros após confirmar a loja de QA. Quando a execução termina, a gravação e as evidências aparecem no mesmo detalhe. [Fluxo completo](remodelacao/15-navegacao-live-e-acervo.md)

Para habilitar gravação de vídeo:

1. Na tela de execução, ative o toggle **"Gravar vídeo"**
2. Execute normalmente
3. Após finalizar, o vídeo estará disponível na aba **Artefatos**

> Vídeo aumenta o tempo de execução e o tamanho dos artefatos. Use com moderação.

---

## Erros Comuns

### `Error: browserType.launch: Executable doesn't exist`

O browser Playwright não está instalado no agente.

**Solução:** reconstrua o container do agente:
```bash
kiri compose build --no-cache
kiri compose up -d
```

### Execução fica em "Na fila" por muito tempo

- Verifique se existe algum agente **Online** no painel de Agentes
- O watchdog marca como `error` após 5 minutos sem processamento
- Ao reconectar um agente, execuções queued dos últimos 30 min são automaticamente re-despachadas

### Timeout na execução

O timeout padrão é 60 segundos. Se seus testes precisam de mais tempo, ajuste o valor ao criar a execução (campo `timeout`).

## Evidências e falhas

Sucesso preserva artefatos até a retenção. Vídeo desligado não grava vídeo. Screenshots de falha são publicados quando habilitados. Não há aprovação de caso vazio nem troca silenciosa de navegador. Links de mídia são assinados para um arquivo/execução e expiram após uma hora; recarregue o detalhe para renová-los. O caminho público legado de artefatos foi removido.
