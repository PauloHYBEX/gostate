import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Bot, Box, Loader2, Plus } from 'lucide-react';
import { TechnicalDialog, extractApiError } from '@shared';
import {
  agentsApi,
  AgentRecord,
  HostType,
  PatchAgentPayload,
  ProvisionCommands,
} from '../api';
import { useThrottledQueryInvalidation } from '../lib/socket';
import { useToast } from '../components/Toast';
import { defaultBackendUrlFor } from '../features/agents/agentCommands';
import { ProvisionWizardDialog } from '../features/agents/ProvisionWizardDialog';
import { AgentCard } from '../features/agents/AgentCard';

export default function AgentsPage() {
  const qc = useQueryClient();
  const { notify } = useToast();
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardInitial, setWizardInitial] = useState<{
    agent: AgentRecord;
    token: string;
    commands?: ProvisionCommands;
    backendUrl?: string;
  } | null>(null);
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<AgentRecord | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-agents'],
    queryFn: () => agentsApi.list(),
  });
  const agents: AgentRecord[] = data?.data?.agents || [];

  useThrottledQueryInvalidation(
    ['agent:online', 'agent:offline', 'agent:capacity', 'pulse:update'],
    [['admin-agents'], ['admin-overview']],
    800
  );

  const fleetTotals = useMemo(() => {
    let online = 0;
    let busy = 0;
    let draining = 0;
    let activeSlots = 0;
    let maxConcurrent = 0;
    for (const a of agents) {
      if (a.status === 'online') online++;
      if (a.status === 'busy') busy++;
      if (a.draining) draining++;
      activeSlots += Number(a.active_slots || 0);
      if (a.status !== 'offline') {
        maxConcurrent += Number(a.max_concurrent ?? a.capabilities?.max_concurrent ?? 3);
      }
    }
    return { online, busy, draining, activeSlots, maxConcurrent };
  }, [agents]);

  const patchAgent = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: PatchAgentPayload }) =>
      agentsApi.patch(id, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-agents'] });
      qc.invalidateQueries({ queryKey: ['admin-overview'] });
    },
    onError: (err: unknown) => {
      notify(extractApiError(err, 'Erro ao atualizar agente.'), 'error');
    },
  });

  const removeAgent = useMutation({
    mutationFn: (id: string) => agentsApi.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-agents'] });
      qc.invalidateQueries({ queryKey: ['admin-overview'] });
      setConfirmDelete(null);
      notify('Agente revogado e removido da frota.', 'info');
    },
    onError: (err: unknown) => {
      notify(extractApiError(err, 'Erro ao remover agente.'), 'error');
    },
  });

  const checkStatus = async (id: string) => {
    setCheckingId(id);
    try {
      const res = await agentsApi.checkStatus(id);
      const { status, changed, message } = res.data;
      notify(message || `Status verificado: ${status}`, changed ? 'info' : 'success');
      qc.invalidateQueries({ queryKey: ['admin-agents'] });
    } catch (err: unknown) {
      notify(extractApiError(err, 'Erro ao verificar status do agente.'), 'error');
    } finally {
      setCheckingId(null);
    }
  };

  const reconnectWithNewToken = async (agent: AgentRecord) => {
    try {
      const res = await agentsApi.regenerateToken(agent.id);
      setWizardInitial({
        agent,
        token: res.data.token,
        backendUrl: defaultBackendUrlFor((agent.host_type as HostType) || 'docker'),
      });
      setWizardOpen(true);
      notify('Novo token gerado para reconexão.', 'info');
    } catch (err: unknown) {
      notify(extractApiError(err, 'Erro ao gerar novo token do agente.'), 'error');
    }
  };

  return (
    <div className="admin-page">
      <ProvisionWizardDialog
        key={wizardInitial?.agent.id || (wizardOpen ? 'new-wizard' : 'closed')}
        open={wizardOpen}
        initialResult={wizardInitial}
        liveAgents={agents}
        onClose={() => {
          setWizardOpen(false);
          setWizardInitial(null);
        }}
        onProvisioned={() => {
          qc.invalidateQueries({ queryKey: ['admin-agents'] });
          qc.invalidateQueries({ queryKey: ['admin-overview'] });
        }}
      />

      <TechnicalDialog
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        eyebrow="Revogação"
        title="Revogar e remover agente"
        size="sm"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setConfirmDelete(null)}>
              Cancelar
            </button>
            <button
              type="button"
              className="btn-danger"
              disabled={removeAgent.isPending}
              onClick={() => confirmDelete && removeAgent.mutate(confirmDelete.id)}
            >
              {removeAgent.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              <span>Revogar agente</span>
            </button>
          </>
        }
      >
        {confirmDelete && (
          <div className="flex items-start gap-3 p-5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" style={{ color: 'var(--brand)' }} aria-hidden="true" />
            <p className="text-sm leading-relaxed" style={{ color: 'var(--muted-2)' }}>
              Remover <strong style={{ color: 'var(--ink)' }}>{confirmDelete.name}</strong> invalidará seu token
              imediatamente. Execuções históricas serão preservadas.
            </p>
          </div>
        )}
      </TechnicalDialog>

      <header className="page-header">
        <div>
          <span className="eyebrow">Orquestração de Nós · T5</span>
          <h1 className="mt-1.5 flex items-center gap-2.5">
            <Bot className="h-5 w-5 shrink-0" style={{ color: 'var(--brand)' }} aria-hidden="true" />
            <span>Frota de Agentes</span>
          </h1>
          <p className="prose-copy mt-1 text-sm" style={{ color: 'var(--muted-2)' }}>
            Provisione máquinas locais (Kiri), containers Docker ou VPS remotas e ajuste slots paralelos em tempo real.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link to="/containers" className="btn-secondary">
            <Box className="h-4 w-4" aria-hidden="true" />
            <span>Containers & Efêmeros</span>
          </Link>
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              setWizardInitial(null);
              setWizardOpen(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Conectar Novo Agente / VPS</span>
          </button>
        </div>
      </header>

      <div className="oc-ribbon">
        <div>
          <p className="eyebrow">Nós Cadastrados</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
            {agents.length}
          </p>
        </div>
        <div>
          <p className="eyebrow">Disponíveis / Ocupados</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums" style={{ color: 'var(--emerald)' }}>
            {fleetTotals.online}{' '}
            <span className="text-sm font-normal" style={{ color: 'var(--muted-2)' }}>
              / {fleetTotals.busy} busy
            </span>
          </p>
        </div>
        <div>
          <p className="eyebrow">Slots em Uso</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums" style={{ color: 'var(--cyan)' }}>
            {fleetTotals.activeSlots}{' '}
            <span className="text-sm font-normal" style={{ color: 'var(--muted-2)' }}>
              / {fleetTotals.maxConcurrent}
            </span>
          </p>
        </div>
        <div>
          <p className="eyebrow">Em Dreno (Pausados)</p>
          <p
            className="mt-1 font-mono text-2xl font-bold tabular-nums"
            style={{ color: fleetTotals.draining > 0 ? 'var(--amber)' : 'var(--muted)' }}
          >
            {fleetTotals.draining}
          </p>
        </div>
      </div>

      {isLoading ? (
        <div className="oc-pane flex items-center justify-center gap-2 py-16 font-mono text-xs" style={{ color: 'var(--muted-2)' }}>
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          <span>CARREGANDO FROTA DE AGENTES...</span>
        </div>
      ) : isError ? (
        <div role="alert" className="oc-pane flex flex-wrap items-center justify-between gap-3 p-5">
          <div className="flex items-center gap-2 text-sm" style={{ color: 'var(--brand)' }}>
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Não foi possível listar os agentes.</span>
          </div>
          <button type="button" className="btn-secondary" onClick={() => refetch()}>
            Tentar novamente
          </button>
        </div>
      ) : agents.length === 0 ? (
        <div className="oc-pane space-y-3 p-12 text-center">
          <Bot className="mx-auto h-10 w-10" style={{ color: 'var(--muted)' }} aria-hidden="true" />
          <div>
            <p className="font-mono text-sm font-semibold" style={{ color: 'var(--ink)' }}>
              Nenhum agente conectado à frota
            </p>
            <p className="mx-auto mt-1 max-w-md text-xs" style={{ color: 'var(--muted-2)' }}>
              Use o assistente para gerar um comando pronto para Kiri (Windows), Docker Compose, VPS Linux ou Node.js.
            </p>
          </div>
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              setWizardInitial(null);
              setWizardOpen(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Conectar primeiro agente</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {agents.map((agent, idx) => (
            <AgentCard
              key={agent.id}
              agent={agent}
              index={idx}
              patchPending={patchAgent.isPending}
              checking={checkingId === agent.id}
              onPatch={(id, payload) => patchAgent.mutateAsync({ id, payload })}
              onCheckStatus={checkStatus}
              onReconnect={reconnectWithNewToken}
              onRequestDelete={setConfirmDelete}
            />
          ))}
        </div>
      )}
    </div>
  );
}
