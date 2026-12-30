export interface UpdaterStatus {
  supported: boolean;
  repo: string;
  shellVersion: string;
  currentVersion: string;
  currentCommit: string | null;
  source: 'override' | 'builtin' | 'preview';
  installedAt: string | null;
  previousVersion: string | null;
  canRollback: boolean;
  canRestoreBuiltin: boolean;
  lastCheckedAt: string | null;
}

export interface LatestReleaseInfo {
  version: string;
  commit: string;
  notes: string;
  publishedAt: string;
  minShellVersion: string;
  releaseUrl: string;
}

export interface UpdateCheckResult {
  status: UpdaterStatus;
  updateAvailable: boolean;
  requiresShellUpdate: boolean;
  latest: LatestReleaseInfo;
}

export interface UpdateApplyResult {
  status: UpdaterStatus;
  installedVersion: string;
  installedCommit: string;
}

const DEFAULT_UNSUPPORTED_STATUS: UpdaterStatus = {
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
};

async function readErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as { message?: string };
    if (data && typeof data.message === 'string' && data.message.trim()) {
      return data.message.trim();
    }
  } catch {
    // Ignore parse failure
  }
  return fallback;
}

export async function fetchUpdateStatus(): Promise<UpdaterStatus> {
  try {
    const res = await fetch('/api/update/status', { cache: 'no-store' });
    if (!res.ok) return DEFAULT_UNSUPPORTED_STATUS;
    const data = (await res.json()) as Partial<UpdaterStatus>;
    return {
      ...DEFAULT_UNSUPPORTED_STATUS,
      ...data,
    };
  } catch {
    return DEFAULT_UNSUPPORTED_STATUS;
  }
}

export async function saveUpdateRepo(repo: string): Promise<UpdaterStatus> {
  const res = await fetch('/api/update/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ repo: repo.trim() }),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Nie udało się zapisać repozytorium GitHub.'));
  }
  const data = (await res.json()) as { status: UpdaterStatus };
  return data.status;
}

export async function checkForAppUpdate(): Promise<UpdateCheckResult> {
  const res = await fetch('/api/update/check', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Nie udało się sprawdzić aktualizacji na GitHub.'));
  }
  return (await res.json()) as UpdateCheckResult;
}

export async function applyAppUpdate(): Promise<UpdateApplyResult> {
  const res = await fetch('/api/update/apply', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Nie udało się zainstalować aktualizacji.'));
  }
  return (await res.json()) as UpdateApplyResult;
}

export async function rollbackAppUpdate(): Promise<UpdaterStatus> {
  const res = await fetch('/api/update/rollback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Nie udało się cofnąć aktualizacji.'));
  }
  const data = (await res.json()) as { status: UpdaterStatus };
  return data.status;
}

export async function restoreBuiltinApp(): Promise<UpdaterStatus> {
  const res = await fetch('/api/update/restore-builtin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Nie udało się przywrócić wersji wbudowanej.'));
  }
  const data = (await res.json()) as { status: UpdaterStatus };
  return data.status;
}
