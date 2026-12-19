import vm from 'vm';

export interface ValidationCheck {
  id: string;
  label: string;
  passed: boolean;
  severity: 'info' | 'warning' | 'error';
}

export interface ValidationIssue {
  id: string;
  severity: 'info' | 'warning' | 'error';
  message: string;
  stepIndex?: number;
  suggestion?: string;
}

export interface ValidationAutoFix {
  id: string;
  label: string;
  patch: Record<string, unknown>;
}

export interface CaseValidationResult {
  valid: boolean;
  score: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  checks: ValidationCheck[];
  issues: ValidationIssue[];
  autoFixes: ValidationAutoFix[];
}

const WEAK_SELECTOR_REGEX = /(:nth-child\(|:nth-of-type\(|xpath=\/html\/body|\[\d+\]|>\s*div\s*>\s*div\s*>)/i;
const ASSERT_STEP_TYPES = new Set([
  'assert',
  'expect_visible',
  'expect_text',
  'expect_hidden',
  'expect_value',
  'assert_url',
  'assert_title',
  'api_call',
]);

interface ValidatedStep {
  type?: string;
  params?: Record<string, unknown>;
}

export function validateTestCaseQuality(input: {
  title?: string;
  url?: string;
  browser?: string;
  steps?: unknown[];
  gherkin?: string;
  script?: string;
  automationBase?: Record<string, unknown>;
}): CaseValidationResult {
  const steps: ValidatedStep[] = Array.isArray(input.steps)
    ? input.steps.map((s) => (typeof s === 'object' && s !== null ? (s as ValidatedStep) : {}))
    : [];
  const script = typeof input.script === 'string' ? input.script : '';
  const gherkin = typeof input.gherkin === 'string' ? input.gherkin : '';
  const title = typeof input.title === 'string' ? input.title.trim() : '';

  let score = 100;
  let hasBlocker = false;
  const checks: ValidationCheck[] = [];
  const issues: ValidationIssue[] = [];
  const autoFixes: ValidationAutoFix[] = [];

  // 1. Title check
  const titleOk = title.length >= 4;
  checks.push({ id: 'title_present', label: 'Título descritivo informado', passed: titleOk, severity: 'warning' });
  if (!titleOk) {
    score -= 5;
    issues.push({
      id: 'missing_title',
      severity: 'warning',
      message: 'Informe um título claro descrevendo o comportamento validado.',
      suggestion: 'Ex.: "Validar login e redirecionamento para o painel"',
    });
  }

  // 2. Non-empty steps or script
  const hasStepsOrScript = steps.length > 0 || script.trim().length > 0;
  checks.push({ id: 'has_steps_or_script', label: 'Passos ou script executável definidos', passed: hasStepsOrScript, severity: 'error' });
  if (!hasStepsOrScript) {
    score -= 45;
    hasBlocker = true;
    issues.push({
      id: 'empty_case',
      severity: 'error',
      message: 'Caso de teste vazio: adicione ao menos 1 passo ou script Playwright.',
    });
  }

  // 3. Navigation / target URL
  const hasNavigation = Boolean(
    input.url?.trim() ||
    input.automationBase?.baseUrl ||
    steps.some((s) => s?.type === 'goto' && s?.params?.url) ||
    steps.some((s) => s?.type === 'api_call' && s?.params?.url) ||
    /page\.goto\s*\(|page\.request\./.test(script),
  );
  checks.push({ id: 'has_navigation', label: 'URL ou endpoint alvo definido', passed: hasNavigation, severity: 'error' });
  if (!hasNavigation && hasStepsOrScript) {
    score -= 15;
    issues.push({
      id: 'missing_navigation',
      severity: 'error',
      message: 'Nenhuma URL de navegação (`goto`) ou endpoint de API configurado.',
      suggestion: 'Adicione um passo "Abrir URL" antes das interações.',
    });
    autoFixes.push({
      id: 'add_goto_step',
      label: 'Inserir passo inicial Abrir URL',
      patch: { prependStep: { type: 'goto', label: 'Abrir página alvo', params: { url: input.url || 'http://backend:4000/api/qa-fixtures/app' } } },
    });
  }

  // 4. Assertions check
  const hasAssertion =
    steps.some((s) => ASSERT_STEP_TYPES.has(String(s?.type || ''))) ||
    /\bexpect\s*\(/.test(script);
  checks.push({ id: 'has_assertions', label: 'Contém asserções explícitas', passed: hasAssertion, severity: 'error' });
  if (!hasAssertion && hasStepsOrScript) {
    score -= 20;
    issues.push({
      id: 'missing_assertions',
      severity: 'error',
      message: 'Nenhuma asserção encontrada — o teste pode passar mesmo com a tela quebrada.',
      suggestion: 'Adicione `expect_visible`, `expect_text` ou `api_call` com status esperado.',
    });
    autoFixes.push({
      id: 'append_visibility_assertion',
      label: 'Adicionar asserção de visibilidade no final',
      patch: { appendStep: { type: 'expect_visible', label: 'Validar conteúdo principal visível', params: { selector: 'h1, main, [role="main"]' } } },
    });
  }

  // 5. Hardcoded sleeps check
  const sleepStepIdx = steps.findIndex((s) => s?.type === 'wait_ms');
  const hasHardcodedSleep = sleepStepIdx >= 0 || /waitForTimeout\s*\(|\bsleep\s*\(/.test(script);
  checks.push({ id: 'no_fixed_sleep', label: 'Sem esperas fixas (sleep / waitForTimeout)', passed: !hasHardcodedSleep, severity: 'warning' });
  if (hasHardcodedSleep) {
    score -= 15;
    issues.push({
      id: 'hardcoded_sleep',
      severity: 'warning',
      stepIndex: sleepStepIdx >= 0 ? sleepStepIdx : undefined,
      message: 'Espera fixa detectada (`wait_ms` / `waitForTimeout`), o que aumenta flakiness e lentidão.',
      suggestion: 'Substitua por `wait_for` no seletor ou `expect(...).toBeVisible()`.',
    });
    if (sleepStepIdx >= 0) {
      autoFixes.push({
        id: 'replace_wait_ms',
        label: 'Converter wait_ms em espera por elemento visível',
        patch: { replaceStepAt: sleepStepIdx, step: { type: 'wait_for', label: 'Aguardar elemento visível', params: { selector: 'body' } } },
      });
    }
  }

  // 6. Weak selectors check
  let weakCount = 0;
  steps.forEach((s, idx) => {
    const sel = String(s?.params?.selector || '');
    if (sel && WEAK_SELECTOR_REGEX.test(sel)) {
      weakCount += 1;
      issues.push({
        id: `weak_selector_${idx}`,
        severity: 'warning',
        stepIndex: idx,
        message: `Seletor frágil no passo ${idx + 1}: "${sel}"`,
        suggestion: 'Prefira `data-testid`, `role=...` ou rótulo semântico via Inspetor de Seletores.',
      });
    }
  });
  if (script && WEAK_SELECTOR_REGEX.test(script)) {
    weakCount += 1;
    issues.push({
      id: 'weak_selector_script',
      severity: 'warning',
      message: 'O script contém seletores posicionais frágeis (`nth-child` / XPath indexado / cadeia profunda).',
      suggestion: 'Use `getByTestId`, `getByRole` ou `getByLabel`.',
    });
  }
  const selectorsResilient = weakCount === 0;
  checks.push({ id: 'resilient_selectors', label: 'Seletores resilientes (sem nth-child/XPath frágil)', passed: selectorsResilient, severity: 'warning' });
  if (!selectorsResilient) {
    score -= Math.min(25, weakCount * 12);
  }

  // 7. Script JS syntax check (when script is provided)
  if (script.trim()) {
    let syntaxOk = true;
    try {
      new vm.Script(script);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'código inválido';
      syntaxOk = false;
      score -= 25;
      hasBlocker = true;
      issues.push({
        id: 'script_syntax_error',
        severity: 'error',
        message: `Erro de sintaxe no script Playwright: ${msg}`,
      });
    }
    checks.push({ id: 'script_syntax', label: 'Sintaxe JavaScript válida', passed: syntaxOk, severity: 'error' });
  }

  // 8. Gherkin BDD structure check (when gherkin is provided)
  if (gherkin.trim()) {
    const hasFeature = /(?:Funcionalidade|Feature):/i.test(gherkin);
    const hasScenario = /(?:Cenário|Esquema do Cenário|Scenario):/i.test(gherkin);
    const hasSteps = /(?:Dado|Quando|Então|Given|When|Then)\b/i.test(gherkin);
    const gherkinOk = hasFeature && hasScenario && hasSteps;
    checks.push({ id: 'gherkin_structure', label: 'Estrutura BDD (Feature/Scenario/Given-When-Then)', passed: gherkinOk, severity: 'warning' });
    if (!gherkinOk) {
      score -= 10;
      issues.push({
        id: 'incomplete_gherkin',
        severity: 'warning',
        message: 'Gherkin incompleto: inclua Funcionalidade, Cenário e passos Dado/Quando/Então.',
      });
    }
  }

  const finalScore = Math.max(0, Math.min(100, score));
  const grade: CaseValidationResult['grade'] =
    finalScore >= 90 ? 'A' : finalScore >= 75 ? 'B' : finalScore >= 60 ? 'C' : finalScore >= 40 ? 'D' : 'F';

  return {
    valid: finalScore >= 60 && !hasBlocker,
    score: finalScore,
    grade,
    checks,
    issues,
    autoFixes,
  };
}
