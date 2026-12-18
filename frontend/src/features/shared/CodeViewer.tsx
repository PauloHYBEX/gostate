import { useState } from 'react';
import { Check, Copy, Download, FileCode2 } from 'lucide-react';

export default function CodeViewer({
  code,
  filename = 'script.spec.mjs',
  language,
  maxHeight = '520px',
  showDownload = true,
}: {
  code: string;
  filename?: string;
  language?: string;
  maxHeight?: string;
  showDownload?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = () => {
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const lines = code.split('\n');

  return (
    <div className="overflow-hidden rounded-[6px] border border-[var(--hair)] bg-[var(--pane-solid)] text-[var(--ink)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--hair)] bg-[var(--deep)] px-3.5 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <FileCode2 className="w-4 h-4 shrink-0" style={{ color: 'var(--cyan)' }} aria-hidden="true" />
          <span className="truncate font-mono text-xs text-[var(--ink)]">{filename}</span>
          {language && (
            <span className="oc-role-badge">
              {language}
            </span>
          )}
          <span className="font-mono text-[11px] text-[var(--muted)] tabular-nums">
            {lines.length} linhas
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            className="btn-secondary min-h-7 px-2.5 py-1 text-xs"
          >
            {copied ? <Check className="w-3.5 h-3.5" style={{ color: 'var(--emerald)' }} /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copiado' : 'Copiar'}
          </button>
          {showDownload && (
            <button
              type="button"
              onClick={handleDownload}
              className="btn-secondary min-h-7 px-2.5 py-1 text-xs"
            >
              <Download className="w-3.5 h-3.5" />
              Baixar
            </button>
          )}
        </div>
      </div>
      <div className="overflow-auto font-mono text-xs leading-6 bg-[var(--deep)]" style={{ maxHeight }}>
        <table className="w-full border-collapse">
          <tbody>
            {lines.map((line, idx) => (
              <tr key={idx} className="hover:bg-[var(--surface-3)]">
                <td className="w-11 select-none border-r border-[var(--hair)] px-2.5 text-right text-[11px] text-[var(--muted)] tabular-nums align-top">
                  {idx + 1}
                </td>
                <td className="whitespace-pre px-3 text-[var(--ink)] align-top">
                  {line || ' '}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
