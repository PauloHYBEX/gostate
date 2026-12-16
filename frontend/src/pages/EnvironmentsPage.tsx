import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { environmentsApi } from '../lib/api';
import { Plus, Trash2, Save, Eye, EyeOff, Loader2, Layers, X } from 'lucide-react';
import { useToast } from '../components/Toast';
import EphemeralProfileCard from '../features/ephemeral-environments/EphemeralProfileCard';

interface EnvVar {
  key: string;
  value: string;
  secret: boolean;
}

function VarRow({
  v,
  onChange,
  onRemove,
}: {
  v: EnvVar;
  onChange: (updated: EnvVar) => void;
  onRemove: () => void;
}) {
  const [showVal, setShowVal] = useState(false);
  return (
    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
      <input
        className="input flex-1 min-w-[120px] text-xs font-mono py-1.5"
        placeholder="CHAVE"
        aria-label="Chave da variável"
        value={v.key}
        onChange={(e) => onChange({ ...v, key: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '') })}
      />
      <input
        className="input flex-1 min-w-[120px] text-xs font-mono py-1.5"
        placeholder="valor"
        aria-label="Valor da variável"
        type={v.secret && !showVal ? 'password' : 'text'}
        value={v.value}
        onChange={(e) => onChange({ ...v, value: e.target.value })}
      />
      <button
        type="button"
        className="btn-ghost p-1.5"
        onClick={() => setShowVal((s) => !s)}
        title={showVal ? 'Ocultar' : 'Mostrar'}
      >
        {showVal ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
      </button>
      <label className="flex items-center gap-1.5 cursor-pointer flex-shrink-0" title="Marcar como secret (mascarado)">
        <input
          type="checkbox"
          className="accent-[#dc2626]"
          checked={v.secret}
          onChange={(e) => onChange({ ...v, secret: e.target.checked })}
        />
        <span className="font-mono text-xs" style={{ color: 'var(--muted)' }}>secret</span>
      </label>
      <button
        type="button"
        className="btn-ghost p-1.5 hover:text-[var(--brand)] flex-shrink-0"
        onClick={onRemove}
        title="Remover variável"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

function EnvCard({ env, projectId }: { env: any; projectId: string }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [vars, setVars] = useState<EnvVar[]>(env.variables || []);
  const [dirty, setDirty] = useState(false);

  const update = useMutation({
    mutationFn: () => environmentsApi.update(projectId, env.id, { name: env.name, variables: vars }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['environments', projectId] });
      setDirty(false);
      toast.success('Ambiente salvo');
    },
    onError: () => toast.error('Erro ao salvar ambiente'),
  });

  const remove = useMutation({
    mutationFn: () => environmentsApi.remove(projectId, env.id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['environments', projectId] });
      toast.success('Ambiente removido');
    },
    onError: () => toast.error('Erro ao remover ambiente'),
  });

  const addVar = () => {
    setVars((v) => [...v, { key: '', value: '', secret: false }]);
    setDirty(true);
  };
  const changeVar = (i: number, updated: EnvVar) => {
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
            onClick={() => {
              if (confirm(`Remover ambiente "${env.name}"?`)) remove.mutate();
            }}
            title="Remover ambiente"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="p-4 space-y-2.5">
        <div className="hidden sm:grid grid-cols-[1fr_1fr_28px_80px_28px] gap-2 px-0.5 font-mono text-[10px] uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
          <span>Chave</span>
          <span>Valor</span>
          <span />
          <span />
          <span />
        </div>
        {vars.length === 0 ? (
          <p className="font-mono text-xs py-2 text-center" style={{ color: 'var(--muted)' }}>
            Nenhuma variável. Clique em "+ Variável" para adicionar.
          </p>
        ) : (
          vars.map((v, i) => <VarRow key={i} v={v} onChange={(u) => changeVar(i, u)} onRemove={() => removeVar(i)} />)
        )}

        <button
          type="button"
          className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold pt-1 cursor-pointer hover:underline"
          style={{ color: 'var(--cyan)' }}
          onClick={addVar}
        >
          <Plus className="w-3.5 h-3.5" /> Variável
        </button>
      </div>
    </div>
  );
}

export default function EnvironmentsPage({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const toast = useToast();

  const [showForm, setShowForm] = useState(false);
  const [newName, setNewName] = useState('');

  const { data, isLoading, isError } = useQuery({
    queryKey: ['environments', projectId],
    queryFn: () => environmentsApi.list(projectId!),
  });
  const envs: any[] = data?.data?.items || [];

  const create = useMutation({
    mutationFn: () => environmentsApi.create(projectId!, { name: newName, variables: [] }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['environments', projectId] });
      toast.success('Ambiente criado');
      setNewName('');
      setShowForm(false);
    },
    onError: () => toast.error('Erro ao criar ambiente'),
  });

  return (
    <div className="page-shell-wide page-transition">
      <header className="page-header">
        <div className="space-y-1 min-w-0">
          <span className="oc-eyebrow">Análise & DevOps · Configuração</span>
          <h1>Ambientes</h1>
          <p className="prose-copy text-sm" style={{ color: 'var(--muted-2)' }}>
            Gerencie variáveis e segredos por contexto de execução (dev, staging, produção).
          </p>
        </div>
        <button type="button" className="btn-primary w-full sm:w-auto shrink-0" onClick={() => setShowForm((v) => !v)}>
          <Plus className="w-4 h-4" aria-hidden="true" /> Novo Ambiente
        </button>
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
        <p role="alert" className="oc-pane p-4 font-mono text-xs" style={{ color: 'var(--brand)' }}>
          Não foi possível consultar este módulo para o projeto selecionado.
        </p>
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
            <EnvCard key={env.id} env={env} projectId={projectId!} />
          ))}
        </div>
      )}
    </div>
  );
}
