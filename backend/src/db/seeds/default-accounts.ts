import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';

export function seedDefaultAdmin(db: Database.Database): void {
  const existing = db.prepare('SELECT id FROM users WHERE role = ?').get('admin');
  if (existing) return;

  const email = process.env.ADMIN_EMAIL || 'admin@gostate.dev';
  const password = process.env.ADMIN_PASSWORD || 'admin123';
  const isDefault = !process.env.ADMIN_EMAIL || !process.env.ADMIN_PASSWORD;
  const hash = bcrypt.hashSync(password, 10);

  db.prepare(`
    INSERT INTO users (id, email, password_hash, name, role)
    VALUES (?, ?, ?, ?, ?)
  `).run(uuidv4(), email, hash, 'Administrador', 'admin');

  if (isDefault) {
    console.warn('[DB] WARNING: Admin padrão criado. Defina ADMIN_EMAIL e ADMIN_PASSWORD antes de ir para produção.');
  } else {
    console.log('[DB] Admin criado a partir das variáveis de ambiente.');
  }
}

export function seedDefaultAgent(db: Database.Database): void {
  const existing = db.prepare("SELECT id FROM agents WHERE name = 'agente-local'").get();
  if (!existing) {
    const id = uuidv4();
    const token = process.env.DEFAULT_AGENT_TOKEN || 'gostate-dev-agent-token-local';
    const isDefault = !process.env.DEFAULT_AGENT_TOKEN;
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const tokenPrefix = token.slice(0, 8);

    db.prepare(`
      INSERT INTO agents (id, name, token, token_hash, token_prefix, capabilities)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      id,
      'agente-local',
      `sha256:${tokenHash}`,
      tokenHash,
      tokenPrefix,
      JSON.stringify({
        browsers: ['chromium'],
        frameworks: ['playwright'],
        os: process.platform,
        max_concurrent: 1,
      }),
    );

    if (isDefault) {
      console.warn('[DB] WARNING: Agente padrão criado com token de desenvolvimento. Defina DEFAULT_AGENT_TOKEN antes de ir para produção.');
    } else {
      console.log('[DB] Agente padrão criado com token configurado via env.');
    }
  }

  const unhashed = db
    .prepare('SELECT id, token FROM agents WHERE token_hash IS NULL AND token IS NOT NULL')
    .all() as Array<{ id: string; token: string }>;

  if (unhashed.length > 0) {
    for (const agent of unhashed) {
      const hash = crypto.createHash('sha256').update(agent.token).digest('hex');
      const prefix = (agent.token || '').slice(0, 8);
      db.prepare('UPDATE agents SET token_hash = ?, token_prefix = ?, token = ? WHERE id = ?').run(
        hash,
        prefix,
        `sha256:${hash}`,
        agent.id,
      );
    }
    console.log(`[DB] Backfilled token_hash and cleared plaintext token for ${unhashed.length} agent(s)`);
  }
}
