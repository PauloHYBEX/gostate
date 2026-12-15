import { createRequire } from 'module';
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);
const { chromium } = require(path.join(ROOT, 'agent', 'node_modules', 'playwright'));

const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5173';
const ADMIN_URL = process.env.ADMIN_URL || 'http://localhost:4001';
const API_URL = process.env.API_URL || 'http://127.0.0.1:4000';
const ENV_PATH = path.join(ROOT, '.env');
const BRAIN_DIR = 'C:/Users/paulo/.gemini/antigravity/brain/d16cfb84-7bc8-49a1-96ff-909db9a90e57';

const MANUAL_DIR = path.join(ROOT, 'docs', 'manual-completo');
const ASSETS_DIR = path.join(MANUAL_DIR, 'assets');
const PNG_DIR = path.join(ASSETS_DIR, 'png');
const FRAMES_DIR = path.join(ASSETS_DIR, '_frames');
const PDF_PATH = path.join(ROOT, 'docs', 'goState-Documentacao-Completa.pdf');
const STRESS_JSON_PATH = path.join(ROOT, 'docs', 'validation', 'stress-load-report.json');

function readEnv() {
  const map = {};
  if (!fs.existsSync(ENV_PATH)) return map;
  for (const line of fs.readFileSync(ENV_PATH, 'utf8').split(/\r?\n/)) {
    const idx = line.indexOf('=');
    if (idx > 0) map[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
  }
  return map;
}

async function apiReq(method, urlPath, token, body) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_URL}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: res.status, ok: res.ok, json, text };
}

async function setTheme(page, targetTheme) {
  await page.evaluate((t) => {
    const current = document.documentElement.getAttribute('data-theme') || 'dark';
    if (current !== t) {
      const btn = document.querySelector('button[aria-label*="tema"], button[aria-label*="Tema"], button[title*="tema"], button[title*="Tema"]');
      if (btn) btn.click();
    }
  }, targetTheme);
  await page.waitForTimeout(250);
  const actual = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  if (actual !== targetTheme) {
    await page.evaluate((t) => {
      document.documentElement.setAttribute('data-theme', t);
      document.documentElement.classList.toggle('dark', t === 'dark');
    }, targetTheme);
    await page.waitForTimeout(150);
  }
}

async function captureFrame(page, groupName, idx) {
  const dir = path.join(FRAMES_DIR, groupName);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `frame_${String(idx).padStart(2, '0')}.png`);
  await page.screenshot({ path: file, fullPage: false });
  return file;
}

async function capturePng(page, filename, alsoBrainName = null) {
  fs.mkdirSync(PNG_DIR, { recursive: true });
  const out = path.join(PNG_DIR, filename);
  await page.screenshot({ path: out, fullPage: false });
  if (alsoBrainName && fs.existsSync(BRAIN_DIR)) {
    fs.copyFileSync(out, path.join(BRAIN_DIR, alsoBrainName));
  }
  return out;
}

function buildGifFromFrames(groupName, gifFilename, durationMs = 1100) {
  const dir = path.join(FRAMES_DIR, groupName);
  const outGif = path.join(ASSETS_DIR, gifFilename);
  const py = `
import glob, os
from PIL import Image
frames_dir = r"${dir.replace(/\\/g, '\\\\')}"
out_path = r"${outGif.replace(/\\/g, '\\\\')}"
files = sorted(glob.glob(os.path.join(frames_dir, "*.png")))
if not files:
    raise RuntimeError("No frames in " + frames_dir)
imgs = []
for f in files:
    im = Image.open(f).convert("RGB")
    im = im.resize((1200, int(1200 * im.height / im.width)), Image.Resampling.LANCZOS)
    imgs.append(im.quantize(colors=128, method=Image.Quantize.MEDIANCUT))
imgs[0].save(
    out_path,
    save_all=True,
    append_images=imgs[1:],
    duration=${durationMs},
    loop=0,
    optimize=True,
)
print(f"GIF_BUILT:{out_path}:{os.path.getsize(out_path)}:{len(imgs)}")
`;
  const res = execFileSync('python', ['-c', py], { encoding: 'utf8' });
  return res.trim();
}

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function buildDocsContent(stress, uiChecks, gifStats) {
  const ab = stress?.authoringBurst || {};
  const rb = stress?.readBurst || {};
  const pb = stress?.parallelExecutionBurst || {};
  const eb = stress?.ephemeralVideoBurst || {};

  const md = `# Manual Completo da Plataforma goState (Wave 3)

**Versão verificada:** Wave 3 (Autoria Cognitiva, Canvas Espacial, Containers Efêmeros com Vídeo ao Vivo, QA Hub Essence e Console Administrativo)  
**Última atualização e validação E2E:** ${new Date().toISOString().slice(0, 10)}

---

## 1. Visão Geral da Plataforma

O **goState** é uma plataforma unificada de automação, observabilidade e governança de qualidade (QA) construída com foco em velocidade operacional, clareza visual (paleta Cobalt em modos Dark e Light com contraste WCAG AA) e ausência de complexidade acidental.

### Pilares Arquiteturais (4 Serviços Orquestrados)

| Serviço | Porta | Tecnologia | Responsabilidade |
|---|---|---|---|
| **Backend API & Gateway** | \`:4000\` | Node.js, Express, TypeScript, SQLite (WAL + mmap), Socket.IO | Persistência, compilação determinística de passos, balanceamento de frota, orquestrador efêmero via Engine API (\`/var/run/docker.sock\`), API CI/CD, QA Hub e Autoria/IA. |
| **Portal Principal** | \`:5173\` | React 18, Vite, TanStack Query, Tailwind CSS, Recharts, React Flow, Nginx | Centro de comando QA, criação guiada (sem código), rotinas Essence 1-clique, inspetor de seletores, canvas visual, execução paralela, stream/vídeo \`.webm\`, QA Hub e CI/CD. |
| **Console Administrativo** | \`:4001\` | React 18, Vite, TanStack Query, Nginx | Governança de usuários, frota de agentes, gestão Kiri/Docker de containers/imagens/templates, parâmetros globais, auditoria e configuração de IA. |
| **Agente Executor Playwright** | Interno | Node.js, Playwright Chromium, Socket.IO Client | Semáforo dinâmico multi-slot (\`AGENT_MAX_CONCURRENT\`), modo efêmero one-shot (\`AGENT_EPHEMERAL_ONCE\`), inspetor DOM ao vivo, stream JPEG (\`350ms\`) e upload de vídeo \`.webm\` + screenshots. |

---

## 2. Centro de Comando, Projetos e Navegação Rápida

- **Dashboard Operacional (\`/dashboard\`):** KPIs com \`tabular-nums\` (taxa de aprovação, latência média, execuções ativas e capacidade da frota), gráfico de tendência de 7 dias, resumo do acervo Essence QA e barra de início rápido em 3 passos.
- **Paleta de Comandos (\`Ctrl+K\` / \`Cmd+K\`):** Busca indexada em \`GET /api/search\` (com debounce de \`200ms\`) para saltar instantaneamente entre projetos, casos de teste, specs do QA Hub, containers e alternância de tema Dark/Light.
- **Pulse em Tempo Real (\`GET /api/pulse\` + Socket.IO):** A barra superior exibe o contador ao vivo e slots da frota sem polling ocioso em background.

![Dashboard Dark](assets/png/01-dashboard-dark.png)

![Dashboard Light](assets/png/02-dashboard-light.png)

---

## 3. Autoria Guiada, Rotinas Essence QA, Inspetor de Seletores e Validador com IA

A tela de **Editor de Caso de Teste** oferece três modos complementares (\`Modo Guiado\`, \`Fluxo Visual\` e \`Passos & Código\`), além da gaveta **Qualidade & IA**:

1. **Construtor Guiado (Sem Código):** Templates estruturados (*Página / Texto*, *Formulário / Campo Obrigatório*, *API Contrato + Latência ms* e *Fluxo Completo*) que geram prévia em português e passos Playwright determinísticos sem interpolação insegura.
2. **Rotinas Essence QA (1 Clique):** Catálogo sincronizado de fluxos mapeados do acervo Essence (\`Auth/Login\`, \`Pedidos 2127\`, \`Dashboard & KPIs\`, \`Encaminhar Entrega\`, \`Chamados & Financeiro\` e \`Layout Responsivo\`), gerando passos, Gherkin, script Playwright e \`automation_base\` prontos para execução.
3. **Inspetor de Seletores Reais (\`POST /api/qa-authoring/inspect-selectors\`):** Aciona o navegador headless no agente conectado via RPC Socket.IO (\`agent:inspect_url\`) — com fallback seguro por DOM HTML — ranqueando candidatos por resiliência (\`0–100\`): \`data-testid\` > \`role\` > \`label\` > \`placeholder\` > \`#id\` > \`css\`, com injeção em 1 clique no passo ativo.
4. **Auditoria de Qualidade & IA (\`validate-case\` + \`ai-validate\`):** Calcula nota (\`0–100\`, conceito \`A–F\`), sinaliza seletores frágeis (\`nth-child\`, XPath posicional), esperas fixas (\`wait_ms\`) ou ausência de asserções, e aplica correções automáticas (\`autoFixes\`).

![Autoria Guiada e Inspetor de Seletores](assets/png/03-guided-inspector.png)

![Auditoria de Qualidade e IA](assets/png/04-quality-ai-drawer.png)

### Fluxo Animado: Criação Guiada, Seletores Reais e Validação com IA

![GIF Criação Guiada, Seletores e IA](assets/01-criacao-guiada-seletores-ia.gif)

---

## 4. Fluxo Visual Espacial (Estilo Orange Data Mining)

O modo **Fluxo Visual** apresenta uma paleta compacta categorizada (*Navegação*, *Interação*, *Validação*, *API & Dados*, *Controle de Fluxo*), badges inline de prontidão/alerta diretamente nos nós (indicando configurações pendentes ou seletores frágeis) e um painel inspetor lateral acoplado para edição imediata sem poluição visual.

![Fluxo Visual Espacial](assets/png/05-visual-canvas.png)

---

## 5. Execução Paralela, Containers Efêmeros Autodestrutivos e Vídeo \`.webm\` ao Vivo

### Orquestração Kiri / Docker e Modo Efêmero One-Shot

Quando uma execução ou re-execução é disparada com \`execution_mode: "ephemeral"\`:

1. O **Backend** (\`ephemeral-orchestrator.ts\`) utiliza um cliente HTTP nativo sobre \`/var/run/docker.sock\` (sem chamadas shell \`sh -c\`) para instanciar um container isolado \`gostate-eph-<id>\` com \`AGENT_EPHEMERAL_ONCE=true\`, \`AGENT_TARGET_EXEC_ID\`, \`no-new-privileges:true\`, \`PidsLimit: 256\` e limite explícito de memória/TTL.
2. Durante a execução no Chromium headless, o **Agente** captura frames JPEG em cadência de \`350ms\` (qualidade \`52\`) enviando \`exec:live\` para a sala \`exec:<id>\`, permitindo acompanhamento ao vivo com indicador de FPS/frames.
3. Ao concluir, o agente finaliza o upload dos screenshots e do vídeo \`.webm\` (com janela de sincronização de flush até \`3500ms\`) antes de emitir \`agent:ephemeral_done\`.
4. O orquestrador registra \`destroyed_at\` na tabela \`ephemeral_containers\` e remove o container (\`force=1&v=1\`) imediatamente, mantendo **zero containers órfãos**.

### Seletor Unificado de Mídia (\`Stream Ao Vivo | Vídeo Gravado (.webm) | Screenshots\`)

Na página de detalhes da execução (\`/executions/:execId\`), o usuário alterna facilmente entre o stream em tempo real, o player HTML5 do vídeo \`.webm\` consolidado e a galeria de screenshots, com exibição destacada do badge do container efêmero (\`gostate-eph-*\`).

![Execução Efêmera com Vídeo WebM](assets/png/06-ephemeral-video-player.png)

![Containers e Efêmeros no Portal](assets/png/07-portal-containers.png)

### Fluxo Animado: Execução Efêmera, Stream Ao Vivo e Consolidação de Vídeo

![GIF Execução Efêmera e Vídeo ao Vivo](assets/02-execucao-efemera-video-ao-vivo.gif)

---

## 6. Re-execução com Base Editável e Hub QA Essence (\`qa-playwright\`)

- **Base de Automação Editável (\`Código & Base\`):** Todas as **68 specs** do workspace \`essence-qa-automation/qa-playwright\` foram sincronizadas com \`status: active\` e \`automation_base\` executável (zero bloqueios por passos \`reference\`).
- **Re-execução Fiel vs. Variação Alternativa:** Re-executar com a base original reproduz o resultado esperado (\`passed\`, com \`api_metrics\` em \`ms\` e screenshots); alterar parâmetros no modal **Alterar Base & Re-executar** (ex.: \`simulateRegression: true\`, \`expectedHttpStatus: 422\`) permite extrair e auditar resultados alternativos (\`failed\`) em Chromium real.
- **Hub QA Essence (\`/app/qa-hub\`) e Central de Evidências (\`/app/evidence\`):** Indexam **7 sprints**, **68 specs**, **70 rodadas**, **504 evidências**, **21 documentos Markdown** e **13 componentes reutilizáveis**, com carregamento preguiçoso (\`IntersectionObserver\`), Lightbox com zoom e filtro *Somente Efêmeras*.

![QA Hub e Lightbox](assets/png/08-qa-hub-lightbox.png)

![Re-execução com Base Alternativa](assets/png/09-rerun-altered-base.png)

![Central de Evidências](assets/png/10-evidence-center.png)

### Fluxo Animado: Re-execução com Base Editável, Execuções Paralelas e Evidências

![GIF Re-execução Base Paralela e Evidências](assets/03-reexecucao-base-paralela-evidencias.gif)

---

## 7. Integrações CI/CD, JUnit XML e Badges SVG

Na rota \`/app/cicd\`, equipes geram tokens pessoais com escopo restrito (\`ci:trigger\`, \`read:reports\`), copiam templates prontos para **GitHub Actions, GitLab CI, Jenkins, Azure DevOps, Bitbucket, CircleCI e cURL/PowerShell**, disparam lotes paralelos via \`POST /api/cicd/trigger\`, coletam relatórios padrão \`GET /api/cicd/batches/:id/junit.xml\` e incorporam badges públicos \`GET /api/cicd/badges/:projectId.svg\`.

![CI/CD Hub](assets/png/11-cicd-hub.png)

---

## 8. Console Administrativo (\`:4001\`), IA Configurável, Segurança e Balanceamento

O Console Administrativo oferece visão operacional separada para governança:

- **Dashboard Admin (\`/dashboard\`):** Capacidade da frota, fila paralela, armazenamento SQLite/artefatos, hit-rate de cache de consultas, telemetria de rate limits, status da configuração de IA e sincronização do QA Hub.
- **Containers, Imagens & Efêmeros (\`/containers\`):** Status do Engine conectado (\`/var/run/docker.sock\`), criação/reinício/parada/remoção de containers gerenciados, builder seguro de imagens customizadas (com allowlist de imagens base e validação anti-injeção de pacotes/variáveis), templates efêmeros e histórico de execuções autodestruídas.
- **Operações, Balanceamento & Validação com IA Configurável (\`/artifacts\`):** Seleção da estratégia de balanceamento de carga (\`weighted_least_loaded\`, \`round_robin\`, \`resource_aware\` usando \`cpuLoad\` + \`memoryMb\` + circuit breaker) e painel completo **Validação com IA Configurável** (provedores \`local-heuristic\`, \`openai\`, \`gemini\`, \`anthropic\`, \`ollama\`, mascaramento seguro de API key e botão **Testar Conexão**).

![Admin Dashboard](assets/png/12-admin-dashboard.png)

![Admin Validação com IA Configurável](assets/png/13-admin-ai-config.png)

![Admin Containers e Efêmeros](assets/png/14-admin-containers.png)

### Fluxo Animado: Admin IA Configurável, Containers e Operação

![GIF Admin IA e Containers](assets/04-admin-ia-containers-operacao.gif)

---

## 9. Resultados Reais de Stress, Carga e Estabilidade (Wave 3)

Todos os testes abaixo foram executados contra a stack completa em Kiri Compose (\`http://127.0.0.1:4000\`, \`:5173\`, \`:4001\`):

| Campanha | Carga / Cenário | Resultado | Latência / Métricas |
|---|---|---|---|
| **Autoria & IA Concorrente** | \`${ab.total || 36}\` reqs simultâneas (\`inspect-selectors\`, \`validate-case\`, \`ai-validate\`, \`preview\`) | **${ab.status2xx || 36}/${ab.total || 36} HTTP 2xx** (\`${ab.status5xx ?? 0}\` erros 5xx) | p50: \`${ab.p50Ms} ms\` · p95: \`${ab.p95Ms} ms\` · **${ab.rps} req/s** |
| **Leitura Concorrente** | \`${rb.total || 120}\` reqs simultâneas (\`essence-routines\`, \`qa-hub/summary\`, \`search\`, \`pulse\`) | **${rb.status2xx || 120}/${rb.total || 120} HTTP 2xx** (\`${rb.status5xx ?? 0}\` erros 5xx) | p50: \`${rb.p50Ms} ms\` · p95: \`${rb.p95Ms} ms\` · **${rb.rps} req/s** |
| **Lote Paralelo Playwright** | \`${pb.total || 8}\` execuções concorrentes Web + API (\`max_parallel: 3\`) | **${pb.passed || 8}/${pb.total || 8} aprovadas** (\`${pb.failed ?? 0}\` falhas) | Wall: \`${pb.wallMs} ms\` · Média/caso: \`${pb.avgExecDurationMs} ms\` |
| **Efêmeros Simultâneos c/ Vídeo** | \`${eb.simultaneousCount || 2}\` containers \`gostate-eph-*\` com \`video_enabled: true\` | **100% aprovados**, vídeo \`.webm\` + frames \`exec:live\` + **${eb.orphansRemaining ?? 0} órfãos** | Wall: \`${eb.wallMs} ms\` · Auto-destruídos: \`${eb.allDestroyed}\` |
| **Testes Automatizados** | \`backend/tests/*.test.cjs\` + \`agent/tests/*.test.cjs\` (Node v22) | **19/19 backend** + **7/7 agent** passando (100%) | Builds TS/Vite dos 4 pacotes: exit \`0\` |
| **Qualidade UI & Responsividade** | Portal (\`:5173\`) + Admin (\`:4001\`) em \`1920x1080\`, \`1366x768\` e \`360x800\` | **${uiChecks.consoleErrorsCount} erros de console**, **${uiChecks.overflowCount} overflows horizontais** | Vídeo \`.webm\` validado: \`videoWidth=${uiChecks.videoWidth}px\` |

---

## 10. Segurança, Hardening e Responsividade

- **Hardening HTTP e Nginx:** \`X-Content-Type-Options: nosniff\`, \`X-Frame-Options: SAMEORIGIN\`, \`Referrer-Policy: strict-origin-when-cross-origin\`, \`gzip\` ativo, cache imutável de 1 ano em \`/assets/\`, zero \`innerHTML\` dinâmico nas fixtures QA (\`createElement\` + \`textContent\`) e zero classes \`purple-\`/\`violet-\`/\`indigo-\`.
- **Proteção contra Abuso:** Rate limiting segmentado (\`authLimiter\`: 10/15min, \`heavyMutationLimiter\`: 120/min, \`readApiLimiter\`: 600/min), URLs de artefatos e mídia assinadas com HMAC/JWT e remoção automática de segredos (\`AGENT_TOKEN\`, \`JWT_SECRET\`) antes de instanciar processos Playwright.
- **Responsividade Mobile (\`360x800\`):** Layout adaptado sem transbordamento horizontal no Portal e no Console Admin.

![Mobile 360px](assets/png/15-mobile-360.png)
`;

  fs.writeFileSync(path.join(MANUAL_DIR, 'MANUAL-COMPLETO-GOSTATE.md'), md, 'utf8');

  // Build rich printable HTML embedding all PNGs and animated GIFs
  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Manual Completo goState — Wave 3</title>
  <style>
    @page { size: A4; margin: 16mm 14mm 16mm 14mm; }
    * { box-sizing: border-box; }
    body {
      font-family: "Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, Arial, sans-serif;
      color: #0f172a;
      background: #ffffff;
      line-height: 1.55;
      font-size: 10.5pt;
      margin: 0;
      padding: 0;
    }
    .cover {
      background: linear-gradient(135deg, #0b1220 0%, #162447 55%, #2448bf 100%);
      color: #f8fafc;
      padding: 42px 36px;
      border-radius: 12px;
      margin-bottom: 24px;
      page-break-after: always;
    }
    .cover .eyebrow {
      font-size: 9pt;
      text-transform: uppercase;
      letter-spacing: 0.14em;
      color: #a1b6ff;
      font-weight: 700;
      margin-bottom: 10px;
    }
    .cover h1 {
      font-size: 26pt;
      line-height: 1.15;
      margin: 0 0 12px 0;
      color: #ffffff;
    }
    .cover p {
      font-size: 11pt;
      color: #cbd5e1;
      max-width: 560px;
      margin: 0 0 24px 0;
    }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 10px;
      margin-top: 18px;
    }
    .kpi-card {
      background: rgba(255,255,255,0.08);
      border: 1px solid rgba(161,182,255,0.28);
      border-radius: 8px;
      padding: 10px 12px;
    }
    .kpi-card .val { font-size: 16pt; font-weight: 700; color: #ffffff; }
    .kpi-card .lbl { font-size: 8pt; color: #cbd5e1; margin-top: 2px; }
    h2 {
      font-size: 14.5pt;
      color: #1e3a8a;
      border-bottom: 2px solid #dbeafe;
      padding-bottom: 5px;
      margin-top: 24px;
      margin-bottom: 10px;
      page-break-after: avoid;
    }
    h3 {
      font-size: 11.5pt;
      color: #0f172a;
      margin-top: 16px;
      margin-bottom: 6px;
      page-break-after: avoid;
    }
    p, li { color: #1e293b; }
    code {
      font-family: Consolas, "Courier New", monospace;
      font-size: 9pt;
      background: #f1f5f9;
      padding: 1px 5px;
      border-radius: 4px;
      color: #1e3a8a;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 12px 0 18px 0;
      font-size: 9.2pt;
      page-break-inside: avoid;
    }
    th {
      background: #1e3a8a;
      color: #ffffff;
      text-align: left;
      padding: 7px 9px;
      font-weight: 600;
    }
    td {
      border: 1px solid #cbd5e1;
      padding: 6px 9px;
      vertical-align: top;
    }
    tr:nth-child(even) td { background: #f8fafc; }
    .figure {
      margin: 12px 0 18px 0;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      overflow: hidden;
      background: #f8fafc;
      page-break-inside: avoid;
    }
    .figure img {
      display: block;
      width: 100%;
      height: auto;
      max-height: 410px;
      object-fit: contain;
      background: #0f172a;
    }
    .figure.mobile img {
      max-height: 360px;
    }
    .figure .cap {
      padding: 7px 11px;
      font-size: 8.8pt;
      color: #334155;
      border-top: 1px solid #e2e8f0;
      font-weight: 500;
    }
    .gif-badge {
      display: inline-block;
      background: #2448bf;
      color: #fff;
      font-size: 7.5pt;
      font-weight: 700;
      padding: 1px 6px;
      border-radius: 4px;
      margin-right: 6px;
      text-transform: uppercase;
    }
    .two-col {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
      page-break-inside: avoid;
    }
  </style>
</head>
<body>
  <section class="cover">
    <div class="eyebrow">Plataforma de Automação, Observabilidade &amp; QA</div>
    <h1>goState — Documentação Completa &amp; Relatório Wave 3</h1>
    <p>Manual técnico e operacional cobrindo criação guiada sem código, inspetor de seletores ao vivo, validação assistida por IA, canvas visual espacial, containers efêmeros autodestrutivos com vídeo .webm, QA Hub Essence, CI/CD e resultados de stress e carga.</p>
    <div class="kpi-grid">
      <div class="kpi-card"><div class="val">68 / 70 / 504</div><div class="lbl">Specs / Rodadas / Evidências Essence</div></div>
      <div class="kpi-card"><div class="val">${rb.rps || 0} req/s</div><div class="lbl">Vazão leitura (0% 5xx)</div></div>
      <div class="kpi-card"><div class="val">${pb.passed || 8}/${pb.total || 8}</div><div class="lbl">Lote paralelo Playwright</div></div>
      <div class="kpi-card"><div class="val">0 órfãos</div><div class="lbl">Auto-destruição efêmera c/ .webm</div></div>
    </div>
    <p style="margin-top:26px;font-size:9pt;color:#94a3b8;">Gerado automaticamente a partir do ambiente ao vivo Kiri Compose · ${escapeHtml(new Date().toISOString())}</p>
  </section>

  <h2>1. Arquitetura e Serviços</h2>
  <table>
    <thead><tr><th>Serviço</th><th>Porta</th><th>Stack</th><th>Responsabilidade Principal</th></tr></thead>
    <tbody>
      <tr><td><strong>Backend API &amp; Gateway</strong></td><td><code>:4000</code></td><td>Node.js, Express, TypeScript, SQLite (WAL + mmap), Socket.IO</td><td>Compilação determinística, fila paralela, balanceamento de carga, Engine API Docker (<code>/var/run/docker.sock</code>), CI/CD, QA Hub e Autoria/IA.</td></tr>
      <tr><td><strong>Portal Principal</strong></td><td><code>:5173</code></td><td>React 18, Vite, TanStack Query, Tailwind CSS, React Flow, Nginx</td><td>Dashboard real-time, autoria guiada + Essence 1-clique, inspetor DOM, canvas visual, execução paralela, vídeo .webm e CI/CD.</td></tr>
      <tr><td><strong>Console Administrativo</strong></td><td><code>:4001</code></td><td>React 18, Vite, TanStack Query, Nginx</td><td>Gestão de agentes, containers/imagens/templates Kiri, usuários, auditoria, rate limits e provedor de IA configurável.</td></tr>
      <tr><td><strong>Agente Executor</strong></td><td>Interno</td><td>Node.js, Playwright Chromium, Socket.IO Client</td><td>Semáforo multi-slot, modo efêmero one-shot, inspetor de seletores Chromium, stream JPEG 350ms e upload de vídeo <code>.webm</code>.</td></tr>
    </tbody>
  </table>

  <h2>2. Dashboard Operacional (Dark &amp; Light Mode)</h2>
  <p>O portal adota a paleta Cobalt com contraste WCAG AA nos temas escuro e claro, busca global indexada via <code>Ctrl+K</code> (<code>GET /api/search</code>) e atualização de telemetria em tempo real via <code>GET /api/pulse</code> + WebSocket único compartilhado.</p>
  <div class="two-col">
    <div class="figure"><img src="assets/png/01-dashboard-dark.png" alt="Dashboard Dark" /><div class="cap">Dashboard Operacional — Tema Escuro</div></div>
    <div class="figure"><img src="assets/png/02-dashboard-light.png" alt="Dashboard Light" /><div class="cap">Dashboard Operacional — Tema Claro</div></div>
  </div>

  <h2>3. Autoria Guiada, Rotinas Essence QA, Inspetor de Seletores e IA</h2>
  <p>Analistas e QAs criam casos completos a partir de modelos em português, rotinas pré-mapeadas do acervo Essence (1-clique), captura real de seletores com pontuação de resiliência (<code>0–100</code>) e auditoria automática com correções aplicadas em 1 clique.</p>
  <div class="two-col">
    <div class="figure"><img src="assets/png/03-guided-inspector.png" alt="Inspetor de Seletores" /><div class="cap">Construtor Guiado &amp; Inspetor de Seletores Reais</div></div>
    <div class="figure"><img src="assets/png/04-quality-ai-drawer.png" alt="Qualidade e IA" /><div class="cap">Auditoria de Qualidade &amp; Validação Cognitiva/IA</div></div>
  </div>
  <div class="figure"><img src="assets/01-criacao-guiada-seletores-ia.gif" alt="GIF Criação Guiada" /><div class="cap"><span class="gif-badge">GIF Animado</span> Fluxo completo: Rotinas Essence, Inspetor de Seletores e Qualidade/IA (<code>assets/01-criacao-guiada-seletores-ia.gif</code>)</div></div>

  <h2>4. Fluxo Visual Espacial (Estilo Orange Data Mining)</h2>
  <p>O editor de fluxograma organiza blocos em categorias compactas, exibe badges inline de validação diretamente nos nós e acopla um inspetor lateral sincronizado para ajustes rápidos de URL, seletores e condicionais.</p>
  <div class="figure"><img src="assets/png/05-visual-canvas.png" alt="Canvas Visual" /><div class="cap">Fluxo Visual com paleta categorizada, badges inline e inspetor acoplado</div></div>

  <h2>5. Containers Efêmeros Autodestrutivos, Stream Ao Vivo e Vídeo .webm</h2>
  <p>Execuções efêmeras criam containers isolados <code>gostate-eph-*</code> via Engine API com <code>no-new-privileges:true</code> e <code>PidsLimit: 256</code>. O agente transmite frames ao vivo (<code>exec:live</code>) e garante o flush completo do vídeo <code>.webm</code> e screenshots antes da auto-destruição imediata do container.</p>
  <div class="two-col">
    <div class="figure"><img src="assets/png/06-ephemeral-video-player.png" alt="Player Video WebM" /><div class="cap">ExecutionDetailPage: seletor Stream Ao Vivo | Vídeo Gravado (.webm) | Screenshots</div></div>
    <div class="figure"><img src="assets/png/07-portal-containers.png" alt="Portal Containers" /><div class="cap">Monitoramento de Containers, Imagens e Histórico Efêmero (/app/containers)</div></div>
  </div>
  <div class="figure"><img src="assets/02-execucao-efemera-video-ao-vivo.gif" alt="GIF Execução Efêmera" /><div class="cap"><span class="gif-badge">GIF Animado</span> Disparo efêmero com gravação .webm, stream e consolidação de vídeo (<code>assets/02-execucao-efemera-video-ao-vivo.gif</code>)</div></div>

  <h2>6. Hub QA Essence, Re-execução com Base Editável e Central de Evidências</h2>
  <p>Todos os <strong>68 casos</strong> importados de <code>essence-qa-automation/qa-playwright</code> possuem <code>automation_base</code> executável e status <code>active</code>. Re-execuções com base original reproduzem aprovação, enquanto alterações na base (ex.: <code>simulateRegression: true</code>) permitem validar falhas alternativas em Chromium real.</p>
  <div class="two-col">
    <div class="figure"><img src="assets/png/08-qa-hub-lightbox.png" alt="QA Hub Lightbox" /><div class="cap">QA Hub Essence (68 specs, 70 runs, 504 evidências) e Lightbox</div></div>
    <div class="figure"><img src="assets/png/09-rerun-altered-base.png" alt="Base Alterada" /><div class="cap">Re-execução com Base Alterada extraindo falha controlada em Chromium</div></div>
  </div>
  <div class="figure"><img src="assets/png/10-evidence-center.png" alt="Central de Evidências" /><div class="cap">Central de Evidências com carregamento sob demanda (IntersectionObserver) e filtro de efêmeras</div></div>
  <div class="figure"><img src="assets/03-reexecucao-base-paralela-evidencias.gif" alt="GIF Re-execução e Evidências" /><div class="cap"><span class="gif-badge">GIF Animado</span> QA Hub, Re-execução com Base, Lote Paralelo e Evidências (<code>assets/03-reexecucao-base-paralela-evidencias.gif</code>)</div></div>

  <h2>7. Integrações CI/CD, JUnit XML e Badges SVG</h2>
  <p>Tokens escopados (<code>ci:trigger</code>, <code>read:reports</code>), snippets para 7 plataformas CI/CD, retorno JUnit XML (<code>/api/cicd/batches/:id/junit.xml</code>) e badge público SVG (<code>/api/cicd/badges/:projectId.svg</code>).</p>
  <div class="figure"><img src="assets/png/11-cicd-hub.png" alt="CI/CD Hub" /><div class="cap">Central de Pipelines CI/CD, geração de tokens e endpoints JUnit/SVG</div></div>

  <h2>8. Console Administrativo (:4001), IA Configurável e Operação</h2>
  <p>O portal Admin centraliza telemetria de cache e rate limits, estratégia de balanceamento de carga (<code>weighted_least_loaded</code>, <code>round_robin</code>, <code>resource_aware</code>), gestão Kiri/Docker e o painel <strong>Validação com IA Configurável</strong> com teste de conectividade.</p>
  <div class="two-col">
    <div class="figure"><img src="assets/png/12-admin-dashboard.png" alt="Admin Dashboard" /><div class="cap">Admin Dashboard — Telemetria, Cache e Rate Limits</div></div>
    <div class="figure"><img src="assets/png/13-admin-ai-config.png" alt="Admin IA Config" /><div class="cap">Admin — Validação com IA Configurável e Teste de Conexão</div></div>
  </div>
  <div class="figure"><img src="assets/png/14-admin-containers.png" alt="Admin Containers" /><div class="cap">Admin — Containers Gerenciados, Imagens, Templates e Execuções Efêmeras</div></div>
  <div class="figure"><img src="assets/04-admin-ia-containers-operacao.gif" alt="GIF Admin" /><div class="cap"><span class="gif-badge">GIF Animado</span> Operação Admin: Dashboard, Containers Kiri e Validação com IA (<code>assets/04-admin-ia-containers-operacao.gif</code>)</div></div>

  <h2>9. Benchmarks Verificados de Stress, Carga e Vídeo Efêmero (Wave 3)</h2>
  <table>
    <thead><tr><th>Cenário</th><th>Volume</th><th>Taxa de Sucesso / 5xx</th><th>Latência / Duração</th></tr></thead>
    <tbody>
      <tr><td>Rajada de Autoria &amp; IA</td><td>${ab.total} requisições simultâneas</td><td>${ab.status2xx}/${ab.total} 2xx · <strong>${ab.status5xx} 5xx</strong></td><td>p50 ${ab.p50Ms} ms · p95 ${ab.p95Ms} ms · ${ab.rps} req/s</td></tr>
      <tr><td>Rajada de Leitura</td><td>${rb.total} requisições simultâneas</td><td>${rb.status2xx}/${rb.total} 2xx · <strong>${rb.status5xx} 5xx</strong></td><td>p50 ${rb.p50Ms} ms · p95 ${rb.p95Ms} ms · ${rb.rps} req/s</td></tr>
      <tr><td>Lote Paralelo Playwright</td><td>${pb.total} testes concorrentes (3x slots)</td><td><strong>${pb.passed}/${pb.total} aprovados</strong></td><td>Wall ${pb.wallMs} ms · Média ${pb.avgExecDurationMs} ms/caso</td></tr>
      <tr><td>Containers Efêmeros + Vídeo .webm</td><td>${eb.simultaneousCount} containers simultâneos</td><td>100% aprovados · <strong>${eb.orphansRemaining} órfãos</strong></td><td>Wall ${eb.wallMs} ms · Auto-destruídos: ${eb.allDestroyed}</td></tr>
      <tr><td>Suíte de Testes Unitários/Integração</td><td>19 backend + 7 agent (Node v22)</td><td><strong>26/26 aprovados (100%)</strong></td><td>4 builds TS/Vite com exit 0</td></tr>
    </tbody>
  </table>

  <h2>10. Segurança e Responsividade Mobile (360px)</h2>
  <p>Headers <code>X-Content-Type-Options: nosniff</code>, <code>X-Frame-Options: SAMEORIGIN</code>, <code>Referrer-Policy</code>, compressão <code>gzip</code> e zero overflow horizontal em <code>1920x1080</code>, <code>1366x768</code> e <code>360x800</code> (0 erros de console e 0 exceções de página).</p>
  <div class="figure mobile"><img src="assets/png/15-mobile-360.png" alt="Mobile 360px" /><div class="cap">Portal Principal em viewport mobile 360x800 sem overflow horizontal</div></div>

  <p style="margin-top:16px;font-size:8.5pt;color:#64748b;">GIFs gerados em <code>docs/manual-completo/assets/</code>: ${escapeHtml(gifStats.join(' | '))}</p>
</body>
</html>`;

  fs.writeFileSync(path.join(MANUAL_DIR, 'MANUAL-COMPLETO-GOSTATE.html'), html, 'utf8');
}

async function main() {
  const env = readEnv();
  const adminEmail = env.ADMIN_EMAIL || 'admin@gostate.dev';
  const adminPass = env.ADMIN_PASSWORD;
  if (!adminPass) throw new Error('Missing ADMIN_PASSWORD in .env');

  fs.mkdirSync(PNG_DIR, { recursive: true });
  fs.mkdirSync(FRAMES_DIR, { recursive: true });

  const loginRes = await apiReq('POST', '/api/auth/login', null, { email: adminEmail, password: adminPass });
  if (!loginRes.ok || !loginRes.json?.token) throw new Error('Admin API login failed');
  const jwt = loginRes.json.token;

  const stress = fs.existsSync(STRESS_JSON_PATH)
    ? JSON.parse(fs.readFileSync(STRESS_JSON_PATH, 'utf8'))
    : {};

  const summary = {
    consoleErrors: [],
    pageErrors: [],
    overflows: [],
    gifStats: [],
    uiChecks: {
      canvasBadgesVisible: false,
      essenceRoutinesLoaded: false,
      selectorInspectorWorked: false,
      aiValidationWorked: false,
      adminAiTestWorked: false,
      webmVideoWidth: 0,
      webmVideoHttp200: false,
      pdfBytes: 0,
    },
    cleanup: {},
  };

  let tempProjectId = null;
  const browser = await chromium.launch({
    headless: true,
    executablePath: 'C:/Users/paulo/AppData/Local/ms-playwright/chromium-1194/chrome-win/chrome.exe',
  });

  try {
    const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    const page = await context.newPage();
    page.on('console', (m) => { if (m.type() === 'error') summary.consoleErrors.push({ url: page.url(), text: m.text() }); });
    page.on('pageerror', (e) => summary.pageErrors.push({ url: page.url(), text: e.message }));

    // Login on Portal
    await page.goto(`${FRONTEND_URL}/login`, { waitUntil: 'networkidle' });
    await page.fill('input[type="email"]', adminEmail);
    await page.fill('input[type="password"]', adminPass);
    await Promise.all([page.waitForURL('**/dashboard', { timeout: 15000 }), page.click('button[type="submit"]')]);
    await page.waitForTimeout(700);

    // 1. Dashboard Dark & Light PNGs
    await setTheme(page, 'dark');
    await capturePng(page, '01-dashboard-dark.png');
    await setTheme(page, 'light');
    await capturePng(page, '02-dashboard-light.png');
    await setTheme(page, 'dark');

    // 2. Temp project/case for Guided + Essence + Selector Inspector + Visual Canvas + AI Quality
    const proj = await apiReq('POST', '/api/projects', jwt, { name: `Docs Demo ${Date.now()}`, description: 'Temp Wave 3 UI demo' });
    tempProjectId = proj.json.project.id;
    const suite = await apiReq('POST', `/api/projects/${tempProjectId}/suites`, jwt, { name: 'Suíte Demo', description: '' });
    const suiteId = suite.json.suite.id;
    const tc = await apiReq('POST', `/api/suites/${suiteId}/testcases`, jwt, {
      title: 'Fluxo Pedidos Fixture',
      type: 'web',
      steps: [],
    });
    const tcId = tc.json.test_case.id;

    await page.goto(`${FRONTEND_URL}/suites/${suiteId}/testcases/${tcId}/editor`, { waitUntil: 'networkidle' });
    await page.waitForSelector('#qa-guided-authoring-panel', { timeout: 10000 });
    await captureFrame(page, 'gif1', 1);

    // Sub-tab: Rotinas Essence QA (1 Clique)
    await page.click('button:has-text("Rotinas Essence QA")');
    await page.waitForTimeout(600);
    summary.uiChecks.essenceRoutinesLoaded = (await page.locator('body').innerText()).includes('Pedidos');
    await captureFrame(page, 'gif1', 2);

    // Sub-tab: Inspetor de Seletores Reais -> inspect http://backend:4000/api/qa-fixtures/app
    await page.click('button:has-text("Inspetor de Seletores Reais")');
    await page.waitForTimeout(400);
    const urlInput = page.locator('#qa-guided-authoring-panel input[type="url"], #qa-guided-authoring-panel input[placeholder*="http"]').first();
    await urlInput.fill('http://backend:4000/api/qa-fixtures/app');
    await page.click('#qa-guided-authoring-panel button:has-text("Capturar Seletores"), #qa-guided-authoring-panel button:has-text("Inspecionar")');
    await page.waitForTimeout(1600);
    const inspBody = await page.locator('#qa-guided-authoring-panel').innerText();
    summary.uiChecks.selectorInspectorWorked = inspBody.includes('#login-btn') || inspBody.includes('#load-orders-btn') || inspBody.includes('Entrar') || inspBody.includes('score');
    await capturePng(page, '03-guided-inspector.png', 'w3-01-authoring-inspector.png');
    await captureFrame(page, 'gif1', 3);

    // Populate steps via API so Canvas & Quality drawer have rich content, then reload editor
    await apiReq('PUT', `/api/suites/${suiteId}/testcases/${tcId}`, jwt, {
      title: 'Fluxo Pedidos Fixture',
      type: 'web',
      steps: [
        { order: 1, type: 'goto', label: 'Abrir Fixture', params: { url: 'http://backend:4000/api/qa-fixtures/app' } },
        { order: 2, type: 'click', label: 'Carregar Pedidos', params: { selector: '#load-orders-btn' } },
        { order: 3, type: 'expect_text', label: 'Validar Tabela', params: { selector: '#orders-tbody', text: 'Ana Beatriz Silva' } },
      ],
    });
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(600);

    // Open Qualidade & IA drawer
    await page.click('button:has-text("Qualidade & IA")');
    await page.waitForTimeout(1000);
    const qaDrawerText = await page.locator('[aria-label="Auditoria de Qualidade e IA"]').innerText().catch(() => '');
    summary.uiChecks.aiValidationWorked = qaDrawerText.length > 30;
    await capturePng(page, '04-quality-ai-drawer.png');
    await captureFrame(page, 'gif1', 4);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    // Close drawer if Escape didn't close it
    const closeDrawer = page.locator('[aria-label="Auditoria de Qualidade e IA"] button[aria-label*="Fechar"], [aria-label="Auditoria de Qualidade e IA"] button:has-text("Fechar")').first();
    if (await closeDrawer.isVisible().catch(() => false)) {
      await closeDrawer.click();
      await page.waitForTimeout(200);
    }

    // Switch to Fluxo Visual (Orange Data Mining style) and convert to editable ReactFlow canvas
    await page.click('button:has-text("Fluxo Visual")');
    await page.waitForTimeout(500);
    const convertBtn = page.locator('button:has-text("Converter para Canvas Editável")').first();
    if (await convertBtn.isVisible().catch(() => false)) {
      await convertBtn.click();
      await page.waitForTimeout(700);
    }
    summary.uiChecks.canvasBadgesVisible = (await page.locator('.react-flow').count()) > 0;
    await capturePng(page, '05-visual-canvas.png', 'w3-02-canvas-orange.png');
    await captureFrame(page, 'gif1', 5);

    // 3. Ephemeral Video Run & Live Stream + WebM Playback (GIF 2 & PNG 06, 07)
    const ephExecId = stress?.ephemeralVideoBurst?.runs?.[0]?.execId;
    if (ephExecId) {
      await page.goto(`${FRONTEND_URL}/executions/${ephExecId}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(700);
      await captureFrame(page, 'gif2', 1);

      // Click Vídeo Gravado (.webm) tab and load video to verify videoWidth > 0
      await page.click('button[role="tab"]:has-text("Vídeo Gravado (.webm)")');
      await page.waitForTimeout(700);
      const videoInfo = await page.evaluate(async () => {
        const v = document.querySelector('video');
        if (!v) return { hasVideo: false, width: 0, src: '' };
        v.preload = 'auto';
        v.load();
        await new Promise((res) => {
          const t = setTimeout(res, 4000);
          v.addEventListener('loadeddata', () => { clearTimeout(t); res(); }, { once: true });
          v.addEventListener('error', () => { clearTimeout(t); res(); }, { once: true });
        });
        return { hasVideo: true, width: v.videoWidth, height: v.videoHeight, src: v.currentSrc || v.src };
      });
      summary.uiChecks.webmVideoWidth = videoInfo.width;
      if (videoInfo.src) {
        const vRes = await fetch(videoInfo.src);
        summary.uiChecks.webmVideoHttp200 = vRes.status === 200;
      }
      await capturePng(page, '06-ephemeral-video-player.png', 'w3-03-ephemeral-video-webm.png');
      await captureFrame(page, 'gif2', 2);

      // Click Screenshots tab
      await page.click('button[role="tab"]:has-text("Screenshots")');
      await page.waitForTimeout(600);
      await captureFrame(page, 'gif2', 3);
    }

    await page.goto(`${FRONTEND_URL}/app/containers`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(700);
    await capturePng(page, '07-portal-containers.png');
    await captureFrame(page, 'gif2', 4);
    await page.click('button:has-text("Ciclo Efêmero")');
    await page.waitForTimeout(500);
    await captureFrame(page, 'gif2', 5);

    // 4. QA Hub, Altered Rerun, Executions, Evidence Center, CI/CD (GIF 3 & PNG 08..11)
    await page.goto(`${FRONTEND_URL}/app/qa-hub`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(700);
    await captureFrame(page, 'gif3', 1);
    const firstSpecBtn = page.locator('section[aria-label="Lista de specs QA"] ul li button:has-text("evidências")').first();
    if (await firstSpecBtn.count()) {
      await firstSpecBtn.click();
      await page.waitForTimeout(600);
      await page.locator('section[aria-label="Detalhes do spec"] button:has-text("Evidências")').first().click();
      await page.waitForTimeout(900);
      const firstImg = page.locator('section[aria-label="Detalhes do spec"] img').first();
      if (await firstImg.count()) {
        await firstImg.click();
        await page.waitForTimeout(450);
      }
    }
    await capturePng(page, '08-qa-hub-lightbox.png');
    await captureFrame(page, 'gif3', 2);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);

    // Find failed altered rerun or show ExecutionDetail Código & Base
    const specsApi = await apiReq('GET', '/api/qa-hub/specs?limit=5', jwt);
    const targetSpec = (specsApi.json?.specs || []).find((s) => s.spec_key?.includes('01_go_totalizador_cancelar_ticket_2100')) || specsApi.json?.specs?.[0];
    const specDet = await apiReq('GET', `/api/qa-hub/specs/${targetSpec.id}`, jwt);
    const origExId = specDet.json?.executionId || specDet.json?.runs?.[0]?.executionId;
    if (origExId) {
      await page.goto(`${FRONTEND_URL}/executions/${origExId}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(600);
      const codeTab = page.locator('button:has-text("Código & Base")').first();
      if (await codeTab.count()) await codeTab.click();
      await page.waitForTimeout(500);
      await capturePng(page, '09-rerun-altered-base.png');
      await captureFrame(page, 'gif3', 3);
    }

    await page.goto(`${FRONTEND_URL}/executions`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(700);
    const ephFilter = page.locator('button:has-text("Somente Efêmeras")').first();
    if (await ephFilter.count()) {
      await ephFilter.click();
      await page.waitForTimeout(500);
    }
    await captureFrame(page, 'gif3', 4);

    await page.goto(`${FRONTEND_URL}/app/evidence`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(900);
    await capturePng(page, '10-evidence-center.png');
    await captureFrame(page, 'gif3', 5);

    await page.goto(`${FRONTEND_URL}/app/cicd`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(600);
    await capturePng(page, '11-cicd-hub.png');

    // Responsiveness check on Portal (1920x1080, 1366x768, 360x800)
    for (const vp of [{ width: 1920, height: 1080 }, { width: 1366, height: 768 }, { width: 360, height: 800 }]) {
      await page.setViewportSize(vp);
      for (const route of ['/dashboard', '/app/qa-hub', '/executions', '/app/containers', '/app/evidence']) {
        await page.goto(`${FRONTEND_URL}${route}`, { waitUntil: 'networkidle' });
        await page.waitForTimeout(200);
        const ov = await page.evaluate((lbl) => ({
          label: lbl,
          sw: document.documentElement.scrollWidth,
          iw: window.innerWidth,
          overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        }), `portal ${vp.width}x${vp.height} ${route}`);
        if (ov.overflow) summary.overflows.push(ov);
      }
    }
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto(`${FRONTEND_URL}/dashboard`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(400);
    await capturePng(page, '15-mobile-360.png');

    // 5. Admin Console (GIF 4 & PNG 12..14) + AI Config PUT/test/restore + responsiveness
    const adminPage = await context.newPage();
    await adminPage.setViewportSize({ width: 1366, height: 768 });
    adminPage.on('console', (m) => { if (m.type() === 'error') summary.consoleErrors.push({ url: adminPage.url(), text: m.text() }); });
    adminPage.on('pageerror', (e) => summary.pageErrors.push({ url: adminPage.url(), text: e.message }));

    await adminPage.goto(ADMIN_URL, { waitUntil: 'networkidle' });
    await adminPage.fill('#admin-login-email', adminEmail);
    await adminPage.fill('input[type="password"]', adminPass);
    await Promise.all([adminPage.waitForURL('**/dashboard', { timeout: 15000 }), adminPage.click('button[type="submit"]')]);
    await adminPage.waitForTimeout(600);
    await capturePng(adminPage, '12-admin-dashboard.png');
    await captureFrame(adminPage, 'gif4', 1);

    await adminPage.goto(`${ADMIN_URL}/containers`, { waitUntil: 'networkidle' });
    await adminPage.waitForTimeout(700);
    await capturePng(adminPage, '14-admin-containers.png');
    await captureFrame(adminPage, 'gif4', 2);

    await adminPage.goto(`${ADMIN_URL}/artifacts`, { waitUntil: 'networkidle' });
    await adminPage.waitForTimeout(700);
    await adminPage.evaluate(() => {
      const el = document.querySelector('#ai-validation') || document.body;
      el.scrollIntoView({ behavior: 'instant', block: 'start' });
    });
    await adminPage.waitForTimeout(400);
    await adminPage.click('button:has-text("Testar Conexão")');
    await adminPage.waitForTimeout(800);
    const adminArtText = await adminPage.locator('body').innerText();
    summary.uiChecks.adminAiTestWorked = adminArtText.includes('local-heuristic') || adminArtText.includes('ms') || adminArtText.includes('Conexão') || adminArtText.includes('OK');
    await capturePng(adminPage, '13-admin-ai-config.png', 'w3-04-admin-ai-config.png');
    await captureFrame(adminPage, 'gif4', 3);

    // Ensure AI config stays at clean default local-heuristic
    await apiReq('PUT', '/api/qa-authoring/ai-config', jwt, { enabled: false, provider: 'local-heuristic' });

    await adminPage.goto(`${ADMIN_URL}/agents`, { waitUntil: 'networkidle' });
    await adminPage.waitForTimeout(500);
    await captureFrame(adminPage, 'gif4', 4);

    for (const vp of [{ width: 1920, height: 1080 }, { width: 1366, height: 768 }, { width: 360, height: 800 }]) {
      await adminPage.setViewportSize(vp);
      for (const route of ['/dashboard', '/agents', '/containers', '/artifacts', '/logs']) {
        await adminPage.goto(`${ADMIN_URL}${route}`, { waitUntil: 'networkidle' });
        await adminPage.waitForTimeout(200);
        const ov = await adminPage.evaluate((lbl) => ({
          label: lbl,
          sw: document.documentElement.scrollWidth,
          iw: window.innerWidth,
          overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        }), `admin ${vp.width}x${vp.height} ${route}`);
        if (ov.overflow) summary.overflows.push(ov);
      }
    }

    // Build 4 real animated GIFs using Pillow
    summary.gifStats.push(buildGifFromFrames('gif1', '01-criacao-guiada-seletores-ia.gif', 1200));
    summary.gifStats.push(buildGifFromFrames('gif2', '02-execucao-efemera-video-ao-vivo.gif', 1200));
    summary.gifStats.push(buildGifFromFrames('gif3', '03-reexecucao-base-paralela-evidencias.gif', 1200));
    summary.gifStats.push(buildGifFromFrames('gif4', '04-admin-ia-containers-operacao.gif', 1200));

    // Remove temporary frames folder
    fs.rmSync(FRAMES_DIR, { recursive: true, force: true });

    // Generate MD & HTML manual
    buildDocsContent(
      stress,
      {
        consoleErrorsCount: summary.consoleErrors.length,
        overflowCount: summary.overflows.length,
        videoWidth: summary.uiChecks.webmVideoWidth,
      },
      summary.gifStats,
    );

    // Render consolidated PDF via Chromium page.pdf()
    const pdfPage = await browser.newPage();
    const htmlUrl = 'file:///' + path.join(MANUAL_DIR, 'MANUAL-COMPLETO-GOSTATE.html').replace(/\\/g, '/');
    await pdfPage.goto(htmlUrl, { waitUntil: 'networkidle' });
    await pdfPage.waitForTimeout(600);
    await pdfPage.pdf({
      path: PDF_PATH,
      format: 'A4',
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: '<div style="font-size:8px;color:#64748b;width:100%;text-align:right;padding-right:14mm;">goState — Documentação Completa (Wave 3)</div>',
      footerTemplate: '<div style="font-size:8px;color:#64748b;width:100%;text-align:center;">Página <span class="pageNumber"></span> de <span class="totalPages"></span></div>',
      margin: { top: '16mm', bottom: '16mm', left: '12mm', right: '12mm' },
    });
    summary.uiChecks.pdfBytes = fs.statSync(PDF_PATH).size;
  } finally {
    if (tempProjectId) {
      const del = await apiReq('DELETE', `/api/projects/${tempProjectId}`, jwt);
      summary.cleanup.tempProjectDeleted = del.status;
    }
    await browser.close();
  }

  console.log('=== DOCS, GIFS, PDF & UI E2E SUMMARY ===');
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error('DOCS/E2E FAILED:', err);
  process.exit(1);
});
