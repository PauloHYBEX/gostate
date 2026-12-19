import { useState } from 'react';
import { Code2, Loader2, Video } from 'lucide-react';
import TechnicalDialog from '@shared/components/TechnicalDialog';
import { normalizeRecordedScript } from '../../lib/scriptNormalizer';
import { useToast } from '../../components/Toast';
import type { ProjectItem } from './types';

export interface RecorderImportDialogProps {
  open: boolean;
  onClose: () => void;
  projects: ProjectItem[];
  isPending: boolean;
  onImport: (
    params: { projectId: string; filename: string; content: string; changesCount: number },
    onSuccess: () => void
  ) => void;
}

export function RecorderImportDialog({
  open,
  onClose,
  projects,
  isPending,
  onImport,
}: RecorderImportDialogProps) {
  const toast = useToast();
  const [url, setUrl] = useState('https://');
  const [projectId, setProjectId] = useState('');
  const [name, setName] = useState('');
  const [pasted, setPasted] = useState('');
  const [normalize, setNormalize] = useState(true);
  const [preview, setPreview] = useState('');
  const [changes, setChanges] = useState<string[]>([]);

  const codegenCommand = `npx playwright codegen ${url !== 'https://' ? url : 'https://sua-url.com'}`;

  function handlePasteChange(value: string) {
    setPasted(value);
    if (normalize && value.trim()) {
      const result = normalizeRecordedScript(value, { testName: name.trim() });
      setPreview(result.content);
      setChanges(result.changes);
      return;
    }
    setPreview(value);
    setChanges([]);
  }

  function handleNormalizeToggle(checked: boolean) {
    setNormalize(checked);
    if (checked && pasted.trim()) {
      const result = normalizeRecordedScript(pasted, { testName: name.trim() });
      setPreview(result.content);
      setChanges(result.changes);
    } else {
      setPreview(pasted);
      setChanges([]);
    }
  }

  function handleSubmit() {
    if (!pasted.trim() || !name.trim() || !projectId) return;
    const trimmedName = name.trim();
    const filename = trimmedName.endsWith('.spec.js') ? trimmedName : `${trimmedName}.spec.js`;
    const normalized = normalize
      ? normalizeRecordedScript(pasted.trim(), { testName: trimmedName })
      : { content: pasted.trim(), changes: [] as string[] };

    onImport(
      {
        projectId,
        filename,
        content: normalized.content,
        changesCount: normalized.changes.length,
      },
      () => {
        setPasted('');
        setName('');
        setPreview('');
        setChanges([]);
      }
    );
  }

  function handleCopyCommand() {
    navigator.clipboard.writeText(codegenCommand).catch(() => {
      toast.error('Não foi possível copiar o comando');
    });
  }

  return (
    <TechnicalDialog
      open={open}
      onClose={onClose}
      size="lg"
      eyebrow="[03] Recorder & Diagnóstico"
      title="Playwright Recorder"
      footer={
        <>
          <button type="button" className="btn-secondary text-xs" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn-primary text-xs"
            onClick={handleSubmit}
            disabled={!pasted.trim() || !name.trim() || !projectId || isPending}
          >
            {isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Code2 className="w-3.5 h-3.5" />}
            Importar Gravação
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            Como gravar
          </p>
          <ol className="space-y-2">
            <li className="text-sm flex gap-2" style={{ color: 'var(--text)' }}>
              <span className="text-[var(--primary)] font-bold flex-shrink-0">1.</span>
              <span>Abra um terminal e execute o comando abaixo para iniciar o gravador:</span>
            </li>
            <div className="font-mono text-xs rounded-lg px-3 py-2 select-all cursor-text flex items-center justify-between gap-2 bg-[#050505] border border-[var(--border)] text-emerald-300">
              <code>{codegenCommand}</code>
              <button
                type="button"
                className="text-[#9ca3af] hover:text-white transition-colors flex-shrink-0"
                onClick={handleCopyCommand}
                title="Copiar comando"
              >
                <Video className="w-3.5 h-3.5" />
              </button>
            </div>
            <li className="text-sm flex gap-2" style={{ color: 'var(--text)' }}>
              <span className="text-[var(--primary)] font-bold flex-shrink-0">2.</span>
              <span>Realize as ações no browser. O Playwright gera o código automaticamente na janela do Recorder.</span>
            </li>
            <li className="text-sm flex gap-2" style={{ color: 'var(--text)' }}>
              <span className="text-[var(--primary)] font-bold flex-shrink-0">3.</span>
              <span>Copie o código gerado e cole abaixo para importar como script.</span>
            </li>
          </ol>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-xs text-[var(--text-muted)] mb-1 block">URL alvo (para o comando)</label>
            <input
              className="input w-full font-mono text-sm"
              placeholder="https://sua-url.com"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
          </div>
          <div>
            <label className="text-xs text-[var(--muted-2)] mb-1 block">Nome do script</label>
            <input
              className="input w-full font-mono"
              placeholder="gravacao.spec.js"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
        </div>

        <div>
          <label className="text-xs text-[var(--muted-2)] mb-1 block">Projeto</label>
          <select className="input w-full" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
            <option value="">Selecione um projeto...</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="text-xs text-[var(--muted-2)] mb-1 block">Cole o código gerado pelo Recorder</label>
          <textarea
            className="w-full h-40 font-mono text-xs rounded-xl px-3 py-2.5 resize-none outline-none"
            style={{ background: '#050505', border: '1px solid var(--hair)', color: '#22c55e', lineHeight: '1.4' }}
            placeholder={`const { test, expect } = require('@playwright/test');\n\ntest('test', async ({ page }) => {\n  // código gerado pelo playwright codegen...\n});`}
            value={pasted}
            onChange={(e) => handlePasteChange(e.target.value)}
            spellCheck={false}
          />
        </div>

        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={normalize}
            onChange={(e) => handleNormalizeToggle(e.target.checked)}
            className="w-4 h-4 rounded accent-[#dc2626]"
          />
          <span className="text-sm" style={{ color: 'var(--text)' }}>
            Normalizar código automaticamente ao importar
          </span>
        </label>

        {(changes.length > 0 || preview) && (
          <div className="space-y-3">
            {changes.length > 0 && (
              <div
                className="rounded-xl p-3 space-y-2"
                style={{ background: 'var(--surface-2)', border: '1px solid var(--border)' }}
              >
                <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                  Melhorias detectadas
                </p>
                <div className="space-y-1">
                  {changes.map((change, idx) => (
                    <p key={`${change}-${idx}`} className="text-xs" style={{ color: 'var(--text)' }}>
                      - {change}
                    </p>
                  ))}
                </div>
              </div>
            )}
            {preview && preview !== pasted && (
              <div>
                <label className="text-xs text-[var(--muted-2)] mb-1 block">Prévia normalizada</label>
                <textarea
                  className="w-full h-36 font-mono text-xs rounded-xl px-3 py-2.5 resize-none outline-none"
                  style={{ background: '#050505', border: '1px solid var(--hair)', color: '#22d3ee', lineHeight: '1.4' }}
                  value={preview}
                  readOnly
                  spellCheck={false}
                />
              </div>
            )}
          </div>
        )}
      </div>
    </TechnicalDialog>
  );
}
