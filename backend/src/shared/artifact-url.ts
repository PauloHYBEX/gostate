import jwt from 'jsonwebtoken';
import { normalizeRelativePath, signQaMediaToken } from '../modules/qa-hub/qa-media';

const secret = () => process.env.JWT_SECRET || 'gostate-dev-secret-change-in-production';

export function signArtifactUrl<T extends { execution_id: string; filename: string; url: string }>(artifact: T): T {
  const baseUrl = artifact.url.split('?')[0];
  if (baseUrl.startsWith('/api/qa-hub/media/')) {
    let decodedPath = baseUrl.slice('/api/qa-hub/media/'.length);
    try {
      decodedPath = decodeURIComponent(decodedPath);
    } catch {
      // Keep raw segment if already unescaped or malformed
    }
    const relPath = normalizeRelativePath(decodedPath);
    const token = signQaMediaToken(relPath);
    return { ...artifact, url: `${baseUrl}?media_token=${encodeURIComponent(token)}` };
  }

  const token = jwt.sign({ scope: 'artifact', executionId: artifact.execution_id, filename: artifact.filename }, secret(), { expiresIn: '1h' });
  return { ...artifact, url: `${baseUrl}?artifact_token=${encodeURIComponent(token)}` };
}

export function verifyArtifactToken(token: unknown, executionId: string, filename: string): boolean {
  try {
    if (typeof token !== 'string') return false;
    const payload = jwt.verify(token, secret()) as { scope?: string; executionId?: string; filename?: string };
    return payload.scope === 'artifact' && payload.executionId === executionId && payload.filename === filename;
  } catch { return false; }
}
