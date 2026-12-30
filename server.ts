import 'dotenv/config';
import express from 'express';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  extractDomainLabel,
  isBlockedIpAddress,
  parseDuckDuckGoHtmlResults,
  stripHtmlToText,
  validatePublicWebUrl,
  type WebSearchResult,
} from './src/utils/webSafety';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

const DEFAULT_VOICE_ID = 'XrExE9yKIg1WjnnlVkGX'; // Matilda
const DEFAULT_MODEL_ID = 'eleven_flash_v2_5';
const ALLOWED_MODELS = new Set(['eleven_flash_v2_5', 'eleven_multilingual_v2']);
const VOICE_ID_RE = /^[A-Za-z0-9]{10,40}$/;
const MAX_TTS_CHARS = 1200;

interface CachedVoices {
  fetchedAt: number;
  voices: Array<{
    id: string;
    name: string;
    category: string;
    gender: string;
    accent: string;
    description: string;
  }>;
}

let voicesCache: CachedVoices | null = null;
const VOICES_CACHE_TTL_MS = 5 * 60 * 1000;

// Simple sliding-window limiter to avoid accidental credit drain on free ElevenLabs plans
const requestTimestamps: number[] = [];
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 24;

function isRateLimited(now: number): boolean {
  while (requestTimestamps.length > 0 && now - requestTimestamps[0] > RATE_LIMIT_WINDOW_MS) {
    requestTimestamps.shift();
  }
  if (requestTimestamps.length >= RATE_LIMIT_MAX_REQUESTS) {
    return true;
  }
  requestTimestamps.push(now);
  return false;
}

const webTimestamps: number[] = [];
const WEB_RATE_LIMIT_MAX = 20;
const MAX_WEB_BODY_BYTES = 512 * 1024;
const MAX_WEB_REDIRECTS = 3;

function isWebRateLimited(now: number): boolean {
  while (webTimestamps.length > 0 && now - webTimestamps[0] > RATE_LIMIT_WINDOW_MS) {
    webTimestamps.shift();
  }
  if (webTimestamps.length >= WEB_RATE_LIMIT_MAX) {
    return true;
  }
  webTimestamps.push(now);
  return false;
}

async function assertHostnameIsPublic(hostname: string): Promise<void> {
  const cleanHost = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  let records: Array<{ address: string }>;
  try {
    records = await dns.lookup(cleanHost, { all: true, verbatim: true });
  } catch {
    throw new Error('DNS_ERROR');
  }
  if (records.length === 0) {
    throw new Error('DNS_ERROR');
  }
  for (const rec of records) {
    if (isBlockedIpAddress(rec.address)) {
      throw new Error('BLOCKED_PRIVATE_IP');
    }
  }
}

async function safeReadBodyLimited(response: Response, maxBytes: number): Promise<{ text: string; truncated: boolean }> {
  const reader = response.body?.getReader();
  if (!reader) {
    const raw = await response.text();
    const truncated = raw.length > maxBytes;
    return { text: raw.slice(0, maxBytes), truncated };
  }
  const chunks: Uint8Array[] = [];
  let total = 0;
  let truncated = false;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    if (total + value.byteLength > maxBytes) {
      const remaining = maxBytes - total;
      if (remaining > 0) chunks.push(value.subarray(0, remaining));
      truncated = true;
      await reader.cancel().catch(() => {});
      break;
    }
    chunks.push(value);
    total += value.byteLength;
  }
  const merged = Buffer.concat(chunks.map((c) => Buffer.from(c)));
  return { text: merged.toString('utf8'), truncated };
}

async function safeFetchPublicUrl(rawUrl: string): Promise<{ response: Response; finalUrl: string }> {
  let currentUrl = rawUrl;
  for (let hop = 0; hop <= MAX_WEB_REDIRECTS; hop++) {
    const check = validatePublicWebUrl(currentUrl);
    if (!check.valid || !check.url) {
      throw new Error(check.reason || 'BLOCKED_URL');
    }
    await assertHostnameIsPublic(check.url.hostname);

    const response = await fetch(check.url.href, {
      method: 'GET',
      redirect: 'manual',
      headers: {
        'User-Agent': 'ITACHI-Local-Console/1.0 (+https://localhost)',
        Accept: 'text/html,application/xhtml+xml,text/plain,application/json,application/xml;q=0.9,*/*;q=0.1',
        'Accept-Language': 'pl-PL,pl;q=0.9,en;q=0.7',
      },
      signal: AbortSignal.timeout(10000),
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) {
        throw new Error('INVALID_REDIRECT');
      }
      currentUrl = new URL(location, check.url.href).href;
      continue;
    }

    return { response, finalUrl: check.url.href };
  }
  throw new Error('TOO_MANY_REDIRECTS');
}

function getElevenLabsApiKey(): string {
  return (process.env.ELEVENLABS_API_KEY || '').trim();
}

function clampParam(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function isSafeString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '64kb' }));

app.get('/api/tts/status', (_req, res) => {
  const configured = getElevenLabsApiKey().length > 0;
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    provider: 'elevenlabs',
    configured,
    defaultVoiceId: DEFAULT_VOICE_ID,
    defaultModelId: DEFAULT_MODEL_ID,
    languageCode: 'pl',
  });
});

app.get('/api/tts/voices', async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const apiKey = getElevenLabsApiKey();
  if (!apiKey) {
    res.json({ configured: false, voices: [] });
    return;
  }

  const now = Date.now();
  if (voicesCache && now - voicesCache.fetchedAt < VOICES_CACHE_TTL_MS) {
    res.json({ configured: true, voices: voicesCache.voices });
    return;
  }

  try {
    const upstream = await fetch('https://api.elevenlabs.io/v1/voices', {
      method: 'GET',
      headers: {
        'xi-api-key': apiKey,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(10000),
    });

    if (!upstream.ok) {
      res.status(upstream.status === 401 ? 401 : 502).json({
        configured: true,
        error: upstream.status === 401 ? 'invalid_key' : 'upstream_error',
        message:
          upstream.status === 401
            ? 'Klucz ELEVENLABS_API_KEY został odrzucony przez ElevenLabs.'
            : 'Nie udało się pobrać listy głosów z ElevenLabs.',
        voices: [],
      });
      return;
    }

    const data = (await upstream.json()) as {
      voices?: Array<{
        voice_id?: string;
        name?: string;
        category?: string;
        description?: string;
        labels?: Record<string, string>;
      }>;
    };

    const filtered = (data.voices || [])
      .filter((v) => typeof v.voice_id === 'string' && VOICE_ID_RE.test(v.voice_id))
      .map((v) => {
        const labels = v.labels || {};
        return {
          id: v.voice_id as string,
          name: (v.name || 'Głos ElevenLabs').slice(0, 80),
          category: (v.category || 'premade').slice(0, 40),
          gender: (labels.gender || '').toLowerCase(),
          accent: (labels.accent || '').slice(0, 40),
          description: (v.description || labels.description || '').slice(0, 200),
        };
      })
      .filter((v) => !v.gender || v.gender === 'female')
      .slice(0, 40);

    voicesCache = { fetchedAt: now, voices: filtered };
    res.json({ configured: true, voices: filtered });
  } catch {
    res.status(502).json({
      configured: true,
      error: 'network_error',
      message: 'Przekroczono czas połączenia z ElevenLabs.',
      voices: [],
    });
  }
});

app.post('/api/tts', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const apiKey = getElevenLabsApiKey();
  if (!apiKey) {
    res.status(503).json({
      error: 'unconfigured',
      message: 'Brak klucza ELEVENLABS_API_KEY po stronie serwera. Ustaw go w Settings → Secrets.',
    });
    return;
  }

  if (isRateLimited(Date.now())) {
    res.status(429).json({
      error: 'rate_limited',
      message: 'Przekroczono bezpieczny limit zapytań głosowych (24/min). Spróbuj za chwilę.',
    });
    return;
  }

  const body = (req.body || {}) as Record<string, unknown>;
  if (!isSafeString(body.text)) {
    res.status(400).json({ error: 'invalid_text', message: 'Tekst do przeczytania nie może być pusty.' });
    return;
  }

  const cleanText = body.text.trim().slice(0, MAX_TTS_CHARS);
  const rawVoiceId = typeof body.voiceId === 'string' ? body.voiceId.trim() : DEFAULT_VOICE_ID;
  if (!VOICE_ID_RE.test(rawVoiceId)) {
    res.status(400).json({ error: 'invalid_voice', message: 'Nieprawidłowy identyfikator głosu ElevenLabs.' });
    return;
  }

  const rawModelId = typeof body.modelId === 'string' ? body.modelId.trim() : DEFAULT_MODEL_ID;
  const modelId = ALLOWED_MODELS.has(rawModelId) ? rawModelId : DEFAULT_MODEL_ID;

  const payload: Record<string, unknown> = {
    text: cleanText,
    model_id: modelId,
    voice_settings: {
      stability: clampParam(body.stability, 0, 1, 0.42),
      similarity_boost: clampParam(body.similarityBoost, 0, 1, 0.78),
      style: clampParam(body.style, 0, 1, 0.25),
      use_speaker_boost: true,
      speed: clampParam(body.speed, 0.7, 1.2, 0.98),
    },
  };

  if (modelId === 'eleven_flash_v2_5') {
    payload.language_code = 'pl';
  }

  const endpoint = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(rawVoiceId)}?output_format=mp3_44100_128`;

  try {
    const upstream = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'xi-api-key': apiKey,
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
    });

    if (!upstream.ok) {
      let upstreamDetail = '';
      let upstreamStatus = '';
      try {
        const errJson = (await upstream.json()) as {
          detail?: { status?: unknown; message?: unknown } | string;
          message?: unknown;
        };
        if (errJson?.detail && typeof errJson.detail === 'object') {
          upstreamStatus = typeof errJson.detail.status === 'string' ? errJson.detail.status.trim() : '';
          upstreamDetail = typeof errJson.detail.message === 'string' ? errJson.detail.message.trim() : '';
        } else if (typeof errJson?.detail === 'string') {
          upstreamDetail = errJson.detail.trim();
        } else if (typeof errJson?.message === 'string') {
          upstreamDetail = errJson.message.trim();
        }
      } catch {
        // Ignore non-JSON error body
      }
      if (apiKey && upstreamDetail) {
        upstreamDetail = upstreamDetail.split(apiKey).join('[redacted]');
      }
      upstreamDetail = upstreamDetail.slice(0, 200);

      let errCode = 'upstream_error';
      let msg = `ElevenLabs nie wygenerował audio (kod ${upstream.status}${upstreamDetail ? `: ${upstreamDetail}` : ''}).`;
      if (upstream.status === 401 && upstreamStatus === 'missing_permissions') {
        errCode = 'missing_permissions';
        msg = 'Klucz API ElevenLabs nie ma uprawnienia Text to Speech. Włącz „Text to Speech” w ustawieniach klucza na elevenlabs.io.';
      } else if (upstream.status === 401) {
        errCode = 'invalid_key';
        msg = 'Klucz ELEVENLABS_API_KEY jest nieprawidłowy lub wygasł.';
      } else if (upstream.status === 403) {
        errCode = upstreamStatus === 'missing_permissions' ? 'missing_permissions' : 'forbidden';
        msg =
          upstreamStatus === 'missing_permissions'
            ? 'Klucz API ElevenLabs nie ma uprawnienia Text to Speech. Włącz je na elevenlabs.io.'
            : `ElevenLabs odrzucił dostęp (403${upstreamDetail ? `: ${upstreamDetail}` : ''}). Sprawdź uprawnienia klucza lub limit darmowego planu.`;
      } else if (upstream.status === 402 || upstreamStatus === 'paid_plan_required') {
        errCode = 'payment_required';
        msg = 'Ten głos wymaga płatnego planu API ElevenLabs. Wybierz jeden z głosów dostępnych w darmowym planie (np. Sarah lub Alice).';
      } else if (upstream.status === 404) {
        errCode = 'voice_not_found';
        msg = 'Wybrany głos ElevenLabs nie istnieje na Twoim koncie.';
      } else if (upstream.status === 429) {
        errCode = 'quota_exceeded';
        msg = 'Wyczerpano limit znaków lub zapytań w darmowym planie ElevenLabs.';
      }
      res.status(upstream.status >= 400 && upstream.status < 500 ? upstream.status : 502).json({
        error: errCode,
        message: msg,
      });
      return;
    }

    const audioBuffer = Buffer.from(await upstream.arrayBuffer());
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Content-Length', String(audioBuffer.byteLength));
    res.setHeader('X-TTS-Provider', 'elevenlabs');
    res.send(audioBuffer);
  } catch {
    res.status(502).json({
      error: 'network_error',
      message: 'Nie udało się połączyć z usługą głosową ElevenLabs.',
    });
  }
});

app.post(
  '/api/stt',
  express.raw({ type: ['audio/*', 'application/octet-stream'], limit: '8mb' }),
  async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const apiKey = getElevenLabsApiKey();
    if (!apiKey) {
      res.status(503).json({
        error: 'unconfigured',
        message: 'Brak klucza ELEVENLABS_API_KEY po stronie serwera. Ustaw go w Settings → Secrets.',
      });
      return;
    }

    if (isRateLimited(Date.now())) {
      res.status(429).json({
        error: 'rate_limited',
        message: 'Przekroczono bezpieczny limit zapytań głosowych (24/min). Spróbuj za chwilę.',
      });
      return;
    }

    const audioBuffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (audioBuffer.byteLength < 256) {
      res.status(400).json({ error: 'empty_audio', message: 'Nagranie jest puste. Mów nieco dłużej.' });
      return;
    }

    const rawMime = String(req.headers['content-type'] || 'audio/webm').split(';')[0].trim().toLowerCase();
    const extMap: Record<string, string> = {
      'audio/webm': 'webm',
      'audio/ogg': 'ogg',
      'audio/mp4': 'm4a',
      'audio/mpeg': 'mp3',
      'audio/wav': 'wav',
      'audio/x-wav': 'wav',
    };
    const ext = extMap[rawMime] || 'webm';
    const mimeType = extMap[rawMime] ? rawMime : 'audio/webm';

    const sendToElevenStt = async (modelId: string) => {
      const form = new FormData();
      form.append('file', new Blob([new Uint8Array(audioBuffer)], { type: mimeType }), `nagranie.${ext}`);
      form.append('model_id', modelId);
      form.append('language_code', 'pl');
      form.append('timestamps_granularity', 'none');
      return fetch('https://api.elevenlabs.io/v1/speech-to-text', {
        method: 'POST',
        headers: { 'xi-api-key': apiKey },
        body: form,
        signal: AbortSignal.timeout(20000),
      });
    };

    try {
      let upstream = await sendToElevenStt('scribe_v2');
      if (!upstream.ok && (upstream.status === 400 || upstream.status === 404)) {
        upstream = await sendToElevenStt('scribe_v1');
      }

      if (!upstream.ok) {
        let detailText = '';
        let detailStatus = '';
        try {
          const errJson = (await upstream.json()) as {
            detail?: { status?: unknown; message?: unknown } | string;
          };
          if (errJson?.detail && typeof errJson.detail === 'object') {
            detailStatus = typeof errJson.detail.status === 'string' ? errJson.detail.status.trim() : '';
            detailText = typeof errJson.detail.message === 'string' ? errJson.detail.message.trim() : '';
          } else if (typeof errJson?.detail === 'string') {
            detailText = errJson.detail.trim();
          }
        } catch {
          // Ignore non-JSON error
        }
        if (apiKey && detailText) {
          detailText = detailText.split(apiKey).join('[redacted]');
        }
        detailText = detailText.slice(0, 200);

        let msg = `ElevenLabs nie rozpoznał mowy (kod ${upstream.status}${detailText ? `: ${detailText}` : ''}).`;
        if (detailStatus === 'missing_permissions') {
          msg = 'Klucz API ElevenLabs nie ma uprawnienia Speech to Text. Włącz je w ustawieniach klucza na elevenlabs.io.';
        } else if (upstream.status === 401) {
          msg = 'Klucz ELEVENLABS_API_KEY jest nieprawidłowy lub wygasł.';
        } else if (upstream.status === 429) {
          msg = 'Wyczerpano limit rozpoznań mowy w planie ElevenLabs.';
        }
        res.status(upstream.status >= 400 && upstream.status < 500 ? upstream.status : 502).json({
          error: detailStatus || 'stt_error',
          message: msg,
        });
        return;
      }

      const data = (await upstream.json()) as { text?: unknown };
      const text = typeof data?.text === 'string' ? data.text.trim() : '';
      res.json({ text, provider: 'elevenlabs' });
    } catch {
      res.status(502).json({
        error: 'network_error',
        message: 'Nie udało się połączyć z usługą rozpoznawania mowy ElevenLabs.',
      });
    }
  }
);

app.get('/api/update/status', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    supported: false,
    repo: '',
    shellVersion: '1.0.0',
    currentVersion: '1.0.0',
    currentCommit: null,
    source: 'preview',
    installedAt: null,
    previousVersion: null,
    canRollback: false,
    canRestoreBuiltin: false,
    lastCheckedAt: null,
  });
});

app.get('/api/web/status', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    enabled: true,
    provider: 'duckduckgo',
    ssrfProtection: true,
    maxBodyKb: Math.round(MAX_WEB_BODY_BYTES / 1024),
  });
});

app.post('/api/web/search', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (isWebRateLimited(Date.now())) {
    res.status(429).json({
      error: 'rate_limited',
      message: 'Przekroczono limit zapytań sieciowych (20/min). Spróbuj za chwilę.',
    });
    return;
  }

  const body = (req.body || {}) as Record<string, unknown>;
  if (!isSafeString(body.query)) {
    res.status(400).json({ error: 'invalid_query', message: 'Wpisz zapytanie do wyszukania.' });
    return;
  }

  const query = body.query.trim().slice(0, 240);
  let results: WebSearchResult[] = [];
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
    // Fall back to DuckDuckGo Instant Answer JSON below
  }

  if (results.length === 0) {
    try {
      providerUsed = 'duckduckgo-api';
      const iaUrl = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
      const iaResp = await fetch(iaUrl, {
        method: 'GET',
        headers: {
          'User-Agent': 'ITACHI-Local-Console/1.0',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(8000),
      });
      if (iaResp.ok) {
        const data = (await iaResp.json()) as {
          Heading?: string;
          AbstractText?: string;
          AbstractURL?: string;
          RelatedTopics?: Array<{
            Text?: string;
            FirstURL?: string;
            Topics?: Array<{ Text?: string; FirstURL?: string }>;
          }>;
        };

        if (data.AbstractText && data.AbstractURL) {
          const check = validatePublicWebUrl(data.AbstractURL);
          if (check.valid && check.url) {
            results.push({
              title: (data.Heading || check.url.hostname).slice(0, 180),
              url: check.url.href,
              snippet: data.AbstractText.slice(0, 320),
              domain: check.url.hostname.replace(/^www\./, ''),
            });
          }
        }

        const flatTopics = (data.RelatedTopics || []).flatMap((t) => (t.Topics ? t.Topics : [t]));
        for (const topic of flatTopics) {
          if (results.length >= 8) break;
          if (!topic.FirstURL || !topic.Text) continue;
          const check = validatePublicWebUrl(topic.FirstURL);
          if (!check.valid || !check.url) continue;
          results.push({
            title: topic.Text.split(' - ')[0].slice(0, 120),
            url: check.url.href,
            snippet: topic.Text.slice(0, 300),
            domain: check.url.hostname.replace(/^www\./, ''),
          });
        }
      }
    } catch {
      res.status(502).json({
        error: 'search_unavailable',
        message: 'Nie udało się połączyć z wyszukiwarką internetową. Sprawdź dostęp do sieci lub spróbuj ponownie.',
      });
      return;
    }
  }

  res.json({ query, provider: providerUsed, results });
});

app.post('/api/web/fetch', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (isWebRateLimited(Date.now())) {
    res.status(429).json({
      error: 'rate_limited',
      message: 'Przekroczono limit zapytań sieciowych (20/min). Spróbuj za chwilę.',
    });
    return;
  }

  const body = (req.body || {}) as Record<string, unknown>;
  if (!isSafeString(body.url)) {
    res.status(400).json({ error: 'invalid_url', message: 'Podaj poprawny adres URL (https://...).' });
    return;
  }

  const initialCheck = validatePublicWebUrl(body.url);
  if (!initialCheck.valid || !initialCheck.url) {
    res.status(400).json({
      error: 'blocked_url',
      message: initialCheck.reason || 'Ten adres URL jest zablokowany przez politykę bezpieczeństwa.',
    });
    return;
  }

  try {
    const { response, finalUrl } = await safeFetchPublicUrl(initialCheck.url.href);
    if (!response.ok) {
      res.status(502).json({
        error: 'upstream_status',
        message: `Strona zwróciła kod HTTP ${response.status}.`,
      });
      return;
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    const isReadable =
      contentType.startsWith('text/') ||
      contentType.includes('application/json') ||
      contentType.includes('application/xml') ||
      contentType.includes('application/xhtml+xml');

    if (!isReadable) {
      res.status(415).json({
        error: 'unsupported_content_type',
        message: 'Obsługiwane są wyłącznie strony tekstowe (HTML, TXT, JSON, XML).',
      });
      return;
    }

    const { text: rawBody, truncated } = await safeReadBodyLimited(response, MAX_WEB_BODY_BYTES);
    const isHtml = contentType.includes('html');
    const extracted = isHtml
      ? stripHtmlToText(rawBody, 6000)
      : { title: extractDomainLabel(finalUrl), text: rawBody.slice(0, 6000) };

    res.json({
      url: finalUrl,
      domain: extractDomainLabel(finalUrl),
      title: extracted.title || extractDomainLabel(finalUrl),
      contentType: contentType.split(';')[0] || 'text/plain',
      text: extracted.text,
      truncated: truncated || rawBody.length > 6000,
    });
  } catch (err) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'BLOCKED_PRIVATE_IP' || code.includes('zablokowany')) {
      res.status(403).json({
        error: 'blocked_private_ip',
        message: 'Dostęp do adresów lokalnych, wewnętrznych lub prywatnych IP jest zablokowany.',
      });
      return;
    }
    if (code === 'TOO_MANY_REDIRECTS') {
      res.status(502).json({
        error: 'too_many_redirects',
        message: 'Strona wykonała zbyt wiele przekierowań.',
      });
      return;
    }
    if (code === 'DNS_ERROR') {
      res.status(502).json({
        error: 'dns_error',
        message: 'Nie udało się rozpoznać nazwy domeny (DNS).',
      });
      return;
    }
    res.status(502).json({
      error: 'fetch_failed',
      message: 'Nie udało się pobrać strony (timeout lub błąd połączenia).',
    });
  }
});

app.post('/api/plugins/fetch', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (isWebRateLimited(Date.now())) {
    res.status(429).json({
      error: 'rate_limited',
      message: 'Przekroczono limit zapytań sieciowych wtyczek (20/min). Spróbuj za chwilę.',
    });
    return;
  }

  const body = (req.body || {}) as Record<string, unknown>;
  if (!isSafeString(body.url)) {
    res.status(400).json({ error: 'invalid_url', message: 'Podaj poprawny publiczny adres URL (https://...).' });
    return;
  }

  const method = body.method === 'POST' ? 'POST' : 'GET';
  const requestBody = typeof body.body === 'string' ? body.body.slice(0, 16000) : '';
  const bearerToken =
    typeof body.bearerToken === 'string'
      ? body.bearerToken.replace(/[\r\n]/g, '').trim().slice(0, 1024)
      : '';

  const initialCheck = validatePublicWebUrl(body.url);
  if (!initialCheck.valid || !initialCheck.url) {
    res.status(400).json({
      error: 'blocked_url',
      message: initialCheck.reason || 'Ten adres URL jest zablokowany przez politykę bezpieczeństwa.',
    });
    return;
  }

  const startedAt = Date.now();
  try {
    let response: Response;
    let finalUrl = initialCheck.url.href;

    if (method === 'GET' && !bearerToken) {
      const fetched = await safeFetchPublicUrl(initialCheck.url.href);
      response = fetched.response;
      finalUrl = fetched.finalUrl;
    } else {
      await assertHostnameIsPublic(initialCheck.url.hostname);
      const headers: Record<string, string> = {
        'User-Agent': 'MAGDA-Plugin-Proxy/1.0 (+https://localhost)',
        Accept: 'application/json,text/plain,application/xml,text/html;q=0.8,*/*;q=0.2',
        'Accept-Language': 'pl-PL,pl;q=0.9,en;q=0.7',
      };
      if (bearerToken) {
        headers.Authorization = bearerToken.toLowerCase().startsWith('bearer ')
          ? bearerToken
          : `Bearer ${bearerToken}`;
      }
      if (method === 'POST') {
        headers['Content-Type'] = 'application/json';
      }

      response = await fetch(initialCheck.url.href, {
        method,
        redirect: 'manual',
        headers,
        body: method === 'POST' ? requestBody || '{}' : undefined,
        signal: AbortSignal.timeout(10000),
      });

      if (response.status >= 300 && response.status < 400) {
        res.status(400).json({
          error: 'redirect_blocked',
          message: 'Przekierowanie HTTP zostało zablokowane dla zapytań uwierzytelnionych lub POST.',
        });
        return;
      }
    }

    const latencyMs = Date.now() - startedAt;
    if (!response.ok) {
      res.status(502).json({
        error: 'upstream_status',
        statusCode: response.status,
        message: `Zewnętrzna wtyczka zwróciła kod HTTP ${response.status}.`,
      });
      return;
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    const { text: rawBody, truncated } = await safeReadBodyLimited(response, MAX_WEB_BODY_BYTES);

    let formattedText = rawBody;
    if (contentType.includes('application/json') || rawBody.trim().startsWith('{') || rawBody.trim().startsWith('[')) {
      try {
        const parsed = JSON.parse(rawBody);
        formattedText = JSON.stringify(parsed, null, 2);
      } catch {
        formattedText = rawBody;
      }
    } else if (contentType.includes('html')) {
      formattedText = stripHtmlToText(rawBody, 4000).text;
    }

    const maxPreview = 4000;
    const clipped = formattedText.slice(0, maxPreview);

    res.json({
      url: finalUrl,
      domain: extractDomainLabel(finalUrl),
      statusCode: response.status,
      contentType: contentType.split(';')[0] || 'application/json',
      text: clipped,
      truncated: truncated || formattedText.length > maxPreview,
      latencyMs,
    });
  } catch (err) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'BLOCKED_PRIVATE_IP' || code.includes('zablokowany')) {
      res.status(403).json({
        error: 'blocked_private_ip',
        message: 'Dostęp do adresów lokalnych, wewnętrznych lub prywatnych IP jest zablokowany.',
      });
      return;
    }
    if (code === 'TOO_MANY_REDIRECTS') {
      res.status(502).json({
        error: 'too_many_redirects',
        message: 'Zewnętrzny endpoint wykonał zbyt wiele przekierowań.',
      });
      return;
    }
    if (code === 'DNS_ERROR') {
      res.status(502).json({
        error: 'dns_error',
        message: 'Nie udało się rozpoznać nazwy domeny (DNS) dla tej wtyczki.',
      });
      return;
    }
    res.status(502).json({
      error: 'plugin_fetch_failed',
      message: 'Nie udało się połączyć z zewnętrzną wtyczką (timeout lub błąd sieci).',
    });
  }
});

const ALLOWED_MCP_RPC_METHODS = new Set([
  'initialize',
  'notifications/initialized',
  'tools/list',
  'tools/call',
  'resources/list',
  'resources/read',
  'prompts/list',
  'ping',
]);

app.post('/api/mcp/rpc', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (isWebRateLimited(Date.now())) {
    res.status(429).json({
      error: 'rate_limited',
      message: 'Przekroczono limit zapytań sieciowych MCP (20/min). Spróbuj za chwilę.',
    });
    return;
  }

  const body = (req.body || {}) as Record<string, unknown>;
  if (!isSafeString(body.url)) {
    res.status(400).json({ error: 'invalid_url', message: 'Podaj poprawny publiczny adres HTTPS serwera MCP.' });
    return;
  }

  const initialCheck = validatePublicWebUrl(body.url);
  if (!initialCheck.valid || !initialCheck.url) {
    res.status(400).json({
      error: 'blocked_url',
      message: initialCheck.reason || 'Ten adres MCP jest zablokowany przez politykę bezpieczeństwa.',
    });
    return;
  }

  const payload = body.payload;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    res.status(400).json({ error: 'invalid_rpc_payload', message: 'Nieprawidłowy ładunek JSON-RPC.' });
    return;
  }
  const rpcMethod = (payload as { method?: unknown }).method;
  if (typeof rpcMethod !== 'string' || !ALLOWED_MCP_RPC_METHODS.has(rpcMethod)) {
    res.status(400).json({
      error: 'disallowed_mcp_method',
      message: 'Niedozwolona metoda protokołu MCP.',
    });
    return;
  }

  const bearerToken =
    typeof body.bearerToken === 'string'
      ? body.bearerToken.replace(/[\r\n]/g, '').trim().slice(0, 1024)
      : '';
  const sessionId =
    typeof body.sessionId === 'string'
      ? body.sessionId.replace(/[\r\n]/g, '').trim().slice(0, 256)
      : '';

  const startedAt = Date.now();
  try {
    await assertHostnameIsPublic(initialCheck.url.hostname);

    const headers: Record<string, string> = {
      'User-Agent': 'MAGDA-MCP-Proxy/1.0 (+https://localhost)',
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    };
    if (sessionId) {
      headers['Mcp-Session-Id'] = sessionId;
    }
    if (bearerToken) {
      headers.Authorization = bearerToken.toLowerCase().startsWith('bearer ')
        ? bearerToken
        : `Bearer ${bearerToken}`;
    }

    const upstream = await fetch(initialCheck.url.href, {
      method: 'POST',
      redirect: 'manual',
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(12000),
    });

    if (upstream.status >= 300 && upstream.status < 400) {
      res.status(400).json({
        error: 'redirect_blocked',
        message: 'Przekierowania HTTP dla zdalnych serwerów MCP są zablokowane.',
      });
      return;
    }

    const latencyMs = Date.now() - startedAt;
    if (!upstream.ok) {
      res.status(502).json({
        error: 'upstream_status',
        statusCode: upstream.status,
        message: `Zdalny serwer MCP zwrócił kod HTTP ${upstream.status}.`,
      });
      return;
    }

    const nextSessionId = upstream.headers.get('mcp-session-id') || sessionId || undefined;
    const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
    const { text: rawBody } = await safeReadBodyLimited(upstream, MAX_WEB_BODY_BYTES);

    let parsedRpc: unknown = null;
    const trimmed = rawBody.trim();
    if (trimmed) {
      if (contentType.includes('text/event-stream') || trimmed.startsWith('event:') || trimmed.startsWith('data:')) {
        const dataLines = trimmed
          .split(/\r?\n/)
          .filter((l) => l.startsWith('data:'))
          .map((l) => l.slice(5).trim())
          .filter((l) => l && l !== '[DONE]');
        for (let i = dataLines.length - 1; i >= 0; i--) {
          try {
            const candidate = JSON.parse(dataLines[i]) as Record<string, unknown>;
            if (candidate && (candidate.result !== undefined || candidate.error !== undefined)) {
              parsedRpc = candidate;
              break;
            }
          } catch {
            // ignore non-JSON SSE chunks
          }
        }
      } else {
        try {
          parsedRpc = JSON.parse(trimmed);
        } catch {
          parsedRpc = null;
        }
      }
    }

    res.json({
      ok: true,
      statusCode: upstream.status,
      sessionId: nextSessionId,
      rpc: parsedRpc,
      latencyMs,
    });
  } catch (err) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'BLOCKED_PRIVATE_IP' || code.includes('zablokowany')) {
      res.status(403).json({
        error: 'blocked_private_ip',
        message: 'Dostęp proxy do adresów lokalnych, wewnętrznych lub prywatnych IP jest zablokowany.',
      });
      return;
    }
    if (code === 'DNS_ERROR') {
      res.status(502).json({
        error: 'dns_error',
        message: 'Nie udało się rozpoznać nazwy domeny (DNS) dla serwera MCP.',
      });
      return;
    }
    res.status(502).json({
      error: 'mcp_rpc_failed',
      message: 'Nie udało się połączyć ze zdalnym serwerem MCP (timeout lub błąd sieci).',
    });
  }
});

async function startServer() {
  if (!IS_PROD) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ITACHI server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
