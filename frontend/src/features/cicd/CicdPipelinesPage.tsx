import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  GitBranch,
  KeyRound,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Terminal,
  XCircle,
} from 'lucide-react';
import { useToast } from '../../components/Toast';
import { API_BASE } from '../../lib/api';
import { getSharedSocket, useThrottledQueryInvalidation } from '../../lib/socket';
import { navigateWithTransition } from '../../lib/viewTransition';
import { formatDate } from '../../lib/utils';
import CodeViewer from '../shared/CodeViewer';
import { cicdApi, type CicdBatch } from './api';

type PlatformId = 'github' | 'gitlab' | 'jenkins' | 'azure' | 'bitbucket' | 'circleci' | 'curl';

const PLATFORMS: { id: PlatformId; label: string; filename: string; lang: string }[] = [
  { id: 'github', label: 'GitHub Actions', filename: '.github/workflows/gostate-qa.yml', lang: 'yaml' },
  { id: 'gitlab', label: 'GitLab CI', filename: '.gitlab-ci.yml', lang: 'yaml' },
  { id: 'jenkins', label: 'Jenkins', filename: 'Jenkinsfile', lang: 'groovy' },
  { id: 'azure', label: 'Azure DevOps', filename: 'azure-pipelines.yml', lang: 'yaml' },
  { id: 'bitbucket', label: 'Bitbucket Pipelines', filename: 'bitbucket-pipelines.yml', lang: 'yaml' },
  { id: 'circleci', label: 'CircleCI', filename: '.circleci/config.yml', lang: 'yaml' },
  { id: 'curl', label: 'cURL / PowerShell', filename: 'trigger-gostate.sh / .ps1', lang: 'shell' },
];

function buildPipelineSnippet({
  platform,
  baseUrl,
  projectId,
  targetType,
  targetId,
  environmentId,
  maxParallel,
  tokenValue,
}: {
  platform: PlatformId;
  baseUrl: string;
  projectId: string;
  targetType: 'plan' | 'suite';
  targetId: string;
  environmentId: string;
  maxParallel: number;
  tokenValue: string;
}): string {
  const tokenPlaceholder = tokenValue || '$GOSTATE_API_TOKEN';
  const targetField = targetType === 'plan' ? `"test_plan_id": "${targetId || '<TEST_PLAN_ID>'}"` : `"suite_id": "${targetId || '<SUITE_ID>'}"`;
  const envLine = environmentId ? `, "environment_id": "${environmentId}"` : '';
  const bodyJson = `{"project_id": "${projectId || '<PROJECT_ID>'}", ${targetField}${envLine}, "max_parallel": ${maxParallel}, "ci_provider": "${platform}"}`;

  switch (platform) {
    case 'github':
      return `name: goState QA Gate
on:
  push:
    branches: [ main, develop ]
  pull_request:

jobs:
  e2e-regression:
    runs-on: ubuntu-latest
    steps:
      - name: Disparar suíte no goState (${maxParallel}x paralelo)
        run: |
          RESP=$(curl -sS -X POST "${baseUrl}/api/cicd/trigger" \\
            -H "Authorization: Bearer \${{ secrets.GOSTATE_TOKEN }}" \\
            -H "Content-Type: application/json" \\
            -d '${bodyJson}')
          echo "Respuesta: $RESP"
          BATCH_ID=$(echo "$RESP" | jq -r '.batchId')
          for i in $(seq 1 60); do
            STATUS=$(curl -sS "${baseUrl}/api/cicd/batches/$BATCH_ID" -H "Authorization: Bearer \${{ secrets.GOSTATE_TOKEN }}" | jq -r '.batch.status')
            echo "Status batch: $STATUS"
            [ "$STATUS" = "completed" ] || [ "$STATUS" = "cancelled" ] && break
            sleep 5
          done
          curl -sS "${baseUrl}/api/cicd/batches/$BATCH_ID/junit.xml" -H "Authorization: Bearer \${{ secrets.GOSTATE_TOKEN }}" -o gostate-junit.xml
      - name: Publicar JUnit XML
        uses: dorny/test-reporter@v1
        if: always()
        with:
          name: goState E2E Results
          path: gostate-junit.xml
          reporter: java-junit`;

    case 'gitlab':
      return `gostate_qa:
  stage: test
  image: curlimages/curl:latest
  script:
    - |
      RESP=$(curl -sS -X POST "${baseUrl}/api/cicd/trigger" \\
        -H "Authorization: Bearer \${GOSTATE_TOKEN}" \\
        -H "Content-Type: application/json" \\
        -d '${bodyJson}')
      BATCH_ID=$(echo "$RESP" | sed -n 's/.*"batchId":"\\([^"]*\\)".*/\\1/p')
      sleep 15
      curl -sS "${baseUrl}/api/cicd/batches/\${BATCH_ID}/junit.xml" -H "Authorization: Bearer \${GOSTATE_TOKEN}" -o gostate-junit.xml
  artifacts:
    when: always
    reports:
      junit: gostate-junit.xml`;

    case 'jenkins':
      return `pipeline {
  agent any
  environment {
    GOSTATE_URL = '${baseUrl}'
    GOSTATE_TOKEN = credentials('gostate-api-token')
  }
  stages {
    stage('goState QA Parallel Run') {
      steps {
        sh """
          RESP=\\$(curl -sS -X POST "\\$GOSTATE_URL/api/cicd/trigger" \\
            -H "Authorization: Bearer \\$GOSTATE_TOKEN" \\
            -H "Content-Type: application/json" \\
            -d '${bodyJson}')
          BATCH_ID=\\$(echo "\\$RESP" | python3 -c "import sys,json;print(json.load(sys.stdin)['batchId'])")
          sleep 15
          curl -sS "\\$GOSTATE_URL/api/cicd/batches/\\$BATCH_ID/junit.xml" -H "Authorization: Bearer \\$GOSTATE_TOKEN" -o gostate-junit.xml
        """
      }
    }
  }
  post {
    always {
      junit 'gostate-junit.xml'
    }
  }
}`;

    case 'azure':
      return `trigger:
  - main

pool:
  vmImage: 'ubuntu-latest'

steps:
  - script: |
      RESP=$(curl -sS -X POST "${baseUrl}/api/cicd/trigger" \\
        -H "Authorization: Bearer $(GOSTATE_TOKEN)" \\
        -H "Content-Type: application/json" \\
        -d '${bodyJson}')
      BATCH_ID=$(echo "$RESP" | jq -r '.batchId')
      sleep 15
      curl -sS "${baseUrl}/api/cicd/batches/$BATCH_ID/junit.xml" -H "Authorization: Bearer $(GOSTATE_TOKEN)" -o $(Build.ArtifactStagingDirectory)/gostate-junit.xml
    displayName: 'Executar goState QA (${maxParallel}x)'
  - task: PublishTestResults@2
    condition: always()
    inputs:
      testResultsFormat: 'JUnit'
      testResultsFiles: '$(Build.ArtifactStagingDirectory)/gostate-junit.xml'`;

    case 'bitbucket':
      return `pipelines:
  default:
    - step:
        name: goState QA Gate
        image: alpine/curl
        script:
          - apk add --no-cache jq
          - |
            RESP=$(curl -sS -X POST "${baseUrl}/api/cicd/trigger" \\
              -H "Authorization: Bearer $GOSTATE_TOKEN" \\
              -H "Content-Type: application/json" \\
              -d '${bodyJson}')
            BATCH_ID=$(echo "$RESP" | jq -r '.batchId')
            sleep 15
            curl -sS "${baseUrl}/api/cicd/batches/$BATCH_ID/junit.xml" -H "Authorization: Bearer $GOSTATE_TOKEN" -o test-reports/gostate-junit.xml`;

    case 'circleci':
      return `version: 2.1
jobs:
  gostate-qa:
    docker:
      - image: cimg/base:stable
    steps:
      - run:
          name: Disparar goState QA (${maxParallel}x)
          command: |
            RESP=$(curl -sS -X POST "${baseUrl}/api/cicd/trigger" \\
              -H "Authorization: Bearer \${GOSTATE_TOKEN}" \\
              -H "Content-Type: application/json" \\
              -d '${bodyJson}')
            BATCH_ID=$(echo "$RESP" | jq -r '.batchId')
            mkdir -p test-results
            sleep 15
            curl -sS "${baseUrl}/api/cicd/batches/$BATCH_ID/junit.xml" -H "Authorization: Bearer \${GOSTATE_TOKEN}" -o test-results/gostate-junit.xml
      - store_test_results:
          path: test-results
workflows:
  qa:
    jobs:
      - gostate-qa`;

    case 'curl':
      return `# === Bash (cURL) ===
curl -X POST "${baseUrl}/api/cicd/trigger" \\
  -H "Authorization: Bearer ${tokenPlaceholder}" \\
  -H "Content-Type: application/json" \\
  -d '${bodyJson}'

# === PowerShell 5.1+ ===
$headers = @{ Authorization = "Bearer ${tokenPlaceholder}"; "Content-Type" = "application/json" }
$body = '${bodyJson}'
$res = Invoke-RestMethod -Method Post -Uri "${baseUrl}/api/cicd/trigger" -Headers $headers -Body $body
$res | ConvertTo-Json -Depth 5
# Baixar JUnit XML:
# Invoke-WebRequest -Uri "${baseUrl}$($res.junitUrl)" -Headers $headers -OutFile "gostate-junit.xml"`;
  }
}

export default function CicdPipelinesPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();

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
    if (!projectId && projects.length > 0) {
      setProjectId(projects[0].id);
    }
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
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Erro ao disparar lote CI/CD'),
  });

  const effectiveBaseUrl = useMemo(() => {
    if (API_BASE && API_BASE.startsWith('http')) return API_BASE.replace(/\/$/, '');
    if (typeof window !== 'undefined') return window.location.origin;
    return 'http://localhost:4000';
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

  const batches: CicdBatch[] = batchesQuery.data?.batches || [];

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
        <button
          type="button"
          onClick={() => batchesQuery.refetch()}
          className="btn-secondary shrink-0"
        >
          <RefreshCw className="w-4 h-4" />
          <span>Atualizar lotes</span>
        </button>
      </header>

      {/* Step-by-Step Configurator */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] gap-5 items-start">
        <section aria-label="Configurador CI/CD" className="oc-pane overflow-hidden">
          <div className="oc-pane-head">
            <span>[01] CONFIGURADOR CI/CD</span>
            <span className="oc-role-badge" data-tone="amber">YAML / JUNIT</span>
          </div>
          <div className="p-4 sm:p-5 space-y-5">
          {/* Step 1: Platform */}
          <div className="space-y-2.5">
            <span className="text-xs font-bold uppercase tracking-wider text-[var(--primary)]">
              1. Escolha a plataforma CI/CD
            </span>
            <div className="flex flex-wrap gap-2">
              {PLATFORMS.map((p) => {
                const active = platform === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPlatform(p.id)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'border-[var(--primary)] bg-[var(--primary)]/15 text-[var(--text)]'
                        : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)] hover:text-[var(--text)]'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: Project, Target, Environment, Parallelism */}
          <div className="space-y-3 border-t border-[var(--border)] pt-4">
            <span className="text-xs font-bold uppercase tracking-wider text-[var(--primary)]">
              2. Alvo e paralelismo
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block text-xs font-medium text-[var(--text-muted)]">
                Projeto
                <select className="input mt-1" value={projectId} onChange={(e) => { setProjectId(e.target.value); setTargetId(''); setEnvironmentId(''); }}>
                  <option value="">Selecione um projeto</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>

              <div className="space-y-1">
                <span className="block text-xs font-medium text-[var(--text-muted)]">Tipo de Alvo</span>
                <div className="grid grid-cols-2 gap-1.5 mt-1">
                  <button
                    type="button"
                    onClick={() => { setTargetType('plan'); setTargetId(''); }}
                    className={`rounded-lg border py-2 text-xs font-semibold cursor-pointer ${
                      targetType === 'plan'
                        ? 'border-[var(--primary)] bg-[var(--primary)]/15 text-[var(--text)]'
                        : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)]'
                    }`}
                  >
                    Plano de Teste
                  </button>
                  <button
                    type="button"
                    onClick={() => { setTargetType('suite'); setTargetId(''); }}
                    className={`rounded-lg border py-2 text-xs font-semibold cursor-pointer ${
                      targetType === 'suite'
                        ? 'border-[var(--primary)] bg-[var(--primary)]/15 text-[var(--text)]'
                        : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)]'
                    }`}
                  >
                    Suíte / Coleção
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block text-xs font-medium text-[var(--text-muted)]">
                {targetType === 'plan' ? 'Plano de Teste' : 'Suíte / Coleção'}
                <select className="input mt-1" value={targetId} onChange={(e) => setTargetId(e.target.value)}>
                  <option value="">Selecione…</option>
                  {(targetType === 'plan' ? plans : suites).map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-xs font-medium text-[var(--text-muted)]">
                Ambiente (opcional)
                <select className="input mt-1" value={environmentId} onChange={(e) => setEnvironmentId(e.target.value)}>
                  <option value="">Padrão do projeto</option>
                  {envs.map((env) => (
                    <option key={env.id} value={env.id}>
                      {env.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--text-muted)]">Paralelismo simultâneo</span>
                <span className="font-mono font-bold text-[var(--primary)] tabular-nums">{maxParallel}x simultâneos</span>
              </div>
              <input
                type="range"
                min={1}
                max={10}
                value={maxParallel}
                onChange={(e) => setMaxParallel(Number(e.target.value))}
                className="w-full accent-[var(--action)]"
              />
              <div className="flex justify-between text-[10px] font-mono text-[var(--text-muted)]">
                <span>1x</span>
                <span>5x</span>
                <span>10x</span>
              </div>
            </div>
          </div>

          {/* Step 3: API Token */}
          <div className="space-y-3 border-t border-[var(--border)] pt-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[var(--primary)]">
                3. Token de API CI/CD
              </span>
              <span className="text-[11px] text-[var(--text-muted)]">
                {(tokensQuery.data || []).length} ativo(s)
              </span>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                className="input flex-1 text-xs"
                placeholder="Nome para novo token (ex.: GitHub Main)"
                value={newTokenName}
                onChange={(e) => setNewTokenName(e.target.value)}
              />
              <button
                type="button"
                onClick={() => createTokenMutation.mutate()}
                disabled={createTokenMutation.isPending}
                className="btn-secondary min-h-9 py-1.5 text-xs shrink-0"
              >
                {createTokenMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5 text-[var(--primary)]" />}
                <span>Gerar Token</span>
              </button>
            </div>

            {revealedToken && (
              <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 space-y-1.5">
                <p className="text-[11px] font-semibold text-[var(--success)]">
                  Token gerado (salve nos Secrets do seu CI agora):
                </p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 truncate font-mono text-xs text-[var(--text)]">{revealedToken}</code>
                  <button
                    type="button"
                    onClick={() => copyText('token', revealedToken)}
                    className="btn-ghost p-1"
                    aria-label="Copiar token"
                  >
                    {copiedKey === 'token' ? <Check className="w-3.5 h-3.5 text-[var(--success)]" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            )}

            <label className="block text-xs text-[var(--text-muted)]">
              Ou cole um token manualmente (opcional para preencher o snippet)
              <input
                type="password"
                className="input mt-1 font-mono text-xs"
                placeholder="gst_..."
                value={customToken}
                onChange={(e) => setCustomToken(e.target.value)}
              />
            </label>

            <div className="pt-1 flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!projectId || !targetId || triggerMutation.isPending}
                onClick={() => triggerMutation.mutate()}
                className="btn-primary w-full sm:w-auto"
              >
                {triggerMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                <span>Disparar Teste CI Agora</span>
              </button>
            </div>
          </div>
          </div>
        </section>

        {/* Right: Generated Pipeline + JUnit + SVG Badge */}
        <section aria-label="Código do pipeline e badge" className="space-y-4 min-w-0">
          <CodeViewer
            code={generatedSnippet}
            filename={currentPlatformMeta.filename}
            language={currentPlatformMeta.lang}
            maxHeight="380px"
          />

          <div className="oc-pane p-4 space-y-3">
            <h2 className="text-sm font-mono font-semibold text-[var(--text)]">Endpoints &amp; Badge de Status</h2>
            <div className="space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2">
                <div className="min-w-0">
                  <span className="text-[10px] font-semibold uppercase text-[var(--text-muted)] block">JUnit XML URL</span>
                  <code className="font-mono text-xs text-[var(--text)] break-all">{junitUrlExample}</code>
                </div>
                <button type="button" onClick={() => copyText('junit', junitUrlExample)} className="btn-ghost p-1.5 shrink-0">
                  {copiedKey === 'junit' ? <Check className="w-3.5 h-3.5 text-[var(--success)]" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>

              {badgeUrl && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2.5">
                  <div className="min-w-0 space-y-1">
                    <span className="text-[10px] font-semibold uppercase text-[var(--text-muted)] block">SVG Status Badge (Markdown)</span>
                    <code className="font-mono text-xs text-[var(--text)] break-all block">{badgeMarkdown}</code>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <img src={badgeUrl} alt="Status badge do projeto" className="h-5" />
                    <button type="button" onClick={() => copyText('badge', badgeMarkdown)} className="btn-ghost p-1.5">
                      {copiedKey === 'badge' ? <Check className="w-3.5 h-3.5 text-[var(--success)]" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Live CI Execution Batches Table */}
      <section aria-label="Lotes CI/CD executados" className="oc-ledger">
        <div className="oc-pane-head">
          <div className="flex items-center gap-2">
            <Terminal className="w-3.5 h-3.5 text-[var(--primary)]" />
            <h2>
              [02] LOTES EXECUTADOS VIA CI/CD ({batches.length})
            </h2>
          </div>
          <span className="oc-role-badge" data-tone="cyan">SWISS LEDGER</span>
        </div>

        {batchesQuery.isPending ? (
          <div className="p-10 flex items-center justify-center gap-2 text-sm text-[var(--text-muted)]">
            <Loader2 className="w-5 h-5 animate-spin text-[var(--primary)]" /> Carregando lotes…
          </div>
        ) : batches.length === 0 ? (
          <div className="p-10 text-center space-y-1">
            <FileCode2 className="w-9 h-9 mx-auto text-[var(--text-muted)]" />
            <p className="text-sm font-medium text-[var(--text)]">Nenhum lote CI/CD disparado ainda</p>
            <p className="text-xs text-[var(--text-muted)]">
              Use o botão "Disparar Teste CI Agora" ou configure seu pipeline acima.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] bg-[var(--surface-2)]/60 text-left">
                  <th className="px-4 py-2.5 text-xs font-semibold uppercase text-[var(--text-muted)]">Status</th>
                  <th className="px-4 py-2.5 text-xs font-semibold uppercase text-[var(--text-muted)]">Lote / Origem</th>
                  <th className="px-4 py-2.5 text-xs font-semibold uppercase text-[var(--text-muted)]">Progresso</th>
                  <th className="px-4 py-2.5 text-xs font-semibold uppercase text-[var(--text-muted)]">Paralelo</th>
                  <th className="px-4 py-2.5 text-xs font-semibold uppercase text-[var(--text-muted)]">Criado</th>
                  <th className="px-4 py-2.5 text-xs font-semibold uppercase text-[var(--text-muted)] text-right">JUnit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {batches.map((b) => {
                  const total = Math.max(1, b.total_items || 0);
                  const passedPct = Math.round(((b.passed_items || 0) / total) * 100);
                  const failedPct = Math.round(((b.failed_items || 0) / total) * 100);
                  return (
                    <tr key={b.id} className="hover:bg-[var(--surface-2)]/50">
                      <td className="px-4 py-3 whitespace-nowrap">
                        {b.status === 'completed' && b.failed_items === 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2 py-0.5 text-xs font-semibold text-[var(--success)]">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Concluído
                          </span>
                        ) : b.status === 'completed' && b.failed_items > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/35 bg-rose-500/12 px-2 py-0.5 text-xs font-semibold text-[var(--error)]">
                            <XCircle className="w-3.5 h-3.5" /> Com falhas
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-sky-500/35 bg-sky-500/12 px-2 py-0.5 text-xs font-semibold text-[var(--primary)]">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" /> {b.status}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 min-w-[200px]">
                        <p className="font-semibold text-[var(--text)] truncate">
                          {b.label || `Batch #${b.id.slice(0, 8)}`}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)] font-mono mt-0.5">
                          <span>{b.ci_provider || b.trigger_source || 'cicd'}</span>
                          {b.ci_branch && (
                            <span className="inline-flex items-center gap-1">
                              <GitBranch className="w-3 h-3" /> {b.ci_branch}
                            </span>
                          )}
                          {b.project_name && <span>· {b.project_name}</span>}
                        </div>
                      </td>
                      <td className="px-4 py-3 min-w-[160px]">
                        <div className="flex items-center justify-between text-[11px] font-mono tabular-nums mb-1">
                          <span className="text-[var(--success)]">{b.passed_items || 0}✓</span>
                          {b.failed_items > 0 && <span className="text-[var(--error)]">{b.failed_items}✗</span>}
                          <span className="text-[var(--text-muted)]">/{b.total_items || 0}</span>
                        </div>
                        <div className="h-1.5 w-full rounded-full overflow-hidden flex bg-[var(--surface-3)]">
                          <div className="bg-emerald-500 h-full" style={{ width: `${passedPct}%` }} />
                          <div className="bg-rose-500 h-full" style={{ width: `${failedPct}%` }} />
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-[var(--text)] tabular-nums">
                        {b.max_parallel}x
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--text-muted)] whitespace-nowrap">
                        {formatDate(b.created_at)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleDownloadJunit(b.id)}
                            className="btn-secondary min-h-8 py-1 px-2.5 text-xs"
                            title="Baixar JUnit XML"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>XML</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => navigateWithTransition(navigate, `/executions?projectId=${encodeURIComponent(b.project_id)}`)}
                            className="btn-ghost p-1.5"
                            title="Ver execuções"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
