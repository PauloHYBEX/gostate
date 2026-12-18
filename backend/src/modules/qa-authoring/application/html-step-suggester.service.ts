import axios from 'axios';
import { isSafeUrl } from '../../../shared/ssrf';

export interface SuggestedStep {
  type: string;
  params: Record<string, string>;
  rationale: string;
}

export interface SuggestionPayload {
  analysis: {
    title: string;
    description: string;
    goal: string;
    signals: string[];
    selectorHints: Array<
      | { selector: string; text: string; reason: string }
      | { selector: string; label: string; reason: string; suggestedValue: string }
    >;
  };
  suggestedSteps: SuggestedStep[];
}

export type SuggestStepsResult =
  | { ok: true; payload: SuggestionPayload; cached: boolean }
  | { ok: false; statusCode: 400 | 429 | 502; error: string; details?: string };

const suggestionCache = new Map<string, { expiresAt: number; payload: SuggestionPayload }>();
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 5;
const requestCounters = new Map<string, number[]>();

function decodeHtml(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

function normalizeText(value: string): string {
  return decodeHtml(value).replace(/\s+/g, ' ').trim();
}

function extractTitle(html: string): string {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return match ? normalizeText(match[1]) : '';
}

function extractMetaDescription(html: string): string {
  const match = html.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']+)["'][^>]*>/i);
  return match ? normalizeText(match[1]) : '';
}

function extractButtons(html: string) {
  const buttons: Array<{ selector: string; text: string; reason: string }> = [];
  const buttonRegex = /<button([^>]*)>([\s\S]*?)<\/button>/gi;
  let match: RegExpExecArray | null;
  while ((match = buttonRegex.exec(html)) && buttons.length < 6) {
    const attrs = match[1] || '';
    const text = normalizeText(match[2].replace(/<[^>]+>/g, ' '));
    if (!text) continue;
    const idMatch = attrs.match(/\sid=["']([^"']+)["']/i);
    const dataTestIdMatch = attrs.match(/\sdata-testid=["']([^"']+)["']/i);
    const selector = idMatch
      ? `#${idMatch[1]}`
      : dataTestIdMatch
        ? `[data-testid="${dataTestIdMatch[1]}"]`
        : `button:has-text("${text.slice(0, 80)}")`;
    buttons.push({ selector, text, reason: `Botão com texto "${text}"` });
  }
  return buttons;
}

function extractInputs(html: string) {
  const inputs: Array<{ selector: string; label: string; reason: string; suggestedValue: string }> = [];
  const inputRegex = /<input([^>]*)>/gi;
  let match: RegExpExecArray | null;
  while ((match = inputRegex.exec(html)) && inputs.length < 6) {
    const attrs = match[1] || '';
    const typeMatch = attrs.match(/\stype=["']([^"']+)["']/i);
    const type = (typeMatch?.[1] || 'text').toLowerCase();
    if (['hidden', 'submit', 'button', 'checkbox', 'radio', 'file'].includes(type)) continue;
    const idMatch = attrs.match(/\sid=["']([^"']+)["']/i);
    const nameMatch = attrs.match(/\sname=["']([^"']+)["']/i);
    const placeholderMatch = attrs.match(/\splaceholder=["']([^"']+)["']/i);
    const selector = idMatch
      ? `#${idMatch[1]}`
      : nameMatch
        ? `input[name="${nameMatch[1]}"]`
        : placeholderMatch
          ? `input[placeholder="${placeholderMatch[1]}"]`
          : 'input';
    const label = normalizeText(
      placeholderMatch?.[1] || nameMatch?.[1] || idMatch?.[1] || `campo ${inputs.length + 1}`,
    );
    const suggestedValue = /mail|email/i.test(label)
      ? 'usuario@exemplo.com'
      : /senha|password/i.test(label)
        ? 'Senha123!'
        : /nome/i.test(label)
          ? 'Usuário Teste'
          : /busca|search/i.test(label)
            ? 'consulta teste'
            : 'valor de teste';
    inputs.push({ selector, label, reason: `Campo detectado: ${label}`, suggestedValue });
  }
  return inputs;
}

function extractLinks(html: string) {
  const links: Array<{ selector: string; text: string; reason: string }> = [];
  const linkRegex = /<a([^>]*)>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  while ((match = linkRegex.exec(html)) && links.length < 4) {
    const attrs = match[1] || '';
    const text = normalizeText(match[2].replace(/<[^>]+>/g, ' '));
    if (!text) continue;
    const hrefMatch = attrs.match(/\shref=["']([^"']+)["']/i);
    const selector = hrefMatch?.[1]
      ? `a[href="${hrefMatch[1]}"]`
      : `a:has-text("${text.slice(0, 80)}")`;
    links.push({ selector, text, reason: `Link com texto "${text}"` });
  }
  return links;
}

function inferAssertionSelector(html: string) {
  const headings = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  if (headings) {
    return {
      selector: 'h1',
      text: normalizeText(headings[1].replace(/<[^>]+>/g, ' ')),
      reason: 'Título principal da página',
    };
  }
  return null;
}

export function buildSuggestionPayload(url: string, goal: string | undefined, html: string): SuggestionPayload {
  const title = extractTitle(html);
  const description = extractMetaDescription(html);
  const buttons = extractButtons(html);
  const inputs = extractInputs(html);
  const links = extractLinks(html);
  const heading = inferAssertionSelector(html);
  const steps: SuggestedStep[] = [
    {
      type: 'goto',
      params: { url },
      rationale: 'Abrir a página inicial informada para iniciar o fluxo.',
    },
  ];

  if (heading?.text) {
    steps.push({
      type: 'expect_text',
      params: { selector: heading.selector, text: heading.text },
      rationale: `Validar que a página carregou corretamente usando ${heading.reason.toLowerCase()}.`,
    });
  } else {
    steps.push({
      type: 'assert_title',
      params: { title: title || 'Título esperado' },
      rationale: 'Validar o título da página após a navegação.',
    });
  }

  if (inputs[0]) {
    steps.push({
      type: 'fill',
      params: { selector: inputs[0].selector, value: inputs[0].suggestedValue },
      rationale: inputs[0].reason,
    });
  }

  if (inputs[1]) {
    steps.push({
      type: 'fill',
      params: { selector: inputs[1].selector, value: inputs[1].suggestedValue },
      rationale: inputs[1].reason,
    });
  }

  const primaryAction = buttons[0] || links[0];
  if (primaryAction) {
    steps.push({
      type: 'click',
      params: { selector: primaryAction.selector },
      rationale: primaryAction.reason,
    });
  }

  steps.push({
    type: 'wait_for_url',
    params: { url: goal?.trim() || '/' },
    rationale: goal?.trim()
      ? `Aguardar o destino esperado para o objetivo "${goal.trim()}".`
      : 'Aguardar mudança de URL após a ação principal.',
  });

  const summary = [
    title ? `Título: ${title}` : null,
    description ? `Descrição: ${description}` : null,
    inputs.length ? `${inputs.length} campo(s) detectado(s)` : null,
    buttons.length ? `${buttons.length} botão(ões) detectado(s)` : null,
    links.length ? `${links.length} link(s) detectado(s)` : null,
  ].filter((item): item is string => Boolean(item));

  return {
    analysis: {
      title,
      description,
      goal: goal || '',
      signals: summary,
      selectorHints: [...inputs, ...buttons, ...links].slice(0, 8),
    },
    suggestedSteps: steps,
  };
}

function enforceRateLimit(userId: string): boolean {
  const now = Date.now();
  const recent = (requestCounters.get(userId) || []).filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    return false;
  }
  recent.push(now);
  requestCounters.set(userId, recent);
  return true;
}

export async function suggestStepsForUrl(
  userId: string,
  url: string,
  goal?: string,
): Promise<SuggestStepsResult> {
  if (!enforceRateLimit(userId)) {
    return {
      ok: false,
      statusCode: 429,
      error: 'Limite de análises por minuto excedido. Aguarde e tente novamente.',
    };
  }

  if (!(await isSafeUrl(url))) {
    return {
      ok: false,
      statusCode: 400,
      error: 'URL de teste inválida ou insegura (IPs privados e locais bloqueados)',
    };
  }

  const cacheKey = `${userId}:${url}:${goal || ''}`;
  const cached = suggestionCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { ok: true, payload: cached.payload, cached: true };
  }

  try {
    const response = await axios.get(url, {
      timeout: 12000,
      maxRedirects: 5,
      headers: {
        'User-Agent': 'goState Suggestion Bot/1.0',
        Accept: 'text/html,application/xhtml+xml',
      },
      responseType: 'text',
      validateStatus: (status) => status >= 200 && status < 400,
    });

    const html = typeof response.data === 'string' ? response.data : '';
    const payload = buildSuggestionPayload(url, goal, html);
    suggestionCache.set(cacheKey, {
      expiresAt: Date.now() + 10 * 60 * 1000,
      payload,
    });
    return { ok: true, payload, cached: false };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Falha ao analisar a URL';
    const host = (() => {
      try {
        return new URL(url).hostname;
      } catch {
        return url;
      }
    })();
    return {
      ok: false,
      statusCode: 502,
      error: `Não foi possível analisar ${host}`,
      details: message,
    };
  }
}
