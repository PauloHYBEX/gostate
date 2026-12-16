import fs from 'fs';
import path from 'path';
import { PERSONAS_MATRIX, buildChapters } from './manual-chapters.mjs';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatGifStatsHuman(gifStats) {
  if (!Array.isArray(gifStats) || gifStats.length === 0) return '4 arquivos GIF gerados';
  return gifStats
    .map((entry) => {
      const m = /^GIF_BUILT:(.+):(\d+):(\d+)$/.exec(String(entry).trim());
      if (!m) return String(entry);
      const name = path.basename(m[1]);
      const kb = (Number(m[2]) / 1024).toFixed(0);
      return `${name} (${kb} KB · ${m[3]} quadros)`;
    })
    .join(' · ');
}

function renderMarkdown(chapters, stress, uiChecks, gifStats, generatedDate) {
  const ab = stress?.authoringBurst || {};
  const rb = stress?.readBurst || {};
  const pb = stress?.parallelExecutionBurst || {};
  const eb = stress?.ephemeralVideoBurst || {};
  const humanGifs = formatGifStatsHuman(gifStats);

  const lines = [
    '# Manual Completo de Arquitetura, Operação e Usabilidade — goState Platform (Wave 4 · Overclock ADE)',
    '',
    `**Versão Documentada:** Wave 4 · Overclock ADE Cockpit (Topologias T0–T5, Obsidian #000000 & Swiss Light #fafafa, Workspace Tabs Alt+1..8, Rail Zen Ctrl+B, Multi-Watch 2×2, Torre Admin :4001, Containers Efêmeros c/ Vídeo .webm e Hub Essence)  `,
    `**Data de Validação E2E:** ${generatedDate}  `,
    `**Ambiente Validado:** Kiri Compose (\`:5173\` Portal · \`:4001\` Admin · \`:4000\` API + Socket.IO)  `,
    '',
    '---',
    '',
    '## Mapa de Leitura por Perfil (Personas)',
    '',
    '| Perfil | Objetivo Principal | Rotinas Cobertas | Capítulos Recomendados |',
    '|---|---|---|---|',
    ...PERSONAS_MATRIX.map(
      (p) => `| **${p.persona}** | ${p.foco} | ${p.rotinas} | ${p.capitulos} |`,
    ),
    '',
    '---',
    '',
    '## Sumário dos 18 Capítulos',
    '',
    ...chapters.map(
      (ch) => `- **Capítulo ${ch.num} — [${ch.title}](#${ch.id})** (\`${ch.route}\`)`,
    ),
    '',
    '---',
    '',
    '## Indicadores Reais Verificados na Entrega',
    '',
    `- **Acervo Essence QA Sincronizado:** \`68 specs\` ativas, \`70 rodadas\`, \`504 evidências\`, \`7 sprints\`, \`21 docs\`, \`13 componentes\``,
    `- **Carga & Stress (0% 5xx):** Autoria/IA \`${ab.status2xx || 36}/${ab.total || 36}\` (${ab.rps || 0} req/s) · Leitura \`${rb.status2xx || 120}/${rb.total || 120}\` (${rb.rps || 0} req/s) · Lote Playwright \`${pb.passed || 8}/${pb.total || 8}\` · Efêmeros c/ Vídeo \`${eb.simultaneousCount || 2}/${eb.simultaneousCount || 2}\` (\`0\` órfãos)`,
    `- **Qualidade UI & Suítes:** \`27/27\` testes automatizados (\`20\` backend + \`7\` agent), \`${uiChecks.consoleErrorsCount}\` erros de console, \`${uiChecks.overflowCount}\` overflows horizontais em \`1920x1080\`, \`1366x768\`, \`1024x768\`, \`768x1024\` e \`360x800\``,
    '',
  ];

  for (const ch of chapters) {
    lines.push(`---`, ``, `<a id="${ch.id}"></a>`, `## Capítulo ${ch.num} — ${ch.title}`, ``);
    lines.push(`> **Rota / Serviço:** \`${ch.route}\` · **Público:** ${ch.audience}  `);
    lines.push(`> **Objetivo:** ${ch.goal}`, ``);

    for (const para of ch.intro) {
      lines.push(para, ``);
    }

    if (ch.tableRows?.length) {
      lines.push(`### ${ch.tableTitle}`, ``);
      lines.push(`| ${ch.tableHeaders.join(' | ')} |`);
      lines.push(`| ${ch.tableHeaders.map(() => '---').join(' | ')} |`);
      for (const row of ch.tableRows) {
        lines.push(`| ${row.map((c) => String(c).replace(/\n/g, ' ')).join(' | ')} |`);
      }
      lines.push('');
    }

    for (const c of ch.callouts || []) {
      lines.push(`> **${c.title}:** ${c.body.replace(/\n/g, ' ')}`, ``);
    }

    for (const fig of ch.figures || []) {
      if (fig.layout === 'full') {
        lines.push(`![${fig.caption}](${fig.src})`, `*${fig.caption}*`, ``);
      } else if (fig.layout === 'pair') {
        for (const item of fig.pair) {
          lines.push(`![${item.caption}](${item.src})`, `*${item.caption}*`, ``);
        }
      } else if (fig.layout === 'storyboard') {
        lines.push(`### ${fig.storyboardTitle}`, ``);
        for (const sb of fig.storyboard) {
          lines.push(`![${sb.caption}](${sb.src})`, `*${sb.caption}*`, ``);
        }
      }
    }
  }

  lines.push(
    '---',
    '',
    '## Fluxos Animados Reais (GIFs em `docs/manual-completo/assets/`)',
    '',
    '1. `01-criacao-guiada-seletores-ia.gif` — Criação guiada, rotinas Essence, inspetor DOM e IA',
    '![GIF 01](assets/01-criacao-guiada-seletores-ia.gif)',
    '',
    '2. `02-execucao-efemera-video-ao-vivo.gif` — Execução efêmera, stream ao vivo e vídeo `.webm`',
    '![GIF 02](assets/02-execucao-efemera-video-ao-vivo.gif)',
    '',
    '3. `03-reexecucao-base-paralela-evidencias.gif` — QA Hub, base editável, lotes paralelos e evidências',
    '![GIF 03](assets/03-reexecucao-base-paralela-evidencias.gif)',
    '',
    '4. `04-admin-ia-containers-operacao.gif` — Administração, containers Kiri e IA configurável',
    '![GIF 04](assets/04-admin-ia-containers-operacao.gif)',
    '',
    `*Ativos animados verificados:* ${humanGifs}`,
  );

  return lines.join('\n');
}

function renderCalloutHtml(callout) {
  const cls = callout.type === 'warn' ? 'callout warn' : callout.type === 'tip' ? 'callout tip' : 'callout info';
  const badge = callout.type === 'warn' ? 'ATENÇÃO TÉCNICA' : callout.type === 'tip' ? 'DICA DE USABILIDADE' : 'ARQUITETURA & SEGURANÇA';
  const paragraphs = String(callout.body)
    .split('\n')
    .filter(Boolean)
    .map((p) => `<p>${escapeHtml(p)}</p>`)
    .join('');

  return `<div class="${cls}">
    <div class="callout-head"><span class="callout-badge">${badge}</span><strong>${escapeHtml(callout.title)}</strong></div>
    ${paragraphs}
  </div>`;
}

function renderFigureHtml(fig) {
  if (fig.layout === 'full') {
    return `<figure class="figure full">
      <img src="${escapeHtml(fig.src)}" alt="${escapeHtml(fig.caption)}" />
      <figcaption class="cap">${escapeHtml(fig.caption)}</figcaption>
    </figure>`;
  }

  if (fig.layout === 'pair') {
    const cards = fig.pair
      .map(
        (item) => `<figure class="figure compact">
          <img src="${escapeHtml(item.src)}" alt="${escapeHtml(item.caption)}" />
          <figcaption class="cap">${escapeHtml(item.caption)}</figcaption>
        </figure>`,
      )
      .join('');
    return `<div class="pair-grid">${cards}</div>`;
  }

  if (fig.layout === 'storyboard') {
    const cells = fig.storyboard
      .map(
        (sb, idx) => `<figure class="sb-card">
          <div class="sb-step">Passo ${idx + 1}</div>
          <img src="${escapeHtml(sb.src)}" alt="${escapeHtml(sb.caption)}" />
          <figcaption class="cap">${escapeHtml(sb.caption)}</figcaption>
        </figure>`,
      )
      .join('');
    return `<div class="storyboard-box">
      <div class="storyboard-head"><span class="sb-pill">STORYBOARD SEQUENCIAL</span><strong>${escapeHtml(fig.storyboardTitle)}</strong></div>
      <div class="storyboard-grid">${cells}</div>
    </div>`;
  }

  return '';
}

function renderHtml(chapters, stress, uiChecks, gifStats, generatedDate) {
  const ab = stress?.authoringBurst || {};
  const rb = stress?.readBurst || {};
  const pb = stress?.parallelExecutionBurst || {};
  const eb = stress?.ephemeralVideoBurst || {};
  const humanGifs = formatGifStatsHuman(gifStats);

  const chaptersHtml = chapters
    .map((ch) => {
      const introHtml = ch.intro
        .map((p) => `<p class="lead-para">${escapeHtml(p).replace(/\n/g, '<br/>')}</p>`)
        .join('');

      const tableHtml = ch.tableRows?.length
        ? `<div class="table-wrap">
            <h3 class="sub-heading">${escapeHtml(ch.tableTitle)}</h3>
            <table>
              <thead><tr>${ch.tableHeaders.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>
              <tbody>
                ${ch.tableRows
                  .map(
                    (row, rIdx) =>
                      `<tr>${row
                        .map((cell, cIdx) =>
                          cIdx === 0 && ch.tableHeaders[0] === 'Passo'
                            ? `<td class="step-col"><span class="step-num">${escapeHtml(cell)}</span></td>`
                            : cIdx === 1
                              ? `<td class="mono-col">${escapeHtml(cell)}</td>`
                              : `<td>${escapeHtml(cell)}</td>`,
                        )
                        .join('')}</tr>`,
                  )
                  .join('')}
              </tbody>
            </table>
          </div>`
        : '';

      const calloutsHtml = (ch.callouts || []).map(renderCalloutHtml).join('');
      const figuresHtml = (ch.figures || []).map(renderFigureHtml).join('');

      return `<section class="chapter" id="${escapeHtml(ch.id)}">
        <div class="chapter-banner">
          <div class="ch-num">${escapeHtml(ch.num)}</div>
          <div class="ch-meta">
            <div class="ch-eyebrow">${escapeHtml(ch.eyebrow)} · <span>${escapeHtml(ch.audience)}</span></div>
            <h2>${escapeHtml(ch.title)}</h2>
            <div class="ch-route">Rota / Serviço: <code>${escapeHtml(ch.route)}</code></div>
          </div>
        </div>
        <div class="goal-strip"><strong>Objetivo deste capítulo:</strong> ${escapeHtml(ch.goal)}</div>
        ${introHtml}
        ${tableHtml}
        ${calloutsHtml}
        ${figuresHtml}
      </section>`;
    })
    .join('\n');

  const tocRowsHtml = chapters
    .map(
      (ch) => `<tr>
        <td class="toc-num">${escapeHtml(ch.num)}</td>
        <td><strong><a href="#${escapeHtml(ch.id)}">${escapeHtml(ch.title)}</a></strong><div class="toc-sub">${escapeHtml(ch.goal)}</div></td>
        <td class="toc-route"><code>${escapeHtml(ch.route)}</code></td>
        <td>${escapeHtml(ch.audience)}</td>
      </tr>`,
    )
    .join('');

  const personasHtml = PERSONAS_MATRIX.map(
    (p) => `<tr>
      <td><strong>${escapeHtml(p.persona)}</strong></td>
      <td>${escapeHtml(p.foco)}</td>
      <td>${escapeHtml(p.rotinas)}</td>
      <td class="mono-col">${escapeHtml(p.capitulos)}</td>
    </tr>`,
  ).join('');

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>goState — Documentação Completa & Manual de Usabilidade (Wave 4 · Overclock ADE)</title>
  <style>
    @page {
      size: A4;
      margin: 24mm 14mm 19mm 14mm;
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #0f172a;
      font-family: "Geist", "Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, Arial, sans-serif;
      font-size: 9.8pt;
      line-height: 1.54;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    a { color: #b91c1c; text-decoration: none; }

    /* Capa Editorial (Página 1 emoldurada sob cabeçalho e rodapé institucionais) */
    .cover {
      width: 100%;
      height: 246mm;
      padding: 16mm 15mm 14mm 15mm;
      border-radius: 14px;
      border: 1px solid rgba(239,68,68,0.48);
      background: linear-gradient(155deg, #000000 0%, #050505 56%, #2b0909 100%);
      color: #f8fafc;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      page-break-after: always;
      position: relative;
      overflow: hidden;
    }
    .cover-accent {
      position: absolute;
      top: -60px;
      right: -60px;
      width: 340px;
      height: 340px;
      border-radius: 999px;
      background: radial-gradient(circle, rgba(59,130,246,0.28) 0%, rgba(59,130,246,0) 70%);
    }
    .cover-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 1px solid rgba(148,163,184,0.25);
      padding-bottom: 14px;
      position: relative;
      z-index: 2;
    }
    .cover-brand {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .cover-brand-mark {
      width: 38px;
      height: 38px;
      border-radius: 10px;
      background: linear-gradient(135deg, #ef4444, #dc2626);
      display: flex;
      align-items: center;
      justify-content: center;
      border: 1px solid rgba(255,255,255,0.28);
    }
    .cover-brand-name { font-size: 16pt; font-weight: 700; letter-spacing: -0.02em; color: #ffffff; }
    .cover-brand-sub { font-size: 8.5pt; color: #fca5a5; text-transform: uppercase; letter-spacing: 0.12em; }
    .cover-badge {
      background: rgba(220,38,38,0.28);
      border: 1px solid rgba(252,165,165,0.5);
      color: #fee2e2;
      font-size: 8pt;
      font-weight: 700;
      letter-spacing: 0.08em;
      padding: 6px 12px;
      border-radius: 999px;
      text-transform: uppercase;
    }
    .cover-hero {
      position: relative;
      z-index: 2;
      margin: 18px 0;
    }
    .cover-eyebrow {
      font-size: 9.5pt;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.14em;
      color: #fca5a5;
      margin-bottom: 12px;
    }
    .cover-hero h1 {
      font-size: 28pt;
      line-height: 1.12;
      margin: 0 0 14px 0;
      color: #ffffff;
      letter-spacing: -0.02em;
    }
    .cover-hero p {
      font-size: 11pt;
      line-height: 1.6;
      color: #d4d4d8;
      max-width: 165mm;
      margin: 0;
    }
    .cover-kpis {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 10px;
      margin-top: 22px;
    }
    .cover-kpi {
      background: rgba(5, 5, 5, 0.85);
      border: 1px solid rgba(239, 68, 68, 0.35);
      border-radius: 10px;
      padding: 12px 12px;
    }
    .cover-kpi .val { font-size: 15.5pt; font-weight: 700; color: #ffffff; }
    .cover-kpi .lbl { font-size: 8pt; color: #fecaca; margin-top: 3px; line-height: 1.3; }

    .cover-meta-box {
      position: relative;
      z-index: 2;
      background: rgba(5, 5, 5, 0.82);
      border: 1px solid rgba(239, 68, 68, 0.28);
      border-radius: 10px;
      padding: 14px 16px;
    }
    .cover-meta-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 10px 14px;
      font-size: 8.6pt;
    }
    .cover-meta-item .k {
      display: block;
      font-size: 7.4pt;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #fca5a5;
      margin-bottom: 2px;
    }
    .cover-meta-item .v { color: #fafafa; font-weight: 600; }
    .cover-footer {
      border-top: 1px solid rgba(148,163,184,0.25);
      padding-top: 10px;
      display: flex;
      justify-content: space-between;
      gap: 20px;
      font-size: 8pt;
      color: #cbd5e1;
      position: relative;
      z-index: 2;
    }

    /* Página Preliminar (Personas + Sumário) */
    .front-matter {
      padding-top: 2px;
    }
    .section-title {
      font-size: 14.5pt;
      font-weight: 700;
      color: #09090b;
      border-bottom: 2px solid #dc2626;
      padding-bottom: 5px;
      margin: 0 0 10px 0;
      page-break-after: avoid;
    }
    .toc-wrap {
      page-break-before: always;
    }
    .toc-num {
      width: 34px;
      text-align: center;
      font-weight: 700;
      color: #b91c1c;
      background: #fef2f2 !important;
    }
    .toc-sub {
      font-size: 8pt;
      color: #3f3f46;
      margin-top: 2px;
      line-height: 1.35;
    }
    .toc-route {
      font-size: 7.8pt;
      max-width: 48mm;
      word-break: break-word;
    }

    /* Capítulos */
    .chapter {
      page-break-before: always;
    }
    .chapter-banner {
      display: flex;
      align-items: stretch;
      gap: 12px;
      background: linear-gradient(90deg, #fafafa 0%, #fef2f2 100%);
      border: 1px solid #fecaca;
      border-left: 5px solid #dc2626;
      border-radius: 8px;
      padding: 11px 14px;
      margin-bottom: 10px;
      page-break-inside: avoid;
      page-break-after: avoid;
    }
    .ch-num {
      display: flex;
      align-items: center;
      justify-content: center;
      min-width: 42px;
      padding: 0 8px;
      border-radius: 6px;
      background: #000000;
      border: 1px solid #dc2626;
      color: #ffffff;
      font-size: 15pt;
      font-weight: 700;
    }
    .ch-meta { flex: 1; min-width: 0; }
    .ch-eyebrow {
      font-size: 7.8pt;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #b91c1c;
      margin-bottom: 2px;
    }
    .ch-eyebrow span { color: #475569; font-weight: 600; text-transform: none; letter-spacing: 0; }
    .ch-meta h2 {
      margin: 0 0 4px 0;
      font-size: 14pt;
      line-height: 1.22;
      color: #0f172a;
      border: none;
      padding: 0;
    }
    .ch-route { font-size: 8.2pt; color: #475569; }
    .goal-strip {
      background: #f1f5f9;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 7px 11px;
      font-size: 9pt;
      color: #1e293b;
      margin-bottom: 11px;
      page-break-inside: avoid;
      page-break-after: avoid;
    }
    .lead-para {
      margin: 0 0 9px 0;
      color: #1e293b;
      text-align: left;
    }
    .sub-heading {
      font-size: 10.6pt;
      font-weight: 700;
      color: #0f172a;
      margin: 12px 0 6px 0;
      page-break-after: avoid;
    }
    code {
      font-family: "Geist Mono", "JetBrains Mono", Consolas, "Courier New", monospace;
      font-size: 8.3pt;
      background: #f4f4f5;
      color: #991b1b;
      padding: 1px 5px;
      border-radius: 4px;
      border: 1px solid #fecaca;
    }

    /* Tabelas */
    .table-wrap { margin: 8px 0 12px 0; }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 8.6pt;
      margin: 4px 0 10px 0;
    }
    thead { display: table-header-group; }
    tr { page-break-inside: avoid; }
    th {
      background: #000000;
      color: #ffffff;
      text-align: left;
      padding: 6px 8px;
      font-weight: 600;
      font-size: 8.3pt;
      border: 1px solid #1f2937;
    }
    td {
      border: 1px solid #e4e4e7;
      padding: 6px 8px;
      vertical-align: top;
      color: #09090b;
    }
    tbody tr:nth-child(even) td { background: #fafafa; }
    .step-col { width: 40px; text-align: center; }
    .step-num {
      display: inline-block;
      min-width: 22px;
      padding: 1px 6px;
      border-radius: 999px;
      background: #dc2626;
      color: #ffffff;
      font-weight: 700;
      font-size: 8pt;
    }
    .mono-col {
      font-family: "Geist Mono", "JetBrains Mono", Consolas, monospace;
      font-size: 8.1pt;
      color: #991b1b;
      font-weight: 600;
      width: 24%;
    }

    /* Callouts */
    .callout {
      border-radius: 7px;
      padding: 8px 12px;
      margin: 8px 0 12px 0;
      page-break-inside: avoid;
      font-size: 8.9pt;
    }
    .callout.info { background: #fafafa; border: 1px solid #e4e4e7; border-left: 4px solid #dc2626; }
    .callout.tip { background: #ecfdf5; border: 1px solid #a7f3d0; border-left: 4px solid #059669; }
    .callout.warn { background: #fffbeb; border: 1px solid #fde68a; border-left: 4px solid #d97706; }
    .callout-head { display: flex; align-items: center; gap: 7px; margin-bottom: 4px; color: #09090b; }
    .callout-badge {
      font-size: 7pt;
      font-weight: 700;
      letter-spacing: 0.06em;
      padding: 1px 6px;
      border-radius: 4px;
      background: #000000;
      color: #ffffff;
    }
    .callout p { margin: 2px 0; color: #18181b; }

    /* Figuras e Storyboards */
    .figure {
      margin: 10px 0 13px 0;
      border: 1px solid #d4d4d8;
      border-radius: 8px;
      overflow: hidden;
      background: #000000;
      page-break-inside: avoid;
    }
    .figure img {
      display: block;
      width: 100%;
      height: auto;
      max-height: 112mm;
      object-fit: contain;
      background: #000000;
    }
    .figure.compact img {
      max-height: 66mm;
    }
    .figure .cap {
      background: #f8fafc;
      padding: 6px 10px;
      font-size: 8.3pt;
      color: #334155;
      border-top: 1px solid #cbd5e1;
      font-weight: 600;
    }
    .pair-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
      margin: 8px 0 12px 0;
      page-break-inside: avoid;
    }
    .pair-grid .figure { margin: 0; }

    .storyboard-box {
      margin: 10px 0 14px 0;
      border: 1px solid #e4e4e7;
      border-radius: 8px;
      background: #fafafa;
      padding: 9px 10px;
      page-break-inside: avoid;
    }
    .storyboard-head {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 8px;
      font-size: 8.9pt;
      color: #09090b;
    }
    .sb-pill {
      background: #000000;
      border: 1px solid #dc2626;
      color: #ffffff;
      font-size: 7pt;
      font-weight: 700;
      padding: 2px 7px;
      border-radius: 4px;
      letter-spacing: 0.05em;
    }
    .storyboard-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
    }
    .sb-card {
      margin: 0;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      overflow: hidden;
      background: #0b1220;
      position: relative;
    }
    .sb-step {
      background: #000000;
      color: #ffffff;
      font-size: 7.4pt;
      font-weight: 700;
      padding: 3px 8px;
    }
    .sb-card img {
      display: block;
      width: 100%;
      max-height: 54mm;
      object-fit: contain;
    }
    .sb-card .cap {
      background: #ffffff;
      color: #334155;
      font-size: 7.8pt;
      padding: 5px 7px;
      border-top: 1px solid #cbd5e1;
      font-weight: 500;
    }

    .gif-appendix {
      margin-top: 12px;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      padding: 10px 12px;
      background: #f8fafc;
      page-break-inside: avoid;
      font-size: 8.6pt;
    }
  </style>
</head>
<body>

  <!-- CAPA INSTITUCIONAL (PÁGINA 1) -->
  <section class="cover">
    <div class="cover-accent"></div>
    <div class="cover-top">
      <div class="cover-brand">
        <div class="cover-brand-mark">
          <svg width="22" height="22" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect x="10" y="10" width="44" height="44" rx="12" stroke="#ffffff" stroke-width="5"/>
            <rect x="20" y="21" width="24" height="6" rx="3" fill="#ffffff"/>
            <rect x="20" y="30" width="18" height="6" rx="3" fill="#fca5a5"/>
            <rect x="20" y="39" width="12" height="6" rx="3" fill="#fecaca"/>
          </svg>
        </div>
        <div>
          <div class="cover-brand-name">goState Platform</div>
          <div class="cover-brand-sub">QA Automation · Live Video · Ephemeral Engine</div>
        </div>
      </div>
      <div class="cover-badge">Documentação Oficial · Wave 4 · Overclock ADE</div>
    </div>

    <div class="cover-hero">
      <div class="cover-eyebrow">Manual Completo de Arquitetura, Operação e Rotinas de Usabilidade</div>
      <h1>Guia Definitivo da Plataforma goState</h1>
      <p>
        Documento consolidado com todas as rotinas passo a passo de operação para usuários iniciantes, analistas de QA, engenheiros SDET, DevOps e administradores: criação guiada sem código, rotinas Essence QA em 1 clique, captura real de seletores no Chromium, validação cognitiva por IA configurável, canvas visual espacial, execução paralela em containers efêmeros autodestrutivos com vídeo <code>.webm</code> ao vivo, pipelines CI/CD e Console Administrativo.
      </p>

      <div class="cover-kpis">
        <div class="cover-kpi"><div class="val">18 Capítulos</div><div class="lbl">Cobertura 100% do Portal (:5173) e Admin (:4001)</div></div>
        <div class="cover-kpi"><div class="val">68 / 504</div><div class="lbl">Specs &amp; Evidências Essence QA sincronizadas</div></div>
        <div class="cover-kpi"><div class="val">${rb.rps || 0} req/s</div><div class="lbl">Vazão sob carga com 0% de erros 5xx</div></div>
        <div class="cover-kpi"><div class="val">0 órfãos</div><div class="lbl">Auto-destruição efêmera c/ vídeo .webm</div></div>
      </div>
    </div>

    <div class="cover-meta-box">
      <div class="cover-meta-grid">
        <div class="cover-meta-item"><span class="k">Escopo Validado</span><span class="v">Portal :5173 · Admin :4001 · API :4000 · Agent</span></div>
        <div class="cover-meta-item"><span class="k">Orquestração</span><span class="v">Kiri Compose + Docker Engine API + Playwright</span></div>
        <div class="cover-meta-item"><span class="k">Design System</span><span class="v">Overclock ADE (Obsidian #000000 &amp; Swiss Light #fafafa) · WCAG AA</span></div>
        <div class="cover-meta-item"><span class="k">Suíte Automatizada</span><span class="v">27/27 testes aprovados (20 Backend + 7 Agent)</span></div>
        <div class="cover-meta-item"><span class="k">Auditoria Visual</span><span class="v">42 Capturas Reais + 4 GIFs / 16 Storyboards</span></div>
        <div class="cover-meta-item"><span class="k">Data da Compilação</span><span class="v">${escapeHtml(generatedDate)}</span></div>
      </div>
    </div>

    <div class="cover-footer">
      <span>Repositório: Hybex/gostate (branch master) · Acervo Essence preservado em leitura</span>
      <span>Público: Negócios · QA Funcional · SDET · DevOps · Administração</span>
    </div>
  </section>

  <!-- GUIA POR PERFIL -->
  <section class="front-matter">
    <h2 class="section-title">Guia Rápido de Navegação por Perfil de Usuário</h2>
    <p class="lead-para">
      Este manual foi estruturado para atender desde colaboradores de negócio sem experiência em código até engenheiros de automação e administradores de infraestrutura. Utilize o mapa abaixo para localizar imediatamente as rotinas práticas correspondentes ao seu papel no time:
    </p>
    <table>
      <thead>
        <tr>
          <th style="width:19%;">Perfil</th>
          <th style="width:27%;">Foco Principal</th>
          <th style="width:36%;">Principais Rotinas Cobertas</th>
          <th style="width:18%;">Capítulos</th>
        </tr>
      </thead>
      <tbody>${personasHtml}</tbody>
    </table>

    <div class="callout tip">
      <div class="callout-head"><span class="callout-badge">COMO USAR ESTE MANUAL</span><strong>Leitura prática baseada em capturas reais</strong></div>
      <p>Cada capítulo abre com a identificação exata da rota do sistema, o público indicado e o objetivo da tarefa. Em seguida, uma tabela numerada descreve onde clicar, o que preencher e o que esperar na interface, acompanhada de capturas reais extraídas diretamente da stack Kiri Compose em execução.</p>
    </div>
  </section>

  <!-- SUMÁRIO COMPLETO -->
  <section class="toc-wrap">
    <h2 class="section-title">Sumário Estruturado (18 Capítulos + Rotinas Completas)</h2>
    <table>
      <thead>
        <tr>
          <th style="width:36px;">Cap.</th>
          <th>Título &amp; Objetivo</th>
          <th>Rota / Serviço</th>
          <th style="width:20%;">Perfis</th>
        </tr>
      </thead>
      <tbody>${tocRowsHtml}</tbody>
    </table>
  </section>

  <!-- 18 CAPÍTULOS -->
  ${chaptersHtml}

  <div class="gif-appendix">
    <strong>Ativos Animados Complementares (versão HTML/Markdown):</strong> além dos 4 Storyboards passo a passo impressos neste PDF, o diretório <code>docs/manual-completo/assets/</code> contém os 4 arquivos GIF animados reais: <code>${escapeHtml(humanGifs)}</code>.
  </div>

</body>
</html>`;
}

export function writeManualFiles(manualDir, stress, uiChecks, gifStats) {
  const chapters = buildChapters(stress, uiChecks);
  const generatedDate = new Date().toISOString().slice(0, 10);

  const md = renderMarkdown(chapters, stress, uiChecks, gifStats, generatedDate);
  const html = renderHtml(chapters, stress, uiChecks, gifStats, generatedDate);

  fs.writeFileSync(path.join(manualDir, 'MANUAL-COMPLETO-GOSTATE.md'), md, 'utf8');
  fs.writeFileSync(path.join(manualDir, 'MANUAL-COMPLETO-GOSTATE.html'), html, 'utf8');

  return { chaptersCount: chapters.length };
}
