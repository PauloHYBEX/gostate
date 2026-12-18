import crypto from 'crypto';
import Database from 'better-sqlite3';
import { getDb } from '../db/schema';

export interface VerifiedAgent {
  id: string;
  name: string;
  host_type: string | null;
}

export function hashAgentToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function verifyAgentTokenTimingSafe(
  providedToken: string,
  db: Database.Database = getDb(),
): VerifiedAgent | null {
  if (!providedToken) return null;
  const hash = hashAgentToken(providedToken);
  const agent = db
    .prepare('SELECT id, name, host_type, token_hash FROM agents WHERE token_hash = ?')
    .get(hash) as { id: string; name: string; host_type: string | null; token_hash: string | null } | undefined;

  if (!agent?.token_hash) return null;
  const expectedBuf = Buffer.from(agent.token_hash, 'hex');
  const actualBuf = Buffer.from(hash, 'hex');
  if (expectedBuf.length !== actualBuf.length || !crypto.timingSafeEqual(expectedBuf, actualBuf)) {
    return null;
  }

  return {
    id: agent.id,
    name: agent.name,
    host_type: agent.host_type ?? null,
  };
}
