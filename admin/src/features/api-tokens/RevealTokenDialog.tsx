import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Copy, Eye, EyeOff } from 'lucide-react';
import { TechnicalDialog } from '@shared';
import { API_BASE } from '../../api';

export function RevealTokenDialog({ rawToken, onClose }: { rawToken: string | null; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const [visible, setVisible] = useState(true);
  const apiOrigin = API_BASE || (typeof window !== 'undefined' ? window.location.origin : '');

  const copy = () => {
    if (!rawToken) return;
    navigator.clipboard.writeText(rawToken).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <TechnicalDialog
      open={Boolean(rawToken)}
      onClose={onClose}
      eyebrow="Exibição única"
      title="Token criado com sucesso"
      size="lg"
      footer={
        <button type="button" className="btn-primary" onClick={onClose}>
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          <span>Já copiei o token</span>
        </button>
      }
    >
      {rawToken && (
        <div className="space-y-4 p-5">
          <div
            className="flex items-start gap-2.5 rounded-[6px] border px-3.5 py-2.5 text-xs"
            style={{
              background: 'color-mix(in srgb, var(--amber) 12%, var(--pane-solid))',
              borderColor: 'color-mix(in srgb, var(--amber) 38%, var(--hair))',
              color: 'var(--amber)',
            }}
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Copie e armazene este segredo agora. Ele é salvo apenas como hash SHA-256 e não poderá ser exibido novamente.
            </span>
          </div>

          <div className="code-block overflow-hidden">
            <div
              className="flex items-center justify-between border-b px-3.5 py-2"
              style={{ borderColor: 'var(--hair)' }}
            >
              <span className="text-xs" style={{ color: 'var(--muted)' }}>
                Secret Token
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  className="btn-ghost !min-h-7 !px-2 text-xs"
                  onClick={() => setVisible((v) => !v)}
                >
                  {visible ? (
                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{visible ? 'Ocultar' : 'Mostrar'}</span>
                </button>
                <button
                  type="button"
                  className="btn-ghost !min-h-7 !px-2 text-xs"
                  style={{ color: copied ? 'var(--emerald)' : 'var(--brand)' }}
                  onClick={copy}
                >
                  {copied ? (
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{copied ? 'Copiado' : 'Copiar'}</span>
                </button>
              </div>
            </div>
            <div className="select-all break-all p-4 text-sm" style={{ color: 'var(--cyan)' }}>
              {visible ? rawToken : rawToken.slice(0, 12) + '•'.repeat(Math.max(0, rawToken.length - 12))}
            </div>
          </div>

          <div className="card-muted space-y-2 p-3.5 text-xs">
            <p className="font-mono font-semibold" style={{ color: 'var(--ink)' }}>
              Exemplo de uso em CI/CD
            </p>
            <pre className="code-block overflow-x-auto p-3 text-[11px] leading-relaxed">
{`curl -X POST ${apiOrigin}/api/cicd/trigger \\
  -H "Authorization: Bearer ${rawToken.slice(0, 16)}..." \\
  -H "Content-Type: application/json" \\
  -d '{"project_id":"...","max_parallel":3}'`}
            </pre>
          </div>
        </div>
      )}
    </TechnicalDialog>
  );
}
