import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { executionsApi } from '../lib/api';
import { getSharedSocket } from '../lib/socket';
import { useToast } from '../components/Toast';
import TechnicalDialog from '../components/TechnicalDialog';
import { formatDate, formatDuration, statusBadgeClass, statusLabel } from '../lib/utils';
import {
  Activity,
  ArrowLeft,
  Box,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleDot,
  Clock,
  Columns2,
  Download,
  FileText,
  FileVideo,
  Image as ImageIcon,
  Keyboard,
  Loader2,
  MousePointer,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Sliders,
  Terminal,
  AlertTriangle,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import Lightbox, { isBugEvidence, type LightboxItem } from '../features/shared/Lightbox';
import { AuthImage, resolveApiUrl } from '../features/shared/AuthImage';
import { execEngineApi, type AutomationBaseConfig } from '../features/executions/api';
import RerunWithBaseModal from '../features/executions/RerunWithBaseModal';

type ReviewStatus = 'pending' | 'approved' | 'approved_with_remarks' | 'rejected';

const REVIEW_META: Record<ReviewStatus, { label: string; cls: string }> = {
  pending: { label: 'Pendente', cls: 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)]' },
  approved: { label: 'Aprovado', cls: 'border-emerald-500/35 bg-emerald-500/12 text-[var(--success)]' },
  approved_with_remarks: { label: 'Aprovado com Ressalvas', cls: 'border-amber-500/35 bg-amber-500/12 text-[var(--warning)]' },
  rejected: { label: 'Reprovado', cls: 'border-rose-500/35 bg-rose-500/12 text-[var(--error)]' },
};

function parseApiMetrics(exec: any): Array<{ method: string; endpoint?: string; url?: string; status?: number; durationMs?: number; contractOk?: boolean; notes?: string }> {
  if (!exec) return [];
  try {
    if (Array.isArray(exec.api_metrics)) return exec.api_metrics;
    if (typeof exec.api_metrics === 'string' && exec.api_metrics.trim()) {
      const parsed = JSON.parse(exec.api_metrics);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  try {
    const resObj = typeof exec.result === 'string' ? JSON.parse(exec.result) : exec.result;
    if (Array.isArray(resObj?.apiMetrics)) return resObj.apiMetrics;
    if (Array.isArray(resObj?.diagnostics?.apiCalls)) return resObj.diagnostics.apiCalls;
  } catch {
    // ignore
  }
  return [];
}

export default function ExecutionDetailPage() {
  const { execId } = useParams<{ execId: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const logsRef = useRef<HTMLDivElement>(null);
  const socketRef = useRef<any>(null);
  const liveVideoRef = useRef<HTMLVideoElement>(null);
  const lastSocketRefreshAtRef = useRef(0);

  const [liveLogs, setLiveLogs] = useState('');
  const [liveFrame, setLiveFrame] = useState<{ execId: string; image: string }>();
  const [liveFrameCount, setLiveFrameCount] = useState(0);
  const [streamFps, setStreamFps] = useState(0);
  const frameTimesRef = useRef<number[]>([]);
  const [mediaMode, setMediaMode] = useState<'auto' | 'live' | 'video' | 'screenshots'>('auto');
  const [liveSteps, setLiveSteps] = useState<any[]>([]);
  const [liveArtifacts, setLiveArtifacts] = useState<any[]>([]);
  const [liveComments, setLiveComments] = useState<any[]>([]);
  const [isPaused, setIsPaused] = useState(false);
  const [commentDraft, setCommentDraft] = useState('');
  const [viewerPaused, setViewerPaused] = useState(false);
  const [viewerCurrentTimeMs, setViewerCurrentTimeMs] = useState(0);
  const [activeCommentDot, setActiveCommentDot] = useState<string | null>(null);
  const [tab, setTab] = useState<'steps' | 'api' | 'logs' | 'artifacts' | 'code'>('steps');
  const [liveScript, setLiveScript] = useState<{ content: string; filename: string; type: string } | null>(null);
  const [codeDraft, setCodeDraft] = useState<string | null>(null);
  const [codePatchStatus, setCodePatchStatus] = useState<'idle' | 'sending' | 'ok' | 'error'>('idle');
  const [currentStepName, setCurrentStepName] = useState<string | null>(null);

  const [reviewStatus, setReviewStatus] = useState<ReviewStatus>('pending');
  const [reviewNote, setReviewNote] = useState('');
  const [reviewInitialized, setReviewInitialized] = useState(false);
  const [showCompareModal, setShowCompareModal] = useState(false);
  const [showRerunModal, setShowRerunModal] = useState(false);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['execution', execId],
    queryFn: () => executionsApi.get(execId!),
    refetchInterval: (q) => {
      const status = q.state.data?.data?.execution?.status;
      const active = status === 'queued' || status === 'running' || status === 'paused';
      return active && !getSharedSocket()?.connected ? 3000 : false;
    },
  });

  const exec = data?.data?.execution;
  const steps: any[] = data?.data?.steps || [];
  const artifacts: any[] = data?.data?.artifacts || [];
  const comments: any[] = data?.data?.comments || [];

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
    queryFn: () =>
      executionsApi.list({
        test_case_id: exec?.test_case_id || undefined,
        limit: 10,
      }),
    enabled: showCompareModal && Boolean(exec?.test_case_id),
  });

  const historicLogs: string = logsData?.data?.logs || '';

  const addCommentRef = useRef<{ commentDraft: string; viewerCurrentTimeMs: number }>({
    commentDraft: '',
    viewerCurrentTimeMs: 0,
  });
  addCommentRef.current = { commentDraft, viewerCurrentTimeMs };

  const addComment = useMutation({
    mutationFn: () =>
      executionsApi.addComment(execId!, {
        content: addCommentRef.current.commentDraft,
        timestamp_ms: addCommentRef.current.viewerCurrentTimeMs || undefined,
      }),
    onSuccess: () => setCommentDraft(''),
    onError: () => toast.error('Erro ao adicionar comentário'),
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
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Erro ao salvar parecer'),
  });

  const cancel = useMutation({
    mutationFn: () => executionsApi.cancel(execId!),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['execution', execId] });
      toast.info('Execução cancelada');
    },
    onError: () => toast.error('Erro ao cancelar execução'),
  });

  const rerun = useMutation({
    mutationFn: () => execEngineApi.rerunExecution(execId!, {}),
    onSuccess: (res) => {
      toast.success('Re-execução iniciada');
      navigate(`/executions/${res.data.execution.id}`);
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Erro ao criar re-execução'),
  });

  useEffect(() => {
    setLiveFrame(undefined);
    setLiveFrameCount(0);
    setStreamFps(0);
    frameTimesRef.current = [];
    setMediaMode('auto');

    const socket = getSharedSocket();
    if (!socket || !execId) return;
    socketRef.current = socket;

    const onConnect = () => {
      socket.emit('exec:watch', execId);
    };
    if (socket.connected) socket.emit('exec:watch', execId);

    const onLive = (payload: { execId: string; image: string }) => {
      if (payload.execId !== execId) return;
      setLiveFrame(payload);
      setLiveFrameCount((c) => c + 1);
      const now = Date.now();
      const recent = frameTimesRef.current.filter((t) => now - t <= 3000);
      recent.push(now);
      frameTimesRef.current = recent;
      setStreamFps(recent.length > 1 ? Number((recent.length / 3).toFixed(1)) : 1);
    };
    const onLog = (payload: { execId: string; line: string }) => {
      if (payload.execId === execId) {
        setLiveLogs((prev) => prev + payload.line);
        setTimeout(() => {
          logsRef.current?.scrollTo({ top: logsRef.current.scrollHeight, behavior: 'smooth' });
        }, 50);
      }
    };
    const onStep = (payload: any) => {
      if (payload.execId !== execId) return;
      if (payload.event === 'stepBegin') setCurrentStepName(payload.name || null);
      else if (payload.event === 'stepEnd') setCurrentStepName(null);
      setLiveSteps((prev) => {
        const nextStep = {
          step_index: payload.stepIndex,
          name: payload.name,
          status: payload.event === 'stepBegin' ? 'running' : payload.status || 'passed',
          type: payload.category || 'action',
          duration_ms: payload.event === 'stepBegin' ? null : payload.duration,
          error_message: payload.event === 'stepBegin' ? null : payload.error,
          timestamp_ms: payload.timestamp,
        };
        const existingIdx = prev.findIndex((s) => s.step_index === payload.stepIndex);
        if (existingIdx === -1) return [...prev, nextStep].sort((a, b) => (a.step_index ?? 0) - (b.step_index ?? 0));
        const clone = [...prev];
        clone[existingIdx] = { ...clone[existingIdx], ...nextStep };
        return clone.sort((a, b) => (a.step_index ?? 0) - (b.step_index ?? 0));
      });
    };
    const onPaused = (payload: any) => {
      if (payload.execId === execId) setIsPaused(true);
    };
    const onResumed = (payload: any) => {
      if (payload.execId === execId) setIsPaused(false);
    };
    const onScript = (payload: any) => {
      if (payload.execId !== execId) return;
      setLiveScript({ content: payload.content || '', filename: payload.filename || '', type: payload.type || 'script' });
      setCodeDraft(null);
    };
    const onCodePatched = (payload: any) => {
      if (payload.execId !== execId) return;
      setCodePatchStatus(payload.ok ? 'ok' : 'error');
      setTimeout(() => setCodePatchStatus('idle'), 3000);
    };
    const onArtifact = (payload: any) => {
      if (payload.execId !== execId || !payload.artifact) return;
      setLiveArtifacts((prev) => {
        const liveArtifact = { ...payload.artifact, __live: true, __receivedAt: Date.now() };
        if (prev.some((a) => a.id === liveArtifact.id || a.filename === liveArtifact.filename)) return prev;
        return [...prev, liveArtifact];
      });
      refreshExec(payload);
    };
    const onComment = (payload: any) => {
      if (payload.execId !== execId || !payload.comment) return;
      setLiveComments((prev) => (prev.some((c) => c.id === payload.comment.id) ? prev : [...prev, payload.comment]));
    };

    const refreshExec = (payload: any) => {
      if (payload?.id === execId || payload?.execId === execId) {
        const now = Date.now();
        if (now - lastSocketRefreshAtRef.current < 250) return;
        lastSocketRefreshAtRef.current = now;
        qc.invalidateQueries({ queryKey: ['execution', execId] });
      }
    };

    socket.on('connect', onConnect);
    socket.on('exec:live', onLive);
    socket.on('exec:log', onLog);
    socket.on('exec:step', onStep);
    socket.on('exec:paused', onPaused);
    socket.on('exec:resumed', onResumed);
    socket.on('exec:script', onScript);
    socket.on('exec:code_patched', onCodePatched);
    socket.on('exec:artifact', onArtifact);
    socket.on('exec:comment', onComment);
    socket.on('exec:started', refreshExec);
    socket.on('exec:finished', refreshExec);
    socket.on('exec:update', refreshExec);
    socket.on('exec:cancelled', refreshExec);

    return () => {
      socket.off('connect', onConnect);
      socket.off('exec:live', onLive);
      socket.off('exec:log', onLog);
      socket.off('exec:step', onStep);
      socket.off('exec:paused', onPaused);
      socket.off('exec:resumed', onResumed);
      socket.off('exec:script', onScript);
      socket.off('exec:code_patched', onCodePatched);
      socket.off('exec:artifact', onArtifact);
      socket.off('exec:comment', onComment);
      socket.off('exec:started', refreshExec);
      socket.off('exec:finished', refreshExec);
      socket.off('exec:update', refreshExec);
      socket.off('exec:cancelled', refreshExec);
      socketRef.current = null;
    };
  }, [execId, qc]);

  const stripAnsi = (s: string) => s.replace(/\x1B\[[0-9;]*[mGKHFABCDsuJnhliM]|\x1B\([A-Z]|\x1B=/g, '');
  const displayLogs = stripAnsi(liveLogs || historicLogs);
  const apiMetrics = useMemo(() => parseApiMetrics(exec), [exec]);
  const ephemeralName = useMemo(() => {
    if (!exec) return null;
    if ((exec as any).ephemeral_name) return (exec as any).ephemeral_name as string;
    try {
      const sm = typeof exec.source_meta === 'string' ? JSON.parse(exec.source_meta) : exec.source_meta;
      return sm?.ephemeral_name || exec.ephemeral_container_id || null;
    } catch {
      return exec.ephemeral_container_id || null;
    }
  }, [exec]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-6 h-6 animate-spin text-[var(--primary)]" />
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
  const isExecPaused = exec.status === 'paused' || isPaused;

  const displaySteps = mergeByStepIndex(steps, liveSteps);
  const displayArtifacts = mergeArtifacts(artifacts, liveArtifacts);
  const displayComments = mergeComments(comments, liveComments);
  const displayStepsWithArtifacts = attachStepScreenshots(displaySteps, displayArtifacts);
  const liveViewerMedia = selectLiveViewerMedia(displayArtifacts, isActive);
  const latestScreenshot = liveViewerMedia.screenshot;
  const latestVideo = liveViewerMedia.video;
  const activeViewerAsset = liveViewerMedia.primary;
  const screenshotArtifacts = displayArtifacts.filter((a: any) => a.type === 'screenshot' && a.url);
  const resolvedMediaTab: 'live' | 'video' | 'screenshots' =
    mediaMode !== 'auto'
      ? mediaMode
      : isActive && (liveFrame?.execId === execId || !latestVideo)
        ? 'live'
        : latestVideo
          ? 'video'
          : screenshotArtifacts.length > 0
            ? 'screenshots'
            : 'live';

  const stepsTotal = displayStepsWithArtifacts.length;
  const stepsPassed = displayStepsWithArtifacts.filter((s: any) => s.status === 'passed').length;
  const stepsFailed = displayStepsWithArtifacts.filter((s: any) => s.status === 'failed').length;
  const passRate = stepsTotal > 0 ? Math.round((stepsPassed / stepsTotal) * 100) : exec.status === 'passed' ? 100 : 0;

  const currentReviewMeta = REVIEW_META[(exec.quality_review_status as ReviewStatus) || 'pending'] || REVIEW_META.pending;

  const previousPeer = (peerRunsData?.data?.executions || []).find((e: any) => e.id !== exec.id);

  return (
    <div className="page-shell-wide space-y-5">
      {/* Header */}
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
            <button
              type="button"
              onClick={() => setShowCompareModal(true)}
              className="btn-secondary min-h-9 py-1.5 text-xs"
            >
              <Columns2 className="w-3.5 h-3.5 text-[var(--primary)]" />
              <span>Comparar</span>
            </button>
          )}
          {isRunning && !isExecPaused && (
            <button
              type="button"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-[var(--warning)] border border-[var(--warning)]/40 hover:bg-[var(--warning)]/10 cursor-pointer"
              onClick={() => socketRef.current?.emit('exec:pause', { execId })}
            >
              <Pause className="w-3.5 h-3.5" /> Pausar
            </button>
          )}
          {isExecPaused && (
            <button
              type="button"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-[var(--success)] border border-[var(--success)]/40 hover:bg-[var(--success)]/10 cursor-pointer"
              onClick={() => socketRef.current?.emit('exec:resume', { execId })}
            >
              <Play className="w-3.5 h-3.5" /> Continuar
            </button>
          )}
          {isActive && (
            <button
              type="button"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-[var(--error)] border border-[var(--error)]/40 hover:bg-[var(--error)]/10 cursor-pointer"
              onClick={() => cancel.mutate()}
              disabled={cancel.isPending}
            >
              {cancel.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <X className="w-3.5 h-3.5" />}
              Cancelar
            </button>
          )}
          {!isActive && (exec.test_case_id || exec.script_id) && (
            <>
              <button
                type="button"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-[var(--success)] border border-[var(--success)]/40 hover:bg-[var(--success)]/10 cursor-pointer"
                onClick={() => rerun.mutate()}
                disabled={rerun.isPending}
              >
                {rerun.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
                Re-executar Agora
              </button>
              <button
                type="button"
                className="btn-secondary min-h-9 py-1.5 text-xs"
                onClick={() => setShowRerunModal(true)}
              >
                <Sliders className="w-3.5 h-3.5 text-[var(--primary)]" />
                <span>Alterar Base & Re-executar</span>
              </button>
            </>
          )}
          <button type="button" onClick={() => refetch()} className="btn-ghost p-2" title="Atualizar">
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Telemetry Ribbon */}
      <div className="oc-ribbon">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-wider mb-0.5 text-[var(--muted)]">Duração</p>
          <p className="text-base font-bold font-mono tabular-nums text-[var(--text)]">
            {exec.duration_ms ? formatDuration(exec.duration_ms) : '—'}
          </p>
        </div>
        <div>
          <p className="font-mono text-[10px] uppercase tracking-wider mb-1 text-[var(--muted)]">Pass Rate</p>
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
          <p className="font-mono text-[10px] uppercase tracking-wider mb-0.5 text-[var(--muted)]">Steps</p>
          <div className="flex items-center gap-2 font-mono text-xs tabular-nums">
            <span className="font-semibold text-[var(--success)]">{stepsPassed}✓</span>
            {stepsFailed > 0 && <span className="font-semibold text-[var(--error)]">{stepsFailed}✗</span>}
            <span className="text-[var(--text-muted)]">/ {stepsTotal}</span>
          </div>
        </div>
        <div>
          <p className="font-mono text-[10px] uppercase tracking-wider mb-0.5 text-[var(--muted)]">APIs &amp; Artefatos</p>
          <p className="text-xs font-mono text-[var(--text)] tabular-nums">
            {apiMetrics.length} APIs · {displayArtifacts.length} arquivos
          </p>
        </div>
      </div>

      {/* T3 CRT Cinema Broadcast (58fr / 42fr) */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,58fr)_minmax(0,42fr)] gap-4 items-start">
        <div className="oc-pane overflow-hidden">
          <div className="oc-pane-head">
            <div className="flex items-center gap-2 min-w-0">
              <span>[01] MONITOR CRT · BROADCAST</span>
              {(isActive || latestVideo) && (exec.video_enabled || latestVideo) && (
                <span className="inline-flex items-center gap-1 rounded border border-red-500/40 bg-red-500/12 px-1.5 py-0.5 font-mono text-[10px] font-bold text-red-500">
                  <span className={`w-1.5 h-1.5 rounded-full bg-red-500 ${isActive ? 'animate-pulse' : ''}`} />
                  {isActive ? 'REC .WEBM' : 'WEBM OK'}
                </span>
              )}
            </div>
          </div>
          <div className="p-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Modo de mídia da execução">
              <button
                type="button"
                role="tab"
                aria-selected={resolvedMediaTab === 'live'}
                onClick={() => setMediaMode('live')}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                  resolvedMediaTab === 'live'
                    ? 'border-[var(--primary)] bg-[var(--primary)]/12 text-[var(--primary)]'
                    : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                <CircleDot className={`w-3 h-3 ${isActive ? 'animate-pulse' : ''}`} />
                <span>Stream Ao Vivo</span>
                {liveFrameCount > 0 && (
                  <span className="font-mono text-[10px] opacity-80">
                    {isActive ? `${streamFps} fps` : `${liveFrameCount}f`}
                  </span>
                )}
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={resolvedMediaTab === 'video'}
                onClick={() => setMediaMode('video')}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                  resolvedMediaTab === 'video'
                    ? 'border-[var(--primary)] bg-[var(--primary)]/12 text-[var(--primary)]'
                    : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                <FileVideo className="w-3.5 h-3.5" />
                <span>Vídeo Gravado (.webm)</span>
                <span className="font-mono text-[10px] opacity-80">{latestVideo ? '1' : '0'}</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={resolvedMediaTab === 'screenshots'}
                onClick={() => setMediaMode('screenshots')}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                  resolvedMediaTab === 'screenshots'
                    ? 'border-[var(--primary)] bg-[var(--primary)]/12 text-[var(--primary)]'
                    : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Screenshots</span>
                <span className="font-mono text-[10px] opacity-80">{screenshotArtifacts.length}</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              {resolvedMediaTab === 'video' && latestVideo && (
                <>
                  <button
                    type="button"
                    className="btn-secondary min-h-7 py-1 px-2 text-xs"
                    onClick={() => {
                      const el = liveVideoRef.current;
                      if (!el) return;
                      if (el.paused) {
                        void el.play();
                        setViewerPaused(false);
                      } else {
                        el.pause();
                        setViewerPaused(true);
                      }
                    }}
                  >
                    {viewerPaused ? 'Play' : 'Pausar'}
                  </button>
                  <a
                    href={resolveApiUrl(latestVideo.url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-secondary min-h-7 py-1 px-2 text-xs"
                  >
                    <Download className="w-3 h-3" /> .webm
                  </a>
                </>
              )}
              {isActive && (
                <span className="text-xs text-[var(--primary)] flex items-center gap-1 font-medium">
                  <CircleDot className="w-3 h-3 animate-pulse" /> Ao vivo
                </span>
              )}
            </div>
          </div>

          <div className="execution-screen rounded-md overflow-hidden bg-[#050505] border border-[var(--border)]">
            {resolvedMediaTab === 'live' ? (
              liveFrame && liveFrame.execId === execId ? (
                <img src={liveFrame.image} alt="Stream ao vivo do navegador" />
              ) : isActive ? (
                <div className="flex flex-col items-center justify-center p-6 text-slate-400 text-sm gap-2">
                  <Loader2 className="w-8 h-8 animate-spin text-[var(--primary)] opacity-80" />
                  <span>Aguardando frames em tempo real do navegador…</span>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center p-6 text-slate-300 text-sm gap-2 text-center">
                  <FileVideo className="w-9 h-9 text-[var(--primary)] opacity-80" />
                  <span>Stream ao vivo encerrado após conclusão da execução.</span>
                  {latestVideo && (
                    <button type="button" onClick={() => setMediaMode('video')} className="btn-primary text-xs mt-1">
                      Assistir Vídeo Gravado (.webm)
                    </button>
                  )}
                </div>
              )
            ) : resolvedMediaTab === 'video' ? (
              latestVideo ? (
                <video
                  ref={liveVideoRef}
                  src={resolveApiUrl(latestVideo.url)}
                  controls
                  preload="none"
                  width={1280}
                  height={720}
                  onPlay={() => setViewerPaused(false)}
                  onPause={() => setViewerPaused(true)}
                  onTimeUpdate={(e) => setViewerCurrentTimeMs(Math.round(e.currentTarget.currentTime * 1000))}
                />
              ) : (
                <div className="flex flex-col items-center justify-center p-6 text-slate-400 text-sm gap-2 text-center">
                  <FileVideo className="w-9 h-9 opacity-45" />
                  <span>
                    {isActive
                      ? 'Vídeo .webm sendo gravado e consolidado ao final da execução.'
                      : exec.video_enabled
                        ? 'Nenhum vídeo .webm consolidado para esta execução.'
                        : 'Gravação de vídeo não foi habilitada nesta execução.'}
                  </span>
                </div>
              )
            ) : latestScreenshot ? (
              <AuthImage src={latestScreenshot.url} alt={latestScreenshot.filename} />
            ) : (
              <div className="flex flex-col items-center justify-center p-6 text-slate-400 text-sm gap-2">
                <ImageIcon className="w-10 h-10 opacity-40" />
                <span>Nenhum screenshot disponível</span>
              </div>
            )}
          </div>

          {/* Comment dots timeline */}
          {displayComments.filter((c: any) => c.timestamp_ms != null).length > 0 && (
            <div className="relative mt-2 h-5">
              <div className="absolute inset-0 rounded-full bg-[var(--surface-2)]" />
              {(() => {
                const videoDurationMs = liveVideoRef.current ? liveVideoRef.current.duration * 1000 : 0;
                const maxMs = videoDurationMs > 0 ? videoDurationMs : Math.max(...displayComments.map((c: any) => c.timestamp_ms || 0), 1);
                return displayComments
                  .filter((c: any) => c.timestamp_ms != null)
                  .map((comment: any) => {
                    const pct = Math.min(100, Math.max(0, (comment.timestamp_ms / maxMs) * 100));
                    const isOpen = activeCommentDot === comment.id;
                    return (
                      <div key={comment.id} className="absolute top-1/2 -translate-y-1/2" style={{ left: `${pct}%` }}>
                        <button
                          type="button"
                          className="w-3.5 h-3.5 rounded-full border-2 border-teal-400 bg-teal-500 hover:scale-125 transition-transform z-10 relative"
                          title={comment.content}
                          onClick={() => setActiveCommentDot(isOpen ? null : comment.id)}
                        />
                        {isOpen && (
                          <div className="absolute bottom-5 left-1/2 -translate-x-1/2 z-20 w-52 rounded-lg border border-[var(--border)] bg-[var(--surface-1)] p-2 shadow-xl text-xs text-[var(--text)]">
                            <div className="text-teal-500 font-mono mb-1">{formatTimeMs(comment.timestamp_ms)}</div>
                            <p className="whitespace-pre-wrap">{comment.content}</p>
                            <div className="text-[10px] mt-1 text-[var(--text-muted)]">{comment.user_name || 'Usuário'}</div>
                          </div>
                        )}
                      </div>
                    );
                  });
              })()}
            </div>
          )}

          {/* Metadata badges (NO emojis!) */}
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border)] text-xs text-[var(--text-muted)]">
            {exec.video_enabled ? (
              <span className="inline-flex items-center gap-1 rounded bg-teal-500/10 text-teal-600 dark:text-teal-400 border border-teal-500/25 px-2 py-0.5">
                <FileVideo className="w-3 h-3" /> Vídeo ativado
              </span>
            ) : null}
            {exec.screenshot_enabled !== 0 && (
              <span className="inline-flex items-center gap-1 rounded bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/25 px-2 py-0.5">
                <Camera className="w-3 h-3" /> Screenshot ativado
              </span>
            )}
            <span>Iniciado: {exec.started_at ? formatDate(exec.started_at) : '—'}</span>
            <span>· Concluído: {exec.finished_at ? formatDate(exec.finished_at) : '—'}</span>
          </div>
          </div>
        </div>

        {/* Right: Parecer de Homologação Humana + Comentários */}
        <div className="space-y-4">
          <section aria-label="Parecer de Homologação Humana" className="oc-pane overflow-hidden">
            <div className="oc-pane-head">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-3.5 h-3.5 text-[var(--primary)]" />
                <span>[02] PARECER DE HOMOLOGAÇÃO</span>
              </div>
              <span className="oc-role-badge" data-tone="crimson">QA</span>
            </div>
            <div className="p-4 space-y-3">

            <label className="block text-xs font-medium text-[var(--text-muted)]">
              Decisão do QA / Homologador
              <select
                className="input mt-1 text-xs"
                value={reviewStatus}
                onChange={(e) => setReviewStatus(e.target.value as ReviewStatus)}
              >
                <option value="pending">Pendente</option>
                <option value="approved">Aprovado</option>
                <option value="approved_with_remarks">Aprovado com Ressalvas</option>
                <option value="rejected">Reprovado</option>
              </select>
            </label>

            <label className="block text-xs font-medium text-[var(--text-muted)]">
              Observações / Evidência de parecer
              <textarea
                rows={3}
                className="input mt-1 text-xs"
                placeholder="Descreva ressalvas, bug encontrado ou validação humana..."
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
              />
            </label>

            <button
              type="button"
              onClick={() => saveReview.mutate()}
              disabled={saveReview.isPending}
              className="btn-primary w-full min-h-9 py-1.5 text-xs"
            >
              {saveReview.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Salvar Parecer</span>
            </button>
            </div>
          </section>

          <section aria-label="Comentários da execução" className="oc-pane overflow-hidden">
            <div className="oc-pane-head">
              <span>COMENTÁRIOS ({displayComments.length})</span>
              {viewerCurrentTimeMs > 0 && (
                <span className="text-[11px] font-mono text-teal-500">@ {formatTimeMs(viewerCurrentTimeMs)}</span>
              )}
            </div>
            <div className="p-4 space-y-2.5">
            <textarea
              className="input min-h-[68px] text-xs w-full"
              placeholder="Adicionar comentário técnico..."
              value={commentDraft}
              onChange={(e) => setCommentDraft(e.target.value)}
            />
            <button
              type="button"
              className="btn-secondary w-full min-h-8 py-1 text-xs"
              disabled={!commentDraft.trim() || addComment.isPending}
              onClick={() => addComment.mutate()}
            >
              {addComment.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />}
              <span>Comentar</span>
            </button>
            {displayComments.length > 0 && (
              <ul className="space-y-1.5 max-h-40 overflow-y-auto pt-1">
                {displayComments.map((c: any) => (
                  <li key={c.id} className="rounded-lg bg-[var(--surface-2)] p-2 text-xs">
                    <span className="font-semibold text-[var(--text)]">{c.user_name || 'Usuário'}: </span>
                    <span className="text-[var(--text-muted)]">{c.content}</span>
                  </li>
                ))}
              </ul>
            )}
            </div>
          </section>
        </div>
      </div>

      {/* Trace Tabs */}
      <div className="flex overflow-x-auto gap-1 border-b border-[var(--border)]">
        {[
          { key: 'steps', label: `Timeline (${displayStepsWithArtifacts.length})`, icon: Clock },
          { key: 'api', label: `Métricas API (${apiMetrics.length})`, icon: Activity },
          { key: 'logs', label: 'Console Logs', icon: Terminal },
          { key: 'artifacts', label: `Evidências (${displayArtifacts.length})`, icon: ImageIcon },
          { key: 'code', label: 'Código & Base', icon: FileText },
        ].map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key as any)}
            className={`inline-flex items-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-medium whitespace-nowrap border-b-2 -mb-px transition-colors cursor-pointer ${
              tab === key
                ? 'text-[var(--primary)] border-[var(--primary)]'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text)]'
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
              {isActive ? 'Aguardando steps…' : 'Nenhum step registrado'}
            </div>
          ) : (
            (() => {
              const totalDur = displayStepsWithArtifacts.reduce((acc: number, s: any) => acc + (s.duration_ms || 0), 0);
              return displayStepsWithArtifacts.map((step: any, idx: number) => (
                <StepRow key={step.id || step.step_index || idx} step={step} index={idx} totalDuration={totalDur} />
              ));
            })()
          )}
        </div>
      )}

      {tab === 'api' && (
        <div className="card overflow-hidden">
          {apiMetrics.length === 0 ? (
            <p className="p-8 text-center text-sm text-[var(--text-muted)]">
              Nenhuma métrica de chamada API registrada nesta execução.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--surface-2)] text-left">
                    <th className="px-4 py-2.5 font-semibold text-[var(--text-muted)]">Método</th>
                    <th className="px-4 py-2.5 font-semibold text-[var(--text-muted)]">Endpoint / URL</th>
                    <th className="px-4 py-2.5 font-semibold text-[var(--text-muted)]">Status</th>
                    <th className="px-4 py-2.5 font-semibold text-[var(--text-muted)]">Contrato</th>
                    <th className="px-4 py-2.5 font-semibold text-[var(--text-muted)] text-right">Latência (ms)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {apiMetrics.map((m, i) => {
                    const status = m.status ?? 200;
                    const err = status >= 400 || m.contractOk === false;
                    const ms = m.durationMs;
                    const msClass =
                      ms == null
                        ? 'text-[var(--text-muted)]'
                        : ms > 1000
                          ? 'text-[var(--error)] font-bold'
                          : ms > 400
                            ? 'text-[var(--warning)] font-semibold'
                            : 'text-[var(--success)] font-semibold';
                    return (
                      <tr key={i} className="hover:bg-[var(--surface-2)]/50">
                        <td className="px-4 py-2.5 font-mono font-semibold text-[var(--primary)]">{m.method || 'GET'}</td>
                        <td className="px-4 py-2.5 font-mono text-xs text-[var(--text)] break-all max-w-md">
                          {m.endpoint || m.url || '—'}
                          {m.notes && <span className="block text-[11px] text-[var(--text-muted)]">{m.notes}</span>}
                        </td>
                        <td className="px-4 py-2.5 font-mono">
                          <span className={`rounded px-1.5 py-0.5 text-xs ${status >= 400 ? 'bg-[var(--error)]/15 text-[var(--error)]' : 'bg-[var(--success)]/15 text-[var(--success)]'}`}>
                            {status}
                          </span>
                        </td>
                        <td className="px-4 py-2.5">
                          {m.contractOk === false ? (
                            <span className="inline-flex items-center gap-1 text-xs text-[var(--error)]">
                              <XCircle className="w-3.5 h-3.5" /> Falhou
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs text-[var(--success)]">
                              <CheckCircle2 className="w-3.5 h-3.5" /> OK
                            </span>
                          )}
                        </td>
                        <td className={`px-4 py-2.5 font-mono text-right tabular-nums ${msClass}`}>
                          {ms != null ? `${ms} ms` : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'logs' && (
        <div
          ref={logsRef}
          className="card rounded-lg font-mono text-xs text-emerald-300 p-4 overflow-y-auto bg-slate-950"
          style={{ height: '460px', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}
        >
          {displayLogs || <span className="text-slate-500">{isActive ? 'Aguardando logs…' : 'Nenhum log disponível.'}</span>}
        </div>
      )}

      {tab === 'artifacts' && <ArtifactsTab artifacts={displayArtifacts} />}

      {tab === 'code' && (
        <CodeEditorTab
          execId={execId!}
          script={liveScript}
          automationBaseData={automationBaseQuery.data}
          isLoadingBase={automationBaseQuery.isPending}
          codeDraft={codeDraft}
          setCodeDraft={setCodeDraft}
          patchStatus={codePatchStatus}
          currentStepName={currentStepName}
          isActive={isActive}
          isExecPaused={isExecPaused}
          socketRef={socketRef}
          onPatchSent={() => setCodePatchStatus('sending')}
          onRerunCreated={(newId) => navigate(`/executions/${newId}`)}
        />
      )}

      <RerunWithBaseModal
        open={showRerunModal}
        onClose={() => setShowRerunModal(false)}
        executionId={execId}
        testCaseId={exec.test_case_id}
        defaultTitle={exec.tc_title || exec.script_filename}
      />

      {/* Side-by-side comparison modal */}
      <TechnicalDialog
        open={showCompareModal}
        onClose={() => setShowCompareModal(false)}
        size="xl"
        eyebrow="Comparação de Trace"
        title="Comparação com Execução Anterior"
        ariaLabel="Comparação com Execução Anterior"
      >
            <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[var(--border)] gap-4">
              <div className="space-y-2">
                <p className="text-xs font-mono font-bold uppercase text-[var(--primary)]">Execução Atual (#{exec.id.slice(0, 8)})</p>
                <p className="text-xs text-[var(--text-muted)]">
                  Status: {statusLabel(exec.status)} · Duração: {formatDuration(exec.duration_ms)} · Steps: {displaySteps.length}
                </p>
                {displaySteps.map((s: any, i: number) => (
                  <div key={i} className="flex items-center justify-between rounded bg-[var(--surface-2)] px-2.5 py-1.5 text-xs">
                    <span className="truncate text-[var(--text)]">{s.name}</span>
                    <span className="font-mono text-[var(--text-muted)]">{formatDuration(s.duration_ms)}</span>
                  </div>
                ))}
              </div>
              <div className="space-y-2 md:pl-4 pt-3 md:pt-0">
                <p className="text-xs font-mono font-bold uppercase text-[var(--text-muted)]">
                  {previousPeer ? `Execução Anterior (#${previousPeer.id.slice(0, 8)})` : 'Sem execução anterior'}
                </p>
                {previousPeer ? (
                  <PeerCompareDetail peerId={previousPeer.id} />
                ) : (
                  <p className="text-xs text-[var(--text-muted)] py-6">Nenhuma execução anterior encontrada para comparar.</p>
                )}
              </div>
            </div>
      </TechnicalDialog>
    </div>
  );
}

function PeerCompareDetail({ peerId }: { peerId: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ['execution', peerId],
    queryFn: () => executionsApi.get(peerId),
  });
  if (isLoading) return <Loader2 className="w-4 h-4 animate-spin text-[var(--primary)]" />;
  const peer = data?.data?.execution;
  const peerSteps: any[] = data?.data?.steps || [];
  if (!peer) return null;
  return (
    <div className="space-y-2">
      <p className="text-xs text-[var(--text-muted)]">
        Status: {statusLabel(peer.status)} · Duração: {formatDuration(peer.duration_ms)} · Steps: {peerSteps.length}
      </p>
      {peerSteps.map((s: any, i: number) => (
        <div key={i} className="flex items-center justify-between rounded bg-[var(--surface-2)] px-2.5 py-1.5 text-xs">
          <span className="truncate text-[var(--text)]">{s.name}</span>
          <span className="font-mono text-[var(--text-muted)]">{formatDuration(s.duration_ms)}</span>
        </div>
      ))}
    </div>
  );
}

function mergeByStepIndex(baseSteps: any[], liveSteps: any[]) {
  const merged = new Map<number, any>();
  for (const step of baseSteps || []) merged.set(step.step_index ?? merged.size, step);
  for (const step of liveSteps || []) merged.set(step.step_index ?? merged.size, { ...merged.get(step.step_index ?? merged.size), ...step });
  return Array.from(merged.values()).sort((a, b) => (a.step_index ?? 0) - (b.step_index ?? 0));
}

function mergeArtifacts(baseArtifacts: any[], liveArtifacts: any[]) {
  const merged = new Map<string, any>();
  for (const artifact of baseArtifacts || []) merged.set(artifact.id || artifact.filename, artifact);
  for (const artifact of liveArtifacts || []) merged.set(artifact.id || artifact.filename, artifact);
  return Array.from(merged.values()).sort(sortArtifactsNewestFirst);
}

function mergeComments(baseComments: any[], liveComments: any[]) {
  const merged = new Map<string, any>();
  for (const comment of baseComments || []) merged.set(comment.id, comment);
  for (const comment of liveComments || []) merged.set(comment.id, comment);
  return Array.from(merged.values()).sort((a, b) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime());
}

function attachStepScreenshots(steps: any[], artifacts: any[]) {
  const screenshotByIndex = new Map<number, any>();
  for (const artifact of artifacts || []) {
    if (artifact.type !== 'screenshot' || !artifact.filename) continue;
    const match = artifact.filename.match(/step[-_](\d+)/i);
    if (!match) continue;
    screenshotByIndex.set(Number(match[1]), artifact);
  }
  return (steps || []).map((step: any) => {
    const screenshot = screenshotByIndex.get(step.step_index);
    if (!screenshot || step.screenshot_url) return step;
    return { ...step, screenshot_url: screenshot.url };
  });
}

function sortArtifactsNewestFirst(a: any, b: any) {
  return artifactTimestamp(b) - artifactTimestamp(a);
}

function selectLiveViewerMedia(artifacts: any[], isActive: boolean) {
  const screenshots = (artifacts || []).filter((a: any) => a.type === 'screenshot').sort(sortArtifactsNewestFirst);
  const videos = (artifacts || []).filter((a: any) => a.type === 'video').sort(sortArtifactsNewestFirst);
  const liveScreenshot = screenshots.find((a: any) => Boolean(a && (a.__live || a.id == null)));
  const liveVideo = videos.find((a: any) => Boolean(a && (a.__live || a.id == null)));
  const screenshot = isActive ? liveScreenshot || screenshots[0] || null : screenshots[0] || null;
  const video = isActive ? liveVideo || videos[0] || null : videos[0] || null;
  const primary = isActive
    ? liveScreenshot
      ? { kind: 'screenshot', asset: liveScreenshot }
      : liveVideo
        ? { kind: 'video', asset: liveVideo }
        : screenshot
          ? { kind: 'screenshot', asset: screenshot }
          : video
            ? { kind: 'video', asset: video }
            : null
    : video
      ? { kind: 'video', asset: video }
      : screenshot
        ? { kind: 'screenshot', asset: screenshot }
        : null;
  return { screenshot, video, primary };
}

function artifactTimestamp(artifact: any) {
  if (!artifact) return 0;
  if (typeof artifact.timestamp_ms === 'number') return artifact.timestamp_ms;
  if (typeof artifact.__receivedAt === 'number') return artifact.__receivedAt;
  return new Date(artifact.created_at || 0).getTime();
}

function formatTimeMs(value: number) {
  const totalSeconds = Math.max(0, Math.floor((value || 0) / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return hours > 0
    ? `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
    : `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function StepRow({ step, index, totalDuration }: { step: any; index: number; totalDuration: number }) {
  const [open, setOpen] = useState(false);

  const statusColorMap: Record<string, { border: string; icon: React.ReactNode; bg: string }> = {
    passed: { border: '#10b981', icon: <CheckCircle2 className="w-4 h-4 text-[var(--success)] flex-shrink-0" />, bg: 'bg-emerald-500' },
    failed: { border: '#ef4444', icon: <XCircle className="w-4 h-4 text-[var(--error)] flex-shrink-0" />, bg: 'bg-rose-500' },
    running: { border: '#3859dc', icon: <Loader2 className="w-4 h-4 text-[var(--primary)] animate-spin flex-shrink-0" />, bg: 'bg-sky-500' },
    skipped: { border: '#64748b', icon: <Clock className="w-4 h-4 text-[var(--text-muted)] flex-shrink-0" />, bg: 'bg-slate-500' },
  };
  const statusColor = statusColorMap[step.status] || statusColorMap.skipped;
  const durationPct = totalDuration > 0 && step.duration_ms ? Math.min(100, Math.round((step.duration_ms / totalDuration) * 100)) : 0;
  const hasDetails = Boolean(step.error_message || step.screenshot_url);

  return (
    <div className="card overflow-hidden" style={{ borderLeft: `3px solid ${statusColor.border}` }}>
      <div
        className={`flex items-center gap-3 px-4 py-2.5 transition-colors ${hasDetails ? 'cursor-pointer hover:bg-[var(--surface-2)]' : ''}`}
        onClick={() => hasDetails && setOpen(!open)}
      >
        {statusColor.icon}
        <span className="text-xs w-5 flex-shrink-0 font-mono text-[var(--text-muted)] tabular-nums">{index + 1}</span>
        <span className="flex-1 text-sm truncate text-[var(--text)]">{step.name}</span>
        {step.type && (
          <span className="text-xs px-1.5 py-0.5 rounded flex-shrink-0 hidden sm:block bg-[var(--surface-3)] text-[var(--text-muted)] border border-[var(--border)]">
            {step.type}
          </span>
        )}
        {step.duration_ms != null && (
          <span className="text-xs font-mono flex-shrink-0 text-[var(--text-muted)] tabular-nums">{formatDuration(step.duration_ms)}</span>
        )}
        {hasDetails && (open ? <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)]" /> : <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)]" />)}
      </div>

      {durationPct > 0 && (
        <div className="h-0.5 w-full bg-[var(--border)]">
          <div className={`h-full ${statusColor.bg} opacity-60`} style={{ width: `${durationPct}%` }} />
        </div>
      )}

      {open && hasDetails && (
        <div className="px-4 pb-3 pt-2 border-t border-[var(--border)] space-y-2">
          {step.error_message && (
            <pre className="text-xs text-[var(--error)] font-mono whitespace-pre-wrap break-all bg-rose-500/5 rounded p-2 border border-rose-500/20">
              {step.error_message}
            </pre>
          )}
          {step.screenshot_url && (
            <AuthImage src={step.screenshot_url} alt="Screenshot do step" className="rounded border border-[var(--border)] max-w-full max-h-64 object-contain" />
          )}
        </div>
      )}
    </div>
  );
}

const CODE_SNIPPETS = [
  { label: 'Screenshot', icon: Camera, code: "  await page.screenshot({ path: 'test-results/manual-screenshot.png' });\n" },
  { label: 'Aguardar elemento', icon: Clock, code: "  await page.getByRole('button', { name: 'Continuar' }).waitFor({ state: 'visible' });\n" },
  { label: 'Click', icon: MousePointer, code: "  await page.click('SELECTOR');\n" },
  { label: 'Fill', icon: Pencil, code: "  await page.fill('SELECTOR', 'TEXTO');\n" },
  { label: 'Press key', icon: Keyboard, code: "  await page.keyboard.press('Enter');\n" },
  { label: 'Expect visible', icon: CheckCircle2, code: "  await expect(page.locator('SELECTOR')).toBeVisible();\n" },
];

function CodeEditorTab({
  execId,
  script,
  automationBaseData,
  isLoadingBase,
  codeDraft,
  setCodeDraft,
  patchStatus,
  currentStepName,
  isActive,
  isExecPaused,
  socketRef,
  onPatchSent,
  onRerunCreated,
}: {
  execId: string;
  script: { content: string; filename: string; type: string } | null;
  automationBaseData?: {
    resolved_base?: AutomationBaseConfig;
    automation_base?: AutomationBaseConfig;
    automation_base_override?: AutomationBaseConfig | null;
    script_content?: string | null;
  };
  isLoadingBase: boolean;
  codeDraft: string | null;
  setCodeDraft: (v: string | null) => void;
  patchStatus: 'idle' | 'sending' | 'ok' | 'error';
  currentStepName: string | null;
  isActive: boolean;
  isExecPaused: boolean;
  socketRef: React.MutableRefObject<any>;
  onPatchSent: () => void;
  onRerunCreated: (newExecId: string) => void;
}) {
  const toast = useToast();
  const [showSnippets, setShowSnippets] = useState(false);
  const [baseInit, setBaseInit] = useState(false);
  const [targetMode, setTargetMode] = useState<NonNullable<AutomationBaseConfig['targetMode']>>('auto');
  const [baseUrl, setBaseUrl] = useState('');
  const [expectedHttpStatus, setExpectedHttpStatus] = useState(200);
  const [maxApiLatencyMs, setMaxApiLatencyMs] = useState(3000);
  const [simulateRegression, setSimulateRegression] = useState(false);
  const [simulateFix, setSimulateFix] = useState(false);
  const [variablesText, setVariablesText] = useState('{}');
  const [customScriptText, setCustomScriptText] = useState('');

  useEffect(() => {
    if (automationBaseData && !baseInit) {
      const b = automationBaseData.resolved_base || automationBaseData.automation_base_override || automationBaseData.automation_base || {};
      setTargetMode((b.targetMode as any) || 'auto');
      setBaseUrl(b.baseUrl || '');
      setExpectedHttpStatus(Number(b.expectedHttpStatus ?? 200));
      setMaxApiLatencyMs(Number(b.maxApiLatencyMs ?? 3000));
      setSimulateRegression(Boolean(b.simulateRegression));
      setSimulateFix(Boolean(b.simulateFix));
      setVariablesText(JSON.stringify(b.variables || {}, null, 2));
      setCustomScriptText(b.customScript || automationBaseData.script_content || '');
      setBaseInit(true);
    }
  }, [automationBaseData, baseInit]);

  const rerunWithBase = useMutation({
    mutationFn: async (persist: boolean) => {
      let parsedVars: Record<string, any> = {};
      try {
        parsedVars = JSON.parse(variablesText || '{}');
      } catch {
        throw new Error('JSON de variáveis inválido');
      }
      const override: AutomationBaseConfig = {
        targetMode,
        baseUrl: baseUrl.trim() || undefined,
        expectedHttpStatus: Number(expectedHttpStatus) || 200,
        maxApiLatencyMs: Number(maxApiLatencyMs) || 3000,
        simulateRegression,
        simulateFix,
        variables: parsedVars,
        customScript: customScriptText.trim() || undefined,
      };
      return execEngineApi.rerunExecution(execId, {
        automation_base_override: override,
        scriptContent: customScriptText.trim() || undefined,
        persist_to_case: persist,
      });
    },
    onSuccess: (res, persist) => {
      toast.success(persist ? 'Base salva no caso e re-execução iniciada' : 'Variação iniciada');
      if (res.data?.execution?.id) onRerunCreated(res.data.execution.id);
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || err?.message || 'Erro ao re-executar com base'),
  });

  const effectiveScript = script || (automationBaseData?.script_content ? { content: automationBaseData.script_content, filename: 'automation-base.spec.mjs', type: 'script' } : null);
  const content = effectiveScript?.content || '';
  const isDirty = codeDraft !== null && codeDraft !== content;

  return (
    <div className="space-y-4">
      {/* Editable Automation Base panel */}
      <section aria-label="Base de Automação e Variáveis" className="card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-[var(--primary)]" />
            <h3 className="text-sm font-semibold text-[var(--text)]">Base de Automação (Re-execução / Variação)</h3>
            {isLoadingBase && <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--text-muted)]" />}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={rerunWithBase.isPending}
              onClick={() => rerunWithBase.mutate(false)}
              className="btn-secondary min-h-8 py-1 px-3 text-xs"
            >
              <Zap className="w-3.5 h-3.5 text-[var(--primary)]" /> Executar Variação
            </button>
            <button
              type="button"
              disabled={rerunWithBase.isPending}
              onClick={() => rerunWithBase.mutate(true)}
              className="btn-primary min-h-8 py-1 px-3 text-xs"
            >
              {rerunWithBase.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              Salvar na Base & Re-executar
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <label className="block text-xs text-[var(--text-muted)]">
            Target Mode
            <select className="input mt-1 text-xs" value={targetMode} onChange={(e) => setTargetMode(e.target.value as any)}>
              <option value="auto">auto</option>
              <option value="sandbox">sandbox</option>
              <option value="live">live</option>
              <option value="ephemeral">ephemeral</option>
            </select>
          </label>
          <label className="block text-xs text-[var(--text-muted)]">
            Base URL
            <input className="input mt-1 font-mono text-xs" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://..." />
          </label>
          <label className="block text-xs text-[var(--text-muted)]">
            HTTP Esperado
            <input type="number" className="input mt-1 font-mono text-xs" value={expectedHttpStatus} onChange={(e) => setExpectedHttpStatus(Number(e.target.value) || 200)} />
          </label>
          <label className="block text-xs text-[var(--text-muted)]">
            Latência Max API (ms)
            <input type="number" className="input mt-1 font-mono text-xs" value={maxApiLatencyMs} onChange={(e) => setMaxApiLatencyMs(Number(e.target.value) || 3000)} />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/60 px-3 py-2 text-xs text-[var(--text)] cursor-pointer">
            <input type="checkbox" checked={simulateRegression} onChange={(e) => setSimulateRegression(e.target.checked)} />
            <span>Simular regressão controlada</span>
          </label>
          <label className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/60 px-3 py-2 text-xs text-[var(--text)] cursor-pointer">
            <input type="checkbox" checked={simulateFix} onChange={(e) => setSimulateFix(e.target.checked)} />
            <span>Simular correção de fluxo</span>
          </label>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <label className="block text-xs text-[var(--text-muted)]">
            Variáveis JSON
            <textarea rows={4} className="input mt-1 font-mono text-xs" value={variablesText} onChange={(e) => setVariablesText(e.target.value)} spellCheck={false} />
          </label>
          <label className="block text-xs text-[var(--text-muted)]">
            Script / Override Playwright
            <textarea rows={4} className="input mt-1 font-mono text-xs" value={customScriptText} onChange={(e) => setCustomScriptText(e.target.value)} spellCheck={false} placeholder="// Script customizado opcional..." />
          </label>
        </div>
      </section>

      {!effectiveScript ? (
        <div className="card p-8 text-center">
          <FileText className="w-8 h-8 text-[var(--text-muted)] mx-auto mb-2 opacity-50" />
          <p className="text-[var(--text)] font-medium text-sm">Nenhum stream de script ativo</p>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            {isActive ? 'Aguardando conexão com o agente…' : 'Use o editor de Base de Automação acima para re-executar ou personalizar o script.'}
          </p>
        </div>
      ) : effectiveScript.type === 'test_case' ? (
        <div className="card p-6 text-center">
          <Terminal className="w-8 h-8 text-[var(--text-muted)] mx-auto mb-2" />
          <p className="text-[var(--text)] text-sm">Este teste usa steps configurados no editor e a Base de Automação acima.</p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <FileText className="w-4 h-4 text-[var(--text-muted)]" />
              <span className="text-sm font-medium truncate text-[var(--text)]">{effectiveScript.filename || 'test.spec.js'}</span>
              {currentStepName && isActive && (
                <span className="text-xs px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/25 truncate max-w-[220px]">
                  {currentStepName}
                </span>
              )}
            </div>
            {script && (
              <div className="flex items-center gap-2">
                <div className="relative">
                  <button type="button" className="btn-secondary min-h-8 py-1 text-xs" onClick={() => setShowSnippets((v) => !v)}>
                    <Plus className="w-3 h-3" /> Inserir
                  </button>
                  {showSnippets && (
                    <div className="absolute right-0 top-full mt-1 z-30 rounded-xl border border-[var(--border)] bg-[var(--surface-1)] shadow-xl py-1 w-52">
                      {CODE_SNIPPETS.map((s) => {
                        const Icon = s.icon;
                        return (
                          <button
                            key={s.label}
                            type="button"
                            className="w-full text-left flex items-center gap-2 px-3 py-1.5 text-xs hover:bg-[var(--surface-2)] text-[var(--text)]"
                            onClick={() => {
                              setCodeDraft((codeDraft ?? content) + '\n' + s.code);
                              setShowSnippets(false);
                            }}
                          >
                            <Icon className="w-3.5 h-3.5 text-[var(--primary)]" />
                            {s.label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
                {isDirty && (
                  <>
                    <button type="button" className="btn-secondary min-h-8 py-1 text-xs" onClick={() => setCodeDraft(null)}>
                      Descartar
                    </button>
                    <button
                      type="button"
                      className="btn-primary min-h-8 py-1 text-xs"
                      disabled={patchStatus === 'sending'}
                      onClick={() => {
                        if (!socketRef.current || codeDraft === null) return;
                        socketRef.current.emit('exec:code_patch', { execId, content: codeDraft });
                        onPatchSent();
                      }}
                    >
                      <Send className="w-3 h-3" />
                      {patchStatus === 'sending' ? 'Enviando…' : patchStatus === 'ok' ? 'Aplicado' : 'Aplicar'}
                    </button>
                  </>
                )}
                {!isDirty && codeDraft === null && (
                  <button type="button" className="btn-secondary min-h-8 py-1 text-xs" onClick={() => setCodeDraft(content)}>
                    <Pencil className="w-3 h-3" /> Editar
                  </button>
                )}
              </div>
            )}
          </div>

          {isActive && !isExecPaused && script && (
            <div className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs bg-amber-500/10 border border-amber-500/25 text-[var(--warning)]">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>Pause a execução antes de aplicar patches ao vivo.</span>
            </div>
          )}

          {codeDraft === null ? (
            <pre className="rounded-lg border border-[var(--border)] bg-slate-950 p-4 font-mono text-xs text-emerald-300 overflow-auto max-h-[500px]">
              {content}
            </pre>
          ) : (
            <textarea
              className="w-full h-[500px] rounded-lg border border-[var(--border)] bg-slate-950 p-4 font-mono text-xs text-emerald-300 outline-none"
              value={codeDraft}
              onChange={(e) => setCodeDraft(e.target.value)}
              spellCheck={false}
            />
          )}
        </div>
      )}
    </div>
  );
}

function ArtifactsTab({ artifacts }: { artifacts: any[] }) {
  const [showReports, setShowReports] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(0);

  const videos = artifacts.filter((a: any) => a.type === 'video');
  const screenshots = artifacts.filter((a: any) => a.type === 'screenshot' && a.url);
  const reports = artifacts.filter((a: any) => a.type !== 'video' && a.type !== 'screenshot');

  const lightboxItems: LightboxItem[] = useMemo(
    () =>
      screenshots.map((art: any) => ({
        id: art.id || art.filename,
        url: art.url,
        label: art.filename,
        filename: art.filename,
        isBug: isBugEvidence({ filename: art.filename }),
      })),
    [screenshots]
  );

  if (artifacts.length === 0) {
    return (
      <div className="card p-12 text-center">
        <ImageIcon className="w-10 h-10 text-[var(--text-muted)] mx-auto mb-3 opacity-50" />
        <p className="text-[var(--text)] font-medium text-sm">Nenhum artefato disponível</p>
        <p className="text-xs text-[var(--text-muted)] mt-1">Screenshots e vídeos aparecerão aqui após a execução</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {videos.map((art: any) => (
        <ArtifactRow key={art.id || art.filename} artifact={art} />
      ))}

      {screenshots.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-2">
            Screenshots ({screenshots.length})
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {screenshots.map((art: any, idx: number) => (
              <button
                key={art.id || art.filename}
                type="button"
                className="relative rounded-lg overflow-hidden border border-[var(--border)] bg-slate-950 aspect-video cursor-pointer group hover:border-[var(--primary)] transition-all"
                onClick={() => {
                  setLightboxIndex(idx);
                  setLightboxOpen(true);
                }}
              >
                <AuthImage src={art.url} alt={art.filename} className="w-full h-full object-cover group-hover:opacity-85 transition-opacity" />
                <span className="absolute bottom-1.5 left-1.5 right-1.5 truncate rounded bg-slate-950/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-200">
                  {art.filename}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {reports.length > 0 && (
        <div>
          <button
            type="button"
            className="flex items-center gap-2 text-xs text-[var(--text-muted)] hover:text-[var(--text)] py-1"
            onClick={() => setShowReports((v) => !v)}
          >
            {showReports ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            Relatórios e logs técnicos ({reports.length})
          </button>
          {showReports && (
            <div className="space-y-1.5 mt-1.5">
              {reports.map((art: any) => (
                <ArtifactRow key={art.id || art.filename} artifact={art} />
              ))}
            </div>
          )}
        </div>
      )}

      <Lightbox items={lightboxItems} initialIndex={lightboxIndex} open={lightboxOpen} onClose={() => setLightboxOpen(false)} />
    </div>
  );
}

function ArtifactRow({ artifact }: { artifact: any }) {
  const [expanded, setExpanded] = useState(false);
  const fullUrl = artifact.url ? resolveApiUrl(artifact.url) : null;
  const isVideo = artifact.type === 'video';

  return (
    <div className="card overflow-hidden">
      <div
        className="px-4 py-3 flex items-center gap-3 cursor-pointer hover:bg-[var(--surface-2)] transition-colors"
        onClick={() => fullUrl && setExpanded(!expanded)}
      >
        {isVideo ? <FileVideo className="w-4 h-4 text-teal-500 shrink-0" /> : <FileText className="w-4 h-4 text-[var(--text-muted)] shrink-0" />}
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium truncate text-[var(--text)]">{artifact.filename}</p>
          <p className="text-xs text-[var(--text-muted)]">{artifact.type}</p>
        </div>
        {fullUrl && (
          <a
            href={fullUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-ghost py-1 px-2 flex items-center gap-1.5 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <Download className="w-3 h-3" /> Baixar
          </a>
        )}
      </div>

      {expanded && fullUrl && isVideo && (
        <div className="border-t border-[var(--border)] p-3 bg-black">
          <video src={fullUrl} controls preload="none" width={1280} height={720} className="rounded-lg w-full max-h-[480px]" />
        </div>
      )}
    </div>
  );
}
