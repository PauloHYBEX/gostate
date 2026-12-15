import rateLimit from 'express-rate-limit';
import type { Request } from 'express';

let blockedTotal = 0;

const recordBlock = () => {
  blockedTotal += 1;
};

export const AUTH_LIMIT_MAX_15M = 10;
export const HEAVY_MUTATION_MAX_1M = Math.max(20, parseInt(process.env.HEAVY_MUTATION_RATE_LIMIT_MAX || '120', 10) || 120);
export const READ_API_MAX_1M = Math.max(60, parseInt(process.env.READ_RATE_LIMIT_MAX || '600', 10) || 600);

function isAgentOrStaticRequest(req: Request): boolean {
  if (req.headers['x-agent-token']) return true;
  if (req.path.startsWith('/qa-fixtures') || req.path.startsWith('/cicd/badges/') || req.path.startsWith('/qa-hub/media/')) {
    return true;
  }
  return false;
}

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: AUTH_LIMIT_MAX_15M,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    recordBlock();
    res.status(429).json({ error: 'Muitas tentativas de autenticação. Aguarde alguns minutos.', code: 'RATE_LIMITED' });
  },
});

export const heavyMutationLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: HEAVY_MUTATION_MAX_1M,
  skip: (req) => req.method === 'GET' || req.method === 'OPTIONS' || req.method === 'HEAD' || Boolean(req.headers['x-agent-token']),
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    recordBlock();
    res.status(429).json({ error: 'Limite de operações intensivas atingido. Aguarde 1 minuto.', code: 'RATE_LIMITED' });
  },
});

export const readApiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: READ_API_MAX_1M,
  skip: (req) => (req.method !== 'GET' && req.method !== 'HEAD') || isAgentOrStaticRequest(req),
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    recordBlock();
    res.status(429).json({ error: 'Muitas leituras por minuto. Reduza a frequência de polling.', code: 'RATE_LIMITED' });
  },
});

export function getRateLimitTelemetry() {
  return {
    auth_max_15m: AUTH_LIMIT_MAX_15M,
    heavy_mutation_max_1m: HEAVY_MUTATION_MAX_1M,
    read_max_1m: READ_API_MAX_1M,
    blocked_total: blockedTotal,
  };
}

export function createSocketRateLimiter(maxPerSec = 30, burst = 60) {
  let tokens = burst;
  let lastRefill = Date.now();

  return function allowEvent(): boolean {
    const now = Date.now();
    const elapsedSec = Math.max(0, (now - lastRefill) / 1000);
    if (elapsedSec > 0) {
      tokens = Math.min(burst, tokens + elapsedSec * maxPerSec);
      lastRefill = now;
    }
    if (tokens >= 1) {
      tokens -= 1;
      return true;
    }
    blockedTotal += 1;
    return false;
  };
}
