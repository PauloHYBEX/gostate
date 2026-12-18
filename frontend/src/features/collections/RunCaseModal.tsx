import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Loader2, Play } from 'lucide-react';
import TechnicalDialog from '@shared/components/TechnicalDialog';
import { extractApiError } from '@shared/formatters';
import { agentsApi, environmentsApi, executionsApi, type EnvironmentDto } from '../../lib/api';

interface AgentSummary {
  id: string;
  name: string;
  status: string;
}

export default function RunCaseModal({
  tcId,
  title,
  onClose,
  projectId,
}: {
  tcId: string;
  title: string;
  onClose: () => void;
  projectId?: string;
}) {
  const navigate = useNavigate();
  const { data } = useQuery({ queryKey: ['agents'], queryFn: () => agentsApi.list() });
  const { data: envsData } = useQuery({
    queryKey: ['environments', projectId],
    queryFn: () => environmentsApi.list(projectId!),
    enabled: Boolean(projectId),
  });
  const agents = ((data?.data?.agents || []) as AgentSummary[]).filter((a) => a.status !== 'offline');
  const envs = (envsData?.data?.items || []) as EnvironmentDto[];
  const [agentId, setAgentId] = useState('');
  const [browsers, setBrowsers] = useState('chromium');
  const [video, setVideo] = useState(true);
  const [screenshot, setScreenshot] = useState(true);
  const [envId, setEnvId] = useState('');

  const run = useMutation({
    mutationFn: () =>
      executionsApi.create({
        test_case_id: tcId,
        agent_id: agentId || undefined,
        browsers: [browsers],
        video_enabled: video,
        screenshot_enabled: screenshot,
        timeout: 60000,
        environment_id: envId || undefined,
      }),
    onSuccess: (res) => {
      onClose();
      navigate(`/executions/${res.data.execution.id}`);
    },
  });

  return (
    <TechnicalDialog
      open
      onClose={onClose}
      eyebrow="Execução"
      title={`Disparar: ${title}`}
      size="sm"
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="btn-primary" disabled={run.isPending} onClick={() => run.mutate()}>
            {run.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            {run.isPending ? 'Disparando...' : 'Executar'}
          </button>
        </>
      }
    >
      <div className="p-5 space-y-3.5">
        <div>
          <label className="oc-label">Agente</label>
          <select className="input" value={agentId} onChange={(e) => setAgentId(e.target.value)}>
            <option value="">Auto (qualquer disponível)</option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} — {a.status}
              </option>
            ))}
          </select>
          {agents.length === 0 && (
            <p className="font-mono text-xs mt-1" style={{ color: 'var(--amber)' }}>
              Nenhum agente online. Inicie um agente remoto primeiro.
            </p>
          )}
        </div>

        <div>
          <label className="oc-label">Navegador</label>
          <select className="input" value={browsers} onChange={(e) => setBrowsers(e.target.value)}>
            <option value="chromium">Chromium</option>
            <option value="firefox">Firefox</option>
            <option value="webkit">WebKit (Safari)</option>
          </select>
        </div>

        {envs.length > 0 && (
          <div>
            <label className="oc-label">Ambiente</label>
            <select className="input" value={envId} onChange={(e) => setEnvId(e.target.value)}>
              <option value="">Nenhum (sem variáveis de ambiente)</option>
              {envs.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name} ({e.variables?.length || 0} vars)
                </option>
              ))}
            </select>
          </div>
        )}

        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={video} onChange={(e) => setVideo(e.target.checked)} className="w-4 h-4 accent-[#dc2626]" />
          <span className="text-sm">Gravar vídeo (.webm)</span>
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={screenshot} onChange={(e) => setScreenshot(e.target.checked)} className="w-4 h-4 accent-[#dc2626]" />
          <span className="text-sm">Capturar capturas de tela automáticas</span>
        </label>

        {run.isError && (
          <p className="font-mono text-xs" style={{ color: 'var(--brand)' }}>
            {extractApiError(run.error, 'Erro ao disparar execução')}
          </p>
        )}
      </div>
    </TechnicalDialog>
  );
}
