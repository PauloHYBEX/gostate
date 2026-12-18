import { useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Mail,
  X,
  Zap,
} from 'lucide-react';
import TechnicalDialog from '@shared/components/TechnicalDialog';
import {
  EMPTY_FLAGS,
  EVENT_GROUPS,
  INCLUDE_FLAGS_OPTIONS,
  INTEGRATION_EVENTS,
  INTEGRATION_TYPES,
  getIntegrationTypeInfo,
  type IncludeFlags,
  type IntegrationFormValues,
  type IntegrationRecord,
  type SmtpConfig,
} from './integrations.catalog';

export interface ProjectSummary {
  id: string;
  name: string;
}

function CopyBtn({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="p-1 rounded transition-colors flex-shrink-0 cursor-pointer"
      style={{ color: copied ? 'var(--emerald)' : 'var(--muted)' }}
      onClick={() => {
        navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
    >
      {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
    </button>
  );
}

function SmtpFields({
  smtp,
  showPass,
  onTogglePass,
  onChange,
  includePrefix,
}: {
  smtp: SmtpConfig;
  showPass: boolean;
  onTogglePass: () => void;
  onChange: (next: SmtpConfig) => void;
  includePrefix?: boolean;
}) {
  return (
    <div className="rounded-[4px] border p-4 space-y-3" style={{ borderColor: 'var(--hair)', background: 'var(--deep)' }}>
      <p className="font-mono text-xs font-semibold flex items-center gap-1.5" style={{ color: 'var(--amber)' }}>
        <Mail className="w-3.5 h-3.5" /> Configuração SMTP
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div className="sm:col-span-2">
          <label className="block font-mono text-[11px] mb-1">Host *</label>
          <input className="input text-xs" placeholder="smtp.gmail.com" value={smtp.host} onChange={(e) => onChange({ ...smtp, host: e.target.value })} />
        </div>
        <div>
          <label className="block font-mono text-[11px] mb-1">Porta</label>
          <input className="input text-xs" type="number" value={smtp.port} onChange={(e) => onChange({ ...smtp, port: Number(e.target.value) })} />
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div>
          <label className="block font-mono text-[11px] mb-1">Usuário *</label>
          <input className="input text-xs" placeholder="seu@email.com" value={smtp.user} onChange={(e) => onChange({ ...smtp, user: e.target.value })} />
        </div>
        <div>
          <label className="block font-mono text-[11px] mb-1">Senha *</label>
          <div className="relative">
            <input className="input text-xs pr-8" type={showPass ? 'text' : 'password'} value={smtp.pass} onChange={(e) => onChange({ ...smtp, pass: e.target.value })} />
            <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2" onClick={onTogglePass}>
              {showPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div>
          <label className="block font-mono text-[11px] mb-1">Remetente (from) *</label>
          <input className="input text-xs" placeholder="goState <alerts@empresa.com>" value={smtp.from} onChange={(e) => onChange({ ...smtp, from: e.target.value })} />
        </div>
        <div>
          <label className="block font-mono text-[11px] mb-1">Destinatário(s) (to) *</label>
          <input className="input text-xs" placeholder="qa@empresa.com" value={smtp.to} onChange={(e) => onChange({ ...smtp, to: e.target.value })} />
        </div>
      </div>
      {includePrefix && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div>
            <label className="block font-mono text-[11px] mb-1">Prefixo do assunto</label>
            <input className="input text-xs" value={smtp.subject_prefix} onChange={(e) => onChange({ ...smtp, subject_prefix: e.target.value })} />
          </div>
          <div className="flex items-end pb-1">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" className="accent-[#dc2626]" checked={smtp.secure} onChange={(e) => onChange({ ...smtp, secure: e.target.checked })} />
              <span className="font-mono text-xs">SSL (porta 465)</span>
            </label>
          </div>
        </div>
      )}
    </div>
  );
}

export function IntegrationCreatePanel({
  form,
  setForm,
  projects,
  isAdmin,
  isPending,
  errorMessage,
  onSubmit,
  onCancel,
}: {
  form: IntegrationFormValues;
  setForm: React.Dispatch<React.SetStateAction<IntegrationFormValues>>;
  projects: ProjectSummary[];
  isAdmin: boolean;
  isPending: boolean;
  errorMessage: string | null;
  onSubmit: () => void;
  onCancel: () => void;
}) {
  const [showGuide, setShowGuide] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const selectedType = getIntegrationTypeInfo(form.type);

  const toggleEvent = (event: string) => {
    setForm((f) => ({
      ...f,
      events: f.events.includes(event) ? f.events.filter((e) => e !== event) : [...f.events, event],
    }));
  };

  return (
    <div className="oc-pane p-5 space-y-5">
      <div className="flex items-center justify-between">
        <h2 className="font-mono text-xs font-semibold uppercase tracking-wider">Nova Integração</h2>
        <button type="button" className="btn-ghost p-1" onClick={onCancel}>
          <X className="w-4 h-4" />
        </button>
      </div>

      <div>
        <label className="oc-label mb-2">Tipo *</label>
        <div className="flex flex-wrap gap-2">
          {INTEGRATION_TYPES.map((t) => {
            const active = form.type === t.value;
            return (
              <button
                key={t.value}
                type="button"
                onClick={() => {
                  setForm((f) => ({ ...f, type: t.value }));
                  setShowGuide(false);
                }}
                className="oc-chip-btn px-3 font-semibold"
                style={
                  active
                    ? { borderColor: 'var(--brand)', background: 'var(--primary-dim)', color: 'var(--ink)' }
                    : { color: 'var(--muted-2)', borderColor: 'var(--hair)', background: 'var(--deep)' }
                }
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-[4px] border overflow-hidden" style={{ borderColor: 'var(--hair)' }}>
        <button
          type="button"
          className="w-full flex items-center justify-between px-4 py-2.5 font-mono text-xs font-semibold transition-colors cursor-pointer"
          style={{ background: 'var(--deep)', color: 'var(--ink)' }}
          onClick={() => setShowGuide((v) => !v)}
        >
          <span className="flex items-center gap-2">
            <Zap className="w-3.5 h-3.5" style={{ color: 'var(--cyan)' }} />
            Como obter a URL do {selectedType.label}
          </span>
          {showGuide ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
        {showGuide && (
          <div className="px-4 py-3 space-y-2 border-t border-[var(--hair)]">
            {selectedType.docUrl && (
              <a href={selectedType.docUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-mono text-xs hover:underline" style={{ color: 'var(--cyan)' }}>
                <ExternalLink className="w-3 h-3" /> Documentação oficial do {selectedType.label}
              </a>
            )}
            {selectedType.steps.map((step, i) => (
              <div key={i} className="flex items-start gap-2.5">
                <span className="oc-role-badge mt-0.5 tabular-nums">{i + 1}</span>
                <p className="prose-copy text-xs">{step}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="oc-label">Rótulo *</label>
          <input className="input" placeholder="Ex: #alerts-ci, Equipe QA" value={form.label} onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))} />
        </div>
        {form.type !== 'smtp' && (
          <div>
            <label className="oc-label">{form.type === 'telegram' ? 'URL da API do Bot *' : 'URL do Webhook *'}</label>
            <div className="relative">
              <input className="input pr-8" placeholder={selectedType.urlPlaceholder} value={form.webhook_url} onChange={(e) => setForm((f) => ({ ...f, webhook_url: e.target.value }))} />
              {form.webhook_url && (
                <div className="absolute right-2 top-1/2 -translate-y-1/2">
                  <CopyBtn text={form.webhook_url} />
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {form.type === 'smtp' && (
        <SmtpFields
          smtp={form.smtp_config}
          showPass={showPass}
          onTogglePass={() => setShowPass((v) => !v)}
          onChange={(smtp_config) => setForm((f) => ({ ...f, smtp_config }))}
          includePrefix
        />
      )}

      <div>
        <label className="oc-label">Escopo do projeto</label>
        <select className="input text-sm" value={form.project_id || ''} onChange={(e) => setForm((f) => ({ ...f, project_id: e.target.value || null }))}>
          {isAdmin ? <option value="">Global — todos os projetos</option> : <option value="">Selecione um projeto...</option>}
          {projects.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </div>

      <div>
        <label className="oc-label mb-2">O que incluir na notificação</label>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
          {INCLUDE_FLAGS_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = form.include_flags[opt.key];
            return (
              <label
                key={opt.key}
                className="flex items-start gap-2.5 p-2.5 rounded-[4px] border cursor-pointer transition-colors min-h-[68px]"
                style={
                  active
                    ? { borderColor: 'var(--cyan)', background: 'color-mix(in srgb, var(--cyan) 8%, var(--pane-solid))' }
                    : { borderColor: 'var(--hair)', background: 'var(--deep)' }
                }
              >
                <input
                  type="checkbox"
                  className="mt-0.5 accent-[#dc2626]"
                  checked={active}
                  onChange={() => setForm((f) => ({ ...f, include_flags: { ...f.include_flags, [opt.key]: !active } }))}
                />
                <Icon className="w-4 h-4 mt-0.5 shrink-0" style={{ color: active ? 'var(--cyan)' : 'var(--muted)' }} />
                <div className="min-w-0">
                  <p className="font-mono text-xs font-semibold">{opt.label}</p>
                  <p className="prose-copy text-[11px] mt-0.5" style={{ color: 'var(--muted-2)' }}>{opt.description}</p>
                </div>
              </label>
            );
          })}
        </div>
      </div>

      <div>
        <label className="oc-label mb-2">Eventos a notificar</label>
        <div className="space-y-3">
          {EVENT_GROUPS.map((group) => (
            <div key={group.group}>
              <p className="oc-kicker mb-1.5">{group.group}</p>
              <div className="flex flex-wrap gap-1.5">
                {group.events.map((ev) => {
                  const Icon = ev.icon;
                  const active = form.events.includes(ev.value);
                  return (
                    <button
                      key={ev.value}
                      type="button"
                      onClick={() => toggleEvent(ev.value)}
                      className="oc-chip-btn"
                      style={
                        active
                          ? { borderColor: 'var(--brand)', background: 'var(--primary-dim)', color: 'var(--ink)' }
                          : { color: 'var(--muted-2)', borderColor: 'var(--hair)', background: 'var(--deep)' }
                      }
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {ev.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="flex gap-2 pt-1">
        <button
          type="button"
          className="btn-primary"
          disabled={
            !form.label ||
            (!isAdmin && !form.project_id) ||
            (form.type !== 'smtp' && !form.webhook_url) ||
            (form.type === 'smtp' && (!form.smtp_config.host || !form.smtp_config.user || !form.smtp_config.pass || !form.smtp_config.from || !form.smtp_config.to)) ||
            form.events.length === 0 ||
            isPending
          }
          onClick={onSubmit}
        >
          {isPending && <Loader2 className="w-3 h-3 animate-spin" />} Criar Integração
        </button>
        <button type="button" className="btn-secondary" onClick={onCancel}>
          Cancelar
        </button>
      </div>
      {errorMessage && <p className="font-mono text-xs" style={{ color: 'var(--brand)' }}>{errorMessage}</p>}
    </div>
  );
}

export function IntegrationFormModal({
  integration,
  editForm,
  setEditForm,
  projects,
  isAdmin,
  isPending,
  onClose,
  onSave,
}: {
  integration: IntegrationRecord;
  editForm: IntegrationFormValues;
  setEditForm: React.Dispatch<React.SetStateAction<IntegrationFormValues | null>>;
  projects: ProjectSummary[];
  isAdmin: boolean;
  isPending: boolean;
  onClose: () => void;
  onSave: () => void;
}) {
  const [showEditPass, setShowEditPass] = useState(false);

  const toggleEditEvent = (event: string) => {
    setEditForm((f) =>
      f ? { ...f, events: f.events.includes(event) ? f.events.filter((e) => e !== event) : [...f.events, event] } : null
    );
  };

  return (
    <TechnicalDialog
      open
      onClose={onClose}
      eyebrow={getIntegrationTypeInfo(integration.type).label}
      title={`Editar: ${integration.label}`}
      size="lg"
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>Cancelar</button>
          <button
            type="button"
            className="btn-primary"
            disabled={isPending || !editForm.label || editForm.events.length === 0 || (!isAdmin && !editForm.project_id)}
            onClick={onSave}
          >
            {isPending && <Loader2 className="w-3 h-3 animate-spin" />} Salvar
          </button>
        </>
      }
    >
      <div className="p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="oc-label">Rótulo</label>
            <input className="input text-sm" value={editForm.label} onChange={(e) => setEditForm((f) => (f ? { ...f, label: e.target.value } : null))} />
          </div>
          {integration.type !== 'smtp' && (
            <div>
              <label className="oc-label">URL do Webhook</label>
              <input className="input text-sm" value={editForm.webhook_url} onChange={(e) => setEditForm((f) => (f ? { ...f, webhook_url: e.target.value } : null))} />
            </div>
          )}
        </div>

        {integration.type === 'smtp' && (
          <SmtpFields
            smtp={editForm.smtp_config}
            showPass={showEditPass}
            onTogglePass={() => setShowEditPass((v) => !v)}
            onChange={(smtp_config) => setEditForm((f) => (f ? { ...f, smtp_config } : null))}
          />
        )}

        <div>
          <label className="oc-label">Projeto</label>
          <select className="input text-sm" value={editForm.project_id || ''} onChange={(e) => setEditForm((f) => (f ? { ...f, project_id: e.target.value || null } : null))}>
            {isAdmin ? <option value="">Global</option> : <option value="">Selecione um projeto...</option>}
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="oc-label mb-2">Eventos a notificar</label>
          <div className="flex flex-wrap gap-1.5">
            {INTEGRATION_EVENTS.map((ev) => {
              const Icon = ev.icon;
              const active = editForm.events.includes(ev.value);
              return (
                <button
                  key={ev.value}
                  type="button"
                  onClick={() => toggleEditEvent(ev.value)}
                  className="oc-chip-btn"
                  style={
                    active
                      ? { borderColor: 'var(--brand)', background: 'var(--primary-dim)', color: 'var(--ink)' }
                      : { color: 'var(--muted-2)', borderColor: 'var(--hair)', background: 'var(--deep)' }
                  }
                >
                  <Icon className="w-3.5 h-3.5" />
                  {ev.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="oc-label mb-2">Incluir na notificação</label>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {INCLUDE_FLAGS_OPTIONS.map((opt) => {
              const active = editForm.include_flags[opt.key as keyof IncludeFlags];
              return (
                <label
                  key={opt.key}
                  className="flex items-start gap-2 p-2 rounded-[4px] border cursor-pointer"
                  style={{ borderColor: active ? 'var(--cyan)' : 'var(--hair)', background: 'var(--deep)' }}
                >
                  <input
                    type="checkbox"
                    className="mt-0.5 accent-[#dc2626]"
                    checked={Boolean(active)}
                    onChange={() =>
                      setEditForm((f) =>
                        f ? { ...f, include_flags: { ...EMPTY_FLAGS, ...f.include_flags, [opt.key]: !active } } : null
                      )
                    }
                  />
                  <span className="font-mono text-xs">{opt.label}</span>
                </label>
              );
            })}
          </div>
        </div>
      </div>
    </TechnicalDialog>
  );
}
