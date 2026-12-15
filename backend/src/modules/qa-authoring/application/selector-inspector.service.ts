import axios from 'axios';
import dns from 'dns';
import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../../../db/schema';
import { getIo } from '../../../realtime/gateway';
import { getEnvConfig } from '../../../platform/env-config';

export interface SelectorCandidate {
  selector: string;
  playwrightLocator?: string;
  strategy: 'data-testid' | 'role' | 'label' | 'placeholder' | 'id' | 'css';
  tag: string;
  role?: string;
  text: string;
  label: string;
  score: number;
  matchCount: number;
  boundingBox?: { x: number; y: number; width: number; height: number } | null;
}

export interface InspectSelectorsResult {
  source: 'agent' | 'http_fallback';
  agentName: string | null;
  url: string;
  title: string;
  selectors: SelectorCandidate[];
  customMatchCount: number | null;
}

interface PendingInspectRpc {
  resolve: (value: any) => void;
  timer: NodeJS.Timeout;
}

const pendingInspectRpcs = new Map<string, PendingInspectRpc>();

export function resolveInspectUrlResult(payload: {
  requestId?: string;
  ok?: boolean;
  url?: string;
  title?: string;
  selectors?: SelectorCandidate[];
  customMatchCount?: number | null;
  error?: string;
}): boolean {
  if (!payload?.requestId) return false;
  const pending = pendingInspectRpcs.get(payload.requestId);
  if (!pending) return false;
  clearTimeout(pending.timer);
  pendingInspectRpcs.delete(payload.requestId);
  pending.resolve(payload);
  return true;
}

const METADATA_HOSTS = new Set([
  '169.254.169.254',
  'metadata.google.internal',
  'metadata.azure.com',
  'instance-data',
  '100.100.100.200',
  '0.0.0.0',
]);

export async function validateInspectionTargetUrl(rawUrl: string): Promise<{ valid: true; normalizedUrl: string } | { valid: false; reason: string }> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { valid: false, reason: 'URL inválida' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { valid: false, reason: 'Apenas protocolos http:// e https:// são permitidos' };
  }

  const host = parsed.hostname.toLowerCase();
  if (METADATA_HOSTS.has(host) || host.startsWith('169.254.')) {
    return { valid: false, reason: 'Endereço de metadados ou link-local bloqueado' };
  }

  // Allow explicit local QA/fixture targets cleanly
  if (host === 'localhost' || host === '127.0.0.1' || host === 'backend' || host === 'host.docker.internal') {
    return { valid: true, normalizedUrl: parsed.toString() };
  }

  try {
    const addr = await new Promise<string>((resolve, reject) => {
      dns.lookup(host, (err, address) => {
        if (err || !address) reject(err || new Error('DNS lookup failed'));
        else resolve(address);
      });
    });
    if (addr.startsWith('169.254.') || addr.toLowerCase().startsWith('fe80:')) {
      return { valid: false, reason: 'Endereço link-local bloqueado' };
    }
  } catch {
    // Allow DNS lookup to fall through so HTTP fetch reports an explicit connection error if unreachable
  }

  return { valid: true, normalizedUrl: parsed.toString() };
}

function decodeHtml(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function getAttr(attrs: string, name: string): string | null {
  const match = attrs.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  const val = match?.[1] ?? match?.[2] ?? match?.[3];
  return val !== undefined ? decodeHtml(val) : null;
}

function isNoisyGeneratedId(id: string): boolean {
  return /^(mat-|ng-|cdk-|mui-|rc-|:r\d+:|ember\d+)/i.test(id) || /^[a-f0-9]{16,}$/i.test(id);
}

function countNaiveSelectorMatches(html: string, customSelector: string): number {
  const s = customSelector.trim();
  if (!s) return 0;
  if (s.startsWith('#')) {
    const idVal = s.slice(1).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return (html.match(new RegExp(`\\sid=["']${idVal}["']`, 'gi')) || []).length;
  }
  const attrMatch = s.match(/^\[([a-zA-Z0-9_-]+)=["']([^"']+)["']\]$/);
  if (attrMatch) {
    const attr = attrMatch[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const val = attrMatch[2].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return (html.match(new RegExp(`\\s${attr}=["']${val}["']`, 'gi')) || []).length;
  }
  if (/^[a-zA-Z][a-zA-Z0-9-]*$/.test(s)) {
    return (html.match(new RegExp(`<${s}(?:\\s|>)`, 'gi')) || []).length;
  }
  return 0;
}

export function extractSelectorsFromHtml(html: string, customSelector?: string): {
  title: string;
  selectors: SelectorCandidate[];
  customMatchCount: number | null;
} {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeHtml(titleMatch[1]) : '';

  const labelByFor = new Map<string, string>();
  const labelRegex = /<label([^>]*)>([\s\S]*?)<\/label>/gi;
  let lMatch: RegExpExecArray | null;
  while ((lMatch = labelRegex.exec(html))) {
    const forId = getAttr(lMatch[1], 'for');
    const txt = decodeHtml(lMatch[2].replace(/<[^>]+>/g, ' '));
    if (forId && txt) labelByFor.set(forId, txt);
  }

  const candidates: SelectorCandidate[] = [];
  const seenSelectors = new Set<string>();
  const addCandidate = (c: SelectorCandidate) => {
    if (!c.selector || seenSelectors.has(c.selector)) return;
    seenSelectors.add(c.selector);
    candidates.push({ playwrightLocator: c.selector, ...c });
  };

  const inspectTagAttrs = (tag: string, attrs: string, innerText: string) => {
    if (tag === 'input' && (getAttr(attrs, 'type') || '').toLowerCase() === 'hidden') return;
    const testId = getAttr(attrs, 'data-testid') || getAttr(attrs, 'data-test') || getAttr(attrs, 'data-cy');
    const id = getAttr(attrs, 'id');
    const ariaLabel = getAttr(attrs, 'aria-label');
    const placeholder = getAttr(attrs, 'placeholder');
    const nameAttr = getAttr(attrs, 'name');
    const roleAttr = getAttr(attrs, 'role');
    const linkedLabel = id ? labelByFor.get(id) : undefined;
    const readableLabel = linkedLabel || ariaLabel || placeholder || innerText || nameAttr || id || tag;

    if (testId) {
      const attrName = getAttr(attrs, 'data-testid') ? 'data-testid' : (getAttr(attrs, 'data-test') ? 'data-test' : 'data-cy');
      addCandidate({
        selector: `[${attrName}="${testId}"]`,
        strategy: 'data-testid',
        tag,
        text: innerText,
        label: readableLabel,
        score: 98,
        matchCount: 1,
        boundingBox: null,
      });
    }

    if (ariaLabel || linkedLabel) {
      const lbl = (linkedLabel || ariaLabel)!;
      addCandidate({
        selector: linkedLabel ? `label=${JSON.stringify(lbl)}` : `[aria-label="${lbl.replace(/"/g, '\\"')}"]`,
        strategy: 'label',
        tag,
        text: innerText,
        label: lbl,
        score: 90,
        matchCount: 1,
        boundingBox: null,
      });
    }

    if ((tag === 'button' || roleAttr === 'button' || (tag === 'a' && innerText)) && innerText) {
      const roleName = tag === 'a' && roleAttr !== 'button' ? 'link' : 'button';
      addCandidate({
        selector: `role=${roleName}[name="${innerText.replace(/"/g, '\\"')}"]`,
        strategy: 'role',
        tag,
        text: innerText,
        label: innerText,
        score: 86,
        matchCount: 1,
        boundingBox: null,
      });
    }

    if (placeholder) {
      addCandidate({
        selector: `${tag}[placeholder="${placeholder.replace(/"/g, '\\"')}"]`,
        strategy: 'placeholder',
        tag,
        text: innerText,
        label: placeholder,
        score: 82,
        matchCount: 1,
        boundingBox: null,
      });
    }

    if (id) {
      addCandidate({
        selector: `#${id}`,
        strategy: 'id',
        tag,
        text: innerText,
        label: readableLabel,
        score: isNoisyGeneratedId(id) ? 62 : 84,
        matchCount: 1,
        boundingBox: null,
      });
    }

    if (nameAttr && !testId && !id) {
      addCandidate({
        selector: `${tag}[name="${nameAttr.replace(/"/g, '\\"')}"]`,
        strategy: 'css',
        tag,
        text: innerText,
        label: readableLabel,
        score: 74,
        matchCount: 1,
        boundingBox: null,
      });
    }
  };

  // 1. Self-closing / void interactive inputs
  const inputRegex = /<input([^>]*)\/?>/gi;
  let match: RegExpExecArray | null;
  while ((match = inputRegex.exec(html)) && candidates.length < 40) {
    inspectTagAttrs('input', match[1] || '', '');
  }

  // 2. Non-container interactive & heading elements
  const leafRegex = /<(button|a|select|textarea|h1|h2|h3)([^>]*)>([\s\S]*?)<\/\1>/gi;
  while ((match = leafRegex.exec(html)) && candidates.length < 40) {
    const tag = match[1].toLowerCase();
    const attrs = match[2] || '';
    const innerText = decodeHtml((match[3] || '').replace(/<[^>]+>/g, ' ')).slice(0, 80);
    inspectTagAttrs(tag, attrs, innerText);
  }

  // 3. Any element carrying explicit test attributes or ARIA role
  const testAttrRegex = /<([a-z0-9-]+)([^>]*(?:data-testid|data-test|data-cy|role)\s*=[^>]*)>/gi;
  while ((match = testAttrRegex.exec(html)) && candidates.length < 40) {
    const tag = match[1].toLowerCase();
    if (['script', 'style', 'meta', 'link'].includes(tag)) continue;
    inspectTagAttrs(tag, match[2] || '', '');
  }

  candidates.sort((a, b) => b.score - a.score);
  const customMatchCount = customSelector?.trim() ? countNaiveSelectorMatches(html, customSelector) : null;

  return {
    title,
    selectors: candidates.slice(0, 25),
    customMatchCount,
  };
}

export async function inspectSelectorsForUrl(params: {
  url: string;
  customSelector?: string;
  targetHint?: string;
}): Promise<InspectSelectorsResult> {
  const urlCheck = await validateInspectionTargetUrl(params.url);
  if (!urlCheck.valid) {
    throw new Error(urlCheck.reason);
  }

  const db = getDb();
  const onlineAgent = db.prepare(`
    SELECT id, name FROM agents
    WHERE status IN ('online', 'busy') AND COALESCE(host_type, 'docker') != 'ephemeral'
    ORDER BY active_slots ASC, last_heartbeat DESC
    LIMIT 1
  `).get() as { id: string; name: string } | undefined;

  if (onlineAgent) {
    let io: ReturnType<typeof getIo> | null = null;
    try { io = getIo(); } catch { io = null; }

    if (io) {
      const requestId = uuidv4();
      const agentResponse = await new Promise<any>((resolve) => {
        const timer = setTimeout(() => {
          pendingInspectRpcs.delete(requestId);
          resolve(null);
        }, 12000);
        pendingInspectRpcs.set(requestId, { resolve, timer });
        io!.to(`agent:${onlineAgent.id}`).emit('agent:inspect_url', {
          requestId,
          url: urlCheck.normalizedUrl,
          customSelector: params.customSelector,
          targetHint: params.targetHint,
        });
      });

      if (agentResponse && agentResponse.ok && Array.isArray(agentResponse.selectors)) {
        return {
          source: 'agent',
          agentName: onlineAgent.name,
          url: agentResponse.url || urlCheck.normalizedUrl,
          title: agentResponse.title || '',
          selectors: agentResponse.selectors,
          customMatchCount: typeof agentResponse.customMatchCount === 'number' ? agentResponse.customMatchCount : null,
        };
      }
    }
  }

  // HTTP fallback when no agent is online or RPC timed out
  let fetchUrl = urlCheck.normalizedUrl;
  const parsedFetch = new URL(fetchUrl);
  if (parsedFetch.hostname === 'backend') {
    const port = getEnvConfig().port;
    parsedFetch.hostname = '127.0.0.1';
    parsedFetch.port = String(port);
    fetchUrl = parsedFetch.toString();
  }

  const resp = await axios.get(fetchUrl, {
    timeout: 10000,
    maxRedirects: 5,
    headers: { Accept: 'text/html,application/xhtml+xml' },
    responseType: 'text',
    validateStatus: (s) => s >= 200 && s < 400,
  });

  const html = typeof resp.data === 'string' ? resp.data : '';
  const extracted = extractSelectorsFromHtml(html, params.customSelector);

  return {
    source: 'http_fallback',
    agentName: null,
    url: urlCheck.normalizedUrl,
    title: extracted.title,
    selectors: extracted.selectors,
    customMatchCount: extracted.customMatchCount,
  };
}
