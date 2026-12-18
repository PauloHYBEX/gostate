import type {
  Execution,
  ExecutionApiMetric,
  ExecutionArtifactDto,
  ExecutionCommentDto,
  ExecutionStepDto,
} from '../../../lib/api';

export type ReviewStatus = 'pending' | 'approved' | 'approved_with_remarks' | 'rejected';

export interface ExecutionScriptState {
  content: string;
  filename: string;
  type: string;
}

export const REVIEW_META: Record<ReviewStatus, { label: string; cls: string }> = {
  pending: { label: 'Pendente', cls: 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)]' },
  approved: { label: 'Aprovado', cls: 'border-emerald-500/35 bg-emerald-500/12 text-[var(--success)]' },
  approved_with_remarks: { label: 'Aprovado com Ressalvas', cls: 'border-amber-500/35 bg-amber-500/12 text-[var(--warning)]' },
  rejected: { label: 'Reprovado', cls: 'border-rose-500/35 bg-rose-500/12 text-[var(--error)]' },
};

export function parseApiMetrics(exec?: Execution | null): ExecutionApiMetric[] {
  if (!exec) return [];
  try {
    if (Array.isArray(exec.api_metrics)) return exec.api_metrics;
    if (typeof exec.api_metrics === 'string' && exec.api_metrics.trim()) {
      const parsed: unknown = JSON.parse(exec.api_metrics);
      if (Array.isArray(parsed)) return parsed as ExecutionApiMetric[];
    }
  } catch {
    // fallback to result payload
  }
  try {
    const resObj =
      typeof exec.result === 'string'
        ? (JSON.parse(exec.result) as { apiMetrics?: unknown; diagnostics?: { apiCalls?: unknown } })
        : (exec.result as { apiMetrics?: unknown; diagnostics?: { apiCalls?: unknown } } | null | undefined);
    if (Array.isArray(resObj?.apiMetrics)) return resObj.apiMetrics as ExecutionApiMetric[];
    if (Array.isArray(resObj?.diagnostics?.apiCalls)) return resObj.diagnostics.apiCalls as ExecutionApiMetric[];
  } catch {
    // ignore invalid json
  }
  return [];
}

export function resolveEphemeralName(exec?: Execution | null): string | null {
  if (!exec) return null;
  if (exec.ephemeral_name) return exec.ephemeral_name;
  try {
    const sm =
      typeof exec.source_meta === 'string'
        ? (JSON.parse(exec.source_meta) as { ephemeral_name?: string | null })
        : exec.source_meta;
    return sm?.ephemeral_name || exec.ephemeral_container_id || null;
  } catch {
    return exec.ephemeral_container_id || null;
  }
}

export function stripAnsi(s: string): string {
  return s.replace(/\x1B\[[0-9;]*[mGKHFABCDsuJnhliM]|\x1B\([A-Z]|\x1B=/g, '');
}

export function mergeByStepIndex(baseSteps: ExecutionStepDto[], liveSteps: ExecutionStepDto[]): ExecutionStepDto[] {
  const merged = new Map<number, ExecutionStepDto>();
  for (const step of baseSteps || []) merged.set(step.step_index ?? merged.size, step);
  for (const step of liveSteps || []) {
    const key = step.step_index ?? merged.size;
    merged.set(key, { ...merged.get(key), ...step });
  }
  return Array.from(merged.values()).sort((a, b) => (a.step_index ?? 0) - (b.step_index ?? 0));
}

export function artifactTimestamp(artifact?: ExecutionArtifactDto | null): number {
  if (!artifact) return 0;
  if (typeof artifact.timestamp_ms === 'number') return artifact.timestamp_ms;
  if (typeof artifact.__receivedAt === 'number') return artifact.__receivedAt;
  return new Date(artifact.created_at || 0).getTime();
}

export function sortArtifactsNewestFirst(a: ExecutionArtifactDto, b: ExecutionArtifactDto): number {
  return artifactTimestamp(b) - artifactTimestamp(a);
}

export function mergeArtifacts(
  baseArtifacts: ExecutionArtifactDto[],
  liveArtifacts: ExecutionArtifactDto[]
): ExecutionArtifactDto[] {
  const merged = new Map<string, ExecutionArtifactDto>();
  for (const artifact of baseArtifacts || []) merged.set(artifact.id || artifact.filename, artifact);
  for (const artifact of liveArtifacts || []) merged.set(artifact.id || artifact.filename, artifact);
  return Array.from(merged.values()).sort(sortArtifactsNewestFirst);
}

export function mergeComments(
  baseComments: ExecutionCommentDto[],
  liveComments: ExecutionCommentDto[]
): ExecutionCommentDto[] {
  const merged = new Map<string, ExecutionCommentDto>();
  for (const comment of baseComments || []) merged.set(comment.id, comment);
  for (const comment of liveComments || []) merged.set(comment.id, comment);
  return Array.from(merged.values()).sort(
    (a, b) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime()
  );
}

export function attachStepScreenshots(
  steps: ExecutionStepDto[],
  artifacts: ExecutionArtifactDto[]
): ExecutionStepDto[] {
  const screenshotByIndex = new Map<number, ExecutionArtifactDto>();
  for (const artifact of artifacts || []) {
    if (artifact.type !== 'screenshot' || !artifact.filename) continue;
    const match = artifact.filename.match(/step[-_](\d+)/i);
    if (!match) continue;
    screenshotByIndex.set(Number(match[1]), artifact);
  }
  return (steps || []).map((step) => {
    const screenshot = screenshotByIndex.get(step.step_index);
    if (!screenshot || step.screenshot_url) return step;
    return { ...step, screenshot_url: screenshot.url };
  });
}

export function selectLiveViewerMedia(artifacts: ExecutionArtifactDto[], isActive: boolean) {
  const screenshots = (artifacts || []).filter((a) => a.type === 'screenshot').sort(sortArtifactsNewestFirst);
  const videos = (artifacts || []).filter((a) => a.type === 'video').sort(sortArtifactsNewestFirst);
  const liveScreenshot = screenshots.find((a) => Boolean(a && (a.__live || a.id == null)));
  const liveVideo = videos.find((a) => Boolean(a && (a.__live || a.id == null)));
  const screenshot = isActive ? liveScreenshot || screenshots[0] || null : screenshots[0] || null;
  const video = isActive ? liveVideo || videos[0] || null : videos[0] || null;
  return { screenshot, video };
}

export function formatTimeMs(value: number): string {
  const totalSeconds = Math.max(0, Math.floor((value || 0) / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return hours > 0
    ? `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
    : `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
