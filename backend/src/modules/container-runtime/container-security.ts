export const ALLOWLISTED_BASE_IMAGES = [
  'gostate-agent:local',
  'node:20-slim',
  'node:22-slim',
  'nginx:alpine',
] as const;

export const CUSTOM_IMAGE_REGEX = /^gostate-custom:[a-z0-9._-]+$/i;
export const IMAGE_TAG_REGEX = /^[a-z0-9][a-z0-9._:-]{0,80}$/i;
export const CONTAINER_NAME_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,60}$/;
export const NPM_PKG_REGEX = /^(@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*(@[a-z0-9._-]+)?$/i;
export const ENV_KEY_REGEX = /^[A-Z_][A-Z0-9_]{0,63}$/;

export const BLOCKED_CONTAINER_ENV_KEYS = new Set([
  'NODE_OPTIONS',
  'LD_PRELOAD',
  'LD_LIBRARY_PATH',
  'DYLD_INSERT_LIBRARIES',
  'PATH',
  'HOME',
  'PLAYWRIGHT_BROWSERS_PATH',
  'DOCKER_HOST',
  'AGENT_TOKEN',
  'DEFAULT_AGENT_TOKEN',
  'JWT_SECRET',
  'ADMIN_PASSWORD',
]);

export function isAllowedContainerImage(image: string): boolean {
  const trimmed = image.trim();
  return (ALLOWLISTED_BASE_IMAGES as readonly string[]).includes(trimmed) || CUSTOM_IMAGE_REGEX.test(trimmed);
}

export function validateContainerEnv(
  env: Record<string, string> | undefined,
): { valid: true } | { valid: false; error: string } {
  for (const [k, v] of Object.entries(env || {})) {
    if (!ENV_KEY_REGEX.test(k) || /[\r\n\0]/.test(String(v))) {
      return { valid: false, error: `Variável de ambiente inválida: ${k}` };
    }
    if (BLOCKED_CONTAINER_ENV_KEYS.has(k.toUpperCase())) {
      return { valid: false, error: `Variável de ambiente protegida não permitida: ${k}` };
    }
  }
  return { valid: true };
}

export function filterBlockedEnv(env: Record<string, string> | undefined): Record<string, string> {
  const safe: Record<string, string> = {};
  for (const [k, v] of Object.entries(env || {})) {
    if (!ENV_KEY_REGEX.test(k) || /[\r\n\0]/.test(String(v))) continue;
    if (BLOCKED_CONTAINER_ENV_KEYS.has(k.toUpperCase())) continue;
    safe[k] = String(v);
  }
  return safe;
}

export function isManagedDockerContainer(container: { Names?: string[]; Labels?: Record<string, string> }): boolean {
  if (container.Labels?.['gostate.managed'] === 'true') return true;
  const names = Array.isArray(container.Names) ? container.Names : [];
  return names.some((n) => n.replace(/^\//, '').startsWith('gostate-'));
}

export function filterManagedContainerLabels(labels: Record<string, string> | undefined | null): Record<string, string> {
  const safe: Record<string, string> = {};
  for (const [key, value] of Object.entries(labels || {})) {
    if (key.startsWith('gostate.')) {
      safe[key] = value;
    }
  }
  return safe;
}

export function validateCustomImageInput(input: {
  base_image: string;
  tag: string;
  npm_packages?: string[];
  env?: Record<string, string>;
  labels?: Record<string, string>;
}) {
  if (!(ALLOWLISTED_BASE_IMAGES as readonly string[]).includes(input.base_image)) {
    return { valid: false as const, error: `Base image não permitida. Permitidas: ${ALLOWLISTED_BASE_IMAGES.join(', ')}` };
  }
  if (!IMAGE_TAG_REGEX.test(input.tag)) {
    return { valid: false as const, error: 'Tag de imagem inválida' };
  }
  for (const pkg of input.npm_packages || []) {
    if (!NPM_PKG_REGEX.test(pkg)) {
      return { valid: false as const, error: `Pacote npm inválido: ${pkg}` };
    }
  }
  const envCheck = validateContainerEnv(input.env);
  if (!envCheck.valid) {
    return { valid: false as const, error: envCheck.error };
  }
  for (const [k, v] of Object.entries(input.labels || {})) {
    if (!/^[a-z0-9._-]+$/i.test(k) || /[\r\n\0]/.test(String(v))) {
      return { valid: false as const, error: `Label inválida: ${k}` };
    }
  }
  return { valid: true as const };
}

export function buildSafeDockerfile(params: {
  base_image: string;
  npm_packages?: string[];
  env?: Record<string, string>;
}): string {
  const lines = [`FROM ${params.base_image}`];
  for (const [k, v] of Object.entries(params.env || {})) {
    if (BLOCKED_CONTAINER_ENV_KEYS.has(k.toUpperCase())) continue;
    lines.push(`ENV ${k}=${JSON.stringify(String(v))}`);
  }
  if (params.npm_packages && params.npm_packages.length > 0 && !params.base_image.startsWith('nginx:')) {
    const pkgs = params.npm_packages.map((p) => p.trim()).join(' ');
    lines.push(`RUN npm install --ignore-scripts --no-audit --no-fund ${pkgs}`);
  }
  lines.push('LABEL gostate.managed="true"');
  return lines.join('\n') + '\n';
}
