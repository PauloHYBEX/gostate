import { useState } from 'react';
import { Loader2, Play, RefreshCw } from 'lucide-react';
import TechnicalDialog from '@shared/components/TechnicalDialog';
import type { OnlineAgent } from './types';

export interface RunScriptOptions {
  agentId: string;
  browser: string;
  videoEnabled: boolean;
  screenshotEnabled: boolean;
}

export interface RunScriptDialogProps {
  open: boolean;
  onClose: () => void;
  scriptFilename?: string;
  agents: OnlineAgent[];
  dirty: boolean;
  isPending: boolean;
  onRun: (options: RunScriptOptions) => void;
}

export function RunScriptDialog({
  open,
  onClose,
  scriptFilename,
  agents,
  dirty,
  isPending,
  onRun,
}: RunScriptDialogProps) {
  const [agentId, setAgentId] = useState('');
  const [browser, setBrowser] = useState('chromium');
  const [videoEnabled, setVideoEnabled] = useState(false);
  const [screenshotEnabled, setScreenshotEnabled] = useState(true);

  function handleSubmit() {
    onRun({ agentId, browser, videoEnabled, screenshotEnabled });
  }

  return (
    <TechnicalDialog
      open={open}
      onClose={onClose}
      size="sm"
      eyebrow={scriptFilename || 'Execução'}
      title="Executar Script"
      footer={
        <>
          <button type="button" className="btn-secondary text-xs" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="btn-primary text-xs" onClick={handleSubmit} disabled={isPending}>
            {isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            Executar
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <div>
          <label className="text-xs text-[var(--text-muted)] mb-1 block">Agente</label>
          <select className="input w-full" value={agentId} onChange={(e) => setAgentId(e.target.value)}>
            <option value="">Auto (qualquer disponível)</option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} — online
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="text-xs text-[var(--text-muted)] mb-1 block">Browser</label>
          <select className="input w-full" value={browser} onChange={(e) => setBrowser(e.target.value)}>
            <option value="chromium">Chromium</option>
            <option value="firefox">Firefox</option>
            <option value="webkit">WebKit (Safari)</option>
          </select>
        </div>
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={videoEnabled}
            onChange={(e) => setVideoEnabled(e.target.checked)}
            className="w-4 h-4 rounded"
          />
          <span className="text-sm text-[var(--text)]">Gravar vídeo (.webm)</span>
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={screenshotEnabled}
            onChange={(e) => setScreenshotEnabled(e.target.checked)}
            className="w-4 h-4 rounded"
          />
          <span className="text-sm text-[var(--text)]">Capturar screenshots automáticos</span>
        </label>
        {dirty && (
          <div className="flex items-center gap-2 p-3 rounded-lg bg-amber-500/10 border border-amber-500/20">
            <RefreshCw className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
            <p className="text-xs text-amber-400">O script será executado com as alterações não salvas</p>
          </div>
        )}
      </div>
    </TechnicalDialog>
  );
}
