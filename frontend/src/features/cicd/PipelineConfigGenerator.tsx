import { Check, Copy, KeyRound, Loader2, Play } from 'lucide-react';
import CodeViewer from '../shared/CodeViewer';

export type PlatformId = 'github' | 'gitlab' | 'jenkins' | 'azure' | 'bitbucket' | 'circleci' | 'curl';

export const PLATFORMS: { id: PlatformId; label: string; filename: string; lang: string }[] = [
  { id: 'github', label: 'GitHub Actions', filename: '.github/workflows/gostate-qa.yml', lang: 'yaml' },
  { id: 'gitlab', label: 'GitLab CI', filename: '.gitlab-ci.yml', lang: 'yaml' },
  { id: 'jenkins', label: 'Jenkins', filename: 'Jenkinsfile', lang: 'groovy' },
  { id: 'azure', label: 'Azure DevOps', filename: 'azure-pipelines.yml', lang: 'yaml' },
  { id: 'bitbucket', label: 'Bitbucket Pipelines', filename: 'bitbucket-pipelines.yml', lang: 'yaml' },
  { id: 'circleci', label: 'CircleCI', filename: '.circleci/config.yml', lang: 'yaml' },
  { id: 'curl', label: 'cURL / PowerShell', filename: 'trigger-gostate.sh / .ps1', lang: 'shell' },
];

export function buildPipelineSnippet({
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
  const targetField =
    targetType === 'plan'
      ? `"test_plan_id": "${targetId || '<TEST_PLAN_ID>'}"`
      : `"suite_id": "${targetId || '<SUITE_ID>'}"`;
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
          echo "Resposta: $RESP"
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

interface NamedEntity {
  id: string;
  name: string;
}

export default function PipelineConfigGenerator({
  platform,
  setPlatform,
  projectId,
  onProjectChange,
  projects,
  targetType,
  onTargetTypeChange,
  targetId,
  setTargetId,
  plans,
  suites,
  environmentId,
  setEnvironmentId,
  envs,
  maxParallel,
  setMaxParallel,
  canWrite,
  tokensCount,
  newTokenName,
  setNewTokenName,
  onCreateToken,
  createTokenPending,
  revealedToken,
  customToken,
  setCustomToken,
  onTrigger,
  triggerPending,
  copiedKey,
  onCopy,
  generatedSnippet,
  currentPlatformMeta,
  junitUrlExample,
  badgeUrl,
  badgeMarkdown,
}: {
  platform: PlatformId;
  setPlatform: (id: PlatformId) => void;
  projectId: string;
  onProjectChange: (id: string) => void;
  projects: NamedEntity[];
  targetType: 'plan' | 'suite';
  onTargetTypeChange: (t: 'plan' | 'suite') => void;
  targetId: string;
  setTargetId: (id: string) => void;
  plans: NamedEntity[];
  suites: NamedEntity[];
  environmentId: string;
  setEnvironmentId: (id: string) => void;
  envs: NamedEntity[];
  maxParallel: number;
  setMaxParallel: (v: number) => void;
  canWrite: boolean;
  tokensCount: number;
  newTokenName: string;
  setNewTokenName: (v: string) => void;
  onCreateToken: () => void;
  createTokenPending: boolean;
  revealedToken: string;
  customToken: string;
  setCustomToken: (v: string) => void;
  onTrigger: () => void;
  triggerPending: boolean;
  copiedKey: string | null;
  onCopy: (key: string, value: string) => void;
  generatedSnippet: string;
  currentPlatformMeta: { filename: string; lang: string };
  junitUrlExample: string;
  badgeUrl: string;
  badgeMarkdown: string;
}) {
  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] gap-5 items-start">
      <section aria-label="Configurador CI/CD" className="oc-pane overflow-hidden">
        <div className="oc-pane-head">
          <span>[01] CONFIGURADOR CI/CD</span>
          <span className="oc-role-badge" data-tone="amber">YAML / JUNIT</span>
        </div>
        <div className="p-4 sm:p-5 space-y-5">
          <div className="space-y-2.5">
            <span className="text-xs font-bold uppercase tracking-wider text-[var(--primary)]">1. Escolha a plataforma CI/CD</span>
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

          <div className="space-y-3 border-t border-[var(--border)] pt-4">
            <span className="text-xs font-bold uppercase tracking-wider text-[var(--primary)]">2. Alvo e paralelismo</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block text-xs font-medium text-[var(--text-muted)]">
                Projeto
                <select className="input mt-1" value={projectId} onChange={(e) => onProjectChange(e.target.value)}>
                  <option value="">Selecione um projeto</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </label>

              <div className="space-y-1">
                <span className="block text-xs font-medium text-[var(--text-muted)]">Tipo de Alvo</span>
                <div className="grid grid-cols-2 gap-1.5 mt-1">
                  <button
                    type="button"
                    onClick={() => onTargetTypeChange('plan')}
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
                    onClick={() => onTargetTypeChange('suite')}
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
                    <option key={item.id} value={item.id}>{item.name}</option>
                  ))}
                </select>
              </label>

              <label className="block text-xs font-medium text-[var(--text-muted)]">
                Ambiente (opcional)
                <select className="input mt-1" value={environmentId} onChange={(e) => setEnvironmentId(e.target.value)}>
                  <option value="">Padrão do projeto</option>
                  {envs.map((env) => (
                    <option key={env.id} value={env.id}>{env.name}</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--text-muted)]">Paralelismo simultâneo</span>
                <span className="font-mono font-bold text-[var(--primary)] tabular-nums">{maxParallel}x simultâneos</span>
              </div>
              <input type="range" min={1} max={10} value={maxParallel} onChange={(e) => setMaxParallel(Number(e.target.value))} className="w-full accent-[var(--action)]" />
              <div className="flex justify-between text-[10px] font-mono text-[var(--text-muted)]">
                <span>1x</span><span>5x</span><span>10x</span>
              </div>
            </div>
          </div>

          <div className="space-y-3 border-t border-[var(--border)] pt-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[var(--primary)]">3. Token de API CI/CD</span>
              <span className="text-[11px] text-[var(--text-muted)]">{tokensCount} ativo(s)</span>
            </div>

            {canWrite && (
              <div className="flex flex-col sm:flex-row gap-2">
                <input className="input flex-1 text-xs" placeholder="Nome para novo token (ex.: GitHub Main)" value={newTokenName} onChange={(e) => setNewTokenName(e.target.value)} />
                <button type="button" onClick={onCreateToken} disabled={createTokenPending} className="btn-secondary min-h-9 py-1.5 text-xs shrink-0">
                  {createTokenPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5 text-[var(--primary)]" />}
                  <span>Gerar Token</span>
                </button>
              </div>
            )}

            {revealedToken && (
              <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 space-y-1.5">
                <p className="text-[11px] font-semibold text-[var(--success)]">Token gerado (salve nos Secrets do seu CI agora):</p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 truncate font-mono text-xs text-[var(--text)]">{revealedToken}</code>
                  <button type="button" onClick={() => onCopy('token', revealedToken)} className="btn-ghost p-1" aria-label="Copiar token">
                    {copiedKey === 'token' ? <Check className="w-3.5 h-3.5 text-[var(--success)]" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            )}

            <label className="block text-xs text-[var(--text-muted)]">
              Ou cole um token manualmente (opcional para preencher o trecho)
              <input type="password" className="input mt-1 font-mono text-xs" placeholder="gst_..." value={customToken} onChange={(e) => setCustomToken(e.target.value)} />
            </label>

            {canWrite && (
              <div className="pt-1 flex flex-wrap items-center gap-2">
                <button type="button" disabled={!projectId || !targetId || triggerPending} onClick={onTrigger} className="btn-primary w-full sm:w-auto">
                  {triggerPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                  <span>Disparar Teste CI Agora</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      <section aria-label="Código do pipeline e badge" className="space-y-4 min-w-0">
        <CodeViewer code={generatedSnippet} filename={currentPlatformMeta.filename} language={currentPlatformMeta.lang} maxHeight="380px" />

        <div className="oc-pane p-4 space-y-3">
          <h2 className="text-sm font-mono font-semibold text-[var(--text)]">Endpoints &amp; Badge de Status</h2>
          <div className="space-y-2 text-xs">
            <div className="oc-toolbar rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2">
              <div className="min-w-0">
                <span className="oc-kicker block">JUnit XML URL</span>
                <code className="font-mono text-xs text-[var(--text)] break-all">{junitUrlExample}</code>
              </div>
              <button type="button" onClick={() => onCopy('junit', junitUrlExample)} className="btn-ghost p-1.5 shrink-0">
                {copiedKey === 'junit' ? <Check className="w-3.5 h-3.5 text-[var(--success)]" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>

            {badgeUrl && (
              <div className="oc-toolbar rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2.5">
                <div className="min-w-0 space-y-1">
                  <span className="oc-kicker block">SVG Status Badge (Markdown)</span>
                  <code className="font-mono text-xs text-[var(--text)] break-all block">{badgeMarkdown}</code>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <img src={badgeUrl} alt="Status badge do projeto" className="h-5" />
                  <button type="button" onClick={() => onCopy('badge', badgeMarkdown)} className="btn-ghost p-1.5">
                    {copiedKey === 'badge' ? <Check className="w-3.5 h-3.5 text-[var(--success)]" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
