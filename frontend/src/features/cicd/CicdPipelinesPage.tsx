import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { extractApiError } from '@shared/formatters';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../components/Toast';
import { API_BASE } from '../../lib/api';
import { getSharedSocket, useThrottledQueryInvalidation } from '../../lib/socket';
import { cicdApi, type CicdBatch } from './api';
import PipelineConfigGenerator, { PLATFORMS, buildPipelineSnippet, type PlatformId } from './PipelineConfigGenerator';
import CiBatchesHistoryTable from './CiBatchesHistoryTable';

export default function CicdPipelinesPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const { user } = useAuth();
  const canWrite = user?.role !== 'viewer';

  const [platform, setPlatform] = useState<PlatformId>('github');
  const [projectId, setProjectId] = useState('');
  const [targetType, setTargetType] = useState<'plan' | 'suite'>('plan');
  const [targetId, setTargetId] = useState('');
  const [environmentId, setEnvironmentId] = useState('');
  const [maxParallel, setMaxParallel] = useState(3);
  const [customToken, setCustomToken] = useState('');
  const [newTokenName, setNewTokenName] = useState('');
  const [revealedToken, setRevealedToken] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const projectsQuery = useQuery({
    queryKey: ['cicd-projects'],
    queryFn: async () => (await cicdApi.listProjects()).data.projects || [],
  });
  const projects = projectsQuery.data || [];

  useEffect(() => {
    if (!projectId && projects.length > 0) setProjectId(projects[0].id);
  }, [projects, projectId]);

  const suitesQuery = useQuery({
    queryKey: ['cicd-suites', projectId],
    queryFn: async () => (await cicdApi.listSuites(projectId)).data.suites || [],
    enabled: Boolean(projectId),
  });
  const plansQuery = useQuery({
    queryKey: ['cicd-plans', projectId],
    queryFn: async () => (await cicdApi.listTestPlans(projectId)).data.items || [],
    enabled: Boolean(projectId),
  });
  const envsQuery = useQuery({
    queryKey: ['cicd-envs', projectId],
    queryFn: async () => (await cicdApi.listEnvironments(projectId)).data.items || [],
    enabled: Boolean(projectId),
  });
  const tokensQuery = useQuery({
    queryKey: ['cicd-tokens'],
    queryFn: async () => (await cicdApi.listTokens()).data.tokens || [],
    retry: false,
  });
  const batchesQuery = useQuery({
    queryKey: ['cicd-batches'],
    queryFn: async () => (await cicdApi.listBatches()).data,
    refetchInterval: (q) => {
      const list = q.state.data?.batches || [];
      const hasActive = list.some((b: CicdBatch) => b.status === 'running' || b.status === 'queued');
      return hasActive && !getSharedSocket()?.connected ? 6000 : false;
    },
    retry: false,
  });

  useThrottledQueryInvalidation(['batch:update', 'exec:finished'], [['cicd-batches']], 800);

  const suites = suitesQuery.data || [];
  const plans = plansQuery.data || [];
  const envs = envsQuery.data || [];

  useEffect(() => {
    if (targetType === 'plan' && plans.length > 0 && !plans.some((p) => p.id === targetId)) {
      setTargetId(plans[0].id);
    } else if (targetType === 'suite' && suites.length > 0 && !suites.some((s) => s.id === targetId)) {
      setTargetId(suites[0].id);
    }
  }, [targetType, plans, suites, targetId]);

  const createTokenMutation = useMutation({
    mutationFn: () => cicdApi.createToken(newTokenName.trim() || `CI-${platform}-${new Date().toISOString().slice(0, 10)}`),
    onSuccess: (res) => {
      setRevealedToken(res.data.raw_token);
      setCustomToken(res.data.raw_token);
      setNewTokenName('');
      qc.invalidateQueries({ queryKey: ['cicd-tokens'] });
      toast.success('Token CI/CD gerado. Copie-o agora — ele não será exibido novamente.');
    },
    onError: () => toast.error('Não foi possível criar o token CI/CD.'),
  });

  const triggerMutation = useMutation({
    mutationFn: () =>
      cicdApi.trigger({
        project_id: projectId,
        ...(targetType === 'plan' ? { test_plan_id: targetId } : { suite_id: targetId }),
        ...(environmentId ? { environment_id: environmentId } : {}),
        max_parallel: maxParallel,
        ci_provider: platform,
        label: `Disparo CI (${platform})`,
      }),
    onSuccess: (res) => {
      toast.success(`Lote CI disparado (${res.data.totalItems} testes, ${maxParallel}x paralelo)`);
      qc.invalidateQueries({ queryKey: ['cicd-batches'] });
    },
    onError: (err) => toast.error(extractApiError(err, 'Erro ao disparar lote CI/CD')),
  });

  const effectiveBaseUrl = useMemo(() => {
    if (API_BASE && API_BASE.startsWith('http')) return API_BASE.replace(/\/$/, '');
    if (typeof window !== 'undefined') return window.location.origin;
    return '';
  }, []);

  const currentPlatformMeta = PLATFORMS.find((p) => p.id === platform)!;
  const generatedSnippet = useMemo(
    () =>
      buildPipelineSnippet({
        platform,
        baseUrl: effectiveBaseUrl,
        projectId,
        targetType,
        targetId,
        environmentId,
        maxParallel,
        tokenValue: customToken.trim(),
      }),
    [platform, effectiveBaseUrl, projectId, targetType, targetId, environmentId, maxParallel, customToken]
  );

  const badgeUrl = projectId ? `${effectiveBaseUrl}/api/cicd/badges/${encodeURIComponent(projectId)}.svg` : '';
  const badgeMarkdown = badgeUrl ? `![goState QA](${badgeUrl})` : '';
  const junitUrlExample = `${effectiveBaseUrl}/api/cicd/batches/<BATCH_ID>/junit.xml`;

  const copyText = (key: string, value: string) => {
    navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleDownloadJunit = async (batchId: string) => {
    try {
      const res = await cicdApi.downloadJunitXml(batchId);
      const blob = new Blob([res.data], { type: 'application/xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `gostate-batch-${batchId.slice(0, 8)}-junit.xml`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      toast.error('Não foi possível baixar o relatório JUnit XML.');
    }
  };

  return (
    <div className="page-shell-wide space-y-6">
      <header className="page-header">
        <div className="min-w-0 space-y-1">
          <span className="oc-eyebrow">Automação Contínua · Pipelines</span>
          <h1 className="text-[var(--text)]">Integrações CI/CD &amp; JUnit</h1>
          <p className="text-sm prose-copy text-[var(--text-muted)]">
            Configure o pipeline da sua equipe em segundos, gere badges SVG de status e acompanhe lotes disparados por CI/CD.
          </p>
        </div>
        <button type="button" onClick={() => void batchesQuery.refetch()} className="btn-secondary shrink-0">
          <RefreshCw className="w-4 h-4" />
          <span>Atualizar lotes</span>
        </button>
      </header>

      <PipelineConfigGenerator
        platform={platform}
        setPlatform={setPlatform}
        projectId={projectId}
        onProjectChange={(id) => {
          setProjectId(id);
          setTargetId('');
          setEnvironmentId('');
        }}
        projects={projects}
        targetType={targetType}
        onTargetTypeChange={(t) => {
          setTargetType(t);
          setTargetId('');
        }}
        targetId={targetId}
        setTargetId={setTargetId}
        plans={plans}
        suites={suites}
        environmentId={environmentId}
        setEnvironmentId={setEnvironmentId}
        envs={envs}
        maxParallel={maxParallel}
        setMaxParallel={setMaxParallel}
        canWrite={canWrite}
        tokensCount={(tokensQuery.data || []).length}
        newTokenName={newTokenName}
        setNewTokenName={setNewTokenName}
        onCreateToken={() => createTokenMutation.mutate()}
        createTokenPending={createTokenMutation.isPending}
        revealedToken={revealedToken}
        customToken={customToken}
        setCustomToken={setCustomToken}
        onTrigger={() => triggerMutation.mutate()}
        triggerPending={triggerMutation.isPending}
        copiedKey={copiedKey}
        onCopy={copyText}
        generatedSnippet={generatedSnippet}
        currentPlatformMeta={currentPlatformMeta}
        junitUrlExample={junitUrlExample}
        badgeUrl={badgeUrl}
        badgeMarkdown={badgeMarkdown}
      />

      <CiBatchesHistoryTable
        batches={batchesQuery.data?.batches || []}
        isPending={batchesQuery.isPending}
        isError={batchesQuery.isError}
        onRefetch={() => void batchesQuery.refetch()}
        onDownloadJunit={(id) => void handleDownloadJunit(id)}
      />
    </div>
  );
}
