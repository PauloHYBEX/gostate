export const DEFAULT_ALLOWLISTED_IMAGES = [
  'gostate-agent:local',
  'node:20-slim',
  'node:22-slim',
  'nginx:alpine',
] as const;

const CUSTOM_IMAGE_REGEX = /^gostate-custom:[a-z0-9._-]+$/i;

export function isAllowlistedImage(tag: string, allowlistedBaseImages: readonly string[]): boolean {
  return allowlistedBaseImages.includes(tag) || CUSTOM_IMAGE_REGEX.test(tag);
}

export function parseEnvLines(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq > 0) {
      out[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
    }
  }
  return out;
}

export function parsePackages(raw: string): string[] {
  return raw
    .split(/[,\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}
