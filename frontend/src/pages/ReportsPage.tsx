import { useState, useRef, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { executionsApi, projectsApi } from '../lib/api';
import { formatDate, formatDuration, statusBadgeClass, statusLabel } from '../lib/utils';
import {
  Activity,
  AlertCircle,
  BarChart3,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Loader2,
  XCircle,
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
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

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
  const projects: any[] = projectsData?.data?.projects || [];

  const { data: execData, isLoading } = useQuery({
    queryKey: ['executions-report', filterProject],
    queryFn: () => executionsApi.list({ limit: 500, ...(filterProject ? { project_id: filterProject } : {}) }),
  });
  const allExecs: any[] = execData?.data?.executions || [];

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
  const avgDuration = withDur.length > 0 ? Math.round(withDur.reduce((s, e) => s + e.duration_ms, 0) / withDur.length) : 0;

  // Real API Latency Metrics aggregated across executions
  const apiLatencyStats = useMemo(() => {
    const endpointMap = new Map<string, { method: string; endpoint: string; count: number; errors: number; latencies: number[] }>();
    const allLatencies: number[] = [];

    for (const ex of execs) {
      let metrics: any[] = [];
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
    { name: 'Passou', value: passed, color: '#10b981' },
    { name: 'Falhou', value: failed, color: '#ef4444' },
    { name: 'Erro', value: errored, color: '#f59e0b' },
    { name: 'Cancelado', value: cancelled, color: '#64748b' },
  ].filter((d) => d.value > 0);

  const byTc: Record<string, { title: string; total: number; passed: number; failed: number; lastStatus: string; lastAt: string }> = {};
  execs.forEach((e) => {
    if (!e.tc_title) return;
    const key = e.test_case_id || e.tc_title;
    if (!byTc[key]) byTc[key] = { title: e.tc_title, total: 0, passed: 0, failed: 0, lastStatus: '', lastAt: '' };
    byTc[key].total++;
    if (e.status === 'passed') byTc[key].passed++;
    else if (e.status === 'failed') byTc[key].failed++;
    if (!byTc[key].lastAt || e.created_at > byTc[key].lastAt) {
      byTc[key].lastAt = e.created_at;
      byTc[key].lastStatus = e.status;
    }
  });
  const tcRows = Object.values(byTc).sort((a, b) => b.total - a.total);

  function exportExcel() {
    setShowExportMenu(false);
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

  function exportPDF() {
    setShowExportMenu(false);
    const doc = new jsPDF({ orientation: 'landscape' });
    doc.setFontSize(16);
    doc.setTextColor(40, 40, 40);
    doc.text('goState — Relatório de Execuções', 14, 15);
    doc.setFontSize(9);
    doc.setTextColor(120);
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
      headStyles: { fillColor: [30, 30, 50], textColor: 200 },
      alternateRowStyles: { fillColor: [248, 248, 255] },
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
    <div className="page-shell-wide space-y-6">
      <div className="page-header">
        <div>
          <h1 className="text-[var(--text)]">Relatórios & Latência</h1>
          <p className="text-sm mt-0.5 text-[var(--text-muted)]">Análise consolidada de execuções, qualidade e métricas API (ms)</p>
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

          <div className="flex items-center rounded-lg overflow-hidden border border-[var(--border)]">
            {PERIOD_OPTS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setPeriod(opt.key)}
                className="px-2.5 py-1.5 text-xs font-medium transition-all cursor-pointer"
                style={
                  period === opt.key
                    ? { background: 'var(--action)', color: '#fff' }
                    : { color: 'var(--text-muted)', background: 'transparent' }
                }
              >
                {opt.label}
              </button>
            ))}
          </div>

          {period === 'custom' && (
            <div className="flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-[var(--text-muted)]" />
              <input type="date" className="input text-xs py-1 w-auto" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} />
              <span className="text-xs text-[var(--text-muted)]">→</span>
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
              <div className="card absolute right-0 top-full mt-1 shadow-xl z-50 overflow-hidden min-w-[155px]">
                <button
                  type="button"
                  className="w-full text-left px-4 py-2.5 text-xs hover:bg-[var(--surface-2)] transition-colors flex items-center gap-2 text-[var(--text)]"
                  onClick={exportExcel}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[var(--success)]" /> Excel (.xlsx)
                </button>
                <button
                  type="button"
                  className="w-full text-left px-4 py-2.5 text-xs hover:bg-[var(--surface-2)] transition-colors flex items-center gap-2 border-t border-[var(--border)] text-[var(--text)]"
                  onClick={exportPDF}
                >
                  <FileText className="w-3.5 h-3.5 text-[var(--error)]" /> PDF (.pdf)
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="w-6 h-6 animate-spin text-[var(--primary)]" />
        </div>
      ) : total === 0 ? (
        <div className="card p-12 text-center">
          <BarChart3 className="w-10 h-10 text-[var(--text-muted)] mx-auto mb-3" />
          <p className="text-[var(--text)] font-medium">
            Nenhuma execução {period === 'custom' ? 'no intervalo selecionado' : `nos últimos ${periodLabel}`}
          </p>
          <p className="text-sm text-[var(--text-muted)] mt-1">Ajuste o período ou execute testes para ver os dados aqui</p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="card px-4 py-3">
              <p className="text-xs mb-1 text-[var(--text-muted)]">Total</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-[var(--text)]">{total}</p>
            </div>
            <div className="card px-4 py-3">
              <p className="text-xs mb-1 text-[var(--text-muted)]">Pass Rate</p>
              <p className={`text-2xl font-bold font-mono tabular-nums ${passRate >= 80 ? 'text-[var(--success)]' : passRate >= 50 ? 'text-[var(--warning)]' : 'text-[var(--error)]'}`}>
                {passRate}%
              </p>
            </div>
            <div className="card px-4 py-3">
              <p className="text-xs mb-1 text-[var(--text-muted)]">Passaram</p>
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-[var(--success)]" />
                <p className="text-2xl font-bold font-mono tabular-nums text-[var(--success)]">{passed}</p>
              </div>
            </div>
            <div className="card px-4 py-3">
              <p className="text-xs mb-1 text-[var(--text-muted)]">Falharam</p>
              <div className="flex items-center gap-1.5">
                <XCircle className="w-4 h-4 text-[var(--error)]" />
                <p className="text-2xl font-bold font-mono tabular-nums text-[var(--error)]">{failed}</p>
              </div>
            </div>
            <div className="card px-4 py-3">
              <p className="text-xs mb-1 text-[var(--text-muted)]">Duração Média</p>
              <div className="flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-[var(--text-muted)]" />
                <p className="text-lg font-bold font-mono tabular-nums text-[var(--text)]">{formatDuration(avgDuration)}</p>
              </div>
            </div>
            <div className="card px-4 py-3">
              <p className="text-xs mb-1 text-[var(--text-muted)]">Latência API (Média / P95)</p>
              <div className="flex items-center gap-1.5">
                <Activity className="w-4 h-4 text-[var(--primary)]" />
                <p className="text-sm font-bold font-mono tabular-nums text-[var(--primary)]">
                  {apiLatencyStats.avgMs != null ? `${apiLatencyStats.avgMs} / ${apiLatencyStats.p95Ms} ms` : '—'}
                </p>
              </div>
            </div>
          </div>

          {/* Pass Rate Over Time */}
          {passRateChart.length > 1 && (
            <div className="card p-4">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-[var(--text)]">Pass Rate ao longo do tempo</h2>
                <span className="text-xs font-bold font-mono text-[var(--primary)]">Média: {passRate}%</span>
              </div>
              <ResponsiveContainer width="100%" height={160}>
                <LineChart data={passRateChart} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
                  <XAxis dataKey="day" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis domain={[0, 100]} tickFormatter={(v: number) => `${v}%`} tick={{ fill: 'var(--text-muted)', fontSize: 10 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12 }} />
                  <ReferenceLine y={80} stroke="#10b981" strokeDasharray="3 3" strokeOpacity={0.4} />
                  <Line type="monotone" dataKey="rate" stroke="#3859dc" strokeWidth={2} dot={{ fill: '#3859dc', r: 3 }} connectNulls />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}

          {/* Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {dayChart.length > 0 && (
              <div className="card p-4 lg:col-span-2">
                <h2 className="text-sm font-semibold mb-4 text-[var(--text)]">Execuções por dia</h2>
                <ResponsiveContainer width="100%" height={180}>
                  <BarChart data={dayChart} barSize={14} barGap={2}>
                    <XAxis dataKey="day" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis hide allowDecimals={false} />
                    <Tooltip contentStyle={{ background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12 }} />
                    <Bar dataKey="Passou" stackId="a" fill="#10b981" />
                    <Bar dataKey="Falhou" stackId="a" fill="#ef4444" />
                    <Bar dataKey="Erro" stackId="a" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
            {pieData.length > 0 && (
              <div className="card p-4">
                <h2 className="text-sm font-semibold mb-4 text-[var(--text)]">Distribuição de resultados</h2>
                <ResponsiveContainer width="100%" height={180}>
                  <PieChart>
                    <Pie data={pieData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={65} innerRadius={35}>
                      {pieData.map((entry, i) => (
                        <Cell key={i} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={{ background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12 }} />
                    <Legend wrapperStyle={{ fontSize: 11, color: 'var(--text-muted)' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* API Latency Table */}
          {apiLatencyStats.endpoints.length > 0 && (
            <div className="card overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[var(--text)]">Latência de Endpoints API ({apiLatencyStats.endpoints.length})</h2>
                <span className="text-xs font-mono text-[var(--text-muted)]">{apiLatencyStats.totalCalls} medições</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border)] text-left bg-[var(--surface-2)]/50">
                      <th className="px-4 py-2.5 font-semibold text-[var(--text-muted)]">Método</th>
                      <th className="px-4 py-2.5 font-semibold text-[var(--text-muted)]">Endpoint</th>
                      <th className="px-4 py-2.5 font-semibold text-[var(--text-muted)]">Chamadas</th>
                      <th className="px-4 py-2.5 font-semibold text-[var(--text-muted)]">Erros</th>
                      <th className="px-4 py-2.5 font-semibold text-[var(--text-muted)] text-right">Média (ms)</th>
                      <th className="px-4 py-2.5 font-semibold text-[var(--text-muted)] text-right">Máx (ms)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {apiLatencyStats.endpoints.slice(0, 20).map((ep, idx) => (
                      <tr key={idx} className="hover:bg-[var(--surface-2)]/50">
                        <td className="px-4 py-2.5 font-mono font-semibold text-[var(--primary)]">{ep.method}</td>
                        <td className="px-4 py-2.5 font-mono text-xs text-[var(--text)] break-all max-w-md">{ep.endpoint}</td>
                        <td className="px-4 py-2.5 font-mono tabular-nums text-[var(--text-muted)]">{ep.count}</td>
                        <td className="px-4 py-2.5 font-mono tabular-nums text-[var(--error)]">{ep.errors}</td>
                        <td className="px-4 py-2.5 font-mono tabular-nums text-right text-[var(--text)]">{ep.avgMs ?? '—'} ms</td>
                        <td className="px-4 py-2.5 font-mono tabular-nums text-right text-[var(--text-muted)]">{ep.maxMs ?? '—'} ms</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Per test case table */}
          {tcRows.length > 0 && (
            <div className="card overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--border)]">
                <h2 className="text-sm font-semibold text-[var(--text)]">Desempenho por Caso de Teste</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[600px] text-sm">
                  <thead>
                    <tr className="border-b text-left border-[var(--border)]">
                      <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">Caso de Teste</th>
                      <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">Pass Rate</th>
                      <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">Execuções</th>
                      <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">Último resultado</th>
                      <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">Última execução</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {tcRows.map((tc, i) => {
                      const rate = Math.round((tc.passed / tc.total) * 100);
                      return (
                        <tr key={i} className="hover:bg-[var(--surface-2)]/60">
                          <td className="px-4 py-3 font-medium max-w-[240px] truncate text-[var(--text)]">{tc.title}</td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <div className="w-16 h-1.5 rounded-full overflow-hidden bg-[var(--border)]">
                                <div className={`h-full rounded-full ${rate >= 80 ? 'bg-emerald-500' : rate >= 50 ? 'bg-amber-500' : 'bg-rose-500'}`} style={{ width: `${rate}%` }} />
                              </div>
                              <span className="text-xs font-bold font-mono tabular-nums">{rate}%</span>
                            </div>
                          </td>
                          <td className="px-4 py-3 font-mono text-xs tabular-nums">
                            <span className="text-[var(--success)]">{tc.passed}✓</span>{' '}
                            <span className="text-[var(--error)]">{tc.failed}✗</span>{' '}
                            <span className="text-[var(--text-muted)]">/{tc.total}</span>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`${statusBadgeClass(tc.lastStatus)} text-xs`}>{statusLabel(tc.lastStatus)}</span>
                          </td>
                          <td className="px-4 py-3 text-xs text-[var(--text-muted)]">{formatDate(tc.lastAt)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Recent executions */}
          <div className="card overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--text)]">Execuções Recentes</h2>
              <button type="button" className="text-xs text-[var(--primary)] hover:underline" onClick={() => navigate('/executions')}>
                Ver todas →
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-b text-left border-[var(--border)]">
                    <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">Status</th>
                    <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">Caso / Script</th>
                    <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">Agente</th>
                    <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">Duração</th>
                    <th className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">Data</th>
                    <th className="px-4 py-2.5 w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {execs.slice(0, 10).map((exec) => (
                    <tr
                      key={exec.id}
                      className="cursor-pointer hover:bg-[var(--surface-2)]/60"
                      onClick={() => navigate(`/executions/${exec.id}`)}
                    >
                      <td className="px-4 py-2.5">
                        <span className={`${statusBadgeClass(exec.status)} text-xs`}>{statusLabel(exec.status)}</span>
                      </td>
                      <td className="px-4 py-2.5 max-w-[220px] truncate text-sm text-[var(--text)]">
                        {exec.tc_title || exec.script_filename || exec.id.slice(0, 8)}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-[var(--text-muted)]">{exec.agent_name || '—'}</td>
                      <td className="px-4 py-2.5 font-mono text-xs tabular-nums text-[var(--text)]">{formatDuration(exec.duration_ms)}</td>
                      <td className="px-4 py-2.5 text-xs text-[var(--text-muted)]">{formatDate(exec.created_at)}</td>
                      <td className="px-4 py-2.5">
                        <ExternalLink className="w-3.5 h-3.5 text-[var(--text-muted)]" />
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
