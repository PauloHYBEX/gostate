import { Handle, Position, type NodeProps } from 'reactflow';
import { AlertTriangle, CheckCircle2, Database, GitBranch, Globe, Terminal, XCircle } from 'lucide-react';
import type { TestCaseStepDto } from '../../lib/api';

function NodeStatusPill({ warning, okLabel = 'Pronto' }: { warning?: string | null; okLabel?: string }) {
  if (warning) {
    return (
      <span
        title={warning}
        className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/12 px-1.5 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-300 shrink-0"
      >
        <AlertTriangle className="w-2.5 h-2.5" aria-hidden="true" />
        <span className="truncate max-w-[92px]">{warning}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-300 shrink-0">
      <CheckCircle2 className="w-2.5 h-2.5" aria-hidden="true" />
      <span>{okLabel}</span>
    </span>
  );
}

function isWeakSelector(selector?: string): boolean {
  if (!selector) return false;
  return /nth-child|nth-of-type|\[\d+\]|\/\//i.test(selector);
}

export function WebFlowNode({ data, selected, isConnectable }: NodeProps) {
  const stepCount = Array.isArray(data.steps) ? data.steps.length : 0;
  const hasWeak =
    Array.isArray(data.steps) &&
    (data.steps as TestCaseStepDto[]).some((s) => isWeakSelector(typeof s?.params?.selector === 'string' ? s.params.selector : undefined));
  const warning = !data.url
    ? 'URL pendente'
    : stepCount === 0
      ? 'Sem passos'
      : hasWeak
        ? 'Seletor frágil'
        : null;

  return (
    <div
      className={`px-3.5 py-3 rounded-lg border bg-[var(--deep)] min-w-[225px] max-w-[270px] transition-colors ${
        selected
          ? 'border-[var(--primary)] ring-2 ring-[var(--primary)]/35'
          : warning
            ? 'border-amber-500/55 hover:border-amber-500/85'
            : 'border-cyan-500/45 hover:border-cyan-500/80'
      }`}
    >
      <Handle type="target" position={Position.Top} isConnectable={isConnectable} className="!bg-cyan-500 !w-2.5 !h-2.5" />
      <div className="flex items-center gap-2">
        <div className="w-7 h-7 rounded-lg bg-cyan-500/10 flex items-center justify-center border border-cyan-500/25 text-cyan-500 dark:text-cyan-400 shrink-0">
          <Globe className="w-4 h-4" />
        </div>
        <div className="min-w-0 flex-1">
          <span className="text-xs font-semibold text-text block truncate">{data.label || 'Fluxo Web'}</span>
          <span className="text-[10px] text-text-muted uppercase tracking-wider font-mono">WEB-FLOW</span>
        </div>
        <NodeStatusPill warning={warning} okLabel={`${stepCount}p`} />
      </div>
      <div className="text-xs text-text-muted mt-2 border-t pt-1.5 border-border truncate font-mono">
        {data.url ? data.url : 'Sem URL definida'}
      </div>
      <Handle type="source" position={Position.Bottom} isConnectable={isConnectable} className="!bg-cyan-500 !w-2.5 !h-2.5" />
    </div>
  );
}

export function IfConditionNode({ data, selected, isConnectable }: NodeProps) {
  const warning = !data.selector
    ? 'Seletor vazio'
    : isWeakSelector(data.selector)
      ? 'Seletor frágil'
      : null;

  return (
    <div
      className={`px-3.5 py-3 rounded-lg border bg-[var(--deep)] min-w-[225px] max-w-[270px] transition-colors relative ${
        selected
          ? 'border-[var(--primary)] ring-2 ring-[var(--primary)]/35'
          : 'border-amber-500/45 hover:border-amber-500/80'
      }`}
    >
      <Handle type="target" position={Position.Top} isConnectable={isConnectable} className="!bg-amber-500 !w-2.5 !h-2.5" />
      <div className="flex items-center gap-2">
        <div className="w-7 h-7 rounded-lg bg-amber-500/10 flex items-center justify-center border border-amber-500/25 text-amber-500 dark:text-amber-400 shrink-0">
          <GitBranch className="w-4 h-4" />
        </div>
        <div className="min-w-0 flex-1">
          <span className="text-xs font-semibold text-text block truncate">{data.label || 'Se'}</span>
          <span className="text-[10px] text-text-muted uppercase tracking-wider font-mono">IF</span>
        </div>
        <NodeStatusPill warning={warning} />
      </div>
      <div className="text-xs text-text-muted mt-2 border-t pt-1.5 border-border truncate">
        Elemento: <span className="font-mono text-amber-600 dark:text-amber-400">{data.selector || 'body'}</span>
      </div>

      <Handle
        type="source"
        position={Position.Bottom}
        id="true"
        isConnectable={isConnectable}
        className="!bg-success !w-2.5 !h-2.5"
        style={{ left: '30%' }}
      />
      <span className="absolute bottom-[-18px] left-[20%] text-[10px] text-success font-semibold">true</span>

      <Handle
        type="source"
        position={Position.Bottom}
        id="false"
        isConnectable={isConnectable}
        className="!bg-error !w-2.5 !h-2.5"
        style={{ left: '70%' }}
      />
      <span className="absolute bottom-[-18px] left-[64%] text-[10px] text-error font-semibold">false</span>
    </div>
  );
}

export function PostgresQueryNode({ data, selected, isConnectable }: NodeProps) {
  const warning = !data.query ? 'Query vazia' : null;
  return (
    <div
      className={`px-3.5 py-3 rounded-lg border bg-[var(--deep)] min-w-[220px] max-w-[270px] transition-colors ${
        selected
          ? 'border-[var(--primary)] ring-2 ring-[var(--primary)]/35'
          : 'border-emerald-500/45 hover:border-emerald-500/80'
      }`}
    >
      <Handle type="target" position={Position.Top} isConnectable={isConnectable} className="!bg-emerald-500 !w-2.5 !h-2.5" />
      <div className="flex items-center gap-2">
        <div className="w-7 h-7 rounded-lg bg-emerald-500/10 flex items-center justify-center border border-emerald-500/25 text-emerald-500 dark:text-emerald-400 shrink-0">
          <Database className="w-4 h-4" />
        </div>
        <div className="min-w-0 flex-1">
          <span className="text-xs font-semibold text-text block truncate">{data.label || 'Postgres'}</span>
          <span className="text-[10px] text-text-muted uppercase tracking-wider font-mono">POSTGRES-QUERY</span>
        </div>
        <NodeStatusPill warning={warning} />
      </div>
      <div className="text-xs text-text-muted mt-2 border-t pt-1.5 border-border truncate font-mono">
        {data.query ? data.query : 'SELECT 1;'}
      </div>
      <div className="text-[10px] text-emerald-600 dark:text-emerald-400 mt-1 font-mono">
        Var: {data.variableName || 'dbResult'}
      </div>
      <Handle type="source" position={Position.Bottom} isConnectable={isConnectable} className="!bg-emerald-500 !w-2.5 !h-2.5" />
    </div>
  );
}

export function HttpCallNode({ data, selected, isConnectable }: NodeProps) {
  const warning = !data.url ? 'Endpoint vazio' : null;
  const statusTag = data.expectedStatus ? `${data.expectedStatus}` : '200';
  return (
    <div
      className={`px-3.5 py-3 rounded-lg border bg-[var(--deep)] min-w-[225px] max-w-[270px] transition-colors ${
        selected
          ? 'border-[var(--primary)] ring-2 ring-[var(--primary)]/35'
          : warning
            ? 'border-amber-500/55 hover:border-amber-500/85'
            : 'border-cyan-500/45 hover:border-cyan-500/80'
      }`}
    >
      <Handle type="target" position={Position.Top} isConnectable={isConnectable} className="!bg-cyan-500 !w-2.5 !h-2.5" />
      <div className="flex items-center gap-2">
        <div className="w-7 h-7 rounded-lg bg-cyan-500/10 flex items-center justify-center border border-cyan-500/25 text-[var(--cyan)] shrink-0">
          <Globe className="w-4 h-4" />
        </div>
        <div className="min-w-0 flex-1">
          <span className="text-xs font-semibold text-text block truncate">{data.label || 'Requisição HTTP'}</span>
          <span className="text-[10px] text-text-muted uppercase tracking-wider font-mono">HTTP-REQUEST</span>
        </div>
        <NodeStatusPill warning={warning} okLabel={`HTTP ${statusTag}`} />
      </div>
      <div className="text-xs text-text-muted mt-2 border-t pt-1.5 border-border truncate font-mono">
        <span className="font-semibold text-[var(--cyan)] mr-1">{data.method || 'GET'}</span>
        {data.url || 'URL da API'}
      </div>
      <Handle type="source" position={Position.Bottom} isConnectable={isConnectable} className="!bg-cyan-500 !w-2.5 !h-2.5" />
    </div>
  );
}

export function LogNode({ data, selected, isConnectable }: NodeProps) {
  const warning = !data.message ? 'Sem texto' : null;
  return (
    <div
      className={`px-3.5 py-3 rounded-lg border bg-[var(--deep)] min-w-[215px] max-w-[260px] transition-colors ${
        selected
          ? 'border-[var(--primary)] ring-2 ring-[var(--primary)]/35'
          : 'border-emerald-500/45 hover:border-emerald-500/80'
      }`}
    >
      <Handle type="target" position={Position.Top} isConnectable={isConnectable} className="!bg-emerald-500 !w-2.5 !h-2.5" />
      <div className="flex items-center gap-2">
        <div className="w-7 h-7 rounded-lg bg-emerald-500/10 flex items-center justify-center border border-emerald-500/25 text-[var(--emerald)] shrink-0">
          <Terminal className="w-4 h-4" />
        </div>
        <div className="min-w-0 flex-1">
          <span className="text-xs font-semibold text-text block truncate">{data.label || 'Log'}</span>
          <span className="text-[10px] text-text-muted uppercase tracking-wider font-mono">LOG</span>
        </div>
        <NodeStatusPill warning={warning} />
      </div>
      <div className="text-xs text-text-muted mt-2 border-t pt-1.5 border-border truncate">
        {data.message ? data.message : 'Sem mensagem definida'}
      </div>
      <Handle type="source" position={Position.Bottom} isConnectable={isConnectable} className="!bg-emerald-500 !w-2.5 !h-2.5" />
    </div>
  );
}

export function StopAndFailNode({ data, selected, isConnectable }: NodeProps) {
  return (
    <div
      className={`px-3.5 py-3 rounded-lg border bg-[var(--deep)] min-w-[215px] max-w-[260px] transition-colors ${
        selected
          ? 'border-[var(--primary)] ring-2 ring-[var(--primary)]/35'
          : 'border-rose-500/45 hover:border-rose-500/80'
      }`}
    >
      <Handle type="target" position={Position.Top} isConnectable={isConnectable} className="!bg-rose-500 !w-2.5 !h-2.5" />
      <div className="flex items-center gap-2">
        <div className="w-7 h-7 rounded-lg bg-rose-500/10 flex items-center justify-center border border-rose-500/25 text-rose-500 dark:text-rose-400 shrink-0">
          <XCircle className="w-4 h-4" />
        </div>
        <div className="min-w-0 flex-1">
          <span className="text-xs font-semibold text-text block truncate">{data.label || 'Parar e Falhar'}</span>
          <span className="text-[10px] text-text-muted uppercase tracking-wider font-mono">STOP-AND-FAIL</span>
        </div>
        <NodeStatusPill okLabel="Parada" />
      </div>
      <div className="text-xs text-text-muted mt-2 border-t pt-1.5 border-border truncate">
        {data.message ? data.message : 'Fluxo interrompido'}
      </div>
    </div>
  );
}

export const customNodeTypes = {
  webFlow: WebFlowNode,
  ifCondition: IfConditionNode,
  postgresQuery: PostgresQueryNode,
  httpCall: HttpCallNode,
  logNode: LogNode,
  stopAndFail: StopAndFailNode,
};
