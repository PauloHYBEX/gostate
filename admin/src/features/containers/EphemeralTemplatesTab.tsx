import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { AlertTriangle, Clock, Cpu, Layers, Loader2, Plus, Trash2 } from 'lucide-react';
import { extractApiError } from '@shared';
import { containersApi, EphemeralTemplate } from '../../api';
import { useToast } from '../../components/Toast';
import { parsePackages } from './containerUtils';

export interface EphemeralTemplatesTabProps {
  allowedImages: string[];
  templates: EphemeralTemplate[];
  loading: boolean;
  error: boolean;
  onRefetch: () => void;
  onMutated: () => void;
}

export function EphemeralTemplatesTab({
  allowedImages,
  templates,
  loading,
  error,
  onRefetch,
  onMutated,
}: EphemeralTemplatesTabProps) {
  const { notify } = useToast();
  const [tplName, setTplName] = useState('');
  const [tplDesc, setTplDesc] = useState('');
  const [tplBase, setTplBase] = useState('gostate-agent:local');
  const [tplPackages, setTplPackages] = useState('');
  const [tplMemory, setTplMemory] = useState(1024);
  const [tplTtl, setTplTtl] = useState(300);

  const effectiveBase = allowedImages.includes(tplBase) ? tplBase : allowedImages[0] || 'gostate-agent:local';

  const createTemplate = useMutation({
    mutationFn: () =>
      containersApi.createTemplate({
        name: tplName.trim(),
        description: tplDesc.trim() || undefined,
        base_image: effectiveBase,
        npm_packages: parsePackages(tplPackages),
        memory_mb: tplMemory,
        ttl_seconds: tplTtl,
      }),
    onSuccess: () => {
      setTplName('');
      setTplDesc('');
      setTplPackages('');
      onMutated();
      notify('Template efêmero criado.');
    },
    onError: (err: unknown) => {
      notify(extractApiError(err, 'Erro ao criar template efêmero.'), 'error');
    },
  });

  const deleteTemplate = useMutation({
    mutationFn: (id: string) => containersApi.deleteTemplate(id),
    onSuccess: () => {
      onMutated();
      notify('Template removido.', 'info');
    },
    onError: (err: unknown) => {
      notify(extractApiError(err, 'Erro ao remover template.'), 'error');
    },
  });

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
      <form
        className="oc-pane overflow-hidden"
        onSubmit={(e) => {
          e.preventDefault();
          createTemplate.mutate();
        }}
      >
        <div className="oc-pane-head">
          <span className="flex items-center gap-2">
            <Layers className="h-3.5 w-3.5" style={{ color: 'var(--brand)' }} aria-hidden="true" />
            <span>NOVO TEMPLATE EFÊMERO</span>
          </span>
        </div>

        <div className="space-y-3.5 p-4">
          <div>
            <label htmlFor="tpl-name" className="field-label mb-1">
              Nome do template
            </label>
            <input
              id="tpl-name"
              className="input"
              placeholder="Ex: Runner Playwright 1GB"
              value={tplName}
              onChange={(e) => setTplName(e.target.value)}
              required
            />
          </div>

          <div>
            <label htmlFor="tpl-desc" className="field-label mb-1">
              Descrição (opcional)
            </label>
            <input
              id="tpl-desc"
              className="input"
              placeholder="Isolamento limpo por execução"
              value={tplDesc}
              onChange={(e) => setTplDesc(e.target.value)}
            />
          </div>

          <div>
            <label htmlFor="tpl-base" className="field-label mb-1">
              Imagem base (Allowlist)
            </label>
            <p className="field-hint mb-1.5">
              Restrito às imagens oficiais permitidas e builds locais{' '}
              <code className="font-mono">gostate-custom:*</code> para impedir execução de imagens arbitrárias.
            </p>
            <select
              id="tpl-base"
              className="input font-mono text-xs"
              value={effectiveBase}
              onChange={(e) => setTplBase(e.target.value)}
            >
              {allowedImages.map((img) => (
                <option key={img} value={img}>
                  {img}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="tpl-mem" className="field-label mb-1">
                RAM (MB)
              </label>
              <input
                id="tpl-mem"
                type="number"
                min={256}
                max={8192}
                step={128}
                className="input font-mono tabular-nums"
                value={tplMemory}
                onChange={(e) => setTplMemory(Math.max(256, Number(e.target.value) || 512))}
              />
            </div>
            <div>
              <label htmlFor="tpl-ttl" className="field-label mb-1">
                TTL (seg)
              </label>
              <input
                id="tpl-ttl"
                type="number"
                min={30}
                max={3600}
                className="input font-mono tabular-nums"
                value={tplTtl}
                onChange={(e) => setTplTtl(Math.max(30, Number(e.target.value) || 300))}
              />
            </div>
          </div>

          <div>
            <label htmlFor="tpl-pkgs" className="field-label mb-1">
              Pacotes npm (opcional)
            </label>
            <input
              id="tpl-pkgs"
              className="input font-mono text-xs"
              placeholder="axios, zod"
              value={tplPackages}
              onChange={(e) => setTplPackages(e.target.value)}
            />
          </div>

          <button
            type="submit"
            className="btn-primary w-full"
            disabled={!tplName.trim() || createTemplate.isPending}
          >
            {createTemplate.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Plus className="h-4 w-4" aria-hidden="true" />
            )}
            <span>Salvar Template</span>
          </button>
        </div>
      </form>

      <div className="space-y-3 lg:col-span-2">
        {loading ? (
          <div className="oc-pane flex items-center justify-center gap-2 py-12 font-mono text-xs" style={{ color: 'var(--muted-2)' }}>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>CARREGANDO TEMPLATES...</span>
          </div>
        ) : error ? (
          <div role="alert" className="oc-pane flex flex-wrap items-center justify-between gap-3 p-5">
            <div className="flex items-center gap-2 text-sm" style={{ color: 'var(--brand)' }}>
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Não foi possível carregar os templates efêmeros.</span>
            </div>
            <button type="button" className="btn-secondary" onClick={onRefetch}>
              Tentar novamente
            </button>
          </div>
        ) : templates.length === 0 ? (
          <div className="oc-pane space-y-2 p-10 text-center">
            <Layers className="mx-auto h-9 w-9" style={{ color: 'var(--muted)' }} aria-hidden="true" />
            <p className="font-mono text-sm font-semibold" style={{ color: 'var(--ink)' }}>
              Nenhum template cadastrado
            </p>
            <p className="text-xs" style={{ color: 'var(--muted-2)' }}>
              Crie templates reutilizáveis para padronizar memória, TTL e imagem de execuções efêmeras.
            </p>
          </div>
        ) : (
          <div className="oc-ledger divide-y" style={{ borderColor: 'var(--hair)' }}>
            {templates.map((t) => (
              <div key={t.id} className="flex flex-wrap items-center justify-between gap-4 p-4 hover:bg-[var(--deep)]">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-semibold" style={{ color: 'var(--ink)' }}>
                      {t.name}
                    </span>
                    <span className="oc-role-badge" data-tone="cyan">
                      {t.base_image}
                    </span>
                  </div>
                  {t.description && (
                    <p className="text-xs" style={{ color: 'var(--muted-2)' }}>
                      {t.description}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-3 font-mono text-xs tabular-nums" style={{ color: 'var(--muted-2)' }}>
                    <span className="flex items-center gap-1">
                      <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t.memory_mb} MB</span>
                    </span>
                    <span className="flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>TTL {t.ttl_seconds}s</span>
                    </span>
                    {t.npm_packages?.length > 0 && <span>npm: {t.npm_packages.join(', ')}</span>}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-ghost !p-2 hover:!text-[var(--brand)]"
                  aria-label={`Excluir template ${t.name}`}
                  onClick={() => deleteTemplate.mutate(t.id)}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
