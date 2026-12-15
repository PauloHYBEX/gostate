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
    <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-slate-950 text-slate-100">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/80 px-3.5 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <FileCode2 className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
          <span className="truncate font-mono text-xs text-slate-200">{filename}</span>
          {language && (
            <span className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] uppercase text-slate-400">
              {language}
            </span>
          )}
          <span className="font-mono text-[11px] text-slate-500 tabular-nums">
            {lines.length} linhas
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700 transition-colors cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copiado' : 'Copiar'}
          </button>
          {showDownload && (
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Baixar
            </button>
          )}
        </div>
      </div>
      <div className="overflow-auto font-mono text-xs leading-6" style={{ maxHeight }}>
        <table className="w-full border-collapse">
          <tbody>
            {lines.map((line, idx) => (
              <tr key={idx} className="hover:bg-slate-900/60">
                <td className="w-11 select-none border-r border-slate-800/80 px-2.5 text-right text-[11px] text-slate-600 tabular-nums align-top">
                  {idx + 1}
                </td>
                <td className="whitespace-pre px-3 text-slate-200 align-top">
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
