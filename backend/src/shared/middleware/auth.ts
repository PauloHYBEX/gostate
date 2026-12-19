import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { JwtPayload } from '../types';
import { getDb } from '../../db/schema';
import { resolveCorsOrigin } from '../../platform/env-config';

if (!process.env.JWT_SECRET) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET environment variable is required');
  }
  console.warn('[goState] WARNING: JWT_SECRET not set — using insecure dev default. Set JWT_SECRET before deploying to production.');
}
const JWT_SECRET = process.env.JWT_SECRET || 'gostate-dev-secret-change-in-production';

export { JWT_SECRET };

export interface AuthRequest extends Request {
  user?: JwtPayload;
  projectRole?: ProjectRole;
  tokenScopes?: string[];
  authMethod?: 'bearer' | 'cookie';
}

export function parseCookie(cookieHeader: string | undefined, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    if (key === name) {
      const rawVal = pair.slice(idx + 1).trim();
      try {
        return decodeURIComponent(rawVal);
      } catch {
        return rawVal;
      }
    }
  }
  return undefined;
}

function getRequestOrigin(req: Request): string | null {
  const originHeader = req.headers.origin;
  if (typeof originHeader === 'string' && originHeader.trim() && originHeader.trim() !== 'null') {
    try {
      return new URL(originHeader.trim()).origin;
    } catch {
      return null;
    }
  }
  const refererHeader = req.headers.referer;
  if (typeof refererHeader === 'string' && refererHeader.trim()) {
    try {
      return new URL(refererHeader.trim()).origin;
    } catch {
      return null;
    }
  }
  return null;
}

function isAllowedCsrfOrigin(req: Request, requestOrigin: string): boolean {
  const corsRaw = resolveCorsOrigin(process.env.CORS_ORIGIN);
  const allowed = new Set<string>();

  if (Array.isArray(corsRaw)) {
    for (const o of corsRaw) {
      try {
        allowed.add(new URL(o).origin);
      } catch {
        // Ignore non-URL CORS entries (e.g. regex or wildcard literals)
      }
    }
  } else if (typeof corsRaw === 'string' && corsRaw !== '*') {
    try {
      allowed.add(new URL(corsRaw).origin);
    } catch {
      // Ignore non-URL CORS entry
    }
  }

  const host = req.get('host');
  if (host) {
    allowed.add(`http://${host}`);
    allowed.add(`https://${host}`);
  }

  return allowed.has(requestOrigin);
}

export function authenticate(req: AuthRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  let token: string | undefined;
  let authMethod: 'bearer' | 'cookie' | undefined;

  if (header?.startsWith('Bearer ')) {
    token = header.slice(7).trim();
    authMethod = 'bearer';
  } else {
    const cookieToken = parseCookie(req.headers.cookie, 'gostate_session');
    if (cookieToken) {
      token = cookieToken;
      authMethod = 'cookie';
    }
  }

  if (!token || !authMethod) {
    res.status(401).json({ error: 'Token não fornecido' });
    return;
  }

  // CSRF check for cookie-authenticated unsafe HTTP methods
  if (
    authMethod === 'cookie' &&
    ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase())
  ) {
    const requestOrigin = getRequestOrigin(req);
    if (!requestOrigin || !isAllowedCsrfOrigin(req, requestOrigin)) {
      res.status(403).json({ error: 'CSRF validation failed: origem inválida ou ausente', code: 'CSRF_FORBIDDEN' });
      return;
    }
  }

  req.authMethod = authMethod;

  // API personal tokens start with gst_
  if (token.startsWith('gst_')) {
    try {
      const db = getDb();
      const hash = crypto.createHash('sha256').update(token).digest('hex');
      const row = db.prepare(`
        SELECT t.id, t.user_id, t.expires_at, t.scopes, u.email, u.name, u.role
        FROM user_api_tokens t
        JOIN users u ON u.id = t.user_id
        WHERE t.token_hash = ? AND u.active = 1
      `).get(hash) as {
        id: string;
        user_id: string;
        expires_at: string | null;
        scopes: string | null;
        email: string;
        name: string;
        role: JwtPayload['role'];
      } | undefined;

      if (!row) { res.status(401).json({ error: 'API token inválido' }); return; }
      if (row.expires_at && new Date(row.expires_at) < new Date()) {
        res.status(401).json({ error: 'API token expirado' }); return;
      }

      db.prepare('UPDATE user_api_tokens SET last_used_at = ? WHERE id = ?')
        .run(new Date().toISOString(), row.id);

      let scopes: string[] = ['ci:trigger', 'read:reports'];
      try {
        const parsed = JSON.parse(row.scopes || '[]');
        if (Array.isArray(parsed) && parsed.length > 0) scopes = parsed;
      } catch {
        console.warn(`[Auth] Escopos inválidos no API token ${row.id}; aplicando padrão.`);
      }

      req.user = { id: row.user_id, email: row.email, name: row.name, role: row.role };
      req.tokenScopes = scopes;
      next();
    } catch {
      res.status(401).json({ error: 'Erro ao validar API token' });
    }
    return;
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET) as JwtPayload & { tv?: number };
    const current = getDb().prepare('SELECT id, email, name, role, token_version FROM users WHERE id = ? AND active = 1').get(payload.id) as (JwtPayload & { token_version?: number }) | undefined;
    if (!current) { res.status(401).json({ error: 'Usuário inativo ou removido' }); return; }
    if (typeof payload.tv === 'number' && Number(current.token_version ?? 1) !== payload.tv) {
      res.status(401).json({ error: 'Sessão revogada' });
      return;
    }
    req.user = { id: current.id, email: current.email, name: current.name, role: current.role };
    next();
  } catch {
    res.status(401).json({ error: 'Token inválido ou expirado' });
  }
}

export function requireRole(...roles: string[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user || !roles.includes(req.user.role)) {
      res.status(403).json({ error: 'Permissão insuficiente' });
      return;
    }
    next();
  };
}

export function requireTokenScope(requiredScope: string) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (req.tokenScopes && !req.tokenScopes.includes(requiredScope)) {
      res.status(403).json({ error: `API token sem permissão para o escopo "${requiredScope}"`, code: 'INSUFFICIENT_SCOPE' });
      return;
    }
    next();
  };
}

const PROJECT_ROLE_ORDER = ['viewer', 'editor', 'admin'] as const;
type ProjectRole = typeof PROJECT_ROLE_ORDER[number];

export interface ProjectAccessOptions {
  allowMissing?: boolean;
}

/**
 * Middleware factory: verifica se o usuário tem acesso ao projeto.
 * - Admins globais sempre passam.
 * - Demais usuários precisam constar em project_members com role >= minRole.
 * - Falha fechado (403) se projectId não for resolvido, salvo { allowMissing: true } para listagens globais filtradas por SQL.
 */
export function requireProjectAccess(
  minRole: ProjectRole = 'viewer',
  resolveProjectId?: (req: AuthRequest) => string | undefined,
  options?: ProjectAccessOptions,
) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user) { res.status(401).json({ error: 'Não autenticado' }); return; }

    // Admins globais têm acesso total
    if (req.user.role === 'admin') { req.projectRole = 'admin'; next(); return; }

    const projectId: string | undefined = resolveProjectId
      ? resolveProjectId(req)
      : (req.params.projectId || req.params.project_id || req.body?.project_id || req.body?.projectId || (req.query?.project_id as string | undefined));

    if (!projectId) {
      if (options?.allowMissing) {
        next();
        return;
      }
      res.status(403).json({ error: 'Projeto não identificado ou acesso negado', code: 'PROJECT_ACCESS_DENIED' });
      return;
    }

    const db = getDb();
    const member = db.prepare(
      'SELECT role FROM project_members WHERE project_id = ? AND user_id = ?'
    ).get(projectId, req.user.id) as { role: ProjectRole } | undefined;

    if (!member) {
      res.status(403).json({ error: 'Acesso negado ao projeto', code: 'PROJECT_ACCESS_DENIED' });
      return;
    }

    const memberLevel = PROJECT_ROLE_ORDER.indexOf(member.role);
    const requiredLevel = PROJECT_ROLE_ORDER.indexOf(minRole);

    if (memberLevel < requiredLevel) {
      res.status(403).json({ error: `Role mínima exigida: ${minRole}`, code: 'PROJECT_ROLE_INSUFFICIENT' });
      return;
    }

    req.projectRole = member.role;
    next();
  };
}
