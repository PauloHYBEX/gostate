import { useEffect, useRef, useState } from 'react';
import type { QueryClient } from '@tanstack/react-query';
import type { Socket } from 'socket.io-client';
import type { ExecutionArtifactDto, ExecutionCommentDto, ExecutionStepDto } from '../../../lib/api';
import { getSharedSocket } from '../../../lib/socket';
import type { ExecutionScriptState } from './executionMetrics';

interface StepEventPayload {
  execId: string;
  event?: string;
  stepIndex?: number;
  name?: string;
  status?: string;
  category?: string;
  duration?: number;
  error?: string;
  timestamp?: number;
}

interface ExecEventPayload {
  id?: string;
  execId?: string;
}

export function useExecutionRealtime(
  execId: string | undefined,
  qc: QueryClient,
  logsRef: React.RefObject<HTMLDivElement | null>
) {
  const socketRef = useRef<Socket | null>(null);
  const lastSocketRefreshAtRef = useRef(0);
  const frameTimesRef = useRef<number[]>([]);

  const [liveLogs, setLiveLogs] = useState('');
  const [liveFrame, setLiveFrame] = useState<{ execId: string; image: string } | undefined>(undefined);
  const [liveFrameCount, setLiveFrameCount] = useState(0);
  const [streamFps, setStreamFps] = useState(0);
  const [liveSteps, setLiveSteps] = useState<ExecutionStepDto[]>([]);
  const [liveArtifacts, setLiveArtifacts] = useState<ExecutionArtifactDto[]>([]);
  const [liveComments, setLiveComments] = useState<ExecutionCommentDto[]>([]);
  const [isPaused, setIsPaused] = useState(false);
  const [liveScript, setLiveScript] = useState<ExecutionScriptState | null>(null);
  const [codeDraft, setCodeDraft] = useState<string | null>(null);
  const [codePatchStatus, setCodePatchStatus] = useState<'idle' | 'sending' | 'ok' | 'error'>('idle');
  const [currentStepName, setCurrentStepName] = useState<string | null>(null);

  useEffect(() => {
    setLiveFrame(undefined);
    setLiveFrameCount(0);
    setStreamFps(0);
    frameTimesRef.current = [];

    const socket = getSharedSocket();
    if (!socket || !execId) return;
    socketRef.current = socket;

    const onConnect = () => socket.emit('exec:watch', execId);
    if (socket.connected) socket.emit('exec:watch', execId);

    const refreshExec = (payload?: ExecEventPayload) => {
      if (payload?.id === execId || payload?.execId === execId) {
        const now = Date.now();
        if (now - lastSocketRefreshAtRef.current < 250) return;
        lastSocketRefreshAtRef.current = now;
        qc.invalidateQueries({ queryKey: ['execution', execId] });
      }
    };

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
      if (payload.execId !== execId) return;
      setLiveLogs((prev) => prev + payload.line);
      setTimeout(() => {
        logsRef.current?.scrollTo({ top: logsRef.current.scrollHeight, behavior: 'smooth' });
      }, 50);
    };

    const onStep = (payload: StepEventPayload) => {
      if (payload.execId !== execId) return;
      if (payload.event === 'stepBegin') setCurrentStepName(payload.name || null);
      else if (payload.event === 'stepEnd') setCurrentStepName(null);
      setLiveSteps((prev) => {
        const stepIdx = payload.stepIndex ?? prev.length;
        const nextStep: ExecutionStepDto = {
          step_index: stepIdx,
          name: payload.name || `Step ${stepIdx + 1}`,
          status: payload.event === 'stepBegin' ? 'running' : payload.status || 'passed',
          type: payload.category || 'action',
          duration_ms: payload.event === 'stepBegin' ? null : (payload.duration ?? null),
          error_message: payload.event === 'stepBegin' ? null : (payload.error ?? null),
          timestamp_ms: payload.timestamp ?? null,
        };
        const existingIdx = prev.findIndex((s) => s.step_index === stepIdx);
        if (existingIdx === -1) return [...prev, nextStep].sort((a, b) => (a.step_index ?? 0) - (b.step_index ?? 0));
        const clone = [...prev];
        clone[existingIdx] = { ...clone[existingIdx], ...nextStep };
        return clone.sort((a, b) => (a.step_index ?? 0) - (b.step_index ?? 0));
      });
    };

    const onPaused = (payload: ExecEventPayload) => {
      if (payload.execId === execId) setIsPaused(true);
    };
    const onResumed = (payload: ExecEventPayload) => {
      if (payload.execId === execId) setIsPaused(false);
    };
    const onScript = (payload: { execId: string; content?: string; filename?: string; type?: string }) => {
      if (payload.execId !== execId) return;
      setLiveScript({ content: payload.content || '', filename: payload.filename || '', type: payload.type || 'script' });
      setCodeDraft(null);
    };
    const onCodePatched = (payload: { execId: string; ok?: boolean }) => {
      if (payload.execId !== execId) return;
      setCodePatchStatus(payload.ok ? 'ok' : 'error');
      setTimeout(() => setCodePatchStatus('idle'), 3000);
    };
    const onArtifact = (payload: { execId: string; artifact?: ExecutionArtifactDto }) => {
      if (payload.execId !== execId || !payload.artifact) return;
      const incoming = payload.artifact;
      setLiveArtifacts((prev) => {
        const liveArtifact: ExecutionArtifactDto = { ...incoming, __live: true, __receivedAt: Date.now() };
        if (prev.some((a) => (a.id && a.id === liveArtifact.id) || a.filename === liveArtifact.filename)) return prev;
        return [...prev, liveArtifact];
      });
      refreshExec(payload);
    };
    const onComment = (payload: { execId: string; comment?: ExecutionCommentDto }) => {
      if (payload.execId !== execId || !payload.comment) return;
      const comment = payload.comment;
      setLiveComments((prev) => (prev.some((c) => c.id === comment.id) ? prev : [...prev, comment]));
    };

    socket.on('connect', onConnect);
    socket.on('exec:live', onLive);
    socket.on('exec:log', onLog);
    socket.on('exec:step', onStep);
    socket.on('exec:paused', onPaused);
    socket.on('exec:resumed', onResumed);
    socket.on('exec:script', onScript);
    socket.on('exec:code_patch_result', onCodePatched);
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
      socket.off('exec:code_patch_result', onCodePatched);
      socket.off('exec:code_patched', onCodePatched);
      socket.off('exec:artifact', onArtifact);
      socket.off('exec:comment', onComment);
      socket.off('exec:started', refreshExec);
      socket.off('exec:finished', refreshExec);
      socket.off('exec:update', refreshExec);
      socket.off('exec:cancelled', refreshExec);
      socketRef.current = null;
    };
  }, [execId, qc, logsRef]);

  return {
    socketRef,
    liveLogs,
    liveFrame,
    liveFrameCount,
    streamFps,
    liveSteps,
    liveArtifacts,
    liveComments,
    isPaused,
    liveScript,
    codeDraft,
    setCodeDraft,
    codePatchStatus,
    setCodePatchStatus,
    currentStepName,
  };
}
