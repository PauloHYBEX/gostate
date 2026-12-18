import dns from 'dns';
import net from 'net';
import { formatSafeError } from './env-sanitizer';

export const BLOCKED_METADATA_HOSTS = new Set([
  '169.254.169.254',
  'metadata.google.internal',
  'metadata.azure.com',
  'metadata.goog',
  'instance-data',
  '100.100.100.200',
  'fd00:ec2::254',
  '::ffff:169.254.169.254',
  '::ffff:a9fe:a9fe',
]);

export const LOCAL_FIXTURE_HOSTS = new Set(['localhost', '127.0.0.1', 'backend']);

export interface IpCheckResult {
  blocked: boolean;
  isMetadata?: boolean;
}

export type UrlValidationResult = { ok: true; url: string } | { ok: false; error: string };
export type DnsCheckResult = { ok: true } | { ok: false; error: string };
export type DnsLookupFn = (hostname: string) => Promise<Array<{ address: string }>>;

function parseIpv4Parts(ip: string): [number, number, number, number] | null {
  const m = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return null;
  const parts = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
  if (parts.some((p) => Number.isNaN(p) || p < 0 || p > 255)) return null;
  return parts as [number, number, number, number];
}

export function isPrivateOrReservedIp(ipInput: string): IpCheckResult {
  const ip = ipInput.trim().toLowerCase().replace(/^\[|\]$/g, '').split('%')[0];
  if (!ip) return { blocked: true };

  // Handle IPv4-mapped IPv6 in both dotted (::ffff:127.0.0.1) and hex (::ffff:7f00:1) forms
  if (ip.startsWith('::ffff:')) {
    const tail = ip.slice('::ffff:'.length);
    const dotted = parseIpv4Parts(tail);
    if (dotted) {
      return isPrivateOrReservedIp(dotted.join('.'));
    }
    const hexMatch = tail.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hexMatch) {
      const hi = parseInt(hexMatch[1], 16);
      const lo = parseInt(hexMatch[2], 16);
      const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
      return isPrivateOrReservedIp(ipv4);
    }
    return { blocked: true };
  }

  const ipv4 = parseIpv4Parts(ip);
  if (ipv4) {
    const [a, b] = ipv4;
    if (a === 169 && b === 254) return { blocked: true, isMetadata: true }; // 169.254.0.0/16
    if (a === 0) return { blocked: true }; // 0.0.0.0/8
    if (a === 127) return { blocked: true }; // 127.0.0.0/8
    if (a === 10) return { blocked: true }; // 10.0.0.0/8
    if (a === 172 && b >= 16 && b <= 31) return { blocked: true }; // 172.16.0.0/12
    if (a === 192 && b === 168) return { blocked: true }; // 192.168.0.0/16
    if (a === 100 && b === 100 && ipv4[2] === 100 && ipv4[3] === 200) {
      return { blocked: true, isMetadata: true };
    }
    return { blocked: false };
  }

  if (net.isIPv6(ip)) {
    if (ip === '::1' || ip === '::' || ip === '0:0:0:0:0:0:0:1' || ip === '0:0:0:0:0:0:0:0') {
      return { blocked: true };
    }
    const firstHextetStr = ip.split(':')[0];
    if (firstHextetStr) {
      const firstHextet = parseInt(firstHextetStr, 16);
      if (!Number.isNaN(firstHextet)) {
        // fe80::/10 => 0xfe80..0xfebf
        if (firstHextet >= 0xfe80 && firstHextet <= 0xfebf) return { blocked: true };
        // fc00::/7 => 0xfc00..0xfdff
        if (firstHextet >= 0xfc00 && firstHextet <= 0xfdff) return { blocked: true };
      }
    }
    return { blocked: false };
  }

  return { blocked: false };
}

/**
 * Validates that the inspection target is a safe HTTP/HTTPS URL and not a
 * private/reserved network or cloud metadata endpoint.
 * Local targets (localhost, 127.0.0.1, backend) are permitted ONLY for /api/qa-fixtures/*
 * unless ALLOW_LOCAL_INSPECTION=true.
 */
export function validateInspectUrl(rawUrl: string): UrlValidationResult {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return { ok: false, error: 'URL de inspeção vazia.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, error: 'URL inválida para inspeção.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: `Protocolo não suportado (${parsed.protocol}). Use http:// ou https://.` };
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) {
    return { ok: false, error: 'Host de inspeção inválido.' };
  }

  if (BLOCKED_METADATA_HOSTS.has(host)) {
    return { ok: false, error: 'Acesso a endpoints de metadata bloqueado por segurança.' };
  }

  const ipStatus = isPrivateOrReservedIp(host);
  if (ipStatus.isMetadata) {
    return { ok: false, error: 'Acesso a endpoints de metadata/link-local bloqueado por segurança.' };
  }

  const allowLocalInspection = process.env.ALLOW_LOCAL_INSPECTION === 'true';
  const isQaFixturePath = parsed.pathname.startsWith('/api/qa-fixtures/');

  if (LOCAL_FIXTURE_HOSTS.has(host)) {
    if (allowLocalInspection || isQaFixturePath) {
      return { ok: true, url: parsed.toString() };
    }
    return {
      ok: false,
      error: 'Inspeção local permitida apenas para /api/qa-fixtures/* (SSRF protection).',
    };
  }

  if (
    host === 'host.docker.internal' ||
    host.endsWith('.localhost') ||
    host.endsWith('.internal') ||
    ipStatus.blocked
  ) {
    if (allowLocalInspection && !ipStatus.isMetadata) {
      return { ok: true, url: parsed.toString() };
    }
    return {
      ok: false,
      error: 'Acesso a endereços privados, loopback ou internos bloqueado por segurança (SSRF).',
    };
  }

  return { ok: true, url: parsed.toString() };
}

export async function validateInspectUrlDns(
  parsedUrl: string,
  lookupFn: DnsLookupFn = (hostname) => dns.promises.lookup(hostname, { all: true })
): Promise<DnsCheckResult> {
  let parsed: URL;
  try {
    parsed = new URL(parsedUrl);
  } catch {
    return { ok: false, error: 'URL inválida para inspeção.' };
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) {
    return { ok: false, error: 'Host de inspeção inválido.' };
  }
  if (BLOCKED_METADATA_HOSTS.has(host)) {
    return { ok: false, error: 'Acesso a endpoints de metadata bloqueado por segurança.' };
  }

  const allowLocalInspection = process.env.ALLOW_LOCAL_INSPECTION === 'true';
  if (LOCAL_FIXTURE_HOSTS.has(host) && parsed.pathname.startsWith('/api/qa-fixtures/')) {
    return { ok: true };
  }
  if (net.isIP(host)) {
    const check = isPrivateOrReservedIp(host);
    if (check.isMetadata) {
      return { ok: false, error: 'Acesso a endpoints de metadata/link-local bloqueado por segurança.' };
    }
    if (check.blocked && !allowLocalInspection) {
      return { ok: false, error: 'IP privado/reservado bloqueado por segurança (SSRF).' };
    }
    return { ok: true };
  }
  try {
    const records = await lookupFn(host);
    for (const rec of records) {
      const check = isPrivateOrReservedIp(rec.address);
      if (check.isMetadata) {
        return { ok: false, error: 'Acesso a endpoints de metadata bloqueado por segurança.' };
      }
      if (check.blocked && !allowLocalInspection) {
        return {
          ok: false,
          error: 'DNS resolveu para endereço privado/reservado bloqueado (SSRF).',
        };
      }
    }
  } catch (err: unknown) {
    // Allow Playwright navigation to report unreachable host errors naturally
    console.warn(`[Inspector] Falha na resolução DNS de ${host}: ${formatSafeError(err)}`);
  }
  return { ok: true };
}
