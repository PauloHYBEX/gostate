import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { getDb } from '../../db/schema';
import { JWT_SECRET, authenticate, AuthRequest } from '../../shared/middleware/auth';
import { getIo } from '../../realtime/gateway';

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  message: { error: 'Muitas tentativas de login. Tente novamente em 1 minuto.' },
});

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

function isCookieSecure(req: Request): boolean {
  return Boolean(req.secure || req.headers['x-forwarded-proto'] === 'https' || process.env.COOKIE_SECURE === 'true');
}

interface AuthUserRow {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'tester' | 'viewer';
  password_hash: string;
  token_version: number | null;
}

router.post('/login', loginLimiter, (req: Request, res: Response) => {
  const parse = LoginSchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: 'Email e senha são obrigatórios' });
    return;
  }
  const { email, password } = parse.data;
  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE email = ? AND active = 1').get(email) as AuthUserRow | undefined;
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    res.status(401).json({ error: 'Credenciais inválidas' });
    return;
  }
  const payload = { id: user.id, email: user.email, role: user.role, name: user.name };
  const tokenVersion = Number(user.token_version ?? 1);
  const token = jwt.sign({ ...payload, tv: tokenVersion }, JWT_SECRET, { expiresIn: '8h' });

  res.cookie('gostate_session', token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: isCookieSecure(req),
    maxAge: 8 * 60 * 60 * 1000,
  });

  const authMode = String(req.headers['x-auth-mode'] || '').trim().toLowerCase();
  if (authMode === 'cookie') {
    res.json({ user: payload });
    return;
  }

  res.json({ token, user: payload });
});

router.post('/logout', authenticate, (req: AuthRequest, res: Response) => {
  const db = getDb();
  db.prepare("UPDATE users SET token_version = COALESCE(token_version, 1) + 1, updated_at = datetime('now') WHERE id = ?")
    .run(req.user!.id);

  try {
    getIo().in(`user:${req.user!.id}`).disconnectSockets(true);
  } catch (err) {
    console.warn('[Auth] Falha ao desconectar sockets no logout:', err instanceof Error ? err.message : String(err));
  }

  res.clearCookie('gostate_session', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: isCookieSecure(req),
  });

  res.json({ ok: true });
});

router.get('/me', authenticate, (req: AuthRequest, res: Response) => {
  const db = getDb();
  const user = db.prepare('SELECT id, email, name, role, created_at FROM users WHERE id = ?').get(req.user!.id) as {
    id: string;
    email: string;
    name: string;
    role: string;
    created_at: string;
  } | undefined;
  if (!user) {
    res.status(404).json({ error: 'Usuário não encontrado' });
    return;
  }
  res.json({ user });
});

export default router;
