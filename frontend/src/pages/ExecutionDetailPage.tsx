import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Activity, ArrowLeft, Box, Clock, Columns2, FileText, Image as ImageIcon, Loader2,
  Pause, Play, RefreshCw, RotateCcw, ShieldCheck, Sliders, Terminal, X,
} from 'lucide-react';
import { extractApiError, formatDate } from '@shared/formatters';
import {
  executionsApi, type Execution, type ExecutionArtifactDto,
  type ExecutionCommentDto, type ExecutionStepDto,
} from '../lib/api';
import { getSharedSocket } from '../lib/socket';
import { useToast } from '../components/Toast';
import { useAuth } from '../contexts/AuthContext';
import { formatDuration, statusBadgeClass, statusLabel } from '../lib/utils';
import { execEngineApi } from '../features/executions/api';
import RerunWithBaseModal from '../features/executions/RerunWithBaseModal';
import {
  REVIEW_META, attachStepScreenshots, mergeArtifacts, mergeByStepIndex, mergeComments,
  parseApiMetrics, resolveEphemeralName, selectLiveViewerMedia, stripAnsi, type ReviewStatus,
} from '../features/executions/detail/executionMetrics';
import { useExecutionRealtime } from '../features/executions/detail/useExecutionRealtime';
import { CompareExecutionDialog } from '../features/executions/detail/PeerCompareDetail';
import StepRow from '../features/executions/detail/StepRow';
import CodeEditorTab from '../features/executions/detail/CodeEditorTab';
import ArtifactsTab from '../features/executions/detail/ArtifactsTab';
import BroadcastMonitorPane, { type MediaMode } from '../features/executions/detail/BroadcastMonitorPane';
import ReviewAndCommentsPane from '../features/executions/detail/ReviewAndCommentsPane';
import ApiMetricsTab from '../features/executions/detail/ApiMetricsTab';

type DetailTabKey = 'steps' | 'api' | 'logs' | 'artifacts' | 'code';

export default function ExecutionDetailPage() {
  const { execId } = useParams<{ execId: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const { user } = useAuth();
  const canWrite = user?.role !== 'viewer';
  const logsRef = useRef<HTMLDivElement>(null);
  const liveVideoRef = useRef<HTMLVideoElement>(null);

  const [mediaMode, setMediaMode] = useState<MediaMode>('auto');
  const [commentDraft, setCommentDraft] = useState('');
  const [viewerCurrentTimeMs, setViewerCurrentTimeMs] = useState(0);
  const [tab, setTab] = useState<DetailTabKey>('steps');
  const [reviewStatus, setReviewStatus] = useState<ReviewStatus>('pending');
  const [reviewNote, setReviewNote] = useState('');
  const [reviewInitialized, setReviewInitialized] = useState(false);
  const [showCompareModal, setShowCompareModal] = useState(false);
  const [showRerunModal, setShowRerunModal] = useState(false);

  const rt = useExecutionRealtime(execId, qc, logsRef);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['execution', execId],
    queryFn: () => executionsApi.get(execId!),
    refetchInterval: (q) => {
      const status = (q.state.data?.data?.execution as Execution | undefined)?.status;
      const active = status === 'queued' || status === 'running' || status === 'paused';
      return active && !getSharedSocket()?.connected ? 3000 : false;
    },
  });

  const exec = data?.data?.execution as Execution | undefined;
  const steps = (data?.data?.steps || []) as ExecutionStepDto[];
  const artifacts = (data?.data?.artifacts || []) as ExecutionArtifactDto[];
  const comments = (data?.data?.comments || []) as ExecutionCommentDto[];

  useEffect(() => {
    setMediaMode('auto');
    setReviewInitialized(false);
  }, [execId]);

  useEffect(() => {
    if (exec && !reviewInitialized) {
      setReviewStatus((exec.quality_review_status as ReviewStatus) || 'pending');
      setReviewNote(exec.quality_review_note || '');
      setReviewInitialized(true);
    }
  }, [exec, reviewInitialized]);

  const { data: logsData } = useQuery({
    queryKey: ['execution-logs', execId],
    queryFn: () => executionsApi.getLogs(execId!),
    enabled: Boolean(execId) && tab === 'logs',
  });

  const automationBaseQuery = useQuery({
    queryKey: ['execution-automation-base', execId],
    queryFn: async () => (await execEngineApi.getExecutionAutomationBase(execId!)).data,
    enabled: Boolean(execId) && tab === 'code',
  });

  const { data: peerRunsData } = useQuery({
    queryKey: ['execution-peers', exec?.test_case_id, exec?.script_id],
    queryFn: () => executionsApi.list({ test_case_id: exec?.test_case_id || undefined, limit: 10 }),
    enabled: showCompareModal && Boolean(exec?.test_case_id),
  });

  const addCommentRef = useRef({ commentDraft: '', viewerCurrentTimeMs: 0 });
  addCommentRef.current = { commentDraft, viewerCurrentTimeMs };

  const addComment = useMutation({
    mutationFn: () =>
      executionsApi.addComment(execId!, {
        content: addCommentRef.current.commentDraft,
        timestamp_ms: addCommentRef.current.viewerCurrentTimeMs || undefined,
      }),
    onSuccess: () => setCommentDraft(''),
    onError: (err) => toast.error(extractApiError(err, 'Erro ao adicionar comentário')),
  });

  const saveReview = useMutation({
    mutationFn: () =>
      execEngineApi.reviewExecution(execId!, {
        quality_review_status: reviewStatus,
        quality_review_note: reviewNote.trim() || undefined,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['execution', execId] });
      toast.success('Parecer de homologação salvo');
    },
    onError: (err) => toast.error(extractApiError(err, 'Erro ao salvar parecer')),
  });

  const cancel = useMutation({
    mutationFn: () => executionsApi.cancel(execId!),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['execution', execId] });
      toast.info('Execução cancelada');
    },
    onError: (err) => toast.error(extractApiError(err, 'Erro ao cancelar execução')),
  });

  const rerun = useMutation({
    mutationFn: () => execEngineApi.rerunExecution(execId!, {}),
    onSuccess: (res) => {
      toast.success('Re-execução iniciada');
      navigate(`/executions/${res.data.execution.id}`);
    },
    onError: (err) => toast.error(extractApiError(err, 'Erro ao criar re-execução')),
  });

  const displayLogs = stripAnsi(rt.liveLogs || (logsData?.data?.logs as string) || '');
  const apiMetrics = useMemo(() => parseApiMetrics(exec), [exec]);
  const ephemeralName = useMemo(() => resolveEphemeralName(exec), [exec]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-6 h-6 animate-spin text-[var(--primary)]" />
      </div>
    );
  }
  if (isError) {
    return (
      <div className="page-shell-wide">
        <div role="alert" className="oc-pane oc-alert-error">
          <span>Não foi possível carregar os detalhes da execução.</span>
          <button type="button" className="btn-secondary min-h-8 py-1 px-2.5 text-xs" onClick={() => void refetch()}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> Tentar novamente
          </button>
        </div>
      </div>
    );
  }
  if (!exec) {
    return (
      <div className="page-shell-wide">
        <p className="text-[var(--text-muted)]">Execução não encontrada.</p>
      </div>
    );
  }

  const isActive = exec.status === 'queued' || exec.status === 'running' || exec.status === 'paused';
  const isRunning = exec.status === 'running';
  const isExecPaused = exec.status === 'paused' || rt.isPaused;
  const displaySteps = mergeByStepIndex(steps, rt.liveSteps);
  const displayArtifacts = mergeArtifacts(artifacts, rt.liveArtifacts);
  const displayComments = mergeComments(comments, rt.liveComments);
  const displayStepsWithArtifacts = attachStepScreenshots(displaySteps, displayArtifacts);
  const { screenshot: latestScreenshot, video: latestVideo } = selectLiveViewerMedia(displayArtifacts, isActive);
  const screenshotArtifacts = displayArtifacts.filter((a) => a.type === 'screenshot' && Boolean(a.url));
  const resolvedMediaTab: 'live' | 'video' | 'screenshots' =
    mediaMode !== 'auto'
      ? mediaMode
      : isActive && (rt.liveFrame?.execId === execId || !latestVideo)
        ? 'live'
        : latestVideo
          ? 'video'
          : screenshotArtifacts.length > 0
            ? 'screenshots'
            : 'live';

  const stepsTotal = displayStepsWithArtifacts.length;
  const stepsPassed = displayStepsWithArtifacts.filter((s) => s.status === 'passed').length;
  const stepsFailed = displayStepsWithArtifacts.filter((s) => s.status === 'failed').length;
  const passRate = stepsTotal > 0 ? Math.round((stepsPassed / stepsTotal) * 100) : exec.status === 'passed' ? 100 : 0;
  const currentReviewMeta = REVIEW_META[(exec.quality_review_status as ReviewStatus) || 'pending'] || REVIEW_META.pending;
  const previousPeer = ((peerRunsData?.data?.executions || []) as Execution[]).find((e) => e.id !== exec.id);
  const totalStepDuration = displayStepsWithArtifacts.reduce((acc, s) => acc + (s.duration_ms || 0), 0);

  return (
    <div className="page-shell-wide space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => navigate('/executions')} className="btn-ghost p-2" aria-label="Voltar para execuções">
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-xl font-bold truncate text-[var(--text)]">
              {exec.tc_title || exec.script_filename || `Execução #${exec.id.slice(0, 8)}`}
            </h1>
            <span className={statusBadgeClass(exec.status)}>{statusLabel(exec.status)}</span>
            <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${currentReviewMeta.cls}`}>
              <ShieldCheck className="w-3 h-3" /> {currentReviewMeta.label}
            </span>
            {(ephemeralName || exec.execution_mode === 'ephemeral') && (
              <span className="inline-flex items-center gap-1 rounded-full border border-cyan-500/40 bg-cyan-500/12 px-2 py-0.5 font-mono text-[11px] font-semibold text-cyan-600 dark:text-cyan-300">
                <Box className="w-3 h-3" /> {ephemeralName || 'Container Efêmero'}
              </span>
            )}
            {isRunning && <Loader2 className="w-4 h-4 animate-spin text-[var(--primary)]" />}
            {isExecPaused && <Pause className="w-4 h-4 text-[var(--warning)]" />}
          </div>
          <p className="text-xs sm:text-sm mt-0.5 text-[var(--text-muted)]">
            {formatDate(exec.created_at)}
            {exec.duration_ms ? ` · ${formatDuration(exec.duration_ms)}` : ''}
            {exec.agent_name ? ` · Agente: ${exec.agent_name}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {exec.test_case_id && (
            <button type="button" onClick={() => setShowCompareModal(true)} className="btn-secondary min-h-9 py-1.5 text-xs">
              <Columns2 className="w-3.5 h-3.5 text-[var(--primary)]" />
              <span>Comparar</span>
            </button>
          )}
          {canWrite && isRunning && !isExecPaused && (
            <button type="button" className="oc-chip-btn text-[var(--warning)] border-[var(--warning)]/40 hover:bg-[var(--warning)]/10" onClick={() => rt.socketRef.current?.emit('exec:pause', { execId })}>
              <Pause className="w-3.5 h-3.5" /> Pausar
            </button>
          )}
          {canWrite && isExecPaused && (
            <button type="button" className="oc-chip-btn text-[var(--success)] border-[var(--success)]/40 hover:bg-[var(--success)]/10" onClick={() => rt.socketRef.current?.emit('exec:resume', { execId })}>
              <Play className="w-3.5 h-3.5" /> Continuar
            </button>
          )}
          {canWrite && isActive && (
            <button type="button" className="oc-chip-btn text-[var(--error)] border-[var(--error)]/40 hover:bg-[var(--error)]/10" onClick={() => cancel.mutate()} disabled={cancel.isPending}>
              {cancel.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <X className="w-3.5 h-3.5" />}
              Cancelar
            </button>
          )}
          {canWrite && !isActive && (exec.test_case_id || exec.script_id) && (
            <>
              <button type="button" className="oc-chip-btn text-[var(--success)] border-[var(--success)]/40 hover:bg-[var(--success)]/10" onClick={() => rerun.mutate()} disabled={rerun.isPending}>
                {rerun.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
                Re-executar Agora
              </button>
              <button type="button" className="btn-secondary min-h-9 py-1.5 text-xs" onClick={() => setShowRerunModal(true)}>
                <Sliders className="w-3.5 h-3.5 text-[var(--primary)]" />
                <span>Alterar Base &amp; Re-executar</span>
              </button>
            </>
          )}
          <button type="button" onClick={() => void refetch()} className="btn-ghost p-2" title="Atualizar">
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="oc-ribbon">
        <div>
          <p className="oc-kicker mb-0.5">Duração</p>
          <p className="text-base font-bold font-mono tabular-nums text-[var(--text)]">{exec.duration_ms ? formatDuration(exec.duration_ms) : '—'}</p>
        </div>
        <div>
          <p className="oc-kicker mb-1">Taxa de Aprovação</p>
          <div className="flex items-center gap-2">
            <span className={`text-base font-bold font-mono tabular-nums ${passRate >= 80 ? 'text-[var(--success)]' : passRate >= 50 ? 'text-[var(--warning)]' : 'text-[var(--error)]'}`}>
              {passRate}%
            </span>
            <div className="flex-1 h-1.5 rounded-full overflow-hidden bg-[var(--border)]">
              <div className={`h-full rounded-full ${passRate >= 80 ? 'bg-emerald-500' : passRate >= 50 ? 'bg-amber-500' : 'bg-rose-500'}`} style={{ width: `${passRate}%` }} />
            </div>
          </div>
        </div>
        <div>
          <p className="oc-kicker mb-0.5">Passos</p>
          <div className="flex items-center gap-2 font-mono text-xs tabular-nums">
            <span className="font-semibold text-[var(--success)]">{stepsPassed}✓</span>
            {stepsFailed > 0 && <span className="font-semibold text-[var(--error)]">{stepsFailed}✗</span>}
            <span className="text-[var(--text-muted)]">/ {stepsTotal}</span>
          </div>
        </div>
        <div>
          <p className="oc-kicker mb-0.5">APIs &amp; Artefatos</p>
          <p className="text-xs font-mono text-[var(--text)] tabular-nums">{apiMetrics.length} APIs · {displayArtifacts.length} arquivos</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,58fr)_minmax(0,42fr)] gap-4 items-start">
        <BroadcastMonitorPane
          exec={exec}
          execId={execId!}
          isActive={isActive}
          mediaMode={mediaMode}
          setMediaMode={setMediaMode}
          resolvedMediaTab={resolvedMediaTab}
          liveFrame={rt.liveFrame}
          liveFrameCount={rt.liveFrameCount}
          streamFps={rt.streamFps}
          latestVideo={latestVideo}
          latestScreenshot={latestScreenshot}
          screenshotCount={screenshotArtifacts.length}
          liveVideoRef={liveVideoRef}
          timelineComments={displayComments.filter((c) => c.timestamp_ms != null)}
          onTimeUpdateMs={setViewerCurrentTimeMs}
        />

        <ReviewAndCommentsPane
          canWrite={canWrite}
          reviewStatus={reviewStatus}
          setReviewStatus={setReviewStatus}
          reviewNote={reviewNote}
          setReviewNote={setReviewNote}
          savePending={saveReview.isPending}
          onSaveReview={() => saveReview.mutate()}
          comments={displayComments}
          viewerCurrentTimeMs={viewerCurrentTimeMs}
          commentDraft={commentDraft}
          setCommentDraft={setCommentDraft}
          commentPending={addComment.isPending}
          onAddComment={() => addComment.mutate()}
        />
      </div>

      <div className="flex overflow-x-auto gap-1 border-b border-[var(--border)]">
        {(
          [
            { key: 'steps', label: `Linha do Tempo (${displayStepsWithArtifacts.length})`, icon: Clock },
            { key: 'api', label: `Métricas API (${apiMetrics.length})`, icon: Activity },
            { key: 'logs', label: 'Console Logs', icon: Terminal },
            { key: 'artifacts', label: `Evidências (${displayArtifacts.length})`, icon: ImageIcon },
            { key: 'code', label: 'Código & Base', icon: FileText },
          ] as const
        ).map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`oc-tab-btn px-4 ${
              tab === key ? 'text-[var(--primary)] border-[var(--primary)]' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
          >
            <Icon className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {tab === 'steps' && (
        <div className="space-y-1.5">
          {displayStepsWithArtifacts.length === 0 ? (
            <div className="card p-8 text-center text-[var(--text-muted)] text-sm">
              {isActive ? 'Aguardando passos…' : 'Nenhum passo registrado'}
            </div>
          ) : (
            displayStepsWithArtifacts.map((step, idx) => (
              <StepRow key={step.id || step.step_index || idx} step={step} index={idx} totalDuration={totalStepDuration} />
            ))
          )}
        </div>
      )}

      {tab === 'api' && <ApiMetricsTab apiMetrics={apiMetrics} />}

      {tab === 'logs' && (
        <div ref={logsRef} className="card rounded-lg font-mono text-xs text-emerald-300 p-4 overflow-y-auto bg-[#050505] h-[460px] whitespace-pre-wrap break-words">
          {displayLogs || <span className="text-[#7b8494]">{isActive ? 'Aguardando logs…' : 'Nenhum log disponível.'}</span>}
        </div>
      )}

      {tab === 'artifacts' && <ArtifactsTab artifacts={displayArtifacts} />}

      {tab === 'code' && (
        <CodeEditorTab
          execId={execId!}
          canWrite={canWrite}
          script={rt.liveScript}
          automationBaseData={automationBaseQuery.data}
          isLoadingBase={automationBaseQuery.isPending}
          codeDraft={rt.codeDraft}
          setCodeDraft={rt.setCodeDraft}
          patchStatus={rt.codePatchStatus}
          currentStepName={rt.currentStepName}
          isActive={isActive}
          isExecPaused={isExecPaused}
          socketRef={rt.socketRef}
          onPatchSent={() => rt.setCodePatchStatus('sending')}
          onRerunCreated={(newId) => navigate(`/executions/${newId}`)}
        />
      )}

      <RerunWithBaseModal
        open={showRerunModal}
        onClose={() => setShowRerunModal(false)}
        executionId={execId}
        testCaseId={exec.test_case_id}
        defaultTitle={exec.tc_title || exec.script_filename || undefined}
      />

      <CompareExecutionDialog
        open={showCompareModal}
        onClose={() => setShowCompareModal(false)}
        exec={exec}
        displaySteps={displaySteps}
        previousPeer={previousPeer}
      />
    </div>
  );
}
