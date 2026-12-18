import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileImage,
  FileText,
  Film,
  HardDrive,
  Loader2,
  Search,
} from 'lucide-react';
import { formatBytes, formatDate } from '@shared';
import { adminApi, API_BASE, ArtifactItem } from '../../api';
import { useThrottledQueryInvalidation } from '../../lib/socket';

const ARTIFACT_PAGE_SIZE = 15;

export function ArtifactsLedgerSection() {
  const [typeFilter, setTypeFilter] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);

  const {
    data: artifactsRes,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['admin-artifacts', typeFilter, page],
    queryFn: () =>
      adminApi.listArtifacts({
        type: typeFilter || undefined,
        limit: ARTIFACT_PAGE_SIZE,
        offset: page * ARTIFACT_PAGE_SIZE,
      }),
  });

  useThrottledQueryInvalidation(
    ['batch:update', 'exec:finished'],
    [['admin-artifacts'], ['admin-overview']],
    800
  );

  const artifacts: ArtifactItem[] = artifactsRes?.data?.artifacts || [];
  const totalArtifacts: number = artifactsRes?.data?.total ?? artifacts.length;
  const totalBytes: number =
    artifactsRes?.data?.total_size_bytes ??
    artifacts.reduce((acc, a) => acc + (a.size_bytes || 0), 0);

  const visibleArtifacts = search.trim()
    ? artifacts.filter(
        (a) =>
          a.filename?.toLowerCase().includes(search.trim().toLowerCase()) ||
          a.execution_id?.toLowerCase().includes(search.trim().toLowerCase())
      )
    : artifacts;

  const totalPages = Math.max(1, Math.ceil(totalArtifacts / ARTIFACT_PAGE_SIZE));

  return (
    <section className="space-y-3">
      <div className="surface-bar flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <HardDrive className="h-4 w-4" style={{ color: 'var(--brand)' }} aria-hidden="true" />
          <div>
            <h2 className="font-mono text-sm font-semibold" style={{ color: 'var(--ink)' }}>
              Inventário de Artefatos
            </h2>
            <p className="font-mono text-xs tabular-nums" style={{ color: 'var(--muted-2)' }}>
              {totalArtifacts.toLocaleString('pt-BR')} arquivo(s) · {formatBytes(totalBytes)} em disco
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2"
              style={{ color: 'var(--muted)' }}
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Filtrar artefatos"
              className="input !min-h-9 !pl-8 text-xs sm:w-56"
              placeholder="Nome ou ID execução..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <select
            aria-label="Filtrar por tipo de artefato"
            className="input !min-h-9 !w-auto text-xs"
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value);
              setPage(0);
            }}
          >
            <option value="">Todos os tipos</option>
            <option value="screenshot">Screenshot</option>
            <option value="video">Vídeo</option>
            <option value="trace">Trace</option>
            <option value="log">Log</option>
          </select>
        </div>
      </div>

      <div className="table-shell">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-sm">
            <thead>
              <tr>
                <th className="table-th">Arquivo</th>
                <th className="table-th">Tipo</th>
                <th className="table-th">Tamanho</th>
                <th className="table-th">Execução</th>
                <th className="table-th">Criado em</th>
                <th className="table-th text-right">Abrir</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center font-mono text-xs" style={{ color: 'var(--muted-2)' }}>
                    <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" aria-hidden="true" />
                    CARREGANDO ARTEFATOS...
                  </td>
                </tr>
              ) : isError ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6">
                    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 text-xs" style={{ color: 'var(--brand)' }}>
                      <span className="flex items-center gap-2">
                        <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Não foi possível carregar o inventário de artefatos.</span>
                      </span>
                      <button type="button" className="btn-secondary !min-h-8 text-xs" onClick={() => refetch()}>
                        Tentar novamente
                      </button>
                    </div>
                  </td>
                </tr>
              ) : visibleArtifacts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center font-mono text-xs" style={{ color: 'var(--muted)' }}>
                    Nenhum artefato encontrado para os filtros aplicados.
                  </td>
                </tr>
              ) : (
                visibleArtifacts.map((a) => {
                  const isImage = /\.(png|jpg|jpeg|gif|webp)$/i.test(a.filename || '');
                  const isVideo = /\.(mp4|webm|mov)$/i.test(a.filename || '');
                  const Icon = isImage ? FileImage : isVideo ? Film : FileText;
                  return (
                    <tr key={a.id} className="table-row">
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <Icon className="h-4 w-4 shrink-0" style={{ color: 'var(--cyan)' }} aria-hidden="true" />
                          <span className="max-w-xs truncate font-mono text-xs" style={{ color: 'var(--ink)' }} title={a.filename}>
                            {a.filename}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="status-pill" data-tone={a.type === 'video' ? 'warning' : 'primary'}>
                          {a.type || 'arquivo'}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs tabular-nums" style={{ color: 'var(--muted-2)' }}>
                        {formatBytes(a.size_bytes)}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs" style={{ color: 'var(--brand)' }}>
                        #{(a.execution_id || '').slice(0, 8)}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs tabular-nums" style={{ color: 'var(--muted-2)' }}>
                        {formatDate(a.created_at)}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <a
                          href={`${API_BASE}${a.url}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-ghost !px-2.5 !py-1 text-xs"
                        >
                          <span>Visualizar</span>
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div
            className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3"
            style={{ borderColor: 'var(--hair)' }}
          >
            <span className="font-mono text-xs tabular-nums" style={{ color: 'var(--muted-2)' }}>
              Página {page + 1} de {totalPages}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                className="btn-secondary !min-h-8 !px-2.5 text-xs"
                disabled={page === 0}
                onClick={() => setPage((p) => p - 1)}
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Anterior</span>
              </button>
              <button
                type="button"
                className="btn-secondary !min-h-8 !px-2.5 text-xs"
                disabled={page >= totalPages - 1}
                onClick={() => setPage((p) => p + 1)}
              >
                <span>Próxima</span>
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
