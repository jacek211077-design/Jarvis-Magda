const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const REPO_SLUG_RE = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;
const SHA256_RE = /^[a-f0-9]{64}$/;
const MAX_DOWNLOAD_BYTES = 25 * 1024 * 1024;
const MAX_UNCOMPRESSED_BYTES = 60 * 1024 * 1024;
const MAX_ZIP_ENTRIES = 500;
const MAX_REDIRECTS = 5;

const ALLOWED_DOWNLOAD_HOSTS = new Set([
  'api.github.com',
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
]);

const ALLOWED_STATIC_EXTENSIONS = new Set([
  '.html',
  '.js',
  '.mjs',
  '.css',
  '.json',
  '.svg',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.ico',
  '.woff',
  '.woff2',
  '.ttf',
  '.mp3',
  '.wav',
  '.ogg',
  '.wasm',
  '.map',
  '.txt',
  '.md',
  '.sql',
  '.toml',
  '.xml',
  '.csv',
]);

const FORBIDDEN_BASENAMES = new Set(['.env', '.env.local', '.env.production', '.env.development']);

function isValidRepoSlug(repo) {
  return typeof repo === 'string' && REPO_SLUG_RE.test(repo.trim()) && !repo.includes('..');
}

function compareSemver(a, b) {
  const parse = (v) =>
    String(v || '0.0.0')
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((n) => {
        const parsed = parseInt(n, 10);
        return Number.isFinite(parsed) ? parsed : 0;
      });
  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i += 1) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

function validateAllowedHttpsUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl));
  } catch {
    throw new Error('Nieprawidłowy adres URL aktualizacji.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Aktualizacje mogą być pobierane wyłącznie przez szyfrowane połączenie HTTPS.');
  }
  if (!ALLOWED_DOWNLOAD_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error(`Zablokowano pobieranie spoza zaufanych serwerów GitHub (${parsed.hostname}).`);
  }
  return parsed.href;
}

async function fetchGitHubBuffer(rawUrl, accept, maxBytes, timeoutMs) {
  let currentUrl = validateAllowedHttpsUrl(rawUrl);
  for (let attempt = 0; attempt <= MAX_REDIRECTS; attempt += 1) {
    const res = await fetch(currentUrl, {
      method: 'GET',
      redirect: 'manual',
      headers: {
        Accept: accept,
        'User-Agent': 'MAGDA-Desktop-Updater/1.0',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) throw new Error('Serwer GitHub zwrócił przekierowanie bez adresu docelowego.');
      currentUrl = validateAllowedHttpsUrl(new URL(location, currentUrl).href);
      continue;
    }

    if (!res.ok) {
      const err = new Error(
        res.status === 404
          ? 'Nie znaleziono repozytorium lub opublikowanego wydania aktualizacji na GitHub.'
          : res.status === 403
            ? 'GitHub tymczasowo ograniczył liczbę zapytań lub repozytorium jest prywatne.'
            : `Serwer GitHub zwrócił błąd (${res.status}).`
      );
      err.status = res.status;
      throw err;
    }

    const declaredLength = Number(res.headers.get('content-length') || 0);
    if (declaredLength > maxBytes) {
      throw new Error('Pobierana paczka aktualizacji przekracza bezpieczny limit rozmiaru.');
    }

    const reader = res.body && typeof res.body.getReader === 'function' ? res.body.getReader() : null;
    if (!reader) {
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.byteLength > maxBytes) {
        throw new Error('Pobierana paczka aktualizacji przekracza bezpieczny limit rozmiaru.');
      }
      return buf;
    }

    const chunks = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error('Pobierana paczka aktualizacji przekracza bezpieczny limit rozmiaru.');
      }
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks);
  }
  throw new Error('Zbyt wiele przekierowań podczas pobierania aktualizacji.');
}

function isAllowedWebRelativePath(relPath) {
  if (!relPath || relPath.startsWith('/') || relPath.includes('\\') || relPath.includes('\0')) {
    return false;
  }
  const normalized = path.posix.normalize(relPath);
  if (normalized.startsWith('../') || normalized === '..' || normalized.startsWith('/')) {
    return false;
  }
  const segments = normalized.split('/');
  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..') return false;
    const lower = seg.toLowerCase();
    if (FORBIDDEN_BASENAMES.has(lower) || lower.startsWith('.env.')) return false;
    if (lower === '.git' || lower === 'node_modules') return false;
  }
  const ext = path.posix.extname(normalized).toLowerCase();
  if (!ALLOWED_STATIC_EXTENSIONS.has(ext)) return false;
  return true;
}

/**
 * Pure-Node safe ZIP extractor (supports STORED=0 and DEFLATE=8) with strict zip-bomb,
 * symlink, path traversal, and static web-asset allowlist checks.
 */
function extractSafeZip(zipBuffer, targetDir) {
  const eocdSig = 0x06054b50;
  const cdSig = 0x02014b50;
  const lfhSig = 0x04034b50;

  let eocdOffset = -1;
  const minEocdSearch = Math.max(0, zipBuffer.length - 65557);
  for (let i = zipBuffer.length - 22; i >= minEocdSearch; i -= 1) {
    if (zipBuffer.readUInt32LE(i) === eocdSig) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Pobrana paczka aktualizacji nie jest prawidłowym archiwum ZIP.');
  }

  const totalEntries = zipBuffer.readUInt16LE(eocdOffset + 10);
  const cdOffset = zipBuffer.readUInt32LE(eocdOffset + 16);
  if (totalEntries === 0 || totalEntries > MAX_ZIP_ENTRIES) {
    throw new Error('Archiwum aktualizacji zawiera nieprawidłową liczbę plików.');
  }

  // First pass: collect file entries
  const entries = [];
  let offset = cdOffset;
  for (let i = 0; i < totalEntries; i += 1) {
    if (offset + 46 > zipBuffer.length || zipBuffer.readUInt32LE(offset) !== cdSig) {
      throw new Error('Uszkodzona struktura archiwum aktualizacji (ZIP).');
    }
    const compressionMethod = zipBuffer.readUInt16LE(offset + 10);
    const compressedSize = zipBuffer.readUInt32LE(offset + 20);
    const uncompressedSize = zipBuffer.readUInt32LE(offset + 24);
    const nameLen = zipBuffer.readUInt16LE(offset + 28);
    const extraLen = zipBuffer.readUInt16LE(offset + 30);
    const commentLen = zipBuffer.readUInt16LE(offset + 32);
    const externalAttrs = zipBuffer.readUInt32LE(offset + 38);
    const localHeaderOffset = zipBuffer.readUInt32LE(offset + 42);
    const rawName = zipBuffer.slice(offset + 46, offset + 46 + nameLen).toString('utf8');
    offset += 46 + nameLen + extraLen + commentLen;

    // Reject Unix symlinks (mode 0o120000 in upper 16 bits)
    const unixMode = (externalAttrs >>> 16) & 0o170000;
    if (unixMode === 0o120000) {
      throw new Error('Archiwum aktualizacji zawiera niedozwolone dowiązanie symboliczne.');
    }

    const cleanName = rawName.replace(/\\/g, '/').replace(/^\.\//, '');
    if (cleanName.endsWith('/')) continue;

    entries.push({
      rawName: cleanName,
      compressionMethod,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    });
  }

  // Strip optional single "dist/" top-level prefix
  const allStartWithDist = entries.length > 0 && entries.every((e) => e.rawName.startsWith('dist/'));
  const normalizedTarget = path.resolve(targetDir);
  const targetWithSep = normalizedTarget.endsWith(path.sep) ? normalizedTarget : normalizedTarget + path.sep;
  fs.mkdirSync(normalizedTarget, { recursive: true });

  let totalExtracted = 0;
  let hasIndexHtml = false;

  for (const entry of entries) {
    const relPath = allStartWithDist ? entry.rawName.slice(5) : entry.rawName;
    if (!isAllowedWebRelativePath(relPath)) {
      const normalizedRel = path.posix.normalize(String(relPath || '').replace(/\\/g, '/'));
      const lowerBase = path.posix.basename(normalizedRel).toLowerCase();
      const isSafeSkip =
        !normalizedRel.startsWith('../') &&
        normalizedRel !== '..' &&
        !normalizedRel.startsWith('/') &&
        !FORBIDDEN_BASENAMES.has(lowerBase) &&
        !lowerBase.startsWith('.env.') &&
        normalizedRel.startsWith('assets/aistudio/');
      if (isSafeSkip) {
        continue;
      }
      throw new Error(`Zablokowano niedozwolony plik w paczce aktualizacji: ${path.basename(relPath)}`);
    }

    const lfhOffset = entry.localHeaderOffset;
    if (lfhOffset + 30 > zipBuffer.length || zipBuffer.readUInt32LE(lfhOffset) !== lfhSig) {
      throw new Error('Uszkodzony nagłówek pliku w archiwum aktualizacji.');
    }
    const localNameLen = zipBuffer.readUInt16LE(lfhOffset + 26);
    const localExtraLen = zipBuffer.readUInt16LE(lfhOffset + 28);
    const dataStart = lfhOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + entry.compressedSize;
    if (dataEnd > zipBuffer.length) {
      throw new Error('Niekompletne dane pliku w archiwum aktualizacji.');
    }

    const compressedData = zipBuffer.slice(dataStart, dataEnd);
    let fileBuffer;
    if (entry.compressionMethod === 0) {
      fileBuffer = compressedData;
    } else if (entry.compressionMethod === 8) {
      fileBuffer = zlib.inflateRawSync(compressedData, {
        maxOutputLength: Math.max(1, MAX_UNCOMPRESSED_BYTES - totalExtracted),
      });
    } else {
      throw new Error('Nieobsługiwana metoda kompresji w paczce aktualizacji.');
    }

    totalExtracted += fileBuffer.byteLength;
    if (totalExtracted > MAX_UNCOMPRESSED_BYTES) {
      throw new Error('Rozpakowana paczka aktualizacji przekracza bezpieczny limit rozmiaru.');
    }

    const destPath = path.resolve(normalizedTarget, relPath);
    if (!destPath.startsWith(targetWithSep)) {
      throw new Error('Wykryto niedozwoloną ścieżkę pliku w paczce aktualizacji.');
    }

    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    fs.writeFileSync(destPath, fileBuffer);
    if (relPath === 'index.html') hasIndexHtml = true;
  }

  if (!hasIndexHtml) {
    throw new Error('Paczka aktualizacji nie zawiera głównego pliku index.html.');
  }
}

function readJsonFile(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function writeJsonFile(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function createMagdaUpdater({ userDataDir, builtInVersion, getBuiltInDistDir }) {
  const overrideRoot = path.join(userDataDir, 'ui-override');
  const activeDir = path.join(overrideRoot, 'active');
  const previousDir = path.join(overrideRoot, 'previous');
  const stagingDir = path.join(overrideRoot, 'staging');
  const configPath = path.join(userDataDir, 'updater-config.json');
  const statePath = path.join(overrideRoot, 'state.json');

  const getConfig = () => {
    const raw = readJsonFile(configPath, {});
    return {
      repo: typeof raw.repo === 'string' ? raw.repo.trim() : '',
    };
  };

  const setConfig = (repo) => {
    const clean = String(repo || '').trim();
    if (clean && !isValidRepoSlug(clean)) {
      throw new Error('Podaj nazwę repozytorium w formacie: użytkownik/repozytorium (np. jacek/magda).');
    }
    const next = { repo: clean };
    writeJsonFile(configPath, next);
    return next;
  };

  const getState = () => {
    const raw = readJsonFile(statePath, {});
    return {
      activeVersion: typeof raw.activeVersion === 'string' ? raw.activeVersion : null,
      activeCommit: typeof raw.activeCommit === 'string' ? raw.activeCommit : null,
      installedAt: typeof raw.installedAt === 'string' ? raw.installedAt : null,
      previousVersion: typeof raw.previousVersion === 'string' ? raw.previousVersion : null,
      previousCommit: typeof raw.previousCommit === 'string' ? raw.previousCommit : null,
      lastCheckedAt: typeof raw.lastCheckedAt === 'string' ? raw.lastCheckedAt : null,
    };
  };

  const saveState = (patch) => {
    const next = { ...getState(), ...patch };
    writeJsonFile(statePath, next);
    return next;
  };

  const resolveActiveDistDir = () => {
    const state = getState();
    if (state.activeVersion && fs.existsSync(path.join(activeDir, 'index.html'))) {
      return activeDir;
    }
    return getBuiltInDistDir();
  };

  const getStatus = () => {
    const config = getConfig();
    const state = getState();
    const usingOverride = Boolean(state.activeVersion && fs.existsSync(path.join(activeDir, 'index.html')));
    const canRollback = fs.existsSync(path.join(previousDir, 'index.html'));
    return {
      supported: true,
      repo: config.repo,
      shellVersion: builtInVersion,
      currentVersion: usingOverride ? state.activeVersion : builtInVersion,
      currentCommit: usingOverride ? state.activeCommit : null,
      source: usingOverride ? 'override' : 'builtin',
      installedAt: usingOverride ? state.installedAt : null,
      previousVersion: canRollback ? state.previousVersion : null,
      canRollback,
      canRestoreBuiltin: usingOverride,
      lastCheckedAt: state.lastCheckedAt,
    };
  };

  const fetchLatestManifest = async (repoSlug) => {
    const releaseBuf = await fetchGitHubBuffer(
      `https://api.github.com/repos/${repoSlug}/releases/latest`,
      'application/vnd.github+json',
      1024 * 1024,
      12000
    );
    const release = JSON.parse(releaseBuf.toString('utf8'));
    const assets = Array.isArray(release && release.assets) ? release.assets : [];

    const manifestAsset = assets.find((a) => a && a.name === 'update-manifest.json');
    const zipAsset = assets.find((a) => a && a.name === 'magda-web-dist.zip');

    if (!manifestAsset || !zipAsset) {
      throw new Error(
        'Najnowsze wydanie GitHub nie zawiera plików aktualizacji (magda-web-dist.zip i update-manifest.json).'
      );
    }

    const manifestBuf = await fetchGitHubBuffer(
      manifestAsset.browser_download_url,
      'application/json',
      256 * 1024,
      12000
    );
    const manifest = JSON.parse(manifestBuf.toString('utf8'));

    const version = String(manifest.version || release.tag_name || '').trim().replace(/^v/i, '');
    const commit = typeof manifest.commit === 'string' ? manifest.commit.trim().slice(0, 12) : '';
    const sha256 = typeof manifest.sha256 === 'string' ? manifest.sha256.trim().toLowerCase() : '';
    const minShellVersion =
      typeof manifest.minShellVersion === 'string' ? manifest.minShellVersion.trim().replace(/^v/i, '') : builtInVersion;
    const notes = typeof manifest.notes === 'string' ? manifest.notes.trim().slice(0, 600) : String(release.body || '').trim().slice(0, 600);
    const publishedAt =
      typeof manifest.publishedAt === 'string' ? manifest.publishedAt : String(release.published_at || '');

    if (!version || !SHA256_RE.test(sha256)) {
      throw new Error('Manifest aktualizacji jest niekompletny (brak prawidłowej wersji lub sumy SHA-256).');
    }

    return {
      version,
      commit,
      sha256,
      minShellVersion,
      notes,
      publishedAt,
      downloadUrl: validateAllowedHttpsUrl(zipAsset.browser_download_url),
      releaseUrl: typeof release.html_url === 'string' ? release.html_url : `https://github.com/${repoSlug}/releases`,
    };
  };

  const checkForUpdates = async () => {
    const config = getConfig();
    if (!config.repo) {
      throw new Error('Najpierw wpisz repozytorium GitHub (np. jacek/magda).');
    }
    const manifest = await fetchLatestManifest(config.repo);
    const status = getStatus();
    saveState({ lastCheckedAt: new Date().toISOString() });

    const requiresShellUpdate = compareSemver(manifest.minShellVersion, builtInVersion) > 0;
    const versionNewer = compareSemver(manifest.version, status.currentVersion) > 0;
    const commitDifferent =
      Boolean(manifest.commit) &&
      compareSemver(manifest.version, status.currentVersion) === 0 &&
      manifest.commit !== status.currentCommit;

    const updateAvailable = versionNewer || commitDifferent;

    return {
      status: getStatus(),
      updateAvailable,
      requiresShellUpdate,
      latest: {
        version: manifest.version,
        commit: manifest.commit,
        notes: manifest.notes,
        publishedAt: manifest.publishedAt,
        minShellVersion: manifest.minShellVersion,
        releaseUrl: manifest.releaseUrl,
      },
    };
  };

  const applyLatestUpdate = async () => {
    const config = getConfig();
    if (!config.repo) {
      throw new Error('Najpierw wpisz repozytorium GitHub.');
    }
    const manifest = await fetchLatestManifest(config.repo);
    if (compareSemver(manifest.minShellVersion, builtInVersion) > 0) {
      throw new Error(
        `Ta wersja wymaga jednorazowej aktualizacji rdzenia aplikacji (.exe) do wersji ${manifest.minShellVersion}.`
      );
    }

    const zipBuffer = await fetchGitHubBuffer(
      manifest.downloadUrl,
      'application/octet-stream',
      MAX_DOWNLOAD_BYTES,
      45000
    );

    const actualSha256 = crypto.createHash('sha256').update(zipBuffer).digest('hex');
    if (actualSha256 !== manifest.sha256) {
      throw new Error('Weryfikacja integralności (SHA-256) nie powiodła się. Instalacja została przerwana.');
    }

    // Prepare clean staging dir and extract safely
    fs.rmSync(stagingDir, { recursive: true, force: true });
    fs.mkdirSync(stagingDir, { recursive: true });
    try {
      extractSafeZip(zipBuffer, stagingDir);
    } catch (err) {
      fs.rmSync(stagingDir, { recursive: true, force: true });
      throw err;
    }

    const prevState = getState();
    const hasActive = fs.existsSync(path.join(activeDir, 'index.html'));

    // Atomic-style swap preserving previous version for instant rollback
    if (hasActive) {
      fs.rmSync(previousDir, { recursive: true, force: true });
      fs.renameSync(activeDir, previousDir);
    }
    fs.renameSync(stagingDir, activeDir);

    saveState({
      activeVersion: manifest.version,
      activeCommit: manifest.commit || null,
      installedAt: new Date().toISOString(),
      previousVersion: hasActive ? prevState.activeVersion || builtInVersion : null,
      previousCommit: hasActive ? prevState.activeCommit : null,
      lastCheckedAt: new Date().toISOString(),
    });

    return {
      status: getStatus(),
      installedVersion: manifest.version,
      installedCommit: manifest.commit,
    };
  };

  const rollbackUpdate = () => {
    if (!fs.existsSync(path.join(previousDir, 'index.html'))) {
      throw new Error('Brak poprzedniej wersji do przywrócenia.');
    }
    const prevState = getState();
    const tempSwap = path.join(overrideRoot, 'swap-tmp');
    fs.rmSync(tempSwap, { recursive: true, force: true });

    const hadActive = fs.existsSync(path.join(activeDir, 'index.html'));
    if (hadActive) {
      fs.renameSync(activeDir, tempSwap);
    }
    fs.renameSync(previousDir, activeDir);
    if (hadActive) {
      fs.renameSync(tempSwap, previousDir);
    }

    saveState({
      activeVersion: prevState.previousVersion || builtInVersion,
      activeCommit: prevState.previousCommit || null,
      previousVersion: hadActive ? prevState.activeVersion : null,
      previousCommit: hadActive ? prevState.activeCommit : null,
      installedAt: new Date().toISOString(),
    });

    return { status: getStatus() };
  };

  const restoreBuiltin = () => {
    fs.rmSync(activeDir, { recursive: true, force: true });
    fs.rmSync(stagingDir, { recursive: true, force: true });
    saveState({
      activeVersion: null,
      activeCommit: null,
      installedAt: null,
    });
    return { status: getStatus() };
  };

  return {
    resolveActiveDistDir,
    getStatus,
    setConfig,
    checkForUpdates,
    applyLatestUpdate,
    rollbackUpdate,
    restoreBuiltin,
  };
}

module.exports = { createMagdaUpdater };
