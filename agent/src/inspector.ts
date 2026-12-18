import fs from 'fs';
import path from 'path';
import { formatSafeError } from './env-sanitizer';
import { detectInstalledBrowsers } from './runner';
import {
  BoundingBoxSummary,
  computeRankedCandidates,
  RawElementDescriptor,
  SelectorCandidate,
  SelectorStrategy,
} from './selector-ranker';
import {
  BLOCKED_METADATA_HOSTS,
  DnsCheckResult,
  DnsLookupFn,
  IpCheckResult,
  isPrivateOrReservedIp,
  LOCAL_FIXTURE_HOSTS,
  UrlValidationResult,
  validateInspectUrl,
  validateInspectUrlDns,
} from './url-guard';

export {
  BLOCKED_METADATA_HOSTS,
  BoundingBoxSummary,
  computeRankedCandidates,
  DnsCheckResult,
  DnsLookupFn,
  IpCheckResult,
  isPrivateOrReservedIp,
  LOCAL_FIXTURE_HOSTS,
  RawElementDescriptor,
  SelectorCandidate,
  SelectorStrategy,
  UrlValidationResult,
  validateInspectUrl,
  validateInspectUrlDns,
};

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

interface PlaywrightRouteRequest {
  isNavigationRequest(): boolean;
  url(): string;
}

interface PlaywrightRoute {
  request(): PlaywrightRouteRequest;
  abort(errorCode?: string): Promise<void>;
  continue(): Promise<void>;
}

interface PlaywrightPage {
  goto(url: string, options?: { waitUntil?: string; timeout?: number }): Promise<unknown>;
  waitForTimeout(timeout: number): Promise<void>;
  title(): Promise<string>;
  url(): string;
  evaluate<T>(fn: () => T): Promise<T>;
  locator(selector: string): { count(): Promise<number> };
}

interface PlaywrightContext {
  route(url: string, handler: (route: PlaywrightRoute) => Promise<void>): Promise<void>;
  newPage(): Promise<PlaywrightPage>;
  close(): Promise<void>;
}

interface PlaywrightBrowser {
  newContext(options?: { viewport?: { width: number; height: number } }): Promise<PlaywrightContext>;
  close(): Promise<void>;
}

interface PlaywrightModule {
  chromium: {
    launch(options?: { headless?: boolean; args?: string[] }): Promise<PlaywrightBrowser>;
  };
}

interface BrowserDomElement {
  tagName: string;
  textContent: string | null;
  className: unknown;
  getBoundingClientRect(): { x: number; y: number; width: number; height: number };
  getAttribute(name: string): string | null;
  hasAttribute(name: string): boolean;
  closest(selector: string): { textContent: string | null } | null;
}

interface BrowserDomGlobals {
  document: {
    querySelectorAll(selector: string): Iterable<BrowserDomElement>;
    querySelector(selector: string): { textContent: string | null } | null;
  };
  window: {
    getComputedStyle(el: BrowserDomElement): { visibility: string; display: string };
  };
  CSS?: {
    escape?: (value: string) => string;
  };
}

function loadPlaywrightCore(agentNodeModules: string): PlaywrightModule {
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
      const loaded = require(modPath) as Partial<PlaywrightModule> | undefined;
      if (loaded?.chromium) return loaded as PlaywrightModule;
    } catch {
      // Expected: probe next candidate path until an installed Playwright package resolves
    }
  }
  throw new Error('Playwright Chromium não disponível no agente para inspeção.');
}

async function extractDomDescriptors(page: PlaywrightPage): Promise<RawElementDescriptor[]> {
  return page.evaluate(() => {
    const g = globalThis as unknown as BrowserDomGlobals;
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

    const nodes = Array.from(doc.querySelectorAll(query)).slice(0, 140);
    const results: RawElementDescriptor[] = [];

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
}

function buildInspectFailure(requestId: string, url: string, error: string): InspectUrlResult {
  return {
    requestId,
    ok: false,
    url,
    title: '',
    selectors: [],
    customMatchCount: null,
    error,
  };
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
    return buildInspectFailure(requestId, request.url || '', check.error);
  }
  const targetUrl = check.url;
  const dnsCheck = await validateInspectUrlDns(targetUrl);
  if (dnsCheck.ok === false) {
    return buildInspectFailure(requestId, targetUrl, dnsCheck.error);
  }

  let browser: PlaywrightBrowser | null = null;
  let context: PlaywrightContext | null = null;
  try {
    const pw = loadPlaywrightCore(agentNodeModules);
    const launchArgs =
      typeof process.getuid === 'function' && process.getuid() === 0
        ? ['--no-sandbox', '--disable-setuid-sandbox']
        : [];
    browser = await pw.chromium.launch({ headless: true, args: launchArgs });
    context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    await context.route('**/*', async (route: PlaywrightRoute) => {
      const req = route.request();
      if (req.isNavigationRequest()) {
        const navUrl = req.url();
        const navCheck = validateInspectUrl(navUrl);
        if (navCheck.ok === false || (await validateInspectUrlDns(navUrl)).ok === false) {
          await route.abort('blockedbyclient');
          return;
        }
      }
      await route.continue();
    });
    const page = await context.newPage();

    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 10000 });
    await page.waitForTimeout(250);

    const title = await page.title().catch((err: unknown) => {
      console.warn(`[Inspector] Falha ao ler título da página: ${formatSafeError(err)}`);
      return '';
    });
    const finalUrl = page.url();
    const finalCheck = validateInspectUrl(finalUrl);
    if (finalCheck.ok === false) {
      throw new Error(finalCheck.error);
    }
    const finalDnsCheck = await validateInspectUrlDns(finalUrl);
    if (finalDnsCheck.ok === false) {
      throw new Error(finalDnsCheck.error);
    }

    const descriptors = await extractDomDescriptors(page);
    const selectors = computeRankedCandidates(descriptors, targetHint);

    let customMatchCount: number | null = null;
    if (customSelector && customSelector.trim()) {
      try {
        customMatchCount = await page.locator(customSelector.trim()).count();
      } catch (err: unknown) {
        console.warn(`[Inspector] customSelector inválido ou indisponível: ${formatSafeError(err)}`);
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
  } catch (err: unknown) {
    return buildInspectFailure(requestId, targetUrl, formatSafeError(err));
  } finally {
    try {
      await context?.close();
    } catch (err: unknown) {
      console.warn(`[Inspector] Falha ao fechar BrowserContext: ${formatSafeError(err)}`);
    }
    try {
      await browser?.close();
    } catch (err: unknown) {
      console.warn(`[Inspector] Falha ao fechar Browser: ${formatSafeError(err)}`);
    }
  }
}
