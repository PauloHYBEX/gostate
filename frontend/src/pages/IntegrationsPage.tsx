import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  FolderOpen,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  Webhook,
} from 'lucide-react';
import TechnicalDialog from '@shared/components/TechnicalDialog';
import { formatDate } from '@shared/formatters';
import { integrationsApi, projectsApi } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../components/Toast';
import {
  EMPTY_FLAGS,
  EMPTY_FORM,
  EMPTY_SMTP,
  INCLUDE_FLAGS_OPTIONS,
  INTEGRATION_EVENTS,
  getIntegrationErrorMessage,
  getIntegrationTypeInfo,
  type IntegrationFormValues,
  type IntegrationRecord,
} from '../features/integrations/integrations.catalog';
import {
  IntegrationCreatePanel,
  IntegrationFormModal,
  type ProjectSummary,
} from '../features/integrations/IntegrationFormModal';

export default function IntegrationsPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const canWrite = user?.role !== 'viewer';

  const [showForm, setShowForm] = useState(false);
  const [filterProjectId, setFilterProjectId] = useState('');
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{ id: string; ok: boolean } | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<IntegrationFormValues | null>(null);
  const [form, setForm] = useState<IntegrationFormValues>({ ...EMPTY_FORM });
  const [confirmRemoveIntg, setConfirmRemoveIntg] = useState<IntegrationRecord | null>(null);

  const { data: projectsData } = useQuery({ queryKey: ['projects'], queryFn: () => projectsApi.list() });
  const projects = (projectsData?.data?.projects || []) as ProjectSummary[];

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['integrations', filterProjectId],
    queryFn: () => integrationsApi.list(filterProjectId || undefined),
  });
  const integrations = (data?.data?.integrations || []) as IntegrationRecord[];

  const create = useMutation({
    mutationFn: () =>
      integrationsApi.create({
        ...form,
        project_id: form.project_id || null,
        smtp_config: form.type === 'smtp' ? form.smtp_config : undefined,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['integrations'] });
      setShowForm(false);
      setForm({ ...EMPTY_FORM });
      toast.success('Integração criada com sucesso');
    },
    onError: (error) => toast.error(getIntegrationErrorMessage(error)),
  });

  const update = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      integrationsApi.update(id, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['integrations'] });
      setEditingId(null);
      setEditForm(null);
      toast.success('Integração atualizada');
    },
    onError: (error) => toast.error(getIntegrationErrorMessage(error)),
  });

  const remove = useMutation({
    mutationFn: (id: string) => integrationsApi.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['integrations'] });
      toast.success('Integração removida');
    },
    onError: () => toast.error('Erro ao remover integração'),
  });

  const testIntegration = async (id: string) => {
    setTestingId(id);
    setTestResult(null);
    try {
      const res = await integrationsApi.test(id);
      const ok = Boolean(res.data?.ok);
      setTestResult({ id, ok });
      if (ok) toast.success('Webhook enviado com sucesso!');
      else toast.error('Falha ao enviar webhook');
    } catch {
      setTestResult({ id, ok: false });
      toast.error('Erro ao testar integração');
    } finally {
      setTestingId(null);
      setTimeout(() => setTestResult(null), 4000);
    }
  };

  const startEdit = (intg: IntegrationRecord) => {
    setEditingId(intg.id);
    setEditForm({
      type: intg.type,
      label: intg.label,
      webhook_url: intg.webhook_url || '',
      events: Array.isArray(intg.events) ? intg.events : [],
      enabled: Boolean(intg.enabled),
      project_id: intg.project_id || '',
      include_flags: { ...EMPTY_FLAGS, ...(intg.include_flags || {}) },
      smtp_config: { ...EMPTY_SMTP, ...(intg.smtp_config || {}) },
    });
  };

  const editIntg = editingId ? integrations.find((i) => i.id === editingId) ?? null : null;

  return (
    <div className="page-shell-wide page-transition">
      <header className="page-header">
        <div>
          <span className="oc-eyebrow mb-1.5">Análise &amp; DevOps · Webhooks</span>
          <h1>Integrações</h1>
          <p className="prose-copy text-sm mt-1" style={{ color: 'var(--muted-2)' }}>
            Notificações para Discord, Slack, Teams, Telegram, PagerDuty, Mattermost, Opsgenie, Datadog, Grafana, Linear e SMTP.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <FolderOpen className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 pointer-events-none" style={{ color: 'var(--muted)' }} />
            <select className="input pl-8 pr-8 text-xs h-9" value={filterProjectId} onChange={(e) => setFilterProjectId(e.target.value)}>
              <option value="">Todos os projetos</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
          {canWrite && (
            <button type="button" className="btn-primary" onClick={() => setShowForm((v) => !v)}>
              <Plus className="w-4 h-4" /> Nova Integração
            </button>
          )}
        </div>
      </header>

      {showForm && canWrite && (
        <IntegrationCreatePanel
          form={form}
          setForm={setForm}
          projects={projects}
          isAdmin={isAdmin}
          isPending={create.isPending}
          errorMessage={create.isError ? getIntegrationErrorMessage(create.error) : null}
          onSubmit={() => create.mutate()}
          onCancel={() => setShowForm(false)}
        />
      )}

      {isError ? (
        <div role="alert" className="oc-pane oc-alert-error">
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            Não foi possível carregar as integrações.
          </span>
          <button type="button" className="btn-secondary min-h-8 py-1 px-2.5 text-xs" onClick={() => void refetch()}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> Tentar novamente
          </button>
        </div>
      ) : isLoading ? (
        <div className="oc-pane p-12 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin" style={{ color: 'var(--brand)' }} />
        </div>
      ) : integrations.length === 0 ? (
        <div className="oc-pane p-12 text-center space-y-2">
          <Webhook className="w-9 h-9 mx-auto" style={{ color: 'var(--muted)' }} />
          <p className="font-mono text-sm font-semibold">Nenhuma integração configurada</p>
          <p className="prose-copy text-xs" style={{ color: 'var(--muted-2)' }}>
            Configure notificações para Discord, Slack, Teams, Telegram ou qualquer webhook.
          </p>
        </div>
      ) : (
        <div className="oc-mosaic grid-cols-1 md:grid-cols-2 xl:grid-cols-3 rounded-[6px] overflow-hidden border border-[var(--hair)] cv-auto">
          {integrations.map((intg) => {
            const info = getIntegrationTypeInfo(intg.type);
            const events = Array.isArray(intg.events) ? intg.events : [];
            const flags = intg.include_flags || {};
            const activeFlags = INCLUDE_FLAGS_OPTIONS.filter((o) => Boolean(flags[o.key]));
            const intgProject = projects.find((p) => p.id === intg.project_id);

            return (
              <article key={intg.id} className="oc-mosaic-cell p-4 flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="section-icon">
                      <Webhook className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="oc-role-badge" data-tone={info.tone}>{info.label}</span>
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ background: intg.enabled ? 'var(--emerald)' : 'var(--muted)' }}
                          title={intg.enabled ? 'Ativo' : 'Inativo'}
                        />
                      </div>
                      <h2 className="font-mono text-sm font-bold truncate mt-1">{intg.label}</h2>
                    </div>
                  </div>
                  {canWrite && (intg.project_id || isAdmin) && (
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button type="button" className="btn-ghost p-1.5" title="Editar" onClick={() => startEdit(intg)}>
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" className="btn-ghost p-1.5 hover:text-[var(--brand)]" title="Remover" onClick={() => setConfirmRemoveIntg(intg)}>
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {intg.webhook_url && (
                  <p className="font-mono text-[11px] truncate px-2.5 py-1.5 rounded-[4px] border border-[var(--hair)] bg-[var(--deep)]" style={{ color: 'var(--muted-2)' }} title={intg.webhook_url}>
                    {intg.webhook_url}
                  </p>
                )}

                <div className="flex flex-wrap gap-1">
                  <span className="oc-role-badge">{intgProject ? intgProject.name : 'Global'}</span>
                  {activeFlags.slice(0, 3).map((f) => (
                    <span key={f.key} className="oc-role-badge" data-tone="cyan">{f.label}</span>
                  ))}
                  {events.map((ev) => {
                    const evInfo = INTEGRATION_EVENTS.find((e) => e.value === ev);
                    return (
                      <span key={ev} className="oc-role-badge" data-tone={evInfo?.tone || 'neutral'}>
                        {evInfo?.label || ev}
                      </span>
                    );
                  })}
                </div>

                <div className="mt-auto pt-2.5 border-t border-[var(--hair)] flex items-center justify-between font-mono text-[11px]">
                  <span className="tabular-nums" style={{ color: 'var(--muted)' }}>{formatDate(intg.created_at)}</span>
                  {canWrite && (intg.project_id || isAdmin) && (
                    <button
                      type="button"
                      className="btn-secondary min-h-7 px-2.5 py-1 text-[11px]"
                      disabled={testingId === intg.id}
                      onClick={() => void testIntegration(intg.id)}
                    >
                      {testingId === intg.id ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : testResult && testResult.id === intg.id ? (
                        testResult.ok ? (
                          <CheckCircle2 className="w-3 h-3" style={{ color: 'var(--emerald)' }} />
                        ) : (
                          <AlertCircle className="w-3 h-3" style={{ color: 'var(--brand)' }} />
                        )
                      ) : (
                        <Send className="w-3 h-3" />
                      )}
                      <span>{testResult && testResult.id === intg.id ? (testResult.ok ? 'Enviado' : 'Falhou') : 'Testar'}</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {editIntg && editForm && (
        <IntegrationFormModal
          integration={editIntg}
          editForm={editForm}
          setEditForm={setEditForm}
          projects={projects}
          isAdmin={isAdmin}
          isPending={update.isPending}
          onClose={() => {
            setEditingId(null);
            setEditForm(null);
          }}
          onSave={() =>
            update.mutate({
              id: editIntg.id,
              payload: {
                ...editForm,
                project_id: editForm.project_id || null,
                smtp_config: editIntg.type === 'smtp' ? editForm.smtp_config : undefined,
              },
            })
          }
        />
      )}

      <TechnicalDialog
        open={Boolean(confirmRemoveIntg)}
        onClose={() => setConfirmRemoveIntg(null)}
        eyebrow="Integrações"
        title="Remover integração"
        size="sm"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setConfirmRemoveIntg(null)}>
              Cancelar
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={remove.isPending}
              onClick={() => {
                if (!confirmRemoveIntg) return;
                remove.mutate(confirmRemoveIntg.id);
                setConfirmRemoveIntg(null);
              }}
            >
              Confirmar Remoção
            </button>
          </>
        }
      >
        <div className="p-5">
          <p className="prose-copy text-sm" style={{ color: 'var(--muted-2)' }}>
            Deseja remover a integração <strong style={{ color: 'var(--ink)' }}>{confirmRemoveIntg?.label}</strong>?
          </p>
        </div>
      </TechnicalDialog>
    </div>
  );
}
