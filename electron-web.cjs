const dns = require('dns').promises;
const net = require('net');

const MAX_WEB_BODY_BYTES = 512 * 1024;
const MAX_REDIRECTS = 4;
const WEB_RATE_LIMIT_MAX = 20;
const WEB_RATE_LIMIT_WINDOW_MS = 60 * 1000;

let webRequestTimestamps = [];

function isWebRateLimited(now) {
  webRequestTimestamps = webRequestTimestamps.filter((ts) => now - ts < WEB_RATE_LIMIT_WINDOW_MS);
  if (webRequestTimestamps.length >= WEB_RATE_LIMIT_MAX) return true;
  webRequestTimestamps.push(now);
  return false;
}

function isBlockedIpAddress(ip) {
  const version = net.isIP(ip);
  if (version === 4) {
    const parts = ip.split('.').map((n) => parseInt(n, 10));
    if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n) || n < 0 || n > 255)) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a >= 224) return true;
    return false;
  }
  if (version === 6) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true;
    if (lower.startsWith('fe8') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb')) {
      return true;
    }
    if (lower.startsWith('::ffff:')) {
      return isBlockedIpAddress(lower.slice(7));
    }
    return false;
  }
  return true;
}

function extractDomainLabel(rawUrl) {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

function validatePublicWebUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    return { valid: false, reason: 'Nieprawidłowy format adresu URL.' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { valid: false, reason: 'Dozwolone są wyłącznie adresy http:// i https://.' };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, reason: 'Adresy z danymi logowania w URL są zablokowane.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    return { valid: false, reason: 'Adresy lokalne i wewnętrzne są zablokowane.' };
  }
  const bareHost = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
  if (net.isIP(bareHost) && isBlockedIpAddress(bareHost)) {
    return { valid: false, reason: 'Prywatne lub lokalne adresy IP są zablokowane.' };
  }
  return { valid: true, url: parsed };
}

async function resolveAndCheckPublicHost(hostname) {
  const bare = hostname.startsWith('[') && hostname.endsWith(']') ? hostname.slice(1, -1) : hostname;
  if (net.isIP(bare)) {
    return !isBlockedIpAddress(bare);
  }
  try {
    const records = await dns.lookup(bare, { all: true, verbatim: true });
    if (!Array.isArray(records) || records.length === 0) return false;
    return records.every((rec) => !isBlockedIpAddress(rec.address));
  } catch {
    return false;
  }
}

async function safeReadBodyLimited(response, maxBytes) {
  const reader = response.body && typeof response.body.getReader === 'function' ? response.body.getReader() : null;
  if (!reader) {
    const buf = Buffer.from(await response.arrayBuffer());
    const truncated = buf.byteLength > maxBytes;
    return {
      text: (truncated ? buf.subarray(0, maxBytes) : buf).toString('utf8'),
      truncated,
    };
  }
  const chunks = [];
  let total = 0;
  let truncated = false;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (total + value.byteLength > maxBytes) {
      const remaining = maxBytes - total;
      if (remaining > 0) chunks.push(Buffer.from(value.subarray(0, remaining)));
      truncated = true;
      await reader.cancel().catch(() => {});
      break;
    }
    chunks.push(Buffer.from(value));
    total += value.byteLength;
  }
  return { text: Buffer.concat(chunks).toString('utf8'), truncated };
}

async function safeFetchPublicUrl(rawUrl) {
  let currentUrl = rawUrl;
  for (let i = 0; i <= MAX_REDIRECTS; i += 1) {
    const check = validatePublicWebUrl(currentUrl);
    if (!check.valid || !check.url) {
      throw new Error(check.reason || 'Zablokowany adres URL.');
    }
    const isPublic = await resolveAndCheckPublicHost(check.url.hostname);
    if (!isPublic) {
      throw new Error('Wskazany adres prowadzi do sieci lokalnej lub prywatnej.');
    }
    const response = await fetch(check.url.href, {
      method: 'GET',
      redirect: 'manual',
      headers: {
        'User-Agent': 'MAGDA-Desktop/1.0 (+local)',
        Accept: 'text/html,application/xhtml+xml,text/plain,application/json,application/xml;q=0.9',
      },
      signal: AbortSignal.timeout(10000),
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) throw new Error('Przekierowanie bez adresu docelowego.');
      currentUrl = new URL(location, check.url.href).href;
      continue;
    }
    return { response, finalUrl: check.url.href };
  }
  throw new Error('Zbyt wiele przekierowań HTTP.');
}

function decodeHtmlEntities(input) {
  return String(input || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function stripTags(html) {
  return decodeHtmlEntities(String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
}

function unwrapDuckDuckGoUrl(rawHref) {
  try {
    const resolved = rawHref.startsWith('//') ? `https:${rawHref}` : rawHref;
    const parsed = new URL(resolved, 'https://duckduckgo.com');
    if (parsed.hostname.includes('duckduckgo.com') && parsed.pathname.startsWith('/l/')) {
      return parsed.searchParams.get('uddg') || '';
    }
    return parsed.href;
  } catch {
    return '';
  }
}

function parseDuckDuckGoHtmlResults(html, limit = 8) {
  const results = [];
  const seen = new Set();
  const anchorRe = /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  const snippetRe = /<a[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>|<div[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;

  const anchors = [];
  for (const m of html.matchAll(anchorRe)) {
    anchors.push({ href: decodeHtmlEntities(m[1]), title: stripTags(m[2]), index: m.index || 0 });
  }
  const snippets = [];
  for (const m of html.matchAll(snippetRe)) {
    snippets.push({ text: stripTags(m[1] || m[2] || ''), index: m.index || 0 });
  }

  for (let i = 0; i < anchors.length && results.length < limit; i += 1) {
    const a = anchors[i];
    const target = unwrapDuckDuckGoUrl(a.href);
    const check = validatePublicWebUrl(target);
    if (!check.valid || !check.url || seen.has(check.url.href)) continue;
    seen.add(check.url.href);
    const nextIdx = anchors[i + 1] ? anchors[i + 1].index : Infinity;
    const snip = snippets.find((s) => s.index > a.index && s.index < nextIdx);
    results.push({
      title: (a.title || check.url.hostname).slice(0, 180),
      url: check.url.href,
      snippet: (snip ? snip.text : '').slice(0, 320),
      domain: check.url.hostname.replace(/^www\./i, ''),
    });
  }
  return results;
}

function stripHtmlToText(html, maxChars = 6000) {
  const titleMatch = String(html || '').match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? stripTags(titleMatch[1]).slice(0, 160) : '';
  const cleaned = String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');
  return {
    title,
    text: stripTags(cleaned).slice(0, maxChars),
  };
}

async function handleWebApiRequest({ req, res, pathname, readJsonBody, sendJson }) {
  if (pathname === '/api/web/status' && req.method === 'GET') {
    sendJson(res, 200, {
      enabled: true,
      provider: 'duckduckgo',
      ssrfProtection: true,
      maxBodyKb: Math.round(MAX_WEB_BODY_BYTES / 1024),
    });
    return true;
  }

  if (pathname === '/api/web/search' && req.method === 'POST') {
    if (isWebRateLimited(Date.now())) {
      sendJson(res, 429, {
        error: 'rate_limited',
        message: 'Przekroczono limit zapytań sieciowych (20/min). Spróbuj za chwilę.',
      });
      return true;
    }

    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      sendJson(res, 400, { error: 'invalid_json', message: 'Nieprawidłowy format żądania JSON.' });
      return true;
    }
    const query = typeof body?.query === 'string' ? body.query.trim().slice(0, 240) : '';
    if (!query) {
      sendJson(res, 400, { error: 'invalid_query', message: 'Wpisz zapytanie do wyszukania.' });
      return true;
    }

    let results = [];
    let providerUsed = 'duckduckgo-html';

    try {
      const ddgHtmlUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}&kl=pl-pl`;
      const ddgResp = await fetch(ddgHtmlUrl, {
        method: 'GET',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: 'text/html',
          'Accept-Language': 'pl-PL,pl;q=0.9,en;q=0.7',
        },
        signal: AbortSignal.timeout(10000),
      });
      if (ddgResp.ok) {
        const { text: html } = await safeReadBodyLimited(ddgResp, MAX_WEB_BODY_BYTES);
        results = parseDuckDuckGoHtmlResults(html, 8);
      }
    } catch {
      // Fallback to Instant Answer JSON below
    }

    if (results.length === 0) {
      try {
        providerUsed = 'duckduckgo-api';
        const iaUrl = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
        const iaResp = await fetch(iaUrl, {
          method: 'GET',
          headers: { 'User-Agent': 'MAGDA-Desktop/1.0', Accept: 'application/json' },
          signal: AbortSignal.timeout(8000),
        });
        if (iaResp.ok) {
          const data = await iaResp.json();
          if (data.AbstractText && data.AbstractURL) {
            const check = validatePublicWebUrl(data.AbstractURL);
            if (check.valid && check.url) {
              results.push({
                title: String(data.Heading || check.url.hostname).slice(0, 180),
                url: check.url.href,
                snippet: String(data.AbstractText).slice(0, 320),
                domain: check.url.hostname.replace(/^www\./i, ''),
              });
            }
          }
          const topics = Array.isArray(data.RelatedTopics)
            ? data.RelatedTopics.flatMap((t) => (Array.isArray(t.Topics) ? t.Topics : [t]))
            : [];
          for (const topic of topics) {
            if (results.length >= 8) break;
            if (!topic || !topic.FirstURL || !topic.Text) continue;
            const check = validatePublicWebUrl(topic.FirstURL);
            if (!check.valid || !check.url) continue;
            results.push({
              title: String(topic.Text).split(' - ')[0].slice(0, 120),
              url: check.url.href,
              snippet: String(topic.Text).slice(0, 300),
              domain: check.url.hostname.replace(/^www\./i, ''),
            });
          }
        }
      } catch {
        sendJson(res, 502, {
          error: 'search_unavailable',
          message: 'Nie udało się połączyć z wyszukiwarką internetową. Sprawdź połączenie z siecią.',
        });
        return true;
      }
    }

    sendJson(res, 200, { query, provider: providerUsed, results });
    return true;
  }

  if (pathname === '/api/web/fetch' && req.method === 'POST') {
    if (isWebRateLimited(Date.now())) {
      sendJson(res, 429, {
        error: 'rate_limited',
        message: 'Przekroczono limit zapytań sieciowych (20/min). Spróbuj za chwilę.',
      });
      return true;
    }

    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      sendJson(res, 400, { error: 'invalid_json', message: 'Nieprawidłowy format żądania JSON.' });
      return true;
    }
    const rawUrl = typeof body?.url === 'string' ? body.url.trim() : '';
    const check = validatePublicWebUrl(rawUrl);
    if (!check.valid || !check.url) {
      sendJson(res, 400, {
        error: 'blocked_url',
        message: check.reason || 'Ten adres URL jest zablokowany przez politykę bezpieczeństwa.',
      });
      return true;
    }

    try {
      const { response, finalUrl } = await safeFetchPublicUrl(check.url.href);
      if (!response.ok) {
        sendJson(res, 502, {
          error: 'upstream_status',
          message: `Strona zwróciła kod HTTP ${response.status}.`,
        });
        return true;
      }
      const contentType = String(response.headers.get('content-type') || '').toLowerCase();
      const readable =
        contentType.startsWith('text/') ||
        contentType.includes('application/json') ||
        contentType.includes('application/xml') ||
        contentType.includes('application/xhtml+xml');
      if (!readable) {
        sendJson(res, 415, {
          error: 'unsupported_content_type',
          message: 'Obsługiwane są wyłącznie strony tekstowe (HTML, TXT, JSON, XML).',
        });
        return true;
      }
      const { text: rawBody, truncated } = await safeReadBodyLimited(response, MAX_WEB_BODY_BYTES);
      const isHtml = contentType.includes('html');
      const extracted = isHtml
        ? stripHtmlToText(rawBody, 6000)
        : { title: extractDomainLabel(finalUrl), text: rawBody.slice(0, 6000) };

      sendJson(res, 200, {
        url: finalUrl,
        domain: extractDomainLabel(finalUrl),
        title: extracted.title || extractDomainLabel(finalUrl),
        contentType: contentType.split(';')[0] || 'text/plain',
        text: extracted.text,
        truncated,
      });
    } catch (err) {
      sendJson(res, 400, {
        error: 'fetch_failed',
        message: err && err.message ? String(err.message).slice(0, 200) : 'Nie udało się pobrać strony.',
      });
    }
    return true;
  }

  return false;
}

module.exports = { handleWebApiRequest };
