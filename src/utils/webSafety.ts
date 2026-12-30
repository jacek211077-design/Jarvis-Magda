export interface WebSearchResult {
  title: string;
  url: string;
  snippet: string;
  domain: string;
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata.goog',
]);

function isValidIpv4Syntax(ip: string): boolean {
  const parts = ip.split('.');
  if (parts.length !== 4) return false;
  return parts.every((part) => {
    if (!/^\d{1,3}$/.test(part)) return false;
    const num = Number(part);
    return Number.isInteger(num) && num >= 0 && num <= 255;
  });
}

function detectIpVersion(rawIp: string): 0 | 4 | 6 {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!ip) return 0;
  if (isValidIpv4Syntax(ip)) return 4;
  // IPv6 contains colons and only hex digits, colons, dots (for mapped IPv4), or optional zone
  if (ip.includes(':') && /^[0-9a-f:.]+$/i.test(ip)) return 6;
  return 0;
}

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmark range
  if (a >= 224) return true; // multicast & reserved
  return false;
}

export function isBlockedIpAddress(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '');
  const version = detectIpVersion(ip);
  if (version === 4) {
    return isBlockedIpv4(ip);
  }
  if (version === 6) {
    if (ip === '::' || ip === '::1') return true;
    // IPv4-mapped IPv6 address (e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1)
    if (ip.startsWith('::ffff:')) {
      const tail = ip.slice('::ffff:'.length);
      if (isValidIpv4Syntax(tail)) {
        return isBlockedIpv4(tail);
      }
      const hexParts = tail.split(':');
      if (hexParts.length === 2) {
        const hi = parseInt(hexParts[0], 16);
        const lo = parseInt(hexParts[1], 16);
        if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
          const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
          return isBlockedIpv4(ipv4);
        }
      }
      return true;
    }
    const firstHextet = parseInt(ip.split(':')[0] || '0', 16);
    if (Number.isNaN(firstHextet)) return true;
    // fc00::/7 (unique local), fe80::/10 (link-local), ff00::/8 (multicast)
    if ((firstHextet & 0xfe00) === 0xfc00) return true;
    if ((firstHextet & 0xffc0) === 0xfe80) return true;
    if ((firstHextet & 0xff00) === 0xff00) return true;
    return false;
  }
  return true;
}

export interface SafePublicUrlCheck {
  valid: boolean;
  url?: URL;
  reason?: string;
}

export function validatePublicWebUrl(raw: string): SafePublicUrlCheck {
  if (typeof raw !== 'string' || !raw.trim()) {
    return { valid: false, reason: 'Podaj prawidłowy adres strony (https://...).' };
  }
  let candidate = raw.trim();
  if (!/^https?:\/\//i.test(candidate)) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(candidate)) {
      return { valid: false, reason: 'Dozwolone są wyłącznie protokoły http:// oraz https://.' };
    }
    candidate = `https://${candidate}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { valid: false, reason: 'Nieprawidłowy format adresu URL.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { valid: false, reason: 'Dozwolone są wyłącznie protokoły http:// oraz https://.' };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, reason: 'Adresy z danymi logowania w URL są zablokowane.' };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) {
    return { valid: false, reason: 'Brak nazwy hosta w adresie URL.' };
  }
  if (
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith('.local') ||
    host.endsWith('.localhost') ||
    host.endsWith('.internal') ||
    host.endsWith('.arpa')
  ) {
    return { valid: false, reason: 'Dostęp do adresów lokalnych i wewnętrznych jest zablokowany.' };
  }

  if (detectIpVersion(host) !== 0 && isBlockedIpAddress(host)) {
    return { valid: false, reason: 'Dostęp do prywatnych lub lokalnych adresów IP jest zablokowany.' };
  }

  return { valid: true, url: parsed };
}

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : '';
    });
}

export function stripHtmlToText(html: string, maxChars = 6000): { title: string; text: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const rawTitle = titleMatch ? decodeHtmlEntities(titleMatch[1].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim() : '';

  const cleaned = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|head|iframe|object|embed)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(p|div|li|tr|h[1-6]|section|article|br|pre|blockquote)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  const text = decodeHtmlEntities(cleaned)
    .replace(/[ \t\r]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, maxChars);

  return {
    title: rawTitle.slice(0, 180),
    text,
  };
}

function unwrapDuckDuckGoUrl(rawHref: string): string {
  const decoded = decodeHtmlEntities(rawHref.trim());
  try {
    const resolved = decoded.startsWith('//') ? `https:${decoded}` : decoded;
    const parsed = new URL(resolved, 'https://duckduckgo.com');
    if (parsed.hostname.includes('duckduckgo.com') && parsed.pathname.startsWith('/l/')) {
      const uddg = parsed.searchParams.get('uddg');
      if (uddg) return uddg;
    }
    return parsed.href;
  } catch {
    return decoded;
  }
}

export function parseDuckDuckGoHtmlResults(html: string, limit = 8): WebSearchResult[] {
  const results: WebSearchResult[] = [];
  const seen = new Set<string>();

  // Match result anchors from html.duckduckgo.com/html/
  const anchorRe = /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  const snippetRe = /<(?:a|div)[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div)>/gi;

  const anchors: Array<{ href: string; title: string; index: number }> = [];
  let match: RegExpExecArray | null;
  while ((match = anchorRe.exec(html)) !== null) {
    anchors.push({
      href: match[1],
      title: decodeHtmlEntities(match[2].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim(),
      index: match.index,
    });
  }

  const snippets: Array<{ text: string; index: number }> = [];
  while ((match = snippetRe.exec(html)) !== null) {
    snippets.push({
      text: decodeHtmlEntities(match[1].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim(),
      index: match.index,
    });
  }

  for (let i = 0; i < anchors.length && results.length < limit; i++) {
    const anchor = anchors[i];
    const nextAnchorIdx = anchors[i + 1]?.index ?? html.length;
    const matchedSnippet = snippets.find((s) => s.index > anchor.index && s.index < nextAnchorIdx);
    const unwrapped = unwrapDuckDuckGoUrl(anchor.href);
    const check = validatePublicWebUrl(unwrapped);
    if (!check.valid || !check.url) continue;
    const cleanUrl = check.url.href;
    if (seen.has(cleanUrl)) continue;
    seen.add(cleanUrl);

    results.push({
      title: (anchor.title || check.url.hostname).slice(0, 180),
      url: cleanUrl,
      snippet: (matchedSnippet?.text || '').slice(0, 320),
      domain: check.url.hostname.replace(/^www\./, ''),
    });
  }

  return results;
}

export function extractDomainLabel(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}
