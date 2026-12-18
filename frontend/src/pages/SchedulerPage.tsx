import { useState } from 'react';
import { extractApiError } from '@shared/formatters';
import type { Execution, EnvironmentDto } from '../lib/api';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { schedulesApi, projectsApi, agentsApi, environmentsApi, testPlansApi, executionsApi } from '../lib/api';
import { formatDate, formatDuration, statusBadgeClass, statusLabel } from '../lib/utils';
import {
  Plus,
  Clock,
  Trash2,
  Loader2,
  ToggleLeft,
  ToggleRight,
  CalendarClock,
  PlayCircle,
  Pencil,
  Check,
  X,
  History,
  ExternalLink,
  Play,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import CronBuilder from '../components/CronBuilder';
import TechnicalDialog from '@shared/components/TechnicalDialog';
import { useToast } from '../components/Toast';
import { useNavigate } from 'react-router-dom';

const CRON_PRESETS = [
  { label: 'A cada 5 min', value: '*/5 * * * *' },
  { label: 'A cada 10 min', value: '*/10 * * * *' },
  { label: 'A cada 15 min', value: '*/15 * * * *' },
  { label: 'A cada 30 min', value: '*/30 * * * *' },
  { label: 'A cada hora', value: '0 * * * *' },
  { label: 'A cada 6 horas', value: '0 */6 * * *' },
  { label: 'Diariamente às 8h', value: '0 8 * * *' },
  { label: 'Diariamente à meia-noite', value: '0 0 * * *' },
  { label: 'Toda segunda às 9h', value: '0 9 * * 1' },
  { label: 'Toda semana (dom)', value: '0 0 * * 0' },
];

function cronLabel(expr: string): string {
  const found = CRON_PRESETS.find((p) => p.value === expr);
  return found ? found.label : expr;
}

function nextRunFromCron(cronExpr: string, lastRun?: string): string {
  try {
    const parts = cronExpr.trim().split(/\s+/);
    if (parts.length < 5) return '—';
    const [minute, hour] = parts;

    let intervalMs = 60 * 60 * 1000;
    if (minute.startsWith('*/')) intervalMs = parseInt(minute.slice(2)) * 60 * 1000;
    else if (hour.startsWith('*/')) intervalMs = parseInt(hour.slice(2)) * 60 * 60 * 1000;
    else if (minute === '0' && hour === '0') intervalMs = 24 * 60 * 60 * 1000;
    else if (minute === '0') intervalMs = 60 * 60 * 1000;

    const base = lastRun ? new Date(lastRun).getTime() : Date.now();
    const next = new Date(base + intervalMs);
    const diff = next.getTime() - Date.now();
    if (diff < 0) return 'Em breve';
    const mins = Math.round(diff / 60000);
    if (mins < 60) return `em ${mins}min`;
    const hrs = Math.round(diff / 3600000);
    if (hrs < 24) return `em ${hrs}h`;
    return `em ${Math.round(diff / 86400000)}d`;
  } catch {
    return '—';
  }
}

interface ScheduleItem {
  id: string;
  label: string;
  project_id?: string | null;
  project_name?: string | null;
  test_plan_id?: string | null;
  plan_name?: string | null;
  test_case_id?: string | null;
  tc_title?: string | null;
  environment_id?: string | null;
  agent_id?: string | null;
  cron: string;
  browsers?: string | null;
  enabled: boolean | number;
  last_run?: string | null;
}

interface NamedEntity {
  id: string;
  name: string;
  status?: string;
}

function ScheduleHistoryDrawer({ schedule, onClose }: { schedule: ScheduleItem; onClose: () => void }) {
  const navigate = useNavigate();
  const { data, isLoading } = useQuery({
    queryKey: ['schedule-history', schedule.id],
    queryFn: () => {
      const params: Parameters<typeof executionsApi.list>[0] = { limit: 30 };
      if (schedule.test_plan_id) params.test_plan_id = schedule.test_plan_id;
      else if (schedule.project_id) params.project_id = schedule.project_id;
      return executionsApi.list(params);
    },
  });
  const execs: Execution[] = (data?.data?.executions as Execution[] | undefined) || [];

  return (
    <TechnicalDialog
      open
      onClose={onClose}
      eyebrow="Histórico (Últimas 30)"
      title={schedule.label}
      size="md"
    >
      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-5 h-5 animate-spin" style={{ color: 'var(--brand)' }} />
        </div>
      ) : execs.length === 0 ? (
        <div className="py-12 text-center space-y-2">
          <History className="w-8 h-8 mx-auto" style={{ color: 'var(--muted)' }} />
          <p className="font-mono text-xs font-semibold">Nenhuma execução encontrada</p>
          <p className="prose-copy text-xs" style={{ color: 'var(--muted-2)' }}>
            As execuções agendadas aparecerão aqui.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[var(--hair)]">
          {execs.map((exec) => (
            <div
              key={exec.id}
              className="flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-[var(--deep)] transition-colors"
              onClick={() => {
                onClose();
                navigate(`/executions/${exec.id}`);
              }}
            >
              <span className={`${statusBadgeClass(exec.status)} shrink-0`}>{statusLabel(exec.status)}</span>
              <div className="flex-1 min-w-0">
                <p className="font-mono text-xs truncate">
                  {exec.tc_title || exec.script_filename || `#${exec.id.slice(0, 8)}`}
                </p>
                <p className="font-mono text-[11px] tabular-nums" style={{ color: 'var(--muted)' }}>
                  {formatDate(exec.created_at)}
                  {exec.duration_ms ? ` · ${formatDuration(exec.duration_ms)}` : ''}
                </p>
              </div>
              <ExternalLink className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--muted)' }} />
            </div>
          ))}
        </div>
      )}
    </TechnicalDialog>
  );
}

export default function SchedulerPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const canWrite = user?.role !== 'viewer';
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editCron, setEditCron] = useState('');
  const [historySchedule, setHistorySchedule] = useState<ScheduleItem | null>(null);
  const [confirmRemoveSchedule, setConfirmRemoveSchedule] = useState<ScheduleItem | null>(null);
  const [form, setForm] = useState({
    label: '',
    mode: 'tc' as 'tc' | 'plan',
    project_id: '',
    test_plan_id: '',
    environment_id: '',
    cron: '0 8 * * *',
    agent_id: '',
    browsers: 'chromium',
    enabled: true,
  });

  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['schedules'], queryFn: () => schedulesApi.list() });
  const { data: projectsData } = useQuery({ queryKey: ['projects'], queryFn: () => projectsApi.list() });
  const { data: agentsData } = useQuery({ queryKey: ['agents'], queryFn: () => agentsApi.list() });
  const { data: envsData } = useQuery({
    queryKey: ['environments', form.project_id],
    queryFn: () => environmentsApi.list(form.project_id),
    enabled: !!form.project_id,
  });

  const { data: plansData } = useQuery({
    queryKey: ['test-plans-sched', form.project_id],
    queryFn: () => testPlansApi.list(form.project_id),
    enabled: !!form.project_id && form.mode === 'plan',
  });
  const plans: NamedEntity[] = (plansData?.data?.items as NamedEntity[] | undefined) || [];

  const schedules: ScheduleItem[] = (data?.data?.schedules as ScheduleItem[] | undefined) || [];
  const projects: NamedEntity[] = (projectsData?.data?.projects as NamedEntity[] | undefined) || [];
  const agents: NamedEntity[] = (agentsData?.data?.agents as NamedEntity[] | undefined) || [];
  const envs: EnvironmentDto[] = (envsData?.data?.items as EnvironmentDto[] | undefined) || [];

  const activeCount = schedules.filter((s) => s.enabled).length;

  const create = useMutation({
    mutationFn: () =>
      schedulesApi.create({
        label: form.label,
        project_id: form.project_id || undefined,
        test_plan_id: form.mode === 'plan' ? form.test_plan_id || undefined : undefined,
        environment_id: form.environment_id || undefined,
        cron: form.cron,
        agent_id: form.agent_id || undefined,
        browsers: [form.browsers],
        enabled: form.enabled,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['schedules'] });
      setShowForm(false);
      setForm({ label: '', mode: 'tc', project_id: '', test_plan_id: '', environment_id: '', cron: '0 8 * * *', agent_id: '', browsers: 'chromium', enabled: true });
      toast.success('Agendamento criado');
    },
    onError: () => toast.error('Erro ao criar agendamento'),
  });

  const toggle = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) => schedulesApi.update(id, { enabled }),
    onSuccess: (_, v) => {
      qc.invalidateQueries({ queryKey: ['schedules'] });
      toast.info(v.enabled ? 'Agendamento ativado' : 'Agendamento pausado');
    },
    onError: () => toast.error('Erro ao atualizar agendamento'),
  });

  const remove = useMutation({
    mutationFn: (id: string) => schedulesApi.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['schedules'] });
      toast.success('Agendamento removido');
    },
    onError: () => toast.error('Erro ao remover agendamento'),
  });

  const updateSchedule = useMutation({
    mutationFn: ({ id, label, cron }: { id: string; label: string; cron: string }) =>
      schedulesApi.update(id, { label, cron }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['schedules'] });
      setEditingId(null);
      toast.success('Agendamento atualizado');
    },
    onError: () => toast.error('Erro ao atualizar agendamento'),
  });

  const startEdit = (s: ScheduleItem) => {
    setEditingId(s.id);
    setEditLabel(s.label);
    setEditCron(s.cron);
  };
  const cancelEdit = () => setEditingId(null);
  const commitEdit = (id: string) => {
    if (editLabel.trim() && editCron.trim()) updateSchedule.mutate({ id, label: editLabel.trim(), cron: editCron.trim() });
  };

  const runNow = useMutation({
    mutationFn: (s: ScheduleItem) => {
      if (s.test_plan_id) return testPlansApi.run(s.test_plan_id);
      return executionsApi.create({
        project_id: s.project_id || undefined,
        test_case_id: s.test_case_id || undefined,
        agent_id: s.agent_id || undefined,
        browsers: s.browsers ? JSON.parse(s.browsers) : ['chromium'],
        triggered_by: 'manual',
      });
    },
    onSuccess: () => {
      toast.success('Execução iniciada manualmente');
      qc.invalidateQueries({ queryKey: ['schedules'] });
    },
    onError: () => toast.error('Erro ao iniciar execução'),
  });

  return (
    <div className="page-shell-wide page-transition">
      {historySchedule && <ScheduleHistoryDrawer schedule={historySchedule} onClose={() => setHistorySchedule(null)} />}

      <header className="page-header">
        <div>
          <span className="oc-eyebrow mb-1.5">Execução · Cron</span>
          <h1>Agendamentos</h1>
          <p className="font-mono text-xs mt-1 tabular-nums" style={{ color: 'var(--muted-2)' }}>
            {activeCount} ativo{activeCount !== 1 ? 's' : ''} de {schedules.length} total
          </p>
        </div>
        {canWrite && (
          <button type="button" className="btn-primary" onClick={() => setShowForm(!showForm)}>
            <Plus className="w-4 h-4" /> Novo Agendamento
          </button>
        )}
      </header>

      {schedules.length > 0 && (
        <section className="oc-ribbon" aria-label="Resumo de agendamentos">
          <div>
            <p className="oc-eyebrow">Total</p>
            <p className="font-mono text-2xl font-bold tabular-nums mt-1.5">{schedules.length}</p>
          </div>
          <div>
            <p className="oc-eyebrow">Ativos</p>
            <p className="font-mono text-2xl font-bold tabular-nums mt-1.5" style={{ color: 'var(--emerald)' }}>
              {activeCount}
            </p>
          </div>
          <div>
            <p className="oc-eyebrow">Inativos</p>
            <p className="font-mono text-2xl font-bold tabular-nums mt-1.5" style={{ color: 'var(--muted)' }}>
              {schedules.length - activeCount}
            </p>
          </div>
        </section>
      )}

      {showForm && canWrite && (
        <div className="oc-pane p-5 space-y-4">
          <h2 className="font-mono text-xs font-semibold uppercase tracking-wider">Novo Agendamento</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="oc-label">Rótulo *</label>
              <input className="input" placeholder="Ex: Smoke Tests — Produção" value={form.label} onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))} autoFocus />
            </div>
            <div className="sm:col-span-2">
              <label className="oc-label">Tipo de alvo</label>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="flex-1 px-3 py-2 rounded-[4px] font-mono text-xs font-semibold border transition-colors cursor-pointer"
                  style={
                    form.mode === 'tc'
                      ? { borderColor: 'var(--cyan)', background: 'color-mix(in srgb, var(--cyan) 10%, var(--pane-solid))', color: 'var(--ink)' }
                      : { borderColor: 'var(--hair)', color: 'var(--muted-2)' }
                  }
                  onClick={() => setForm((f) => ({ ...f, mode: 'tc', test_plan_id: '' }))}
                >
                  Caso de Teste (via Projeto)
                </button>
                <button
                  type="button"
                  className="flex-1 px-3 py-2 rounded-[4px] font-mono text-xs font-semibold border transition-colors cursor-pointer"
                  style={
                    form.mode === 'plan'
                      ? { borderColor: 'var(--emerald)', background: 'color-mix(in srgb, var(--emerald) 10%, var(--pane-solid))', color: 'var(--ink)' }
                      : { borderColor: 'var(--hair)', color: 'var(--muted-2)' }
                  }
                  onClick={() => setForm((f) => ({ ...f, mode: 'plan' }))}
                >
                  Test Plan
                </button>
              </div>
            </div>
            <div>
              <label className="oc-label">Projeto *</label>
              <select className="input" value={form.project_id} onChange={(e) => setForm((f) => ({ ...f, project_id: e.target.value, test_plan_id: '' }))}>
                <option value="">Selecione um projeto</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="oc-label">Agente</label>
              <select className="input" value={form.agent_id} onChange={(e) => setForm((f) => ({ ...f, agent_id: e.target.value }))}>
                <option value="">Auto (qualquer disponível)</option>
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.status})
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="oc-label">Frequência</label>
              <CronBuilder value={form.cron} onChange={(v) => setForm((f) => ({ ...f, cron: v }))} />
            </div>
            <div>
              <label className="oc-label">Browser</label>
              <select className="input" value={form.browsers} onChange={(e) => setForm((f) => ({ ...f, browsers: e.target.value }))}>
                <option value="chromium">Chromium</option>
                <option value="firefox">Firefox</option>
                <option value="webkit">WebKit</option>
              </select>
            </div>
            {form.mode === 'plan' && form.project_id && (
              <div className="sm:col-span-2">
                <label className="oc-label">Test Plan *</label>
                <select className="input" value={form.test_plan_id} onChange={(e) => setForm((f) => ({ ...f, test_plan_id: e.target.value }))}>
                  <option value="">Selecione um plano</option>
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                {plans.length === 0 && (
                  <p className="font-mono text-xs mt-1" style={{ color: 'var(--amber)' }}>
                    Nenhum test plan encontrado para este projeto.
                  </p>
                )}
              </div>
            )}
            {envs.length > 0 && (
              <div>
                <label className="oc-label">Ambiente</label>
                <select className="input" value={form.environment_id} onChange={(e) => setForm((f) => ({ ...f, environment_id: e.target.value }))}>
                  <option value="">Nenhum (sem variáveis)</option>
                  {envs.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name} ({e.variables?.length || 0} vars)
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
          {create.isError && (
            <p className="font-mono text-xs" style={{ color: 'var(--brand)' }}>
              {create.error ? extractApiError(create.error, 'Erro ao criar agendamento') : null}
            </p>
          )}
          <div className="flex gap-2 pt-1">
            <button
              type="button"
              className="btn-primary"
              disabled={!form.label.trim() || !form.project_id || !form.cron || create.isPending || (form.mode === 'plan' && !form.test_plan_id)}
              onClick={() => create.mutate()}
            >
              {create.isPending && <Loader2 className="w-3 h-3 animate-spin" />} Criar Agendamento
            </button>
            <button type="button" className="btn-secondary" onClick={() => setShowForm(false)}>
              Cancelar
            </button>
          </div>
        </div>
      )}

      {isError ? (
        <div role="alert" className="oc-pane oc-alert-error" style={{ color: 'var(--brand)', borderColor: 'var(--brand)' }}>
          <span>Não foi possível carregar os agendamentos.</span>
          <button type="button" className="btn-secondary min-h-8 py-1 px-2.5 text-xs" onClick={() => void refetch()}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> Tentar novamente
          </button>
        </div>
      ) : isLoading ? (
        <div className="oc-pane p-12 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin" style={{ color: 'var(--brand)' }} />
        </div>
      ) : schedules.length === 0 ? (
        <div className="oc-pane p-12 text-center space-y-2">
          <CalendarClock className="w-9 h-9 mx-auto" style={{ color: 'var(--muted)' }} />
          <p className="font-mono text-sm font-semibold">Nenhum agendamento configurado</p>
          <p className="prose-copy text-xs" style={{ color: 'var(--muted-2)' }}>
            Agende execuções automáticas usando cron expressions.
          </p>
          {canWrite && (
            <button type="button" className="btn-primary mt-3 mx-auto" onClick={() => setShowForm(true)}>
              <Plus className="w-4 h-4" /> Criar Agendamento
            </button>
          )}
        </div>
      ) : (
        <div className="oc-ledger cv-auto">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-sm">
              <thead>
                <tr className="border-b text-left bg-[var(--deep)] font-mono text-[11px] uppercase tracking-wider" style={{ borderColor: 'var(--hair)', color: 'var(--muted)' }}>
                  <th className="px-4 py-3">Rótulo</th>
                  <th className="px-4 py-3">Projeto / TC</th>
                  <th className="px-4 py-3">Frequência</th>
                  <th className="px-4 py-3">Última execução</th>
                  <th className="px-4 py-3">Próxima</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 w-24"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--hair)]">
                {schedules.map((s) => (
                  <tr key={s.id} className="hover:bg-[var(--deep)] transition-colors group">
                    <td className="px-4 py-3">
                      {editingId === s.id ? (
                        <input
                          className="input text-sm py-1 w-full"
                          value={editLabel}
                          autoFocus
                          onChange={(e) => setEditLabel(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitEdit(s.id);
                            if (e.key === 'Escape') cancelEdit();
                          }}
                        />
                      ) : (
                        <div className="flex items-center gap-2">
                          <Clock className="w-3.5 h-3.5 shrink-0" style={{ color: s.enabled ? 'var(--emerald)' : 'var(--muted)' }} />
                          <span className="font-mono text-xs sm:text-sm font-medium">{s.label}</span>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs max-w-[170px] truncate" style={{ color: 'var(--muted-2)' }}>
                      {s.plan_name ? (
                        <span className="inline-flex items-center gap-1.5">
                          <span className="oc-role-badge" data-tone="cyan">Plano</span>
                          <span className="truncate">{s.plan_name}</span>
                        </span>
                      ) : (
                        s.project_name || s.tc_title || '—'
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {editingId === s.id ? (
                        <input
                          className="input text-xs font-mono py-1 w-full"
                          value={editCron}
                          onChange={(e) => setEditCron(e.target.value)}
                          placeholder="* * * * *"
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitEdit(s.id);
                            if (e.key === 'Escape') cancelEdit();
                          }}
                        />
                      ) : (
                        <div>
                          <span className="text-xs">{cronLabel(s.cron)}</span>
                          <code className="block text-[11px] font-mono mt-0.5" style={{ color: 'var(--muted)' }}>
                            {s.cron}
                          </code>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums" style={{ color: 'var(--muted)' }}>
                      {s.last_run ? formatDate(s.last_run) : 'Nunca executou'}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums">
                      {s.enabled ? (
                        <span className="inline-flex items-center gap-1" style={{ color: 'var(--cyan)' }}>
                          <PlayCircle className="w-3 h-3" />
                          {nextRunFromCron(s.cron, s.last_run ?? undefined)}
                        </span>
                      ) : (
                        <span style={{ color: 'var(--muted)' }}>—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        disabled={!canWrite || (!s.project_id && !isAdmin)}
                        className="flex items-center gap-1.5 font-mono text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-default"
                        style={{ color: s.enabled ? 'var(--emerald)' : 'var(--muted)' }}
                        onClick={() => canWrite && (s.project_id || isAdmin) && toggle.mutate({ id: s.id, enabled: !s.enabled })}
                      >
                        {s.enabled ? <ToggleRight className="w-4 h-4" /> : <ToggleLeft className="w-4 h-4" />}
                        {s.enabled ? 'Ativo' : 'Inativo'}
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1">
                        {editingId === s.id ? (
                          <>
                            <button type="button" className="btn-ghost p-1.5" style={{ color: 'var(--emerald)' }} onClick={() => commitEdit(s.id)} title="Salvar">
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button type="button" className="btn-ghost p-1.5" onClick={cancelEdit} title="Cancelar">
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </>
                        ) : (
                          <>
                            {canWrite && (
                              <button
                                type="button"
                                className="opacity-80 sm:opacity-0 group-hover:opacity-100 btn-ghost p-1.5 hover:text-[var(--emerald)]"
                                onClick={() => runNow.mutate(s)}
                                title="Executar agora"
                                disabled={runNow.isPending}
                              >
                                <Play className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              className="opacity-80 sm:opacity-0 group-hover:opacity-100 btn-ghost p-1.5"
                              onClick={() => setHistorySchedule(s)}
                              title="Ver histórico"
                            >
                              <History className="w-3.5 h-3.5" />
                            </button>
                            {canWrite && (s.project_id || isAdmin) && (
                              <>
                                <button
                                  type="button"
                                  className="opacity-80 sm:opacity-0 group-hover:opacity-100 btn-ghost p-1.5 hover:text-[var(--cyan)]"
                                  onClick={() => startEdit(s)}
                                  title="Editar agendamento"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  className="opacity-80 sm:opacity-0 group-hover:opacity-100 btn-ghost p-1.5 hover:text-[var(--brand)]"
                                  onClick={() => setConfirmRemoveSchedule(s)}
                                  title="Remover agendamento"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <TechnicalDialog
        open={Boolean(confirmRemoveSchedule)}
        onClose={() => setConfirmRemoveSchedule(null)}
        eyebrow="Agendamentos"
        title="Remover agendamento"
        size="sm"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setConfirmRemoveSchedule(null)}>
              Cancelar
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={remove.isPending}
              onClick={() => {
                if (!confirmRemoveSchedule) return;
                remove.mutate(confirmRemoveSchedule.id);
                setConfirmRemoveSchedule(null);
              }}
            >
              Confirmar Remoção
            </button>
          </>
        }
      >
        <div className="p-5">
          <p className="prose-copy text-sm" style={{ color: 'var(--muted-2)' }}>
            Deseja remover o agendamento <strong style={{ color: 'var(--ink)' }}>{confirmRemoveSchedule?.label}</strong>?
          </p>
        </div>
      </TechnicalDialog>
    </div>
  );
}
