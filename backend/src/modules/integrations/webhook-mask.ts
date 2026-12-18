const SENSITIVE_QUERY_PARAM_RE = /(token|key|secret|pass|auth|sig|webhook|routing|access|code|pwd)/i;

function maskSegmentsFrom(segments: string[], startIndex: number): string {
  return segments
    .map((seg, idx) => (idx >= startIndex && seg.length > 0 ? '****' : seg))
    .join('/');
}

/**
 * Masks tokens, secrets, credentials, and query parameters in webhook URLs
 * while keeping provider host and readable path prefix intact.
 */
export function maskWebhookUrl(rawUrl: string, type?: string): string {
  if (!rawUrl) return '';
  try {
    const u = new URL(rawUrl);
    if (u.username || u.password) {
      u.username = '****';
      u.password = '****';
    }

    for (const [key] of Array.from(u.searchParams.entries())) {
      if (SENSITIVE_QUERY_PARAM_RE.test(key)) {
        u.searchParams.set(key, '****');
      }
    }

    const host = u.hostname.toLowerCase();
    const provider = (type || '').toLowerCase();
    const segments = u.pathname.split('/');

    if (
      (provider === 'discord' || /discord\.com|discordapp\.com/i.test(host)) &&
      segments.length >= 5 &&
      segments[2] === 'webhooks'
    ) {
      u.pathname = maskSegmentsFrom(segments, 4);
    } else if ((provider === 'slack' || /hooks\.slack\.com/i.test(host)) && segments.length >= 4) {
      u.pathname = maskSegmentsFrom(segments, segments[1] === 'services' ? 3 : segments.length - 1);
    } else if (
      (provider === 'telegram' || /api\.telegram\.org/i.test(host)) &&
      segments.length >= 2 &&
      segments[1].startsWith('bot')
    ) {
      segments[1] = 'bot****';
      u.pathname = segments.join('/');
    } else if (
      provider === 'teams' ||
      /webhook\.office\.com|logic\.azure\.com|powerplatform\.com/i.test(host) ||
      u.pathname.includes('/webhookb2/')
    ) {
      u.pathname = maskSegmentsFrom(segments, 3);
    } else if (provider === 'mattermost' || (segments[1] === 'hooks' && segments.length >= 3)) {
      const hooksIdx = segments.indexOf('hooks');
      u.pathname = maskSegmentsFrom(segments, hooksIdx >= 0 ? hooksIdx + 1 : 2);
    } else if (provider === 'pagerduty' || /pagerduty\.com/i.test(host)) {
      const intIdx = segments.indexOf('integration');
      u.pathname = intIdx >= 0 ? maskSegmentsFrom(segments, intIdx + 1) : maskSegmentsFrom(segments, 3);
    } else if (provider === 'opsgenie' || /opsgenie\.com/i.test(host)) {
      u.pathname = maskSegmentsFrom(segments, 3);
    } else if (provider === 'linear' || /linear\.app/i.test(host)) {
      u.pathname = maskSegmentsFrom(segments, 2);
    } else {
      const nonEmptyIndices = segments
        .map((s, idx) => (s.length > 0 ? idx : -1))
        .filter((idx) => idx >= 0);
      if (nonEmptyIndices.length >= 2) {
        u.pathname = maskSegmentsFrom(segments, nonEmptyIndices[1]);
      } else if (nonEmptyIndices.length === 1) {
        const idx = nonEmptyIndices[0];
        if (segments[idx].length >= 12) {
          segments[idx] = '****';
          u.pathname = segments.join('/');
        }
      }
    }

    return u.toString();
  } catch {
    return '****';
  }
}
