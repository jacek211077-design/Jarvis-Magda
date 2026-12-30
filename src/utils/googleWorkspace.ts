import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type Auth,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import type { GooglePluginService, PluginLiveSnapshot } from './plugins';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/drive.readonly',
] as const;

let firebaseApp: FirebaseApp | null = null;
let firebaseAuth: Auth | null = null;
let googleProvider: GoogleAuthProvider | null = null;

// Strictly in-memory OAuth access token cache (never persisted to localStorage/sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;

function ensureFirebaseAuth(): { auth: Auth; provider: GoogleAuthProvider } {
  if (!firebaseApp) {
    firebaseApp = getApps()[0] ?? initializeApp(firebaseConfig);
  }
  if (!firebaseAuth) {
    firebaseAuth = getAuth(firebaseApp);
  }
  if (!googleProvider) {
    googleProvider = new GoogleAuthProvider();
    for (const scope of WORKSPACE_SCOPES) {
      googleProvider.addScope(scope);
    }
  }
  return { auth: firebaseAuth, provider: googleProvider };
}

export function initWorkspaceAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
): () => void {
  if (typeof window !== 'undefined' && window.location.protocol === 'file:') {
    onAuthFailure?.();
    return () => {};
  }
  try {
    const { auth } = ensureFirebaseAuth();
    return onAuthStateChanged(
      auth,
      (user: User | null) => {
        if (user) {
          if (cachedAccessToken) {
            onAuthSuccess?.(user, cachedAccessToken);
          } else if (!isSigningIn) {
            cachedAccessToken = null;
            onAuthFailure?.();
          }
        } else {
          cachedAccessToken = null;
          onAuthFailure?.();
        }
      },
      () => {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    );
  } catch {
    onAuthFailure?.();
    return () => {};
  }
}

export async function signInGoogleWorkspace(): Promise<{ user: User; accessToken: string }> {
  const { auth, provider } = ensureFirebaseAuth();
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Nie otrzymano tokenu dostępu z Google Auth.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export async function logoutGoogleWorkspace(): Promise<void> {
  const { auth } = ensureFirebaseAuth();
  cachedAccessToken = null;
  await auth.signOut();
}

export function getWorkspaceAccessToken(): string | null {
  return cachedAccessToken;
}

export function clearWorkspaceAccessToken(): void {
  cachedAccessToken = null;
}

function nowTimePl(): string {
  return new Intl.DateTimeFormat('pl-PL', { hour: '2-digit', minute: '2-digit' }).format(new Date());
}

async function fetchGoogleJson<T>(url: string, accessToken: string): Promise<T> {
  const res = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    },
  });

  if (res.status === 401) {
    cachedAccessToken = null;
    throw new Error('AUTH_EXPIRED');
  }
  if (res.status === 403) {
    throw new Error('Brak uprawnień do tej usługi Google (sprawdź zgody konta lub włączone API).');
  }
  if (!res.ok) {
    throw new Error(`Google API zwróciło kod HTTP ${res.status}.`);
  }
  return (await res.json()) as T;
}

export async function fetchGmailSnapshot(
  pluginId: string,
  accessToken: string
): Promise<PluginLiveSnapshot> {
  const listData = await fetchGoogleJson<{ messages?: Array<{ id: string }> }>(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=5',
    accessToken
  );

  const ids = (listData.messages || []).slice(0, 5);
  if (ids.length === 0) {
    return {
      pluginId,
      status: 'ok',
      fetchedAt: nowTimePl(),
      items: [],
      summaryText: 'Skrzynka Gmail jest pusta lub brak wiadomości spełniających zapytanie.',
    };
  }

  const details = await Promise.all(
    ids.map((m) =>
      fetchGoogleJson<{
        id: string;
        snippet?: string;
        payload?: { headers?: Array<{ name?: string; value?: string }> };
      }>(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(m.id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
        accessToken
      )
    )
  );

  const items = details.map((msg) => {
    const headers = msg.payload?.headers || [];
    const findHeader = (name: string) =>
      headers.find((h) => (h.name || '').toLowerCase() === name.toLowerCase())?.value || '';
    const subject = findHeader('Subject') || '(bez tematu)';
    const from = findHeader('From') || 'Nieznany nadawca';
    const date = findHeader('Date');
    return {
      id: msg.id,
      title: subject,
      subtitle: `${from}${msg.snippet ? ` — ${msg.snippet.slice(0, 110)}` : ''}`,
      meta: date ? date.slice(0, 22) : undefined,
    };
  });

  const summaryText = items
    .map((item, idx) => `${idx + 1}. Temat: ${item.title} | Od: ${item.subtitle}`)
    .join('\n');

  return {
    pluginId,
    status: 'ok',
    fetchedAt: nowTimePl(),
    items,
    summaryText,
  };
}

export async function fetchCalendarSnapshot(
  pluginId: string,
  accessToken: string
): Promise<PluginLiveSnapshot> {
  const timeMin = new Date().toISOString();
  const data = await fetchGoogleJson<{
    items?: Array<{
      id?: string;
      summary?: string;
      location?: string;
      htmlLink?: string;
      start?: { dateTime?: string; date?: string };
    }>;
  }>(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${encodeURIComponent(timeMin)}&maxResults=6&singleEvents=true&orderBy=startTime`,
    accessToken
  );

  const rawItems = data.items || [];
  if (rawItems.length === 0) {
    return {
      pluginId,
      status: 'ok',
      fetchedAt: nowTimePl(),
      items: [],
      summaryText: 'Brak nadchodzących wydarzeń w głównym Kalendarzu Google.',
    };
  }

  const items = rawItems.map((ev, index) => {
    const startRaw = ev.start?.dateTime || ev.start?.date || '';
    const startLabel = startRaw
      ? new Intl.DateTimeFormat('pl-PL', {
          month: '2-digit',
          day: '2-digit',
          hour: ev.start?.dateTime ? '2-digit' : undefined,
          minute: ev.start?.dateTime ? '2-digit' : undefined,
        }).format(new Date(startRaw))
      : 'Brak daty';
    return {
      id: ev.id || `ev-${index}`,
      title: ev.summary || '(Wydarzenie bez tytułu)',
      subtitle: ev.location ? `Miejsce: ${ev.location}` : 'Kalendarz główny',
      meta: startLabel,
      url: ev.htmlLink,
    };
  });

  const summaryText = items
    .map((item, idx) => `${idx + 1}. ${item.meta}: ${item.title} (${item.subtitle})`)
    .join('\n');

  return {
    pluginId,
    status: 'ok',
    fetchedAt: nowTimePl(),
    items,
    summaryText,
  };
}

export async function fetchDriveSnapshot(
  pluginId: string,
  accessToken: string
): Promise<PluginLiveSnapshot> {
  const data = await fetchGoogleJson<{
    files?: Array<{
      id?: string;
      name?: string;
      mimeType?: string;
      modifiedTime?: string;
      webViewLink?: string;
    }>;
  }>(
    'https://www.googleapis.com/drive/v3/files?pageSize=6&orderBy=modifiedTime%20desc&fields=files(id,name,mimeType,modifiedTime,webViewLink)',
    accessToken
  );

  const rawFiles = data.files || [];
  if (rawFiles.length === 0) {
    return {
      pluginId,
      status: 'ok',
      fetchedAt: nowTimePl(),
      items: [],
      summaryText: 'Nie znaleziono żadnych plików na Dysku Google.',
    };
  }

  const items = rawFiles.map((file, index) => {
    const modLabel = file.modifiedTime
      ? new Intl.DateTimeFormat('pl-PL', { dateStyle: 'short', timeStyle: 'short' }).format(
          new Date(file.modifiedTime)
        )
      : undefined;
    return {
      id: file.id || `drive-${index}`,
      title: file.name || '(Bez nazwy)',
      subtitle: file.mimeType?.replace('application/vnd.google-apps.', 'Google ') || 'Plik Drive',
      meta: modLabel,
      url: file.webViewLink,
    };
  });

  const summaryText = items
    .map((item, idx) => `${idx + 1}. ${item.title} (${item.subtitle}${item.meta ? `, zmodyfikowano: ${item.meta}` : ''})`)
    .join('\n');

  return {
    pluginId,
    status: 'ok',
    fetchedAt: nowTimePl(),
    items,
    summaryText,
  };
}

export async function fetchGoogleServiceSnapshot(
  service: GooglePluginService,
  pluginId: string,
  accessToken: string
): Promise<PluginLiveSnapshot> {
  if (service === 'gmail') return fetchGmailSnapshot(pluginId, accessToken);
  if (service === 'calendar') return fetchCalendarSnapshot(pluginId, accessToken);
  return fetchDriveSnapshot(pluginId, accessToken);
}
