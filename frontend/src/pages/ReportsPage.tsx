import { useState, useRef, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { executionsApi, projectsApi, type Execution } from '../lib/api';

type ProjectItem = Awaited<ReturnType<typeof projectsApi.list>>['data']['projects'][number];
type ReportExecution = Execution & { api_metrics?: unknown };
interface ApiMetricItem {
  endpoint?: string;
  url?: string;
  method?: string;
  status?: number;
  contractOk?: boolean;
  durationMs?: number;
}
import { formatDate, formatDuration, statusBadgeClass, statusLabel } from '../lib/utils';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Calendar,
  ChevronDown,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
  PieChart,
  Pie,
  Legend,
  LineChart,
  Line,
  ReferenceLine,
} from 'recharts';

type PeriodKey = '1' | '7' | '30' | '90' | 'custom';
const PERIOD_OPTS: { key: PeriodKey; label: string }[] = [
  { key: '1', label: 'Hoje' },
  { key: '7', label: '7d' },
  { key: '30', label: '30d' },
  { key: '90', label: '90d' },
  { key: 'custom', label: 'Intervalo' },
];

export default function ReportsPage() {
  const navigate = useNavigate();
  const [filterProject, setFilterProject] = useState('');
  const [period, setPeriod] = useState<PeriodKey>('30');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [showExportMenu, setShowExportMenu] = useState(false);
  const exportRef = useRef<HTMLDivElement>(null);

  const { data: projectsData } = useQuery({ queryKey: ['projects'], queryFn: () => projectsApi.list() });
  const projects: ProjectItem[] = projectsData?.data?.projects || [];

  const { data: execData, isLoading, isError, refetch } = useQuery({
    queryKey: ['executions-report', filterProject],
    queryFn: () => executionsApi.list({ limit: 500, ...(filterProject ? { project_id: filterProject } : {}) }),
  });
  const allExecs: ReportExecution[] = execData?.data?.executions || [];

  const now = Date.now();
  const execs = allExecs.filter((e) => {
    if (!e.created_at) return false;
    const t = new Date(e.created_at.replace(' ', 'T') + (e.created_at.includes('T') ? '' : 'Z')).getTime();
    if (isNaN(t)) return false;
    if (period === 'custom') {
      const from = customFrom ? new Date(customFrom).getTime() : 0;
      const to = customTo ? new Date(customTo + 'T23:59:59').getTime() : Infinity;
      return t >= from && t <= to;
    }
    const days = parseInt(period);
    return now - t < days * 86400000;
  });

  const total = execs.length;
  const passed = execs.filter((e) => e.status === 'passed').length;
  const failed = execs.filter((e) => e.status === 'failed').length;
  const errored = execs.filter((e) => e.status === 'error').length;
  const cancelled = execs.filter((e) => e.status === 'cancelled').length;
  const passRate = total > 0 ? Math.round((passed / total) * 100) : 0;
  const withDur = execs.filter((e) => e.duration_ms);
  const avgDuration = withDur.length > 0 ? Math.round(withDur.reduce((s, e) => s + (e.duration_ms ?? 0), 0) / withDur.length) : 0;

  const apiLatencyStats = useMemo(() => {
    const endpointMap = new Map<string, { method: string; endpoint: string; count: number; errors: number; latencies: number[] }>();
    const allLatencies: number[] = [];

    for (const ex of execs) {
      let metrics: ApiMetricItem[] = [];
      try {
        if (Array.isArray(ex.api_metrics)) metrics = ex.api_metrics;
        else if (typeof ex.api_metrics === 'string' && ex.api_metrics.trim()) metrics = JSON.parse(ex.api_metrics);
      } catch {
        metrics = [];
      }
      for (const m of metrics) {
        const ep = m.endpoint || m.url || '';
        if (!ep) continue;
        const method = m.method || 'GET';
        const key = `${method} ${ep}`;
        if (!endpointMap.has(key)) {
          endpointMap.set(key, { method, endpoint: ep, count: 0, errors: 0, latencies: [] });
        }
        const entry = endpointMap.get(key)!;
        entry.count++;
        if ((m.status ?? 200) >= 400 || m.contractOk === false) entry.errors++;
        if (typeof m.durationMs === 'number') {
          entry.latencies.push(m.durationMs);
          allLatencies.push(m.durationMs);
        }
      }
    }

    allLatencies.sort((a, b) => a - b);
    const avgMs = allLatencies.length ? Math.round(allLatencies.reduce((a, b) => a + b, 0) / allLatencies.length) : null;
    const p95Ms = allLatencies.length ? allLatencies[Math.min(allLatencies.length - 1, Math.floor(allLatencies.length * 0.95))] : null;

    const endpoints = Array.from(endpointMap.values())
      .map((item) => {
        const avg = item.latencies.length ? Math.round(item.latencies.reduce((a, b) => a + b, 0) / item.latencies.length) : null;
        const max = item.latencies.length ? Math.max(...item.latencies) : null;
        return { ...item, avgMs: avg, maxMs: max };
      })
      .sort((a, b) => (b.avgMs ?? 0) - (a.avgMs ?? 0));

    return { totalCalls: allLatencies.length, avgMs, p95Ms, endpoints };
  }, [execs]);

  const byDay: Record<string, { passed: number; failed: number; error: number }> = {};
  execs.forEach((e) => {
    const day = (e.created_at || '').slice(0, 10);
    if (!day) return;
    if (!byDay[day]) byDay[day] = { passed: 0, failed: 0, error: 0 };
    if (e.status === 'passed') byDay[day].passed++;
    else if (e.status === 'failed') byDay[day].failed++;
    else if (e.status === 'error') byDay[day].error++;
  });
  const dayChart = Object.entries(byDay)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, d]) => ({ day: day.slice(5), Passou: d.passed, Falhou: d.failed, Erro: d.error }));

  const passRateChart = Object.entries(byDay)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, d]) => {
      const t = d.passed + d.failed + d.error;
      return { day: day.slice(5), rate: t > 0 ? Math.round((d.passed / t) * 100) : null };
    });

  const pieData = [
    { name: 'Passou', value: passed, color: '#22c55e' },
    { name: 'Falhou', value: failed, color: '#ef4444' },
    { name: 'Erro', value: errored, color: '#fbbf24' },
    { name: 'Cancelado', value: cancelled, color: '#7b8494' },
  ].filter((d) => d.value > 0);

  const byTc: Record<string, { title: string; total: number; passed: number; failed: number; lastStatus: string; lastAt: string }> = {};
  execs.forEach((e) => {
    if (!e.tc_title) return;
    const key = e.test_case_id || e.tc_title;
    if (!byTc[key]) byTc[key] = { title: e.tc_title, total: 0, passed: 0, failed: 0, lastStatus: '', lastAt: '' };
    byTc[key].total++;
    if (e.status === 'passed') byTc[key].passed++;
    else if (e.status === 'failed') byTc[key].failed++;
    if (e.created_at && (!byTc[key].lastAt || e.created_at > byTc[key].lastAt)) {
      byTc[key].lastAt = e.created_at;
      byTc[key].lastStatus = e.status;
    }
  });
  const tcRows = Object.values(byTc).sort((a, b) => b.total - a.total);

  async function exportExcel() {
    setShowExportMenu(false);
    const XLSX = await import('xlsx');
    const rows = execs.map((e) => ({
      Status: statusLabel(e.status),
      'Caso / Script': e.tc_title || e.script_filename || e.id.slice(0, 8),
      Projeto: e.project_name || '—',
      Agente: e.agent_name || '—',
      'Duração (ms)': e.duration_ms || 0,
      Data: formatDate(e.created_at),
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Execuções');
    const tcSheet = XLSX.utils.json_to_sheet(
      tcRows.map((tc) => ({
        'Caso de Teste': tc.title,
        Total: tc.total,
        Passaram: tc.passed,
        Falharam: tc.failed,
        'Pass Rate %': Math.round((tc.passed / tc.total) * 100),
        'Último Status': statusLabel(tc.lastStatus),
        'Última Execução': formatDate(tc.lastAt),
      }))
    );
    XLSX.utils.book_append_sheet(wb, tcSheet, 'Por Caso de Teste');
    XLSX.writeFile(wb, `gostate-report-${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  async function exportPDF() {
    setShowExportMenu(false);
    const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
      import('jspdf'),
      import('jspdf-autotable'),
    ]);
    const doc = new jsPDF({ orientation: 'landscape' });
    doc.setFontSize(16);
    doc.setTextColor(20, 20, 20);
    doc.text('goState — Relatório de Execuções', 14, 15);
    doc.setFontSize(9);
    doc.setTextColor(110);
    doc.text(`Gerado em ${new Date().toLocaleString('pt-BR')} · Total: ${total} · Pass Rate: ${passRate}%`, 14, 22);

    autoTable(doc, {
      startY: 28,
      head: [['Status', 'Caso / Script', 'Projeto', 'Agente', 'Duração', 'Data']],
      body: execs.slice(0, 200).map((e) => [
        statusLabel(e.status),
        e.tc_title || e.script_filename || e.id.slice(0, 8),
        e.project_name || '—',
        e.agent_name || '—',
        formatDuration(e.duration_ms),
        formatDate(e.created_at),
      ]),
      styles: { fontSize: 7, cellPadding: 2 },
      headStyles: { fillColor: [24, 24, 27], textColor: 250 },
      alternateRowStyles: { fillColor: [244, 244, 245] },
    });

    doc.save(`gostate-report-${new Date().toISOString().slice(0, 10)}.pdf`);
  }

  const periodLabel =
    period === 'custom'
      ? customFrom || customTo
        ? `${customFrom || '...'} → ${customTo || '...'}`
        : 'Intervalo'
      : PERIOD_OPTS.find((o) => o.key === period)?.label || '';

  return (
    <div className="page-shell-wide page-transition">
      <header className="page-header">
        <div>
          <span className="oc-eyebrow mb-1.5">Telemetria & Exportação</span>
          <h1>Relatórios & Latência</h1>
          <p className="prose-copy text-sm mt-1" style={{ color: 'var(--muted-2)' }}>
            Análise consolidada de execuções, qualidade e métricas API (ms).
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {projects.length > 0 && (
            <select
              className="input text-xs py-1.5 w-auto"
              value={filterProject}
              onChange={(e) => setFilterProject(e.target.value)}
            >
              <option value="">Todos os projetos</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}

          <div className="flex items-center rounded-[6px] overflow-hidden border border-[var(--hair)] bg-[var(--deep)]">
            {PERIOD_OPTS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setPeriod(opt.key)}
                className="px-2.5 py-1.5 font-mono text-xs font-medium transition-colors cursor-pointer"
                style={
                  period === opt.key
                    ? { background: 'var(--brand-2)', color: '#ffffff' }
                    : { color: 'var(--muted-2)', background: 'transparent' }
                }
              >
                {opt.label}
              </button>
            ))}
          </div>

          {period === 'custom' && (
            <div className="flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5" style={{ color: 'var(--muted)' }} />
              <input type="date" className="input text-xs py-1 w-auto" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} />
              <span className="text-xs" style={{ color: 'var(--muted)' }}>→</span>
              <input type="date" className="input text-xs py-1 w-auto" value={customTo} onChange={(e) => setCustomTo(e.target.value)} />
            </div>
          )}

          <div className="relative" ref={exportRef}>
            <button
              type="button"
              className="btn-secondary min-h-8 py-1.5 text-xs"
              onClick={() => setShowExportMenu((v) => !v)}
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar</span>
              <ChevronDown className="w-3 h-3" />
            </button>
            {showExportMenu && (
              <div className="oc-pane absolute right-0 top-full mt-1 z-50 overflow-hidden min-w-[160px]">
                <button
                  type="button"
                  className="w-full text-left px-3.5 py-2.5 font-mono text-xs hover:bg-[var(--deep)] transition-colors flex items-center gap-2 cursor-pointer"
                  onClick={exportExcel}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" style={{ color: 'var(--emerald)' }} /> Excel (.xlsx)
                </button>
                <button
                  type="button"
                  className="w-full text-left px-3.5 py-2.5 font-mono text-xs hover:bg-[var(--deep)] transition-colors flex items-center gap-2 border-t border-[var(--hair)] cursor-pointer"
                  onClick={exportPDF}
                >
                  <FileText className="w-3.5 h-3.5" style={{ color: 'var(--brand)' }} /> PDF (.pdf)
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {isError ? (
        <div
          role="alert"
          className="oc-pane oc-alert-error"
          style={{ borderColor: 'var(--brand)', color: 'var(--brand)' }}
        >
          <span className="inline-flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            Não foi possível carregar os relatórios de execução.
          </span>
          <button type="button" className="btn-secondary min-h-8 py-1 px-2.5 text-xs" onClick={() => void refetch()}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> Tentar novamente
          </button>
        </div>
      ) : isLoading ? (
        <div className="oc-pane p-12 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin" style={{ color: 'var(--brand)' }} />
        </div>
      ) : total === 0 ? (
        <div className="oc-pane p-12 text-center space-y-2">
          <BarChart3 className="w-9 h-9 mx-auto" style={{ color: 'var(--muted)' }} />
          <p className="font-mono text-sm font-semibold">
            Nenhuma execução {period === 'custom' ? 'no intervalo selecionado' : `nos últimos ${periodLabel}`}
          </p>
          <p className="prose-copy text-xs" style={{ color: 'var(--muted-2)' }}>
            Ajuste o período ou execute testes para visualizar os indicadores aqui.
          </p>
        </div>
      ) : (
        <>
          {/* 1px Telemetry Ribbon */}
          <section className="oc-ribbon" aria-label="Resumo do período">
            <div>
              <p className="oc-eyebrow">Total</p>
              <p className="font-mono text-2xl font-bold tabular-nums mt-1.5">{total}</p>
            </div>
            <div>
              <p className="oc-eyebrow">Pass Rate</p>
              <p
                className="font-mono text-2xl font-bold tabular-nums mt-1.5"
                style={{
                  color: passRate >= 80 ? 'var(--emerald)' : passRate >= 50 ? 'var(--amber)' : 'var(--brand)',
                }}
              >
                {passRate}%
              </p>
            </div>
            <div>
              <p className="oc-eyebrow">Passaram</p>
              <p className="font-mono text-2xl font-bold tabular-nums mt-1.5" style={{ color: 'var(--emerald)' }}>
                {passed}
              </p>
            </div>
            <div>
              <p className="oc-eyebrow">Falharam</p>
              <p className="font-mono text-2xl font-bold tabular-nums mt-1.5" style={{ color: 'var(--brand)' }}>
                {failed}
              </p>
            </div>
            <div>
              <p className="oc-eyebrow">Duração Média</p>
              <p className="font-mono text-xl font-bold tabular-nums mt-2">{formatDuration(avgDuration)}</p>
            </div>
            <div>
              <p className="oc-eyebrow">API Avg / P95</p>
              <p className="font-mono text-base font-bold tabular-nums mt-2 flex items-center gap-1.5" style={{ color: 'var(--cyan)' }}>
                <Activity className="w-3.5 h-3.5 shrink-0" />
                {apiLatencyStats.avgMs != null ? `${apiLatencyStats.avgMs} / ${apiLatencyStats.p95Ms} ms` : '—'}
              </p>
            </div>
          </section>

          {passRateChart.length > 1 && (
            <div className="oc-pane overflow-hidden">
              <div className="oc-pane-head">
                <span>PASS RATE AO LONGO DO TEMPO</span>
                <span className="oc-role-badge" data-tone="cyan">MÉDIA {passRate}%</span>
              </div>
              <div className="p-4">
                <ResponsiveContainer width="100%" height={170}>
                  <LineChart data={passRateChart} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
                    <XAxis dataKey="day" tick={{ fill: 'var(--muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis domain={[0, 100]} tickFormatter={(v: number) => `${v}%`} tick={{ fill: 'var(--muted)', fontSize: 10 }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ background: 'var(--pane-solid)', border: '1px solid var(--hair)', borderRadius: 6, fontSize: 12, fontFamily: 'var(--font-mono)' }} />
                    <ReferenceLine y={80} stroke="#22c55e" strokeDasharray="3 3" strokeOpacity={0.45} />
                    <Line type="monotone" dataKey="rate" stroke="#22d3ee" strokeWidth={2} dot={{ fill: '#22d3ee', r: 3 }} connectNulls />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {dayChart.length > 0 && (
              <div className="oc-pane overflow-hidden lg:col-span-2">
                <div className="oc-pane-head">
                  <span>EXECUÇÕES POR DIA</span>
                </div>
                <div className="p-4">
                  <ResponsiveContainer width="100%" height={180}>
                    <BarChart data={dayChart} barSize={14} barGap={2}>
                      <XAxis dataKey="day" tick={{ fill: 'var(--muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                      <YAxis hide allowDecimals={false} />
                      <Tooltip contentStyle={{ background: 'var(--pane-solid)', border: '1px solid var(--hair)', borderRadius: 6, fontSize: 12, fontFamily: 'var(--font-mono)' }} />
                      <Bar dataKey="Passou" stackId="a" fill="#22c55e" />
                      <Bar dataKey="Falhou" stackId="a" fill="#ef4444" />
                      <Bar dataKey="Erro" stackId="a" fill="#fbbf24" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
            {pieData.length > 0 && (
              <div className="oc-pane overflow-hidden">
                <div className="oc-pane-head">
                  <span>DISTRIBUIÇÃO</span>
                </div>
                <div className="p-4">
                  <ResponsiveContainer width="100%" height={180}>
                    <PieChart>
                      <Pie data={pieData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={64} innerRadius={34}>
                        {pieData.map((entry, i) => (
                          <Cell key={i} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={{ background: 'var(--pane-solid)', border: '1px solid var(--hair)', borderRadius: 6, fontSize: 12, fontFamily: 'var(--font-mono)' }} />
                      <Legend wrapperStyle={{ fontSize: 11, color: 'var(--muted)' }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </div>

          {apiLatencyStats.endpoints.length > 0 && (
            <div className="oc-ledger cv-auto">
              <div className="oc-pane-head">
                <span>LATÊNCIA DE ENDPOINTS API ({apiLatencyStats.endpoints.length})</span>
                <span className="font-mono text-[11px] tabular-nums" style={{ color: 'var(--muted)' }}>
                  {apiLatencyStats.totalCalls} medições
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-[var(--hair)] text-left bg-[var(--deep)] font-mono text-[11px] uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                      <th className="px-4 py-2.5">Método</th>
                      <th className="px-4 py-2.5">Endpoint</th>
                      <th className="px-4 py-2.5">Chamadas</th>
                      <th className="px-4 py-2.5">Erros</th>
                      <th className="px-4 py-2.5 text-right">Média (ms)</th>
                      <th className="px-4 py-2.5 text-right">Máx (ms)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--hair)]">
                    {apiLatencyStats.endpoints.slice(0, 20).map((ep, idx) => (
                      <tr key={idx} className="hover:bg-[var(--deep)]">
                        <td className="px-4 py-2.5 font-mono font-semibold" style={{ color: 'var(--cyan)' }}>{ep.method}</td>
                        <td className="px-4 py-2.5 font-mono text-xs break-all max-w-md">{ep.endpoint}</td>
                        <td className="px-4 py-2.5 font-mono tabular-nums" style={{ color: 'var(--muted-2)' }}>{ep.count}</td>
                        <td className="px-4 py-2.5 font-mono tabular-nums" style={{ color: 'var(--brand)' }}>{ep.errors}</td>
                        <td className="px-4 py-2.5 font-mono tabular-nums text-right">{ep.avgMs ?? '—'} ms</td>
                        <td className="px-4 py-2.5 font-mono tabular-nums text-right" style={{ color: 'var(--muted)' }}>{ep.maxMs ?? '—'} ms</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tcRows.length > 0 && (
            <div className="oc-ledger cv-auto">
              <div className="oc-pane-head">
                <span>DESEMPENHO POR CASO DE TESTE</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[600px] text-sm">
                  <thead>
                    <tr className="border-b border-[var(--hair)] text-left bg-[var(--deep)] font-mono text-[11px] uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                      <th className="px-4 py-2.5">Caso de Teste</th>
                      <th className="px-4 py-2.5">Pass Rate</th>
                      <th className="px-4 py-2.5">Execuções</th>
                      <th className="px-4 py-2.5">Último resultado</th>
                      <th className="px-4 py-2.5">Última execução</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--hair)]">
                    {tcRows.map((tc, i) => {
                      const rate = Math.round((tc.passed / tc.total) * 100);
                      return (
                        <tr key={i} className="hover:bg-[var(--deep)]">
                          <td className="px-4 py-2.5 font-mono text-xs sm:text-sm font-medium max-w-[240px] truncate">{tc.title}</td>
                          <td className="px-4 py-2.5">
                            <div className="flex items-center gap-2">
                              <div className="w-16 h-1.5 rounded-[2px] overflow-hidden bg-[var(--hair)]">
                                <div
                                  className="h-full"
                                  style={{
                                    width: `${rate}%`,
                                    background: rate >= 80 ? 'var(--emerald)' : rate >= 50 ? 'var(--amber)' : 'var(--brand)',
                                  }}
                                />
                              </div>
                              <span className="text-xs font-bold font-mono tabular-nums">{rate}%</span>
                            </div>
                          </td>
                          <td className="px-4 py-2.5 font-mono text-xs tabular-nums">
                            <span style={{ color: 'var(--emerald)' }}>{tc.passed}P</span>{' '}
                            <span style={{ color: 'var(--brand)' }}>{tc.failed}F</span>{' '}
                            <span style={{ color: 'var(--muted)' }}>/{tc.total}</span>
                          </td>
                          <td className="px-4 py-2.5">
                            <span className={statusBadgeClass(tc.lastStatus)}>{statusLabel(tc.lastStatus)}</span>
                          </td>
                          <td className="px-4 py-2.5 font-mono text-xs tabular-nums" style={{ color: 'var(--muted)' }}>{formatDate(tc.lastAt)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="oc-ledger cv-auto">
            <div className="oc-pane-head">
              <span>EXECUÇÕES RECENTES</span>
              <button type="button" className="text-[11px] hover:underline cursor-pointer" style={{ color: 'var(--brand)' }} onClick={() => navigate('/executions')}>
                VER TODAS →
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-b border-[var(--hair)] text-left bg-[var(--deep)] font-mono text-[11px] uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Caso / Script</th>
                    <th className="px-4 py-2.5">Agente</th>
                    <th className="px-4 py-2.5">Duração</th>
                    <th className="px-4 py-2.5">Data</th>
                    <th className="px-4 py-2.5 w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--hair)]">
                  {execs.slice(0, 10).map((exec) => (
                    <tr
                      key={exec.id}
                      className="cursor-pointer hover:bg-[var(--deep)]"
                      onClick={() => navigate(`/executions/${exec.id}`)}
                    >
                      <td className="px-4 py-2.5">
                        <span className={statusBadgeClass(exec.status)}>{statusLabel(exec.status)}</span>
                      </td>
                      <td className="px-4 py-2.5 max-w-[220px] truncate font-mono text-xs sm:text-sm">
                        {exec.tc_title || exec.script_filename || exec.id.slice(0, 8)}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs" style={{ color: 'var(--muted)' }}>{exec.agent_name || '—'}</td>
                      <td className="px-4 py-2.5 font-mono text-xs tabular-nums">{formatDuration(exec.duration_ms)}</td>
                      <td className="px-4 py-2.5 font-mono text-xs tabular-nums" style={{ color: 'var(--muted)' }}>{formatDate(exec.created_at)}</td>
                      <td className="px-4 py-2.5">
                        <ExternalLink className="w-3.5 h-3.5" style={{ color: 'var(--muted)' }} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
