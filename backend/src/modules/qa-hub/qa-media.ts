import jwt from 'jsonwebtoken';
import { getEnvConfig } from '../../platform/env-config';

export const ESSENCE_PROJECT_DEFAULT_ID = 'bceeb440-0aae-4729-a86d-ced5cc1a7ae5';
export const ESSENCE_PROJECT_DEFAULT_NAME = 'Essence';

export function normalizeRelativePath(input: string): string {
  return input.replace(/\\/g, '/').replace(/^\/+/, '');
}

export function signQaMediaToken(relativePath: string): string {
  const normalized = normalizeRelativePath(relativePath);
  const { jwtSecret } = getEnvConfig();
  return jwt.sign({ scope: 'qa-media', path: normalized }, jwtSecret, { expiresIn: '2h' });
}

export function verifyQaMediaToken(token: unknown, relativePath: string): boolean {
  try {
    if (typeof token !== 'string' || !token) return false;
    const { jwtSecret } = getEnvConfig();
    const payload = jwt.verify(token, jwtSecret) as { scope?: string; path?: string };
    return payload?.scope === 'qa-media' && payload?.path === normalizeRelativePath(relativePath);
  } catch {
    return false;
  }
}
