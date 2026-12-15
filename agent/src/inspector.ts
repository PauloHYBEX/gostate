import fs from 'fs';
import path from 'path';
import { detectInstalledBrowsers } from './runner';

export type SelectorStrategy =
  | 'data-testid'
  | 'role'
  | 'label'
  | 'placeholder'
  | 'id'
  | 'css';

export interface BoundingBoxSummary {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RawElementDescriptor {
  tag: string;
  role?: string;
  text?: string;
  ariaLabel?: string;
  labelText?: string;
  placeholder?: string;
  id?: string;
  testIdAttr?: string;
  testIdValue?: string;
  nameAttr?: string;
  typeAttr?: string;
  classes?: string[];
  boundingBox?: BoundingBoxSummary | null;
}

export interface SelectorCandidate {
  selector: string;
  playwrightLocator: string;
  strategy: SelectorStrategy;
  score: number;
  tag: string;
  role?: string;
  label: string;
  text: string;
  matchCount: number;
  boundingBox: BoundingBoxSummary | null;
}

export interface InspectUrlRequest {
  requestId: string;
  url: string;
  customSelector?: string;
  targetHint?: string;
}

export interface InspectUrlResult {
  requestId: string;
  ok: boolean;
  url: string;
  title: string;
  selectors: SelectorCandidate[];
  customMatchCount: number | null;
  error?: string;
}

const BLOCKED_METADATA_HOSTS = new Set([
  '169.254.169.254',
  'metadata.google.internal',
  'metadata.goog',
  '100.100.100.200',
  'fd00:ec2::254',
  '::ffff:169.254.169.254',
]);

const STRATEGY_BASE_SCORE: Record<SelectorStrategy, number> = {
  'data-testid': 96,
  role: 88,
  label: 84,
  placeholder: 78,
  id: 72,
  css: 54,
};

const STRATEGY_PRIORITY: Record<SelectorStrategy, number> = {
  'data-testid': 6,
  role: 5,
  label: 4,
  placeholder: 3,
  id: 2,
  css: 1,
};

/**
 * Validates that the inspection target is a safe HTTP/HTTPS URL and not a
 * cloud instance metadata endpoint. Localhost and internal Docker service URLs
 * remain permitted so fixture targets and local apps can be inspected.
 */
export function validateInspectUrl(rawUrl: string): { ok: true; url: string } | { ok: false; error: string } {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return { ok: false, error: 'URL de inspeção vazia.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, error: 'URL inválida para inspeção.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: `Protocolo não suportado (${parsed.protocol}). Use http:// ou https://.` };
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (BLOCKED_METADATA_HOSTS.has(host)) {
    return { ok: false, error: 'Acesso a endpoints de metadata bloqueado por segurança.' };
  }
  return { ok: true, url: parsed.toString() };
}

function escapeAttrValue(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function escapeSingleQuote(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function isLikelyGeneratedId(id: string): boolean {
  if (!id || id.length > 48) return true;
  if (/^:r[0-9a-z]+:$/i.test(id)) return true;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(id)) return true;
  if (/^(ember|react|mui|radix|headlessui)[-_:]?\d+/i.test(id)) return true;
  return false;
}

function inferRole(desc: RawElementDescriptor): string {
  if (desc.role) return desc.role.toLowerCase();
  const tag = (desc.tag || '').toLowerCase();
  const type = (desc.typeAttr || '').toLowerCase();
  if (tag === 'button') return 'button';
  if (tag === 'a') return 'link';
  if (tag === 'select') return 'combobox';
  if (tag === 'textarea') return 'textbox';
  if (tag === 'h1' || tag === 'h2' || tag === 'h3') return 'heading';
  if (tag === 'input') {
    if (type === 'submit' || type === 'button' || type === 'reset') return 'button';
    if (type === 'checkbox') return 'checkbox';
    if (type === 'radio') return 'radio';
    return 'textbox';
  }
  return '';
}

function pickPrimaryCandidate(desc: RawElementDescriptor): {
  selector: string;
  playwrightLocator: string;
  strategy: SelectorStrategy;
  role?: string;
} {
  const tag = (desc.tag || 'div').toLowerCase();
  const accessibleName = (desc.ariaLabel || desc.labelText || desc.text || '').trim().slice(0, 80);

  if (desc.testIdAttr && desc.testIdValue) {
    const attr = desc.testIdAttr;
    const val = desc.testIdValue;
    return {
      selector: `[${attr}="${escapeAttrValue(val)}"]`,
      playwrightLocator:
        attr === 'data-testid'
          ? `page.getByTestId('${escapeSingleQuote(val)}')`
          : `page.locator('[${attr}="${escapeAttrValue(val)}"]')`,
      strategy: 'data-testid',
      role: inferRole(desc) || undefined,
    };
  }

  const role = inferRole(desc);
  const label = (desc.ariaLabel || desc.labelText || '').trim().slice(0, 80);
  const isFormField = tag === 'input' || tag === 'textarea' || tag === 'select';

  if (isFormField && label) {
    const attrSelector = desc.ariaLabel
      ? `[aria-label="${escapeAttrValue(desc.ariaLabel.trim())}"]`
      : desc.id && !isLikelyGeneratedId(desc.id)
      ? `#${desc.id}`
      : desc.nameAttr
      ? `${tag}[name="${escapeAttrValue(desc.nameAttr)}"]`
      : `${tag}[aria-label="${escapeAttrValue(label)}"]`;
    return {
      selector: attrSelector,
      playwrightLocator: `page.getByLabel('${escapeSingleQuote(label)}')`,
      strategy: 'label',
      role: role || undefined,
    };
  }

  if (role && accessibleName) {
    return {
      selector: `role=${role}[name="${escapeAttrValue(accessibleName)}"]`,
      playwrightLocator: `page.getByRole('${role}', { name: '${escapeSingleQuote(accessibleName)}' })`,
      strategy: 'role',
      role,
    };
  }

  if (label) {
    const attrSelector = desc.ariaLabel
      ? `[aria-label="${escapeAttrValue(desc.ariaLabel.trim())}"]`
      : desc.id && !isLikelyGeneratedId(desc.id)
      ? `#${desc.id}`
      : `${tag}[name="${escapeAttrValue(desc.nameAttr || '')}"]`;
    return {
      selector: desc.ariaLabel ? attrSelector : `internal:label="${escapeAttrValue(label)}"i`,
      playwrightLocator: `page.getByLabel('${escapeSingleQuote(label)}')`,
      strategy: 'label',
      role: role || undefined,
    };
  }

  const placeholder = (desc.placeholder || '').trim().slice(0, 80);
  if (placeholder) {
    return {
      selector: `[placeholder="${escapeAttrValue(placeholder)}"]`,
      playwrightLocator: `page.getByPlaceholder('${escapeSingleQuote(placeholder)}')`,
      strategy: 'placeholder',
      role: role || undefined,
    };
  }

  if (desc.id && !isLikelyGeneratedId(desc.id)) {
    const safeId = desc.id.replace(/[^a-zA-Z0-9_-]/g, '\\$&');
    return {
      selector: `#${safeId}`,
      playwrightLocator: `page.locator('#${escapeSingleQuote(safeId)}')`,
      strategy: 'id',
      role: role || undefined,
    };
  }

  if (desc.nameAttr) {
    const css = `${tag}[name="${escapeAttrValue(desc.nameAttr)}"]`;
    return {
      selector: css,
      playwrightLocator: `page.locator('${escapeSingleQuote(css)}')`,
      strategy: 'css',
      role: role || undefined,
    };
  }

  const classes = (desc.classes || [])
    .map(c => c.trim())
    .filter(c => c && /^[a-zA-Z_-][a-zA-Z0-9_-]{1,32}$/.test(c))
    .slice(0, 2);
  const cssSelector = classes.length > 0 ? `${tag}.${classes.join('.')}` : tag;
  return {
    selector: cssSelector,
    playwrightLocator: `page.locator('${escapeSingleQuote(cssSelector)}')`,
    strategy: 'css',
    role: role || undefined,
  };
}

/**
 * Ranks DOM element descriptors into resilient Playwright selector candidates.
 * Ordering prefers data-testid > getByRole > getByLabel > getByPlaceholder > #id > CSS.
 */
export function computeRankedCandidates(
  elements: RawElementDescriptor[],
  targetHint?: string,
  maxItems = 40
): SelectorCandidate[] {
  const hint = (targetHint || '').trim().toLowerCase();
  const built = elements.map((desc) => {
    const primary = pickPrimaryCandidate(desc);
    const text = (desc.text || desc.ariaLabel || desc.labelText || desc.placeholder || '').trim().slice(0, 120);
    const label = (desc.ariaLabel || desc.labelText || desc.placeholder || desc.text || desc.testIdValue || desc.id || primary.selector)
      .trim()
      .slice(0, 120);
    return {
      ...primary,
      label,
      text,
      tag: (desc.tag || 'div').toLowerCase(),
      boundingBox: desc.boundingBox || null,
    };
  });

  const counts = new Map<string, number>();
  for (const item of built) {
    counts.set(item.selector, (counts.get(item.selector) || 0) + 1);
  }

  const deduped = new Map<string, SelectorCandidate>();
  for (const item of built) {
    const matchCount = counts.get(item.selector) || 1;
    let score = STRATEGY_BASE_SCORE[item.strategy];
    if (matchCount === 1) score += 4;
    else score -= Math.min(20, (matchCount - 1) * 6);

    if (hint) {
      const haystack = `${item.selector} ${item.text} ${item.role || ''} ${item.tag}`.toLowerCase();
      if (haystack.includes(hint)) score += 6;
    }

    const clampedScore = Math.max(10, Math.min(100, score));
    const existing = deduped.get(item.selector);
    if (!existing || clampedScore > existing.score) {
      deduped.set(item.selector, {
        selector: item.selector,
        playwrightLocator: item.playwrightLocator,
        strategy: item.strategy,
        score: clampedScore,
        tag: item.tag,
        ...(item.role ? { role: item.role } : {}),
        label: item.label,
        text: item.text,
        matchCount,
        boundingBox: item.boundingBox,
      });
    }
  }

  return Array.from(deduped.values())
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return STRATEGY_PRIORITY[b.strategy] - STRATEGY_PRIORITY[a.strategy];
    })
    .slice(0, maxItems);
}

function loadPlaywrightCore(agentNodeModules: string): any {
  const { browsersInstallPath } = detectInstalledBrowsers(agentNodeModules);
  if (browsersInstallPath && !process.env.PLAYWRIGHT_BROWSERS_PATH) {
    process.env.PLAYWRIGHT_BROWSERS_PATH = browsersInstallPath;
  }

  const candidates = [
    path.join(agentNodeModules, 'playwright'),
    path.join(agentNodeModules, '@playwright', 'test'),
    'playwright',
    '@playwright/test',
  ];

  for (const modPath of candidates) {
    try {
      if (path.isAbsolute(modPath) && !fs.existsSync(modPath)) continue;
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const loaded = require(modPath);
      if (loaded?.chromium) return loaded;
    } catch {
      // try next candidate
    }
  }
  throw new Error('Playwright Chromium não disponível no agente para inspeção.');
}

/**
 * Navigates to a target URL in headless Chromium and extracts ranked resilient
 * Playwright locators, bounding boxes, and optional customSelector match counts.
 */
export async function inspectUrlWithPlaywright(
  request: InspectUrlRequest,
  agentNodeModules: string
): Promise<InspectUrlResult> {
  const { requestId, customSelector, targetHint } = request;
  const check = validateInspectUrl(request.url);
  if (check.ok === false) {
    return {
      requestId,
      ok: false,
      url: request.url || '',
      title: '',
      selectors: [],
      customMatchCount: null,
      error: (check as { ok: false; error: string }).error,
    };
  }
  const targetUrl = (check as { ok: true; url: string }).url;

  let browser: any = null;
  let context: any = null;
  try {
    const pw = loadPlaywrightCore(agentNodeModules);
    const launchArgs =
      typeof process.getuid === 'function' && process.getuid() === 0
        ? ['--no-sandbox', '--disable-setuid-sandbox']
        : [];
    browser = await pw.chromium.launch({ headless: true, args: launchArgs });
    context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();

    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 10000 });
    await page.waitForTimeout(250);

    const title = await page.title().catch(() => '');
    const finalUrl = page.url();

    const descriptors: RawElementDescriptor[] = await page.evaluate(() => {
      const g = globalThis as any;
      const doc = g.document;
      const win = g.window;
      const cssApi = g.CSS;
      const query = [
        'button',
        'a[href]',
        'input:not([type="hidden"])',
        'select',
        'textarea',
        '[role="button"]',
        '[role="link"]',
        '[role="textbox"]',
        '[role="combobox"]',
        '[data-testid]',
        '[data-test]',
        '[data-cy]',
        'h1',
        'h2',
        'h3',
      ].join(',');

      const nodes: any[] = Array.from(doc.querySelectorAll(query)).slice(0, 140);
      const results: any[] = [];

      for (const el of nodes) {
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 && rect.height <= 0) continue;
        const style = win.getComputedStyle(el);
        if (style.visibility === 'hidden' || style.display === 'none') continue;

        let labelText = '';
        const id = el.getAttribute('id') || '';
        if (id && cssApi?.escape) {
          const explicitLabel = doc.querySelector(`label[for="${cssApi.escape(id)}"]`);
          if (explicitLabel) labelText = (explicitLabel.textContent || '').trim();
        }
        if (!labelText) {
          const parentLabel = el.closest('label');
          if (parentLabel) labelText = (parentLabel.textContent || '').trim();
        }

        const testIdAttr = el.hasAttribute('data-testid')
          ? 'data-testid'
          : el.hasAttribute('data-test')
          ? 'data-test'
          : el.hasAttribute('data-cy')
          ? 'data-cy'
          : '';
        const testIdValue = testIdAttr ? el.getAttribute(testIdAttr) || '' : '';

        results.push({
          tag: el.tagName.toLowerCase(),
          role: el.getAttribute('role') || undefined,
          text: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120),
          ariaLabel: el.getAttribute('aria-label') || undefined,
          labelText: labelText || undefined,
          placeholder: el.getAttribute('placeholder') || undefined,
          id: id || undefined,
          testIdAttr: testIdAttr || undefined,
          testIdValue: testIdValue || undefined,
          nameAttr: el.getAttribute('name') || undefined,
          typeAttr: el.getAttribute('type') || undefined,
          classes: typeof el.className === 'string' ? el.className.split(/\s+/).filter(Boolean) : [],
          boundingBox: {
            x: Math.round(rect.x),
            y: Math.round(rect.y),
            width: Math.round(rect.width),
            height: Math.round(rect.height),
          },
        });
      }
      return results;
    });

    const selectors = computeRankedCandidates(descriptors, targetHint);

    let customMatchCount: number | null = null;
    if (customSelector && customSelector.trim()) {
      try {
        customMatchCount = await page.locator(customSelector.trim()).count();
      } catch {
        customMatchCount = 0;
      }
    }

    return {
      requestId,
      ok: true,
      url: finalUrl,
      title,
      selectors,
      customMatchCount,
    };
  } catch (err: any) {
    return {
      requestId,
      ok: false,
      url: targetUrl,
      title: '',
      selectors: [],
      customMatchCount: null,
      error: err?.message || String(err),
    };
  } finally {
    try {
      await context?.close();
    } catch {}
    try {
      await browser?.close();
    } catch {}
  }
}
