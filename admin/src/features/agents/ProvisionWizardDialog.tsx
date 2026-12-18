import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { CheckCircle2, Loader2, Terminal } from 'lucide-react';
import { TechnicalDialog, extractApiError } from '@shared';
import { agentsApi, AgentRecord, HostType, ProvisionCommands } from '../../api';
import { buildFallbackCommands, defaultBackendUrlFor, WizardTab } from './agentCommands';
import { ProvisionWizardConfigureStep } from './ProvisionWizardConfigureStep';
import { ProvisionWizardConnectStep } from './ProvisionWizardConnectStep';

export interface ProvisionWizardDialogProps {
  open: boolean;
  initialResult?: {
    agent: AgentRecord;
    token: string;
    commands?: ProvisionCommands;
    backendUrl?: string;
  } | null;
  liveAgents: AgentRecord[];
  onClose: () => void;
  onProvisioned: () => void;
}

export function ProvisionWizardDialog({
  open,
  initialResult,
  liveAgents,
  onClose,
  onProvisioned,
}: ProvisionWizardDialogProps) {
  const [step, setStep] = useState<'configure' | 'connect'>(initialResult ? 'connect' : 'configure');
  const [name, setName] = useState('');
  const [hostType, setHostType] = useState<HostType>('kiri');
  const [maxConcurrent, setMaxConcurrent] = useState(3);
  const [browsers, setBrowsers] = useState<string[]>(['chromium']);
  const [backendUrl, setBackendUrl] = useState(() => defaultBackendUrlFor('kiri'));
  const [error, setError] = useState('');

  const [provisioned, setProvisioned] = useState<{
    agent: AgentRecord;
    token: string;
    commands: ProvisionCommands;
  } | null>(() => {
    if (!initialResult) return null;
    const cmds =
      initialResult.commands ||
      buildFallbackCommands(
        initialResult.agent,
        initialResult.token,
        initialResult.backendUrl || defaultBackendUrlFor((initialResult.agent.host_type as HostType) || 'docker')
      );
    return { agent: initialResult.agent, token: initialResult.token, commands: cmds };
  });

  const [activeTab, setActiveTab] = useState<WizardTab>(
    (initialResult?.agent?.host_type as WizardTab) || 'kiri'
  );
  const [subVariant, setSubVariant] = useState<string>('default');

  const handleHostChange = (next: HostType) => {
    setHostType(next);
    setBackendUrl(defaultBackendUrlFor(next));
  };

  const toggleBrowser = (b: string) => {
    setBrowsers((prev) =>
      prev.includes(b) ? (prev.length > 1 ? prev.filter((x) => x !== b) : prev) : [...prev, b]
    );
  };

  const provision = useMutation({
    mutationFn: () =>
      agentsApi.provision({
        name: name.trim(),
        host_type: hostType,
        max_concurrent: maxConcurrent,
        browsers,
        backend_url: backendUrl.trim() || undefined,
      }),
    onSuccess: (res) => {
      const { agent, token, commands } = res.data;
      setProvisioned({
        agent,
        token,
        commands: commands || buildFallbackCommands(agent, token, backendUrl),
      });
      setActiveTab(hostType);
      setSubVariant('default');
      setStep('connect');
      onProvisioned();
    },
    onError: (err: unknown) => {
      setError(extractApiError(err, 'Falha ao provisionar agente.'));
    },
  });

  const liveMatch = provisioned ? liveAgents.find((a) => a.id === provisioned.agent.id) : undefined;
  const isConnectedNow = Boolean(liveMatch && liveMatch.status !== 'offline');

  return (
    <TechnicalDialog
      open={open}
      onClose={onClose}
      eyebrow={step === 'configure' ? 'Passo 1 de 2 · Configurar nó' : 'Passo 2 de 2 · Conectar agente'}
      title={step === 'configure' ? 'Conectar Novo Agente / VPS' : `Instalar "${provisioned?.agent.name || ''}"`}
      size="xl"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[11px]" style={{ color: 'var(--muted-2)' }}>
            {step === 'configure'
              ? 'O token gerado será exibido uma única vez.'
              : 'Você pode ajustar paralelismo ou drenar o nó a qualquer momento.'}
          </span>
          <div className="flex items-center gap-2">
            {step === 'configure' ? (
              <>
                <button type="button" className="btn-secondary" onClick={onClose}>
                  Cancelar
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={!name.trim() || provision.isPending}
                  onClick={() => {
                    setError('');
                    provision.mutate();
                  }}
                >
                  {provision.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Terminal className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>Provisionar e Gerar Comandos</span>
                </button>
              </>
            ) : (
              <button type="button" className="btn-primary" onClick={onClose}>
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>Concluir</span>
              </button>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-5 p-5">
        {step === 'configure' ? (
          <ProvisionWizardConfigureStep
            name={name}
            onNameChange={setName}
            hostType={hostType}
            onHostTypeChange={handleHostChange}
            maxConcurrent={maxConcurrent}
            onMaxConcurrentChange={setMaxConcurrent}
            browsers={browsers}
            onToggleBrowser={toggleBrowser}
            backendUrl={backendUrl}
            onBackendUrlChange={setBackendUrl}
            error={error}
          />
        ) : provisioned ? (
          <ProvisionWizardConnectStep
            provisioned={provisioned}
            isConnectedNow={isConnectedNow}
            activeTab={activeTab}
            onTabChange={setActiveTab}
            subVariant={subVariant}
            onSubVariantChange={setSubVariant}
          />
        ) : null}
      </div>
    </TechnicalDialog>
  );
}
