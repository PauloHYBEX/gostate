# goState Wave 3 — Relatório de Stress, Carga e Containers Efêmeros

- **Data de execução:** 2026-12-15T23:21:59.103Z
- **Alvo:** `http://127.0.0.1:4000` (Stack Kiri Compose: Backend + Frontend Nginx + Admin Nginx + Agent + Docker Socket)

## 1. Rajada de Autoria & IA (`36` requisições simultâneas)

| Métrica | Valor |
|---|---|
| Total de requisições | 36 (4 `inspect-selectors`, 12 `validate-case`, 12 `ai-validate`, 8 `preview`) |
| HTTP 2xx / 4xx / 5xx | 36 / 0 / **0** (0% 5xx) |
| Latência p50 / p95 / p99 | 105.77 ms / 606.03 ms / 609.49 ms |
| Latência Máxima / Vazão | 609.49 ms / **58.75 req/s** |

## 2. Rajada de Leitura Concorrente (`120` requisições simultâneas)

| Métrica | Valor |
|---|---|
| Total de requisições | 120 (30x `essence-routines`, 30x `qa-hub/summary`, 30x `search?q=2127`, 30x `pulse`) |
| HTTP 2xx / 4xx / 5xx | 120 / 0 / **0** (0% 5xx) |
| Latência p50 / p95 / p99 | 230.49 ms / 457.04 ms / 478.05 ms |
| Latência Máxima / Vazão | 482.2 ms / **234.6 req/s** |

## 3. Lote Paralelo Playwright (`8` execuções concorrentes)

- **Batch ID:** `ba04624b-982a-4fd5-917a-e8a3747d5e61`
- **Status final:** `completed` (**8/8 aprovadas**, 0 falhas)
- **Tempo total (wall):** 12224 ms | **Duração média por caso:** 3951 ms

## 4. Containers Efêmeros Simultâneos com Vídeo `.webm` + Stream Ao Vivo

- **Execuções simultâneas:** 2 | **Tempo total (wall):** 6270 ms
- **Auto-destruição confirmada:** `true` (**Órfãos restantes:** `0`)

| Execução | Container Efêmero | Status | Duração | Frames `exec:live` | Vídeos `.webm` | Screenshots |
|---|---|---|---|---|---|---|
| `60d49817` | `gostate-eph-60d49817-ebb1` | `passed` | 5671 ms | 1 | 1 | 2 |
| `9abd22ff` | `gostate-eph-9abd22ff-1932` | `passed` | 5869 ms | 1 | 1 | 2 |

## 5. Limpeza

- Projeto temporário de stress removido (`DELETE /api/projects/:id` -> HTTP `200`).
