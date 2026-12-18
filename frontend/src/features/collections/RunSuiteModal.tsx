import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Loader2, PlayCircle } from 'lucide-react';
import TechnicalDialog from '@shared/components/TechnicalDialog';
import { extractApiError } from '@shared/formatters';
import { agentsApi, testcasesApi, type Execution } from '../../lib/api';
import { execEngineApi } from '../executions/api';

interface AgentSummary {
  id: string;
  status: string;
}

interface TestCaseSummary {
  id: string;
  title: string;
}

export default function RunSuiteModal({
  projectId,
  suiteId,
  suiteName,
  onClose,
}: {
  projectId: string;
  suiteId: string;
  suiteName: string;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const { data: agentsData } = useQuery({ queryKey: ['agents'], queryFn: () => agentsApi.list() });
  const { data: tcsData } = useQuery({ queryKey: ['testcases', suiteId], queryFn: () => testcasesApi.list(suiteId) });
  const agents = ((agentsData?.data?.agents || []) as AgentSummary[]).filter((a) => a.status !== 'offline');
  const tcs = (tcsData?.data?.test_cases || []) as TestCaseSummary[];

  const [browsers, setBrowsers] = useState('chromium');
  const [maxParallel, setMaxParallel] = useState(3);
  const [video, setVideo] = useState(true);
  const [screenshot, setScreenshot] = useState(true);
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<{ id: string; title: string }[]>([]);
  const [error, setError] = useState('');

  const handleRun = async () => {
    if (tcs.length === 0) return;
    setRunning(true);
    setError('');
    try {
      const batchRes = await execEngineApi.createBatch({
        project_id: projectId,
        suite_id: suiteId,
        label: `Suíte: ${suiteName}`,
        max_parallel: maxParallel,
        browsers: [browsers],
        video_enabled: video,
        screenshot_enabled: screenshot,
        trigger_source: 'suite',
      });
      const created = ((batchRes.data.executions || []) as Execution[]).map((ex) => ({
        id: ex.id,
        title: ex.tc_title || tcs.find((t) => t.id === ex.test_case_id)?.title || `#${ex.id.slice(0, 8)}`,
      }));
      setResults(created);
    } catch (err) {
      setError(extractApiError(err, 'Erro ao disparar lote paralelo'));
    } finally {
      setRunning(false);
    }
  };

  return (
    <TechnicalDialog
      open
      onClose={onClose}
      eyebrow="Execução em Lote"
      title={`Suíte: ${suiteName} (${tcs.length})`}
      size="sm"
      footer={
        results.length === 0 ? (
          <>
            <button type="button" className="btn-secondary" onClick={onClose}>
              Cancelar
            </button>
            <button type="button" className="btn-primary" disabled={running || tcs.length === 0} onClick={handleRun}>
              {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <PlayCircle className="w-4 h-4" />}
              {running ? 'Disparando...' : `Executar ${tcs.length} caso${tcs.length !== 1 ? 's' : ''}`}
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn-secondary" onClick={onClose}>
              Fechar
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                onClose();
                navigate('/executions');
              }}
            >
              Ver Execuções
            </button>
          </>
        )
      }
    >
      <div className="p-5 space-y-3.5">
        {results.length === 0 ? (
          <>
            <div>
              <label className="oc-label">Navegador</label>
              <select className="input" value={browsers} onChange={(e) => setBrowsers(e.target.value)}>
                <option value="chromium">Chromium</option>
                <option value="firefox">Firefox</option>
                <option value="webkit">WebKit (Safari)</option>
              </select>
            </div>
            <div>
              <div className="flex items-center justify-between font-mono text-xs mb-1">
                <span>Paralelismo simultâneo</span>
                <span className="font-bold tabular-nums" style={{ color: 'var(--cyan)' }}>
                  {maxParallel}x
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={10}
                value={maxParallel}
                onChange={(e) => setMaxParallel(Number(e.target.value))}
                className="w-full accent-[#dc2626]"
              />
            </div>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={video} onChange={(e) => setVideo(e.target.checked)} className="w-4 h-4 accent-[#dc2626]" />
              <span className="text-sm">Gravar vídeo das execuções (.webm)</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={screenshot} onChange={(e) => setScreenshot(e.target.checked)} className="w-4 h-4 accent-[#dc2626]" />
              <span className="text-sm">Capturar capturas de tela automáticas</span>
            </label>
            {agents.length === 0 && (
              <p className="font-mono text-xs" style={{ color: 'var(--amber)' }}>
                Nenhum agente online. Inicie um agente primeiro.
              </p>
            )}
            {tcs.length === 0 && (
              <p className="font-mono text-xs" style={{ color: 'var(--muted)' }}>
                Esta suíte não possui casos de teste.
              </p>
            )}
            {error && (
              <p className="font-mono text-xs" style={{ color: 'var(--brand)' }}>
                {error}
              </p>
            )}
          </>
        ) : (
          <div className="space-y-1.5">
            <p className="font-mono text-xs mb-2" style={{ color: 'var(--muted)' }}>
              {results.length} execução{results.length !== 1 ? 'ões' : ''} criada{results.length !== 1 ? 's' : ''}:
            </p>
            {results.map((r) => (
              <button
                key={r.id}
                type="button"
                className="w-full text-left px-3 py-2 rounded-[4px] border border-[var(--hair)] hover:bg-[var(--deep)] transition-colors flex items-center gap-2 cursor-pointer"
                onClick={() => {
                  onClose();
                  navigate(`/executions/${r.id}`);
                }}
              >
                <PlayCircle className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--emerald)' }} />
                <span className="font-mono text-xs truncate">{r.title}</span>
                <span className="font-mono text-[11px] ml-auto" style={{ color: 'var(--muted)' }}>
                  #{r.id.slice(0, 8)}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </TechnicalDialog>
  );
}
