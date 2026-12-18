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

function buildLabelSelector(desc: RawElementDescriptor, tag: string, label: string): string {
  if (desc.ariaLabel) return `[aria-label="${escapeAttrValue(desc.ariaLabel.trim())}"]`;
  if (desc.id && !isLikelyGeneratedId(desc.id)) return `#${desc.id}`;
  if (desc.nameAttr) return `${tag}[name="${escapeAttrValue(desc.nameAttr)}"]`;
  return `${tag}[aria-label="${escapeAttrValue(label)}"]`;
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
    return {
      selector: buildLabelSelector(desc, tag, label),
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
    return {
      selector: desc.ariaLabel
        ? `[aria-label="${escapeAttrValue(desc.ariaLabel.trim())}"]`
        : `internal:label="${escapeAttrValue(label)}"i`,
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
    .map((c) => c.trim())
    .filter((c) => c && /^[a-zA-Z_-][a-zA-Z0-9_-]{1,32}$/.test(c))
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
    const label = (
      desc.ariaLabel ||
      desc.labelText ||
      desc.placeholder ||
      desc.text ||
      desc.testIdValue ||
      desc.id ||
      primary.selector
    )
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
