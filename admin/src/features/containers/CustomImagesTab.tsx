import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { AlertTriangle, Hammer, HardDrive, Loader2 } from 'lucide-react';
import { formatBytes, formatDateTime, extractApiError } from '@shared';
import { containersApi, ContainerImageInfo } from '../../api';
import { useToast } from '../../components/Toast';
import { parseEnvLines, parsePackages } from './containerUtils';

export interface CustomImagesTabProps {
  runtimeAvailable: boolean;
  baseImages: readonly string[];
  images: ContainerImageInfo[];
  loading: boolean;
  error: boolean;
  onRefetch: () => void;
  onBuilt: () => void;
}

export function CustomImagesTab({
  runtimeAvailable,
  baseImages,
  images,
  loading,
  error,
  onRefetch,
  onBuilt,
}: CustomImagesTabProps) {
  const { notify } = useToast();
  const [buildBase, setBuildBase] = useState('node:20-slim');
  const [buildTag, setBuildTag] = useState('gostate-custom:latest');
  const [buildPackages, setBuildPackages] = useState('');
  const [buildEnv, setBuildEnv] = useState('');
  const [buildLogs, setBuildLogs] = useState<string[] | null>(null);

  const selectedBase = baseImages.includes(buildBase) ? buildBase : baseImages[0] || 'node:20-slim';

  const buildImage = useMutation({
    mutationFn: () =>
      containersApi.buildCustomImage({
        base_image: selectedBase,
        tag: buildTag.trim(),
        npm_packages: parsePackages(buildPackages),
        env: buildEnv.trim() ? parseEnvLines(buildEnv) : undefined,
      }),
    onSuccess: (res) => {
      setBuildLogs(res.data.logs || []);
      onBuilt();
      notify(`Imagem ${res.data.imageTag} construída com sucesso.`);
    },
    onError: (err: unknown) => {
      notify(extractApiError(err, 'Falha ao construir imagem customizada.'), 'error');
    },
  });

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
      <form
        className="oc-pane overflow-hidden lg:col-span-1"
        onSubmit={(e) => {
          e.preventDefault();
          buildImage.mutate();
        }}
      >
        <div className="oc-pane-head">
          <span className="flex items-center gap-2">
            <Hammer className="h-3.5 w-3.5" style={{ color: 'var(--amber)' }} aria-hidden="true" />
            <span>BUILD CUSTOMIZADO</span>
          </span>
        </div>

        <div className="space-y-3.5 p-4">
          <div>
            <label htmlFor="build-base" className="field-label mb-1">
              Imagem base permitida
            </label>
            <p className="field-hint mb-1.5">
              Apenas imagens base auditadas podem ser estendidas. Pacotes npm são instalados com{' '}
              <code className="font-mono">--ignore-scripts</code> e tag gerada como{' '}
              <code className="font-mono">gostate-custom:*</code>.
            </p>
            <select
              id="build-base"
              className="input font-mono text-xs"
              value={selectedBase}
              onChange={(e) => setBuildBase(e.target.value)}
            >
              {baseImages.map((img) => (
                <option key={img} value={img}>
                  {img}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="build-tag" className="field-label mb-1">
              Tag da nova imagem
            </label>
            <input
              id="build-tag"
              className="input font-mono text-xs"
              value={buildTag}
              onChange={(e) => setBuildTag(e.target.value)}
              required
            />
          </div>

          <div>
            <label htmlFor="build-pkgs" className="field-label mb-1">
              Pacotes npm extras (opcional)
            </label>
            <p className="field-hint mb-1">Separados por vírgula ou espaço (ex: axios, zod).</p>
            <input
              id="build-pkgs"
              className="input font-mono text-xs"
              placeholder="axios, dayjs"
              value={buildPackages}
              onChange={(e) => setBuildPackages(e.target.value)}
            />
          </div>

          <div>
            <label htmlFor="build-env" className="field-label mb-1">
              Variáveis padrão (CHAVE=valor)
            </label>
            <textarea
              id="build-env"
              rows={3}
              className="input font-mono text-xs"
              placeholder="NODE_ENV=production"
              value={buildEnv}
              onChange={(e) => setBuildEnv(e.target.value)}
            />
          </div>

          <button
            type="submit"
            className="btn-primary w-full"
            disabled={!runtimeAvailable || !buildTag.trim() || buildImage.isPending}
          >
            {buildImage.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Hammer className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{buildImage.isPending ? 'Construindo...' : 'Executar Build'}</span>
          </button>

          {buildLogs && buildLogs.length > 0 && (
            <pre className="code-block max-h-48 overflow-auto p-3 text-[11px] leading-relaxed">
              {buildLogs.join('\n')}
            </pre>
          )}
        </div>
      </form>

      <div className="table-shell lg:col-span-2">
        <div className="oc-pane-head">
          <span>IMAGENS LOCAIS DISPONÍVEIS</span>
          <HardDrive className="h-3.5 w-3.5" style={{ color: 'var(--muted)' }} aria-hidden="true" />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-sm">
            <thead>
              <tr>
                <th className="table-th">Tags</th>
                <th className="table-th">ID</th>
                <th className="table-th">Tamanho</th>
                <th className="table-th">Criada em</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={4} className="px-4 py-10 text-center font-mono text-xs" style={{ color: 'var(--muted-2)' }}>
                    CARREGANDO IMAGENS...
                  </td>
                </tr>
              ) : error ? (
                <tr>
                  <td colSpan={4} className="px-4 py-6">
                    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 text-xs" style={{ color: 'var(--brand)' }}>
                      <span className="flex items-center gap-2">
                        <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Erro ao listar imagens locais do runtime.</span>
                      </span>
                      <button type="button" className="btn-secondary !min-h-8 text-xs" onClick={onRefetch}>
                        Tentar novamente
                      </button>
                    </div>
                  </td>
                </tr>
              ) : images.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-10 text-center font-mono text-xs" style={{ color: 'var(--muted)' }}>
                    Nenhuma imagem retornada pelo runtime.
                  </td>
                </tr>
              ) : (
                images.map((img) => (
                  <tr key={img.id} className="table-row">
                    <td className="px-4 py-2.5">
                      <div className="flex flex-wrap gap-1">
                        {(img.tags?.length ? img.tags : ['<none>']).map((t) => (
                          <span key={t} className="oc-role-badge" data-tone="cyan">
                            {t}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs" style={{ color: 'var(--muted-2)' }}>
                      {img.id.replace('sha256:', '').slice(0, 12)}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs tabular-nums" style={{ color: 'var(--ink)' }}>
                      {formatBytes(img.sizeBytes)}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs tabular-nums" style={{ color: 'var(--muted-2)' }}>
                      {formatDateTime(img.created)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
