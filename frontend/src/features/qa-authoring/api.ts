import { api, type JsonPayload, type TestCaseStepDto } from '../../lib/api';

export interface SelectorCandidate {
  selector: string;
  strategy: 'data-testid' | 'role' | 'label' | 'placeholder' | 'id' | 'css';
  tag: string;
  text: string;
  label: string;
  score: number;
  matchCount: number;
  boundingBox?: { x: number; y: number; width: number; height: number };
}

export interface InspectSelectorsResponse {
  source: 'agent' | 'http_fallback';
  agentName: string | null;
  url: string;
  title: string;
  selectors: SelectorCandidate[];
  customMatchCount: number | null;
}

export interface ValidationCheckItem {
  id: string;
  label: string;
  passed: boolean;
  severity: 'info' | 'warning' | 'error';
}

export interface ValidationIssueItem {
  id: string;
  severity: 'info' | 'warning' | 'error';
  message: string;
  stepIndex?: number;
  suggestion?: string;
}

export interface ValidationAutoFix {
  id: string;
  label: string;
  patch: JsonPayload;
}

export interface ValidateCaseResponse {
  valid: boolean;
  score: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  checks: ValidationCheckItem[];
  issues: ValidationIssueItem[];
  autoFixes: ValidationAutoFix[];
}

export interface AiValidateResponse extends ValidateCaseResponse {
  providerUsed: string;
  fallbackUsed: boolean;
  summary: string;
  recommendations: string[];
}

export interface AiConfigSummary {
  enabled: boolean;
  provider: 'local-heuristic' | 'openai' | 'gemini' | 'anthropic' | 'ollama';
  model: string;
  baseUrl: string;
  temperature: number;
  hasApiKey: boolean;
  maskedApiKey: string | null;
}

export interface EssenceRoutineItem {
  id: string;
  name: string;
  category: string;
  description: string;
  tags: string[];
  defaultBaseUrl: string;
  sampleSpecsCount: number;
  stepsCount: number;
  checkpoints: string[];
  defaultSteps: { type: string; label?: string; params: Record<string, string> }[];
  sampleSpecKeys: string[];
}

export interface FromEssenceRoutineResponse {
  routineId: string;
  title: string;
  type: 'web' | 'api';
  priority: string;
  tags: string[];
  steps: { type: string; label?: string; params: Record<string, string> }[];
  gherkin: string;
  script: string;
  automation_base: JsonPayload;
  test_case?: { id: string; title?: string; [key: string]: unknown };
}

export const qaAuthoringApi = {
  inspectSelectors: (payload: { url: string; customSelector?: string; targetHint?: string }) =>
    api.post<InspectSelectorsResponse>('/api/qa-authoring/inspect-selectors', payload),
  validateCase: (payload: {
    title?: string;
    url?: string;
    browser?: string;
    steps?: TestCaseStepDto[];
    gherkin?: string;
    script?: string;
    automationBase?: JsonPayload;
  }) => api.post<ValidateCaseResponse>('/api/qa-authoring/validate-case', payload),
  getAiConfig: () => api.get<{ config: AiConfigSummary }>('/api/qa-authoring/ai-config'),
  aiValidate: (payload: {
    title?: string;
    url?: string;
    browser?: string;
    steps?: TestCaseStepDto[];
    gherkin?: string;
    script?: string;
    selector?: string;
    automationBase?: JsonPayload;
  }) => api.post<AiValidateResponse>('/api/qa-authoring/ai-validate', payload),
  getEssenceRoutines: () => api.get<{ routines: EssenceRoutineItem[] }>('/api/qa-authoring/essence-routines'),
  fromEssenceRoutine: (payload: {
    routineId: string;
    projectId?: string;
    suiteId?: string;
    baseUrl?: string;
    title?: string;
    save?: boolean;
  }) => api.post<FromEssenceRoutineResponse>('/api/qa-authoring/from-essence-routine', payload),
};
