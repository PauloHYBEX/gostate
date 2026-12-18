import { URL } from 'url';
import dns from 'dns';
import net from 'net';

const METADATA_HOSTS = new Set([
  '169.254.169.254',
  'metadata.google.internal',
  'metadata.azure.com',
  'instance-data',
  '100.100.100.200',
  '0.0.0.0',
]);

export interface SsrfValidationOptions {
  allowLocalQaFixtures?: boolean;
  allowLocalhostForOllama?: boolean;
  allowLocalInspectionEnv?: boolean;
  allowDnsUnresolved?: boolean;
}

function parseIpv4MappedHex(ip: string): string | null {
  const match = ip.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
  if (!match) return null;
  const hi = parseInt(match[1], 16);
  const lo = parseInt(match[2], 16);
  return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().replace(/^\[|\]$/g, '').toLowerCase();
  if (!ip) return true;

  if (ip.startsWith('::ffff:')) {
    const dotted = ip.slice('::ffff:'.length);
    if (net.isIPv4(dotted)) {
      return isPrivateOrReservedIp(dotted);
    }
    const mapped = parseIpv4MappedHex(ip);
    if (mapped) {
      return isPrivateOrReservedIp(mapped);
    }
  }

  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
    if (parts[0] === 0) return true;
    if (parts[0] === 10) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 0 && parts[2] === 0) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 198 && (parts[1] === 18 || parts[1] === 19)) return true;
    if (parts[0] >= 224) return true;
    return false;
  }

  if (net.isIPv6(ip)) {
    if (ip === '::' || ip === '::1' || ip === '0:0:0:0:0:0:0:1' || ip === '0:0:0:0:0:0:0:0') return true;
    const firstHextet = parseInt(ip.split(':')[0] || '0', 16);
    if (!Number.isNaN(firstHextet) && firstHextet >= 0xfe80 && firstHextet <= 0xfebf) return true;
    if (!Number.isNaN(firstHextet) && (firstHextet & 0xfe00) === 0xfc00) return true;
    if (ip.startsWith('ff')) return true;
    return false;
  }

  return true;
}

export function isPrivateIP(ip: string): boolean {
  return isPrivateOrReservedIp(ip);
}

function isBlockedInternalHost(host: string): boolean {
  return (
    METADATA_HOSTS.has(host) ||
    host.startsWith('169.254.') ||
    host === 'localhost' ||
    host === 'loopback' ||
    host === 'backend' ||
    host === 'host.docker.internal' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  );
}

export async function validateTargetUrl(
  rawUrl: string,
  options: SsrfValidationOptions = {},
): Promise<{ valid: true; normalizedUrl: string } | { valid: false; reason: string }> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { valid: false, reason: 'URL inválida' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { valid: false, reason: 'Apenas protocolos http:// e https:// são permitidos' };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, reason: 'Credenciais embutidas na URL não são permitidas' };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) {
    return { valid: false, reason: 'Hostname ausente' };
  }

  if (METADATA_HOSTS.has(host) || host.startsWith('169.254.')) {
    return { valid: false, reason: 'Endereço de metadados ou link-local bloqueado' };
  }

  const isLocalFixtureHost = host === 'localhost' || host === '127.0.0.1' || host === 'backend';
  const isOllamaHost = host === 'localhost' || host === '127.0.0.1' || host === 'host.docker.internal';

  let decodedPathname: string;
  try {
    decodedPathname = decodeURIComponent(parsed.pathname).replace(/\\/g, '/');
  } catch {
    return { valid: false, reason: 'Pathname inválido' };
  }

  if (
    options.allowLocalQaFixtures &&
    isLocalFixtureHost &&
    !decodedPathname.includes('..') &&
    !parsed.pathname.includes('..') &&
    decodedPathname.startsWith('/api/qa-fixtures/')
  ) {
    return { valid: true, normalizedUrl: parsed.toString() };
  }

  if (options.allowLocalhostForOllama && isOllamaHost) {
    return { valid: true, normalizedUrl: parsed.toString() };
  }

  if (options.allowLocalInspectionEnv && (isLocalFixtureHost || host === 'host.docker.internal')) {
    return { valid: true, normalizedUrl: parsed.toString() };
  }

  if (isBlockedInternalHost(host)) {
    return { valid: false, reason: `Host interno bloqueado: ${host}` };
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      return { valid: false, reason: `IP privado/reservado bloqueado: ${host}` };
    }
    return { valid: true, normalizedUrl: parsed.toString() };
  }

  try {
    const addresses = await dns.promises.lookup(host, { all: true });
    if (!addresses || addresses.length === 0) {
      return { valid: false, reason: `Falha ao resolver DNS para ${host}` };
    }
    for (const addr of addresses) {
      if (isPrivateOrReservedIp(addr.address)) {
        return { valid: false, reason: `DNS resolveu para IP privado/reservado: ${addr.address}` };
      }
    }
  } catch {
    if (!options.allowDnsUnresolved) {
      return { valid: false, reason: `Não foi possível resolver o hostname: ${host}` };
    }
  }

  return { valid: true, normalizedUrl: parsed.toString() };
}

/**
 * Synchronous SSRF pre-check for webhook URLs (protocol, internal hostnames, literal private IPs).
 */
export function validateWebhookUrl(url: string): { valid: true } | { valid: false; reason: string } {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { valid: false, reason: 'URL inválida' };
  }

  if (parsed.protocol !== 'https:' && process.env.NODE_ENV === 'production') {
    return { valid: false, reason: 'Apenas URLs HTTPS são permitidas em produção' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { valid: false, reason: 'Protocolo não suportado. Use http:// ou https://' };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, reason: 'Credenciais embutidas na URL não são permitidas' };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) {
    return { valid: false, reason: 'Hostname ausente' };
  }

  if (isBlockedInternalHost(host)) {
    return { valid: false, reason: `Host bloqueado: ${host}` };
  }

  if (net.isIP(host) && isPrivateOrReservedIp(host)) {
    return { valid: false, reason: `IP privado/reservado bloqueado: ${host}` };
  }

  return { valid: true };
}

/**
 * Async SSRF validation for webhook URLs: validates protocol/host and resolves DNS to block private/reserved IPs.
 */
export async function asyncValidateWebhookUrl(url: string): Promise<{ valid: true } | { valid: false; reason: string }> {
  const syncResult = validateWebhookUrl(url);
  if (!syncResult.valid) return syncResult;

  const targetResult = await validateTargetUrl(url);
  if (!targetResult.valid) return targetResult;
  return { valid: true };
}

/**
 * Validates a URL against Server-Side Request Forgery (SSRF).
 * Resolves the host's DNS and checks if it falls within private or reserved IP ranges.
 */
export async function isSafeUrl(urlString: string): Promise<boolean> {
  const result = await validateTargetUrl(urlString);
  return result.valid;
}
