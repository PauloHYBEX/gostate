# Relatório Empírico de Capacidade Multi-Bot, Paralelismo e Execução Real — goState

**Data:** 2026-12-17  
**Ambiente:** Intel Core i5-12500H (16 núcleos lógicos), 16.069 MB RAM (`win32/x64`, Node `v22.16.0`) + Kiri Engine (`http://127.0.0.1:4000`, `:5173`, `:4001`)  
**Arquivos de Dados Brutos:**
- [agent-parallel-capacity-report.json](file:///c:/Users/paulo/Documents/GitHub/Hybex/gostate/docs/validation/agent-parallel-capacity-report.json)
- [essence-parallel-run-result.json](file:///c:/Users/paulo/Documents/GitHub/Hybex/gostate/docs/validation/essence-parallel-run-result.json)

---

## 1. SLOs e Critérios de Aprovação (`ASSUMIDO`)

| Indicador | Limite / Alvo | Origem |
|---|---|---|
| Taxa de erros HTTP `5xx` na API | `0%` | `ASSUMIDO` |
| Latência `p95` da API sob frota conectada | `<= 500 ms` | `ASSUMIDO` |
| Quedas de heartbeat/Socket.IO na frota nominal | `0` desconexões | `ASSUMIDO` |
| Taxa de aprovação Playwright na faixa nominal | `>= 98%` | `ASSUMIDO` |

---

## 2. Experimento A — Quantos Agentes (Bots) Conectados Simultaneamente?

Degraus crescentes (`4 → 8 → 16 → 24 → 32` bots reais conectados via Socket.IO com tokens exclusivos e diretórios isolados via `AGENT_WORK_DIR`), mantendo platô de estabilização e rajadas concorrentes de `/api/pulse` + `/api/agents`:

| Bots Alvo | Bots Online Observados | Slots Totais Registrados | Handshake Completo (ms) | Desconexões | API `p50` (ms) | API `p95` (ms) | Erros `5xx` / `429` | CPU Host (%) | RAM Livre (MB) | SLO |
|---|---|---|---|---|---|---|---|---|---|---|
| `4` | `4` | `15` | `696 ms` | `0` | `14.94 ms` | `62.18 ms` | `0` / `0` | `19.5%` | `2.956 MB` | PASS |
| `8` | `8` | `31` | `682 ms` | `0` | `14.89 ms` | `55.99 ms` | `0` / `0` | `24.1%` | `2.849 MB` | PASS |
| `16` | `16` | `63` | `767 ms` | `0` | `19.27 ms` | `41.27 ms` | `0` / `0` | `32.0%` | `2.615 MB` | PASS |
| `24` | `24` | `95` | `757 ms` | `0` | `14.58 ms` | `65.54 ms` | `0` / `0` | `45.1%` | `2.826 MB` | PASS |
| **`32`** | **`32`** | **`127`** | **`744 ms`** | **`0`** | **`13.84 ms`** | **`63.97 ms`** | **`0` / `0`** | **`30.0%`** | **`2.667 MB`** | **PASS** |

**Conclusão (Bots Conectados):** O plano de controle (Express + SQLite + Socket.IO) sustentou **32 bots simultâneos (127 slots anunciados)** com `0` desconexões, `0%` erros HTTP e `p95 < 66 ms`, consumindo apenas ~300 MB incrementais na comparação `4 → 32` bots enquanto ociosos.

---

## 3. Experimento B — Quantos Testes Playwright Simultâneos em Paralelo Real?

Carga fixa de `32` cenários Playwright Chromium reais (navegação + asserção DOM + chamada de API) distribuídos por `weighted_least_loaded` entre `10` bots ativos (`~39` slots disponíveis):

| Paralelismo (`max_parallel`) | Pico Real `running` | Aprovados | Wall-Clock (s) | Vazão (`testes/min`) | Duração `p50` / `p95` (ms) | CPU Média / Pico | RAM Livre Mín. | `5xx` | SLO |
|---|---|---|---|---|---|---|---|---|---|
| `4x` (Warm-up) | `4` | `32 / 32` (`100%`) | `47.52 s` | `40.4 t/min` | `6.19s / 7.67s` | `70.0% / 100%` | `1.179 MB` | `0` | PASS |
| `8x` | `8` | `32 / 32` (`100%`) | `36.42 s` | `52.7 t/min` | `8.65s / 10.46s` | `94.2% / 100%` | `111 MB` | `0` | PASS |
| **`12x` (Sweet Spot Vazão)** | **`12`** | **`32 / 32` (`100%`)** | **`34.88 s`** | **`55.0 t/min`** | **`10.90s / 13.69s`** | `97.6% / 100%` | `68 MB` | `0` | **PASS** |
| **`16x` (Teto 100% Pass)** | **`16`** | **`32 / 32` (`100%`)** | `56.06 s` | `34.3 t/min` | `26.47s / 30.50s` | `95.9% / 100%` | `0 MB` (Saturação) | `0` | PASS (saturado) |
| `24x` | `24` | `13 / 32` (`40.6%`) | `84.36 s` | `22.7 t/min` | `73.51s / 74.25s` | `90.6% / 100%` | `1 MB` (Saturação) | `0` | FAIL (RAM/CPU) |
| `32x` (Stress Ceiling) | `32` | `0 / 32` (`0%`) | `87.75 s` | `21.9 t/min` | `0s / 0s` | `90.6% / 100%` | `0 MB` (Saturação) | `0` | FAIL (Exaustão) |
| `12x` (Com Screenshot) | `12` (`36` slots pico reportado) | `32 / 32` (`100%`) | `65.98 s` | `29.1 t/min` | `15.17s / 18.59s` | `99.1% / 100%` | `109 MB` | `0` | PASS |

**Diagnóstico da Curva de Capacidade:**
1. **Orquestração / Control Plane:** Suporta **32+ bots** e até **100** de paralelismo por lote (`CreateBatchSchema`) com `0%` de erros HTTP `5xx` mesmo durante saturação extrema dos navegadores.
2. **Ponto Ótimo de Throughput Bruto (Máquina única 16 GB RAM):** **`12x` testes Playwright simultâneos** (`55.0 testes/min`, `32/32` aprovados). Acima disso (`16x`), a contenção de CPU/memória quase dobra o `wall-clock` (`34.9s → 56.1s`).
3. **Zona Segura de Memória no Host (Sem Pressão de RAM):** **`4x` a `6x` testes Chromium simultâneos dentro do Kiri** (mantendo > `1.1–2.0 GB` de RAM livre no Windows e `100%` de estabilidade).
4. **Ponto de Quebra (Saturação do Hardware):** **`24x`–`32x` Chromium simultâneos no mesmo host de 16 GB**, onde o sistema atinge `0–1 MB` de RAM livre e os processos de browser sofrem timeout/exaustão (`40.6%` em `24x`, `0%` em `32x`). Escalar além de `16x` requer distribuir os containers de agentes em nós/VPS adicionais.

---

## 4. Execução Real em Paralelo das 93 Specs do Catálogo `Essence QA` (Sem Importação Estática)

Após o `git pull` em `PauloHYBEX/essence-qa-automation` (`982e097..e29ce38`, +25 novas specs totalizando `93` specs em `7` sprints), todos os dados do site foram atualizados **exclusivamente via execução paralela real dentro do Kiri** (`import_results: false, reset_imported_runs: true, reset_project_runs: true`):

- **Batch ID:** `ea553ec2-7046-4880-978f-8ea594666d17`
- **Frota Kiri Contida (`--memory=768m` / `--shm-size=512m`):**
  - `agente-local` (`2x` slots): **32** execuções
  - `gostate-bot-03` (`2x` slots): **31** execuções
  - `gostate-bot-02` (`2x` slots): **30** execuções
- **Paralelismo Efetivo:** `6` Chromium simultâneos (`peakActiveSlotsObserved = 6`)
- **Resultado:** **`93 / 93` aprovadas (`100%`)**, **`0` falhas**
- **Tempo Total de Parede:** **`71,85 s`** (**`77,7 testes/min`** com captura de screenshot real)
- **QA Hub Live Sync:** `counts.specs = 93`, `counts.runs = 93`, `counts.approved = 93`, `specsWithLiveExecution = 93`, `specsWithApiMetrics = 93`
- **RAM Livre no Host Após Execução:** `1.991 MB`
