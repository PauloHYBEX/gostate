import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, Save, Eye, EyeOff, Loader2, Layers, RefreshCw, X, Lock, RotateCcw } from 'lucide-react';
import TechnicalDialog from '@shared/components/TechnicalDialog';
import { extractApiError } from '@shared/formatters';
import { environmentsApi, type EnvironmentDto, type EnvVariableDto } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../components/Toast';
import EphemeralProfileCard from '../features/ephemeral-environments/EphemeralProfileCard';

const SECRET_MASK = '********';

interface EditableEnvVar extends EnvVariableDto {
  editingSecret?: boolean;
}

function isMaskedStoredSecret(v: EditableEnvVar): boolean {
  return Boolean(v.secret && !v.editingSecret && (v.has_value || v.value === SECRET_MASK));
}

function normalizeVariablesForState(variables: EnvVariableDto[] = []): EditableEnvVar[] {
  return variables.map((item) => ({
    key: item.key,
    value: item.secret && item.has_value ? item.value || SECRET_MASK : item.value,
    secret: Boolean(item.secret),
    has_value: Boolean(item.has_value || (item.secret && item.value === SECRET_MASK)),
    editingSecret: false,
  }));
}

function serializeVariablesForApi(variables: EditableEnvVar[]): EnvVariableDto[] {
  return variables.map((item) => {
    if (isMaskedStoredSecret(item)) {
      return {
        key: item.key,
        value: SECRET_MASK,
        secret: true,
        has_value: true,
      };
    }
    return {
      key: item.key,
      value: item.value,
      secret: item.secret,
      ...(item.secret ? { has_value: Boolean(item.value) } : {}),
    };
  });
}

function VarRow({
  v,
  canWrite,
  onChange,
  onRemove,
}: {
  v: EditableEnvVar;
  canWrite: boolean;
  onChange: (updated: EditableEnvVar) => void;
  onRemove: () => void;
}) {
  const [showVal, setShowVal] = useState(false);
  const maskedStored = isMaskedStoredSecret(v);

  return (
    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
      <input
        className="input flex-1 min-w-[120px] text-xs font-mono py-1.5"
        placeholder="CHAVE"
        aria-label="Chave da variável"
        value={v.key}
        disabled={!canWrite}
        onChange={(e) => onChange({ ...v, key: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '') })}
      />

      <div className="flex-1 min-w-[150px] flex items-center gap-1.5">
        <input
          className="input flex-1 text-xs font-mono py-1.5"
          placeholder={
            maskedStored
              ? '•••••••• (mantido)'
              : v.secret && v.editingSecret
                ? 'Digite o novo segredo...'
                : 'valor'
          }
          aria-label="Valor da variável"
          type={v.secret && (!showVal || maskedStored) ? 'password' : 'text'}
          value={maskedStored ? SECRET_MASK : v.value}
          readOnly={maskedStored}
          disabled={!canWrite}
          onChange={(e) => onChange({ ...v, value: e.target.value, has_value: false })}
        />
        {maskedStored && (
          <span
            className="oc-role-badge shrink-0"
            data-tone="amber"
            title="Segredo armazenado com segurança no servidor — preservado ao salvar outras variáveis."
          >
            <Lock className="w-2.5 h-2.5" aria-hidden="true" />
            Salvo
          </span>
        )}
        {canWrite && v.secret && (maskedStored || v.editingSecret) && v.has_value && (
          <button
            type="button"
            className="btn-secondary min-h-8 px-2 py-1 text-[11px] shrink-0"
            title={maskedStored ? 'Substituir segredo salvo' : 'Manter segredo salvo'}
            onClick={() => {
              if (maskedStored) {
                setShowVal(false);
                onChange({ ...v, value: '', editingSecret: true });
              } else {
                setShowVal(false);
                onChange({ ...v, value: SECRET_MASK, editingSecret: false });
              }
            }}
          >
            {maskedStored ? (
              'Alterar'
            ) : (
              <>
                <RotateCcw className="w-3 h-3" aria-hidden="true" /> Manter
              </>
            )}
          </button>
        )}
      </div>

      <button
        type="button"
        className="btn-ghost p-1.5"
        disabled={maskedStored}
        onClick={() => setShowVal((s) => !s)}
        title={
          maskedStored
            ? 'Segredo mascarado no servidor. Clique em "Alterar" para definir um novo valor.'
            : showVal
              ? 'Ocultar'
              : 'Mostrar'
        }
      >
        {showVal && !maskedStored ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
      </button>

      {canWrite && (
        <>
          <label className="flex items-center gap-1.5 cursor-pointer flex-shrink-0" title="Marcar como secret (mascarado)">
            <input
              type="checkbox"
              className="accent-[#dc2626]"
              checked={v.secret}
              onChange={(e) => {
                const nextSecret = e.target.checked;
                onChange({
                  ...v,
                  secret: nextSecret,
                  value: !nextSecret && maskedStored ? '' : v.value,
                  has_value: nextSecret ? v.has_value : false,
                  editingSecret: nextSecret ? v.editingSecret : false,
                });
              }}
            />
            <span className="font-mono text-xs" style={{ color: 'var(--muted)' }}>
              secret
            </span>
          </label>
          <button
            type="button"
            className="btn-ghost p-1.5 hover:text-[var(--brand)] flex-shrink-0"
            onClick={onRemove}
            title="Remover variável"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </>
      )}
    </div>
  );
}

function EnvCard({ env, projectId, canWrite }: { env: EnvironmentDto; projectId: string; canWrite: boolean }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [vars, setVars] = useState<EditableEnvVar[]>(() => normalizeVariablesForState(env.variables));
  const [dirty, setDirty] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  useEffect(() => {
    if (!dirty) {
      setVars(normalizeVariablesForState(env.variables));
    }
  }, [env.variables, dirty]);

  const update = useMutation({
    mutationFn: () =>
      environmentsApi.update(projectId, env.id, {
        name: env.name,
        variables: serializeVariablesForApi(vars),
      }),
    onSuccess: (res) => {
      const updatedVars = res?.data?.data?.variables;
      if (Array.isArray(updatedVars)) {
        setVars(normalizeVariablesForState(updatedVars));
      }
      setDirty(false);
      qc.invalidateQueries({ queryKey: ['environments', projectId] });
      toast.success('Ambiente salvo');
    },
    onError: (err) => toast.error(extractApiError(err, 'Erro ao salvar ambiente')),
  });

  const remove = useMutation({
    mutationFn: () => environmentsApi.remove(projectId, env.id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['environments', projectId] });
      toast.success('Ambiente removido');
    },
    onError: (err) => toast.error(extractApiError(err, 'Erro ao remover ambiente')),
  });

  const addVar = () => {
    setVars((v) => [...v, { key: '', value: '', secret: false, editingSecret: false }]);
    setDirty(true);
  };
  const changeVar = (i: number, updated: EditableEnvVar) => {
    setVars((v) => v.map((x, idx) => (idx === i ? updated : x)));
    setDirty(true);
  };
  const removeVar = (i: number) => {
    setVars((v) => v.filter((_, idx) => idx !== i));
    setDirty(true);
  };

  return (
    <div className="oc-pane overflow-hidden">
      <div className="oc-pane-head">
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs sm:text-sm font-semibold">{env.name}</span>
          <span className="oc-role-badge">
            {vars.length} var{vars.length !== 1 ? 's' : ''}
          </span>
          {dirty && (
            <span className="oc-role-badge" data-tone="amber">
              não salvo
            </span>
          )}
        </div>
        {canWrite && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              className="btn-primary min-h-8 px-2.5 py-1 text-xs"
              disabled={update.isPending || !dirty}
              onClick={() => update.mutate()}
            >
              {update.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
              Salvar
            </button>
            <button
              type="button"
              className="btn-ghost p-1.5 hover:text-[var(--brand)]"
              onClick={() => setConfirmRemove(true)}
              title="Remover ambiente"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      <div className="p-4 space-y-2.5">
        <div
          className="hidden sm:grid grid-cols-[1fr_1fr_28px_80px_28px] gap-2 px-0.5 oc-kicker"
        >
          <span>Chave</span>
          <span>Valor</span>
          <span />
          <span />
          <span />
        </div>
        {vars.length === 0 ? (
          <p className="font-mono text-xs py-2 text-center" style={{ color: 'var(--muted)' }}>
            Nenhuma variável. {canWrite ? 'Clique em "+ Variável" para adicionar.' : ''}
          </p>
        ) : (
          vars.map((v, i) => (
            <VarRow
              key={`${env.id}-${i}`}
              v={v}
              canWrite={canWrite}
              onChange={(u) => changeVar(i, u)}
              onRemove={() => removeVar(i)}
            />
          ))
        )}

        {canWrite && (
          <button
            type="button"
            className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold pt-1 cursor-pointer hover:underline"
            style={{ color: 'var(--cyan)' }}
            onClick={addVar}
          >
            <Plus className="w-3.5 h-3.5" /> Variável
          </button>
        )}
      </div>

      <TechnicalDialog
        open={confirmRemove}
        onClose={() => setConfirmRemove(false)}
        eyebrow="Ação Destrutiva"
        title="Remover ambiente"
        size="sm"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setConfirmRemove(false)}>
              Cancelar
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={remove.isPending}
              onClick={() => {
                setConfirmRemove(false);
                remove.mutate();
              }}
            >
              Confirmar Remoção
            </button>
          </>
        }
      >
        <div className="p-5">
          <p className="prose-copy text-sm" style={{ color: 'var(--muted-2)' }}>
            Deseja remover o ambiente <strong style={{ color: 'var(--ink)' }}>{env.name}</strong>?
          </p>
        </div>
      </TechnicalDialog>
    </div>
  );
}

export default function EnvironmentsPage({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const toast = useToast();
  const { user } = useAuth();
  const canWrite = user?.role !== 'viewer';

  const [showForm, setShowForm] = useState(false);
  const [newName, setNewName] = useState('');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['environments', projectId],
    queryFn: () => environmentsApi.list(projectId),
  });
  const envs: EnvironmentDto[] = data?.data?.items || [];

  const create = useMutation({
    mutationFn: () => environmentsApi.create(projectId, { name: newName, variables: [] }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['environments', projectId] });
      toast.success('Ambiente criado');
      setNewName('');
      setShowForm(false);
    },
    onError: (err) => toast.error(extractApiError(err, 'Erro ao criar ambiente')),
  });

  return (
    <div className="page-shell-wide page-transition">
      <header className="page-header">
        <div className="space-y-1 min-w-0">
          <span className="oc-eyebrow">Análise &amp; DevOps · Configuração</span>
          <h1>Ambientes</h1>
          <p className="prose-copy text-sm" style={{ color: 'var(--muted-2)' }}>
            Gerencie variáveis e segredos por contexto de execução (dev, staging, produção).
          </p>
        </div>
        {canWrite && (
          <button type="button" className="btn-primary w-full sm:w-auto shrink-0" onClick={() => setShowForm((v) => !v)}>
            <Plus className="w-4 h-4" aria-hidden="true" /> Novo Ambiente
          </button>
        )}
      </header>

      <EphemeralProfileCard projectId={projectId} />

      {showForm && (
        <div className="oc-pane p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <input
            className="input flex-1 text-sm"
            placeholder="Nome do ambiente (ex: Produção, Staging, Dev)"
            value={newName}
            autoFocus
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && newName.trim()) create.mutate();
            }}
          />
          <button
            type="button"
            className="btn-primary text-xs"
            disabled={!newName.trim() || create.isPending}
            onClick={() => create.mutate()}
          >
            {create.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
            Criar
          </button>
          <button
            type="button"
            className="btn-secondary text-xs"
            onClick={() => {
              setShowForm(false);
              setNewName('');
            }}
          >
            Cancelar
          </button>
        </div>
      )}

      {isError ? (
        <div role="alert" className="oc-pane oc-alert-error">
          <span>Não foi possível consultar este módulo para o projeto selecionado.</span>
          <button type="button" className="btn-secondary min-h-8 py-1 px-2.5 text-xs" onClick={() => void refetch()}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> Tentar novamente
          </button>
        </div>
      ) : isLoading ? (
        <div className="oc-pane p-10 flex justify-center">
          <Loader2 className="w-5 h-5 animate-spin" style={{ color: 'var(--brand)' }} />
        </div>
      ) : envs.length === 0 ? (
        <div className="oc-pane p-12 text-center space-y-2">
          <Layers className="w-9 h-9 mx-auto" style={{ color: 'var(--muted)' }} />
          <p className="font-mono text-sm font-semibold">Nenhum ambiente criado</p>
          <p className="prose-copy text-xs" style={{ color: 'var(--muted-2)' }}>
            Crie ambientes para separar variáveis de dev, staging e produção.
          </p>
        </div>
      ) : (
        <div className="space-y-3 cv-auto">
          {envs.map((env) => (
            <EnvCard key={env.id} env={env} projectId={projectId} canWrite={canWrite} />
          ))}
        </div>
      )}
    </div>
  );
}
