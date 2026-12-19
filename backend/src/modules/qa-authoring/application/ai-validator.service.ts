import Database from 'better-sqlite3';
import axios from 'axios';
import { validateTestCaseQuality, CaseValidationResult } from './case-validator.service';
import { validateTargetUrl } from '../../../shared/ssrf';
import { redactSecrets } from '../../../shared/utils';

export type AiProvider = 'local-heuristic' | 'openai' | 'gemini' | 'anthropic' | 'ollama';

export interface MaskedAiConfig {
  enabled: boolean;
  provider: AiProvider;
  model: string;
  baseUrl: string;
  temperature: number;
  hasApiKey: boolean;
  maskedApiKey: string | null;
}

interface RawAiConfig extends MaskedAiConfig {
  apiKey: string;
}

const DEFAULT_MODELS: Record<AiProvider, string> = {
  'local-heuristic': 'gostate-heuristic-v1',
  openai: 'gpt-4o-mini',
  gemini: 'gemini-2.0-flash',
  anthropic: 'claude-3-5-haiku-latest',
  ollama: 'llama3.1',
};

function maskSecret(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length <= 8) return '****';
  return `${trimmed.slice(0, 4)}****${trimmed.slice(-4)}`;
}

function normalizeProvider(raw: string | undefined): AiProvider {
  if (raw === 'openai' || raw === 'gemini' || raw === 'anthropic' || raw === 'ollama' || raw === 'local-heuristic') {
    return raw;
  }
  return 'local-heuristic';
}

function readRawAiConfig(db: Database.Database): RawAiConfig {
  const rows = db.prepare(`
    SELECT key, value FROM settings
    WHERE key IN ('ai_enabled', 'ai_provider', 'ai_model', 'ai_base_url', 'ai_temperature', 'ai_api_key')
  `).all() as Array<{ key: string; value: string }>;
  const map = new Map(rows.map((r) => [r.key, r.value]));

  const provider = normalizeProvider(map.get('ai_provider'));
  const apiKey = map.get('ai_api_key') || '';
  const tempParsed = Number(map.get('ai_temperature'));

  return {
    enabled: map.get('ai_enabled') === 'true',
    provider,
    model: map.get('ai_model') || DEFAULT_MODELS[provider],
    baseUrl: map.get('ai_base_url') || '',
    temperature: Number.isFinite(tempParsed) ? Math.min(2, Math.max(0, tempParsed)) : 0.2,
    apiKey,
    hasApiKey: apiKey.trim().length > 0,
    maskedApiKey: maskSecret(apiKey),
  };
}

export function getMaskedAiConfig(db: Database.Database): MaskedAiConfig {
  const { apiKey: _unused, ...masked } = readRawAiConfig(db);
  return masked;
}

export function updateAiConfig(
  db: Database.Database,
  patch: {
    enabled?: boolean;
    provider?: AiProvider;
    model?: string;
    baseUrl?: string;
    temperature?: number;
    apiKey?: string;
    ai_api_key?: string;
    clearApiKey?: boolean;
  },
): MaskedAiConfig {
  const upsert = db.prepare(`
    INSERT INTO settings (key, value, updated_at)
    VALUES (?, ?, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `);

  db.transaction(() => {
    if (patch.enabled !== undefined) upsert.run('ai_enabled', patch.enabled ? 'true' : 'false');
    if (patch.provider !== undefined) upsert.run('ai_provider', normalizeProvider(patch.provider));
    if (patch.model !== undefined) upsert.run('ai_model', patch.model.trim());
    if (patch.baseUrl !== undefined) upsert.run('ai_base_url', patch.baseUrl.trim());
    if (patch.temperature !== undefined) upsert.run('ai_temperature', String(Math.min(2, Math.max(0, patch.temperature))));

    if (patch.clearApiKey) {
      db.prepare("DELETE FROM settings WHERE key = 'ai_api_key'").run();
    } else {
      const nextKey = patch.apiKey ?? patch.ai_api_key;
      if (typeof nextKey === 'string' && nextKey.trim().length > 0) {
        upsert.run('ai_api_key', nextKey.trim());
      }
    }
  })();

  return getMaskedAiConfig(db);
}

async function callExternalProvider(
  cfg: RawAiConfig,
  prompt: string,
): Promise<{ summary: string; recommendations: string[] }> {
  if (cfg.provider === 'ollama') {
    const base = (cfg.baseUrl || 'http://localhost:11434').replace(/\/+$/, '');
    const check = await validateTargetUrl(base, { allowLocalhostForOllama: true });
    if (!check.valid) throw new Error(check.reason);

    const resp = await axios.post(
      `${base}/api/generate`,
      { model: cfg.model || 'llama3.1', prompt, stream: false, options: { temperature: cfg.temperature } },
      { timeout: 8000, maxRedirects: 0 },
    );
    const text = String(resp.data?.response || '').trim();
    return parseAiRecommendations(text);
  }

  if (cfg.provider === 'openai') {
    const base = (cfg.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
    const check = await validateTargetUrl(base);
    if (!check.valid) throw new Error(check.reason);

    const resp = await axios.post(
      `${base}/chat/completions`,
      {
        model: cfg.model || 'gpt-4o-mini',
        temperature: cfg.temperature,
        messages: [
          { role: 'system', content: 'Você é um revisor sênior de QA Playwright. Responda em JSON com { "summary": string, "recommendations": string[] }.' },
          { role: 'user', content: prompt },
        ],
      },
      { headers: { Authorization: `Bearer ${cfg.apiKey}` }, timeout: 8000, maxRedirects: 0 },
    );
    const text = String(resp.data?.choices?.[0]?.message?.content || '').trim();
    return parseAiRecommendations(text);
  }

  if (cfg.provider === 'gemini') {
    const base = (cfg.baseUrl || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '');
    const check = await validateTargetUrl(base);
    if (!check.valid) throw new Error(check.reason);
    const model = cfg.model || 'gemini-2.0-flash';
    const resp = await axios.post(
      `${base}/models/${encodeURIComponent(model)}:generateContent`,
      {
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: cfg.temperature },
      },
      {
        headers: { 'x-goog-api-key': cfg.apiKey },
        timeout: 8000,
        maxRedirects: 0,
      },
    );
    const text = String(resp.data?.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
    return parseAiRecommendations(text);
  }

  if (cfg.provider === 'anthropic') {
    const base = (cfg.baseUrl || 'https://api.anthropic.com/v1').replace(/\/+$/, '');
    const check = await validateTargetUrl(base);
    if (!check.valid) throw new Error(check.reason);
    const resp = await axios.post(
      `${base}/messages`,
      {
        model: cfg.model || 'claude-3-5-haiku-latest',
        max_tokens: 400,
        temperature: cfg.temperature,
        messages: [{ role: 'user', content: prompt }],
      },
      {
        headers: { 'x-api-key': cfg.apiKey, 'anthropic-version': '2023-06-01' },
        timeout: 8000,
        maxRedirects: 0,
      },
    );
    const text = String(resp.data?.content?.[0]?.text || '').trim();
    return parseAiRecommendations(text);
  }

  throw new Error('Provider externo não configurado');
}

function parseAiRecommendations(rawText: string): { summary: string; recommendations: string[] } {
  try {
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      if (typeof parsed.summary === 'string' && Array.isArray(parsed.recommendations)) {
        return {
          summary: parsed.summary,
          recommendations: parsed.recommendations.map((r: unknown) => String(r)).slice(0, 6),
        };
      }
    }
  } catch (err) {
    console.warn('[AI Validator] Resposta JSON inválida do provedor; usando fallback de linhas:', err instanceof Error ? err.message : String(err));
  }

  const lines = rawText.split(/\r?\n/).map((l) => l.replace(/^[-*\d.]+\s*/, '').trim()).filter(Boolean);
  return {
    summary: lines[0] || 'Análise concluída pelo provedor de IA.',
    recommendations: lines.slice(1, 5),
  };
}

function buildLocalCognitiveCritique(baseline: CaseValidationResult, input: { selector?: string; steps?: unknown[] }) {
  const recommendations: string[] = [];
  for (const issue of baseline.issues) {
    recommendations.push(issue.suggestion ? `${issue.message} → ${issue.suggestion}` : issue.message);
  }
  if (input.selector && !/data-testid|role=|label=/.test(input.selector)) {
    recommendations.push(`Seletor "${input.selector}" pode ganhar estabilidade usando data-testid ou role acessível.`);
  }
  if ((input.steps?.length || 0) > 0 && recommendations.length === 0) {
    recommendations.push('Fluxo bem estruturado: navegação, asserções e seletores resilientes estão alinhados às boas práticas.');
  }

  const summary = baseline.valid
    ? `Caso aprovado na avaliação cognitiva (Nota ${baseline.score}/100, Grau ${baseline.grade}).`
    : `Foram encontrados ${baseline.issues.length} ponto(s) de melhoria antes da execução estável (Nota ${baseline.score}/100, Grau ${baseline.grade}).`;

  return { summary, recommendations };
}

export async function testAiConfiguration(
  db: Database.Database,
  override?: {
    provider?: AiProvider;
    model?: string;
    baseUrl?: string;
    apiKey?: string;
    ai_api_key?: string;
    temperature?: number;
  },
): Promise<{ ok: boolean; provider: AiProvider; model: string; latencyMs: number; message: string }> {
  const stored = readRawAiConfig(db);
  const provider = normalizeProvider(override?.provider ?? stored.provider);
  const model = (override?.model ?? stored.model) || DEFAULT_MODELS[provider];
  const cfg: RawAiConfig = {
    ...stored,
    provider,
    model,
    baseUrl: override?.baseUrl ?? stored.baseUrl,
    temperature: override?.temperature ?? stored.temperature,
    apiKey: (override?.apiKey ?? override?.ai_api_key ?? stored.apiKey).trim(),
    hasApiKey: Boolean((override?.apiKey ?? override?.ai_api_key ?? stored.apiKey).trim()),
    maskedApiKey: null,
  };

  const started = Date.now();
  if (provider === 'local-heuristic') {
    return {
      ok: true,
      provider,
      model,
      latencyMs: Date.now() - started,
      message: 'Motor heurístico local operacional (zero latência externa).',
    };
  }

  if (provider !== 'ollama' && !cfg.apiKey) {
    return {
      ok: false,
      provider,
      model,
      latencyMs: Date.now() - started,
      message: 'Chave de API não configurada para o provedor selecionado.',
    };
  }

  try {
    await callExternalProvider(cfg, 'Responda apenas JSON: {"summary":"ok","recommendations":["ping"]}');
    return {
      ok: true,
      provider,
      model,
      latencyMs: Date.now() - started,
      message: `Conexão validada com ${provider} (${model}).`,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'erro de rede';
    return {
      ok: false,
      provider,
      model,
      latencyMs: Date.now() - started,
      message: `Falha ao conectar com ${provider}: ${redactSecrets(msg)}`,
    };
  }
}

export async function validateCaseWithAi(
  db: Database.Database,
  input: {
    title?: string;
    url?: string;
    browser?: string;
    steps?: unknown[];
    gherkin?: string;
    script?: string;
    selector?: string;
    automationBase?: Record<string, unknown>;
  },
) {
  const baseline = validateTestCaseQuality(input);
  const localCritique = buildLocalCognitiveCritique(baseline, input);
  const cfg = readRawAiConfig(db);

  const canUseExternal = cfg.enabled && cfg.provider !== 'local-heuristic' && (cfg.provider === 'ollama' || cfg.hasApiKey);
  if (!canUseExternal) {
    return {
      ...baseline,
      providerUsed: 'local-heuristic' as AiProvider,
      fallbackUsed: false,
      summary: localCritique.summary,
      recommendations: localCritique.recommendations,
    };
  }

  try {
    const prompt = JSON.stringify({
      title: input.title,
      url: input.url,
      score: baseline.score,
      issues: baseline.issues,
      stepsCount: input.steps?.length || 0,
      selector: input.selector || null,
    });
    const external = await callExternalProvider(
      cfg,
      `Analise este caso de teste Playwright e retorne JSON {"summary": "...", "recommendations": ["..."]}: ${prompt}`,
    );
    return {
      ...baseline,
      providerUsed: cfg.provider,
      fallbackUsed: false,
      summary: external.summary || localCritique.summary,
      recommendations: external.recommendations.length > 0 ? external.recommendations : localCritique.recommendations,
    };
  } catch {
    return {
      ...baseline,
      providerUsed: 'local-heuristic' as AiProvider,
      fallbackUsed: true,
      summary: localCritique.summary,
      recommendations: localCritique.recommendations,
    };
  }
}
