import { useMemo, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Loader2, Play } from 'lucide-react';
import { TechnicalDialog, extractApiError } from '@shared';
import { containersApi, ContainerImageInfo, EphemeralTemplate } from '../../api';
import { isAllowlistedImage, parseEnvLines } from './containerUtils';

export interface SpawnContainerDialogProps {
  open: boolean;
  templates: EphemeralTemplate[];
  images: ContainerImageInfo[];
  allowlistedBaseImages: readonly string[];
  onClose: () => void;
  onSuccess: () => void;
  onError: (msg: string) => void;
}

export function SpawnContainerDialog({
  open,
  templates,
  images,
  allowlistedBaseImages,
  onClose,
  onSuccess,
  onError,
}: SpawnContainerDialogProps) {
  const [name, setName] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [image, setImage] = useState('gostate-agent:local');
  const [memoryMb, setMemoryMb] = useState(512);
  const [ttlSeconds, setTtlSeconds] = useState(600);
  const [envText, setEnvText] = useState('');

  const availableTags = useMemo(() => {
    const tags = new Set<string>(allowlistedBaseImages);
    for (const img of images) {
      for (const t of img.tags || []) {
        if (isAllowlistedImage(t, allowlistedBaseImages)) {
          tags.add(t);
        }
      }
    }
    return Array.from(tags);
  }, [images, allowlistedBaseImages]);

  const effectiveImage = availableTags.includes(image)
    ? image
    : availableTags[0] || 'gostate-agent:local';

  const spawn = useMutation({
    mutationFn: () =>
      containersApi.spawn({
        name: name.trim() || undefined,
        template_id: templateId || undefined,
        image: templateId ? undefined : effectiveImage,
        memory_mb: memoryMb,
        ttl_seconds: ttlSeconds,
        env: envText.trim() ? parseEnvLines(envText) : undefined,
      }),
    onSuccess: () => {
      onSuccess();
      onClose();
    },
    onError: (err: unknown) => {
      onError(extractApiError(err, 'Erro ao iniciar container.'));
    },
  });

  return (
    <TechnicalDialog
      open={open}
      onClose={onClose}
      eyebrow="Orquestração Kiri / Docker"
      title="Iniciar Novo Container"
      size="md"
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={spawn.isPending}
            onClick={() => spawn.mutate()}
          >
            {spawn.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="h-4 w-4" aria-hidden="true" />
            )}
            <span>Iniciar container</span>
          </button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-3.5 p-5 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="spawn-name" className="field-label mb-1">
            Nome do container (opcional)
          </label>
          <input
            id="spawn-name"
            className="input font-mono text-xs"
            placeholder="gostate-runner-custom"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="spawn-template" className="field-label mb-1">
            Template Efêmero (opcional)
          </label>
          <select
            id="spawn-template"
            className="input"
            value={templateId}
            onChange={(e) => setTemplateId(e.target.value)}
          >
            <option value="">Configuração manual por imagem</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.base_image} · {t.memory_mb} MB)
              </option>
            ))}
          </select>
        </div>

        {!templateId && (
          <div className="sm:col-span-2">
            <label htmlFor="spawn-image" className="field-label mb-1">
              Imagem Docker (Allowlist de Segurança)
            </label>
            <p className="field-hint mb-1.5">
              Por segurança do host e isolamento Kiri, apenas imagens oficiais verificadas (
              <code className="font-mono">gostate-agent:local</code>,{' '}
              <code className="font-mono">node:20-slim</code>,{' '}
              <code className="font-mono">node:22-slim</code>,{' '}
              <code className="font-mono">nginx:alpine</code>) e builds locais{' '}
              <code className="font-mono">gostate-custom:*</code> são permitidos.
            </p>
            <select
              id="spawn-image"
              className="input font-mono text-xs"
              value={effectiveImage}
              onChange={(e) => setImage(e.target.value)}
            >
              {availableTags.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label htmlFor="spawn-mem" className="field-label mb-1">
            Limite de RAM (MB)
          </label>
          <input
            id="spawn-mem"
            type="number"
            min={128}
            max={8192}
            step={128}
            className="input font-mono tabular-nums"
            value={memoryMb}
            onChange={(e) => setMemoryMb(Math.max(128, Number(e.target.value) || 512))}
          />
        </div>

        <div>
          <label htmlFor="spawn-ttl" className="field-label mb-1">
            TTL máximo (segundos)
          </label>
          <input
            id="spawn-ttl"
            type="number"
            min={30}
            max={86400}
            className="input font-mono tabular-nums"
            value={ttlSeconds}
            onChange={(e) => setTtlSeconds(Math.max(30, Number(e.target.value) || 600))}
          />
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="spawn-env" className="field-label mb-1">
            Variáveis de ambiente (CHAVE=valor, uma por linha)
          </label>
          <textarea
            id="spawn-env"
            rows={3}
            className="input font-mono text-xs"
            placeholder={'NODE_ENV=production\nLOG_LEVEL=info'}
            value={envText}
            onChange={(e) => setEnvText(e.target.value)}
          />
        </div>
      </div>
    </TechnicalDialog>
  );
}
