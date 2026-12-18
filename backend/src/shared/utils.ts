import {
  isPrivateOrReservedIp,
  validateWebhookUrl as ssrfValidateWebhookUrl,
  asyncValidateWebhookUrl as ssrfAsyncValidateWebhookUrl,
} from './ssrf';

export function parseJSON<T = unknown>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

/**
 * Redacts secrets from a string or object before saving to disk/DB.
 * Masks: AWS keys, JWT tokens, API keys, passwords, bearer tokens, private keys.
 */
export function redactSecrets(input: string): string;
export function redactSecrets(input: object): Record<string, unknown> | unknown[];
export function redactSecrets(input: string | object): string | Record<string, unknown> | unknown[] {
  if (typeof input === 'object') {
    return redactObject(input) as Record<string, unknown> | unknown[];
  }

  let output = input;

  // AWS Access Key ID
  output = output.replace(/(AKIA[0-9A-Z]{16})/g, '[REDACTED_AWS_KEY]');
  // AWS Secret Key
  output = output.replace(/([A-Za-z0-9/+=]{40})(?=\s*["']?\s*[,}\]])/g, (match) => {
    if (/[A-Za-z0-9/+=]{40}/.test(match) && !match.includes(' ')) {
      return '[REDACTED]';
    }
    return match;
  });
  // JWT tokens (eyJ...)
  output = output.replace(/(eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})/g, '[REDACTED_JWT]');
  // Bearer tokens
  output = output.replace(/(Bearer\s+[A-Za-z0-9._-]{10,})/gi, 'Bearer [REDACTED]');
  // API keys (common patterns)
  output = output.replace(/(api[_-]?key["']?\s*[:=]\s*["']?)[A-Za-z0-9_-]{8,}/gi, '$1[REDACTED]');
  // Password values in JSON
  output = output.replace(/("password["']?\s*:\s*["'])[^"]+(")/gi, '$1[REDACTED]$2');
  // Private keys
  output = output.replace(/(-----BEGIN\s+(?:RSA\s+)?PRIVATE\s+KEY-----)/g, '[REDACTED_PRIVATE_KEY]');
  // Generic secrets (long base64-like strings near secret/token keywords)
  output = output.replace(/(secret|token|credential)["']?\s*[:=]\s*["']?([A-Za-z0-9+/=]{20,})/gi, '$1: [REDACTED]');

  return output;
}

function redactObject(obj: unknown): string | Record<string, unknown> | unknown[] {
  if (obj === null || obj === undefined) return {};
  if (typeof obj === 'string') return redactSecrets(obj);
  if (typeof obj !== 'object') return { value: obj };

  if (Array.isArray(obj)) {
    return obj.map((item) => redactObject(item));
  }

  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
    const lowerKey = key.toLowerCase();
    if (
      ['password', 'secret', 'token', 'api_key', 'apikey', 'accesskey', 'privatekey', 'credential', 'auth'].some((k) =>
        lowerKey.includes(k),
      )
    ) {
      result[key] = '[REDACTED]';
    } else {
      result[key] = redactObject(value);
    }
  }
  return result;
}

export function isPrivateIP(ip: string): boolean {
  return isPrivateOrReservedIp(ip);
}

export function validateWebhookUrl(url: string): { valid: true } | { valid: false; reason: string } {
  return ssrfValidateWebhookUrl(url);
}

export async function asyncValidateWebhookUrl(url: string): Promise<{ valid: true } | { valid: false; reason: string }> {
  return ssrfAsyncValidateWebhookUrl(url);
}
