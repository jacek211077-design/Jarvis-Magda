const { app, BrowserWindow, session, shell } = require('electron');
const http = require('http');
const path = require('path');
const fs = require('fs');
const { createMagdaUpdater } = require('./electron-updater.cjs');
const { handleWebApiRequest } = require('./electron-web.cjs');

let magdaUpdater = null;
const SHELL_VERSION = (() => {
  try {
    return String(require('./package.json').version || '1.0.0');
  } catch {
    return '1.0.0';
  }
})();

const PREFERRED_PORT = 47890;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.cjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.wasm': 'application/wasm',
  '.map': 'application/json; charset=utf-8',
};

let staticServer = null;

// --- ElevenLabs TTS configuration (stays strictly in the Electron main process) ---
const DEFAULT_VOICE_ID = 'XrExE9yKIg1WjnnlVkGX'; // Matilda
const DEFAULT_MODEL_ID = 'eleven_flash_v2_5';
const ALLOWED_MODELS = new Set(['eleven_flash_v2_5', 'eleven_multilingual_v2']);
const VOICE_ID_RE = /^[A-Za-z0-9]{10,40}$/;
const MAX_TTS_CHARS = 1200;
const MAX_BODY_BYTES = 64 * 1024;
const TTS_RATE_LIMIT_MAX = 24;
const TTS_RATE_LIMIT_WINDOW_MS = 60 * 1000;
const VOICES_CACHE_TTL_MS = 5 * 60 * 1000;

let ttsRequestTimestamps = [];
let voicesCache = null;

function parseEnvValue(filePath, targetKey) {
  try {
    if (!fs.existsSync(filePath)) return '';
    const raw = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
    const lines = raw.split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx <= 0) continue;
      let key = trimmed.slice(0, eqIdx).trim();
      if (key.startsWith('export ')) key = key.slice(7).trim();
      if (key !== targetKey) continue;
      let value = trimmed.slice(eqIdx + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
        (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
      ) {
        value = value.slice(1, -1).trim();
      }
      return value;
    }
  } catch {
    // Ignore unreadable config file; treat key as unset
  }
  return '';
}

function getElevenLabsApiKey() {
  const fromEnv = (process.env.ELEVENLABS_API_KEY || '').trim();
  if (fromEnv) return fromEnv;

  // Read private per-user config outside the project and installer bundle
  const candidates = [];
  try {
    candidates.push(path.join(app.getPath('userData'), '.env'));
  } catch {
    // app.getPath may be unavailable before ready
  }
  if (app.isPackaged) {
    candidates.push(path.join(path.dirname(process.execPath), '.env'));
  }
  candidates.push(path.join(process.cwd(), '.env'));

  for (const filePath of candidates) {
    // Never read anything inside an app.asar archive
    if (filePath.includes('.asar')) continue;
    const found = parseEnvValue(filePath, 'ELEVENLABS_API_KEY');
    if (found) return found;
  }
  return '';
}

function clampParam(value, min, max, fallback) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function isRateLimited(now) {
  ttsRequestTimestamps = ttsRequestTimestamps.filter((ts) => now - ts < TTS_RATE_LIMIT_WINDOW_MS);
  if (ttsRequestTimestamps.length >= TTS_RATE_LIMIT_MAX) return true;
  ttsRequestTimestamps.push(now);
  return false;
}

function sendJson(res, statusCode, data) {
  const payload = Buffer.from(JSON.stringify(data), 'utf8');
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': String(payload.byteLength),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(payload);
}

function isAllowedLoopbackRequest(req, serverPort) {
  const expectedHosts = new Set([`127.0.0.1:${serverPort}`, `localhost:${serverPort}`]);
  const host = String(req.headers.host || '').toLowerCase();
  if (!expectedHosts.has(host)) return false;

  const secFetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    return false;
  }

  const origin = req.headers.origin;
  if (origin) {
    try {
      const parsed = new URL(String(origin));
      if (parsed.protocol !== 'http:' || !expectedHosts.has(parsed.host.toLowerCase())) {
        return false;
      }
    } catch {
      return false;
    }
  }
  return true;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let totalBytes = 0;
    let settled = false;
    const chunks = [];
    req.on('data', (chunk) => {
      if (settled) return;
      totalBytes += chunk.byteLength;
      if (totalBytes > MAX_BODY_BYTES) {
        settled = true;
        reject(new Error('BODY_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', () => {
      if (settled) return;
      settled = true;
      reject(new Error('READ_ERROR'));
    });
  });
}

async function handleApiRequest(req, res, pathname, serverPort) {
  if (!isAllowedLoopbackRequest(req, serverPort)) {
    sendJson(res, 403, { error: 'forbidden_origin', message: 'Niedozwolone źródło żądania lokalnego.' });
    return;
  }

  if (pathname === '/api/tts/status' && req.method === 'GET') {
    const configured = getElevenLabsApiKey().length > 0;
    sendJson(res, 200, {
      provider: 'elevenlabs',
      configured,
      defaultVoiceId: DEFAULT_VOICE_ID,
      defaultModelId: DEFAULT_MODEL_ID,
      languageCode: 'pl',
    });
    return;
  }

  if (pathname === '/api/tts/voices' && req.method === 'GET') {
    const apiKey = getElevenLabsApiKey();
    if (!apiKey) {
      sendJson(res, 200, { configured: false, voices: [] });
      return;
    }

    const now = Date.now();
    if (voicesCache && now - voicesCache.fetchedAt < VOICES_CACHE_TTL_MS) {
      sendJson(res, 200, { configured: true, voices: voicesCache.voices });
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
        sendJson(res, upstream.status === 401 ? 401 : 502, {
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

      const data = await upstream.json();
      const filtered = (Array.isArray(data && data.voices) ? data.voices : [])
        .filter((v) => v && typeof v.voice_id === 'string' && VOICE_ID_RE.test(v.voice_id))
        .map((v) => {
          const labels = v.labels && typeof v.labels === 'object' ? v.labels : {};
          return {
            id: v.voice_id,
            name: String(v.name || 'Głos ElevenLabs').slice(0, 80),
            category: String(v.category || 'premade').slice(0, 40),
            gender: String(labels.gender || '').toLowerCase(),
            accent: String(labels.accent || '').slice(0, 40),
            description: String(v.description || labels.description || '').slice(0, 200),
          };
        })
        .filter((v) => !v.gender || v.gender === 'female')
        .slice(0, 40);

      voicesCache = { fetchedAt: now, voices: filtered };
      sendJson(res, 200, { configured: true, voices: filtered });
    } catch {
      sendJson(res, 502, {
        configured: true,
        error: 'network_error',
        message: 'Przekroczono czas połączenia z ElevenLabs.',
        voices: [],
      });
    }
    return;
  }

  if (pathname === '/api/tts' && req.method === 'POST') {
    const apiKey = getElevenLabsApiKey();
    if (!apiKey) {
      sendJson(res, 503, {
        error: 'unconfigured',
        message: 'Brak klucza ELEVENLABS_API_KEY. Zapisz go w zmiennej systemowej Windows lub w %APPDATA%\\MAGDA\\.env.',
      });
      return;
    }

    if (isRateLimited(Date.now())) {
      sendJson(res, 429, {
        error: 'rate_limited',
        message: 'Przekroczono bezpieczny limit zapytań głosowych (24/min). Spróbuj za chwilę.',
      });
      return;
    }

    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      if (err && err.message === 'BODY_TOO_LARGE') {
        sendJson(res, 413, { error: 'payload_too_large', message: 'Treść żądania jest zbyt duża.' });
      } else {
        sendJson(res, 400, { error: 'invalid_json', message: 'Nieprawidłowy format żądania JSON.' });
      }
      return;
    }

    if (!body || typeof body.text !== 'string' || body.text.trim().length === 0) {
      sendJson(res, 400, { error: 'invalid_text', message: 'Tekst do przeczytania nie może być pusty.' });
      return;
    }

    const cleanText = body.text.trim().slice(0, MAX_TTS_CHARS);
    const rawVoiceId = typeof body.voiceId === 'string' ? body.voiceId.trim() : DEFAULT_VOICE_ID;
    if (!VOICE_ID_RE.test(rawVoiceId)) {
      sendJson(res, 400, { error: 'invalid_voice', message: 'Nieprawidłowy identyfikator głosu ElevenLabs.' });
      return;
    }

    const rawModelId = typeof body.modelId === 'string' ? body.modelId.trim() : DEFAULT_MODEL_ID;
    const modelId = ALLOWED_MODELS.has(rawModelId) ? rawModelId : DEFAULT_MODEL_ID;

    const payload = {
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
          const errJson = await upstream.json();
          const detail = errJson && typeof errJson.detail === 'object' ? errJson.detail : null;
          if (detail) {
            upstreamStatus = typeof detail.status === 'string' ? detail.status.trim() : '';
            upstreamDetail = typeof detail.message === 'string' ? detail.message.trim() : '';
          } else if (errJson && typeof errJson.detail === 'string') {
            upstreamDetail = errJson.detail.trim();
          } else if (errJson && typeof errJson.message === 'string') {
            upstreamDetail = errJson.message.trim();
          }
        } catch {
          // Ignore non-JSON error body
        }
        // Scrub API key defensively and clamp message length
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
        sendJson(res, upstream.status >= 400 && upstream.status < 500 ? upstream.status : 502, {
          error: errCode,
          message: msg,
        });
        return;
      }

      const audioBuffer = Buffer.from(await upstream.arrayBuffer());
      res.writeHead(200, {
        'Content-Type': 'audio/mpeg',
        'Content-Length': String(audioBuffer.byteLength),
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'X-TTS-Provider': 'elevenlabs',
      });
      res.end(audioBuffer);
    } catch {
      sendJson(res, 502, {
        error: 'network_error',
        message: 'Nie udało się połączyć z usługą głosową ElevenLabs.',
      });
    }
    return;
  }

  if (pathname === '/api/stt' && req.method === 'POST') {
    const apiKey = getElevenLabsApiKey();
    if (!apiKey) {
      sendJson(res, 503, {
        error: 'unconfigured',
        message: 'Brak klucza ELEVENLABS_API_KEY. Zapisz go w zmiennej systemowej Windows lub w %APPDATA%\\MAGDA\\.env.',
      });
      return;
    }

    if (isRateLimited(Date.now())) {
      sendJson(res, 429, {
        error: 'rate_limited',
        message: 'Przekroczono bezpieczny limit zapytań głosowych (24/min). Spróbuj za chwilę.',
      });
      return;
    }

    const rawMime = String(req.headers['content-type'] || 'audio/webm').split(';')[0].trim().toLowerCase();
    const ALLOWED_AUDIO_MIMES = new Map([
      ['audio/webm', 'webm'],
      ['audio/ogg', 'ogg'],
      ['audio/mp4', 'm4a'],
      ['audio/mpeg', 'mp3'],
      ['audio/wav', 'wav'],
      ['audio/x-wav', 'wav'],
    ]);
    const ext = ALLOWED_AUDIO_MIMES.get(rawMime) || 'webm';
    const mimeType = ALLOWED_AUDIO_MIMES.has(rawMime) ? rawMime : 'audio/webm';

    const audioBuffer = await new Promise((resolve, reject) => {
      const MAX_AUDIO_BYTES = 8 * 1024 * 1024;
      let total = 0;
      let settled = false;
      const chunks = [];
      req.on('data', (chunk) => {
        if (settled) return;
        total += chunk.byteLength;
        if (total > MAX_AUDIO_BYTES) {
          settled = true;
          reject(new Error('AUDIO_TOO_LARGE'));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => {
        if (settled) return;
        settled = true;
        resolve(Buffer.concat(chunks));
      });
      req.on('error', () => {
        if (settled) return;
        settled = true;
        reject(new Error('READ_ERROR'));
      });
    }).catch((err) => {
      if (err && err.message === 'AUDIO_TOO_LARGE') {
        sendJson(res, 413, { error: 'payload_too_large', message: 'Nagranie jest zbyt długie (maks. 8 MB).' });
      } else {
        sendJson(res, 400, { error: 'read_error', message: 'Nie udało się odczytać nagrania audio.' });
      }
      return null;
    });

    if (!audioBuffer) return;
    if (audioBuffer.byteLength < 256) {
      sendJson(res, 400, { error: 'empty_audio', message: 'Nagranie jest puste. Przytrzymaj lub mów nieco dłużej.' });
      return;
    }

    const sendToElevenStt = async (modelId) => {
      const form = new FormData();
      form.append('file', new Blob([audioBuffer], { type: mimeType }), `nagranie.${ext}`);
      form.append('model_id', modelId);
      form.append('language_code', 'pl');
      form.append('timestamps_granularity', 'none');
      return fetch('https://api.elevenlabs.io/v1/speech-to-text', {
        method: 'POST',
        headers: {
          'xi-api-key': apiKey,
        },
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
          const errJson = await upstream.json();
          const detail = errJson && typeof errJson.detail === 'object' ? errJson.detail : null;
          if (detail) {
            detailStatus = typeof detail.status === 'string' ? detail.status.trim() : '';
            detailText = typeof detail.message === 'string' ? detail.message.trim() : '';
          } else if (errJson && typeof errJson.detail === 'string') {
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
        sendJson(res, upstream.status >= 400 && upstream.status < 500 ? upstream.status : 502, {
          error: detailStatus || 'stt_error',
          message: msg,
        });
        return;
      }

      const data = await upstream.json();
      const text = typeof data?.text === 'string' ? data.text.trim() : '';
      sendJson(res, 200, { text, provider: 'elevenlabs' });
    } catch {
      sendJson(res, 502, {
        error: 'network_error',
        message: 'Nie udało się połączyć z usługą rozpoznawania mowy ElevenLabs.',
      });
    }
    return;
  }

  if (pathname.startsWith('/api/update/')) {
    if (!magdaUpdater) {
      sendJson(res, 503, { error: 'updater_unavailable', message: 'Aktualizator nie jest jeszcze gotowy.' });
      return;
    }

    try {
      if (pathname === '/api/update/status' && req.method === 'GET') {
        sendJson(res, 200, magdaUpdater.getStatus());
        return;
      }
      if (pathname === '/api/update/config' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const saved = magdaUpdater.setConfig(body && body.repo);
        sendJson(res, 200, { ...saved, status: magdaUpdater.getStatus() });
        return;
      }
      if (pathname === '/api/update/check' && req.method === 'POST') {
        const result = await magdaUpdater.checkForUpdates();
        sendJson(res, 200, result);
        return;
      }
      if (pathname === '/api/update/apply' && req.method === 'POST') {
        const result = await magdaUpdater.applyLatestUpdate();
        sendJson(res, 200, result);
        return;
      }
      if (pathname === '/api/update/rollback' && req.method === 'POST') {
        const result = magdaUpdater.rollbackUpdate();
        sendJson(res, 200, result);
        return;
      }
      if (pathname === '/api/update/restore-builtin' && req.method === 'POST') {
        const result = magdaUpdater.restoreBuiltin();
        sendJson(res, 200, result);
        return;
      }
    } catch (err) {
      sendJson(res, 400, {
        error: 'update_error',
        message: err && err.message ? String(err.message).slice(0, 240) : 'Błąd aktualizacji.',
      });
      return;
    }
  }

  if (pathname.startsWith('/api/web/')) {
    const handled = await handleWebApiRequest({ req, res, pathname, readJsonBody, sendJson });
    if (handled) return;
  }

  sendJson(res, 404, { error: 'not_found', message: 'Nie znaleziono endpointu API.' });
}

function findDistDir() {
  const candidates = [
    path.join(__dirname, 'dist'),
    path.join(app.getAppPath(), 'dist'),
    path.join(process.cwd(), 'dist'),
  ];
  return candidates.find((dir) => fs.existsSync(path.join(dir, 'index.html'))) || null;
}

function renderDiagnosticHtml(title, detail, command) {
  const safeTitle = String(title).replace(/[<>]/g, '');
  const safeDetail = String(detail).replace(/[<>]/g, '');
  const safeCommand = command ? String(command).replace(/[<>]/g, '') : '';
  return (
    'data:text/html;charset=utf-8,' +
    encodeURIComponent(`<!DOCTYPE html>
<html lang="pl">
<head>
<meta charset="utf-8" />
<title>MAGDA — Diagnostyka</title>
<style>
  body { background: #0b0f14; color: #f1f5f9; font-family: system-ui, -apple-system, sans-serif; padding: 40px; margin: 0; }
  .box { max-width: 640px; margin: 60px auto; border: 1px solid #212b38; padding: 28px; border-radius: 12px; background: #111720; }
  h1 { font-size: 20px; color: #38bdf8; margin: 0 0 12px; }
  p { color: #cbd5e1; font-size: 14px; line-height: 1.6; margin: 8px 0; }
  pre { background: #070b10; border: 1px solid #212b38; padding: 12px; border-radius: 8px; color: #e2e8f0; overflow-x: auto; font-size: 13px; white-space: pre-wrap; }
  .hint { color: #94a3b8; font-size: 12px; margin-top: 16px; }
</style>
</head>
<body>
  <div class="box">
    <h1>${safeTitle}</h1>
    <p>${safeDetail}</p>
    ${safeCommand ? `<pre>${safeCommand}</pre>` : ''}
    <p class="hint">Naciśnij <strong>F12</strong>, aby otworzyć konsolę diagnostyczną, lub <strong>F5</strong>, aby odświeżyć okno.</p>
  </div>
</body>
</html>`)
  );
}

function startStaticServer(getDistDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
        let pathname = decodeURIComponent(reqUrl.pathname || '/');
        const addr = server.address();
        const serverPort = addr && typeof addr === 'object' ? addr.port : PREFERRED_PORT;

        if (pathname.startsWith('/api/')) {
          void handleApiRequest(req, res, pathname, serverPort);
          return;
        }

        const activeDist = getDistDir();
        if (!activeDist) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Missing dist directory');
          return;
        }

        const normalizedRoot = path.resolve(activeDist);
        const rootWithSep = normalizedRoot.endsWith(path.sep) ? normalizedRoot : normalizedRoot + path.sep;

        if (pathname === '/') pathname = '/index.html';

        // Strip leading slashes and normalize to prevent path traversal
        const relativePath = pathname.replace(/^\/+/, '');
        const baseName = path.basename(relativePath).toLowerCase();
        if (baseName === '.env' || baseName.startsWith('.env.')) {
          res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Forbidden');
          return;
        }

        let targetPath = path.resolve(normalizedRoot, relativePath);

        if (targetPath !== normalizedRoot && !targetPath.startsWith(rootWithSep)) {
          res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Forbidden');
          return;
        }

        const serveFile = (filePath) => {
          fs.readFile(filePath, (err, data) => {
            if (err) {
              res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
              res.end('Not found');
              return;
            }
            const ext = path.extname(filePath).toLowerCase();
            res.writeHead(200, {
              'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
              'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
              'X-Content-Type-Options': 'nosniff',
            });
            res.end(data);
          });
        };

        fs.stat(targetPath, (statErr, stats) => {
          if (!statErr && stats.isFile()) {
            serveFile(targetPath);
            return;
          }
          // SPA fallback for routes without file extension
          if (!path.extname(relativePath)) {
            serveFile(path.join(normalizedRoot, 'index.html'));
            return;
          }
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Not found');
        });
      } catch {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Internal error');
      }
    });

    const onError = (err) => {
      if (err && err.code === 'EADDRINUSE' && server.address() === null) {
        server.removeListener('error', onError);
        server.once('error', reject);
        server.listen(0, '127.0.0.1');
        return;
      }
      reject(err);
    };

    server.once('error', onError);
    server.once('listening', () => {
      server.removeListener('error', onError);
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        resolve({ server, url: `http://127.0.0.1:${addr.port}/` });
      } else {
        reject(new Error('Nie udało się odczytać portu lokalnego serwera.'));
      }
    });

    server.listen(PREFERRED_PORT, '127.0.0.1');
  });
}

async function createWindow() {
  const mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 700,
    title: 'MAGDA — Lokalna Asystentka AI',
    backgroundColor: '#0b0f14',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });

  let shown = false;
  const revealWindow = () => {
    if (!shown && !mainWindow.isDestroyed()) {
      shown = true;
      mainWindow.show();
    }
  };

  // Guarantee window is shown even if ready-to-show is delayed
  mainWindow.once('ready-to-show', revealWindow);
  const revealTimer = setTimeout(revealWindow, 1200);
  mainWindow.once('closed', () => clearTimeout(revealTimer));

  // Keyboard shortcuts: F12 / Ctrl+Shift+I (DevTools), F5 / Ctrl+R (reload)
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    const key = (input.key || '').toLowerCase();
    if (key === 'f12' || (input.control && input.shift && key === 'i')) {
      mainWindow.webContents.toggleDevTools();
      event.preventDefault();
      return;
    }
    if (key === 'f5' || (input.control && key === 'r')) {
      mainWindow.webContents.reload();
      event.preventDefault();
    }
  });

  // Never leave a silent black screen on load error or renderer crash
  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    if (validatedURL && validatedURL.startsWith('data:')) return;
    mainWindow.loadURL(
      renderDiagnosticHtml(
        'Nie udało się załadować interfejsu MAGDA',
        `Błąd ładowania (${errorCode}): ${errorDescription || 'nieznany błąd'}`,
        `Adres: ${validatedURL || 'brak'}\nUruchom ponownie w folderze projektu:\nnpm.cmd run build\nnpx.cmd --yes electron-builder --win --config.electronVersion="33.2.1"`
      )
    );
    revealWindow();
  });

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    mainWindow.loadURL(
      renderDiagnosticHtml(
        'Proces interfejsu został zatrzymany',
        `Powód: ${details.reason || 'nieznany'} (kod ${details.exitCode ?? '?'}). Jeśli program antywirusowy lub sterownik GPU blokuje wyświetlanie, uruchom aplikację z parametrem --disable-gpu.`,
        'MAGDA.exe --disable-gpu'
      )
    );
    revealWindow();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const getActiveDistDir = () => (magdaUpdater ? magdaUpdater.resolveActiveDistDir() : findDistDir());
  const distDir = getActiveDistDir();

  if (distDir) {
    try {
      const started = await startStaticServer(getActiveDistDir);
      staticServer = started.server;
      await mainWindow.loadURL(started.url);
    } catch (err) {
      const indexPath = path.join(distDir, 'index.html');
      try {
        await mainWindow.loadFile(indexPath);
      } catch (fileErr) {
        await mainWindow.loadURL(
          renderDiagnosticHtml(
            'Błąd uruchamiania lokalnego okna MAGDA',
            err && err.message ? err.message : 'Nie można uruchomić wbudowanego serwera ani otworzyć dist/index.html.',
            fileErr && fileErr.message ? fileErr.message : ''
          )
        );
      }
    }
  } else {
    try {
      await mainWindow.loadURL('http://localhost:3000');
    } catch {
      await mainWindow.loadURL(
        renderDiagnosticHtml(
          'Brak skompilowanych plików aplikacji (folder dist)',
          'Wewnątrz paczki nie znaleziono pliku dist/index.html. Przebuduj aplikację przed utworzeniem instalatora .exe:',
          'npm.cmd run build\nnpx.cmd --yes electron-builder --win --config.electronVersion="33.2.1"'
        )
      );
    }
  }

  revealWindow();
}

app.whenReady().then(() => {
  magdaUpdater = createMagdaUpdater({
    userDataDir: app.getPath('userData'),
    builtInVersion: SHELL_VERSION,
    getBuiltInDistDir: findDistDir,
  });

  // Allow microphone capture only for our own loopback app origin
  const isLocalOrigin = (rawUrl) => {
    try {
      const parsed = new URL(String(rawUrl || ''));
      return parsed.protocol === 'http:' && (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost');
    } catch {
      return false;
    }
  };
  session.defaultSession.setPermissionCheckHandler((webContents, permission, requestingOrigin) => {
    if (permission === 'media' || permission === 'microphone') {
      return isLocalOrigin(requestingOrigin || (webContents ? webContents.getURL() : ''));
    }
    return false;
  });
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
    if (permission === 'media' || permission === 'microphone') {
      const origin = (details && details.requestingUrl) || (webContents ? webContents.getURL() : '');
      callback(isLocalOrigin(origin));
      return;
    }
    callback(false);
  });

  void createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) void createWindow();
  });
});

app.on('will-quit', () => {
  if (staticServer) {
    try {
      staticServer.close();
    } catch {
      // Ignore close error on shutdown
    }
    staticServer = null;
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
