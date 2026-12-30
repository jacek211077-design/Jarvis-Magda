/**
 * Factual architecture, hotkeys, integrations, and security reference distilled from
 * the user's ITACHI 0.9.0 (.NET 10 / win-x64) desktop build, worker.js, and markdown docs.
 */

export interface HotkeySpec {
  combo: string;
  label: string;
  scope: string;
  activeInWeb: boolean;
}

export const ORIGINAL_HOTKEYS: HotkeySpec[] = [
  { combo: 'Ctrl+Alt+End', label: 'Twardy stop awaryjny (do „wznów” / „resume”)', scope: 'Globalny', activeInWeb: true },
  { combo: 'Ctrl+Alt+X', label: 'Zamknij HUD i wycisz mowę', scope: 'Globalny', activeInWeb: true },
  { combo: 'Ctrl+Alt+V', label: 'Otwórz HUD i zacznij słuchać głosu', scope: 'Globalny', activeInWeb: true },
  { combo: 'Ctrl+Alt+Space', label: 'Przełącz tryb HUD', scope: 'Globalny', activeInWeb: true },
  { combo: 'Ctrl+Alt+H', label: 'Przejdź do widoku Przegląd', scope: 'spatial.log', activeInWeb: true },
  { combo: 'Ctrl+Alt+Y', label: 'Przejdź do widoku Agent lokalny', scope: 'spatial.log', activeInWeb: true },
  { combo: 'Ctrl+Alt+N', label: 'Przejdź do widoku Bezpieczeństwo', scope: 'spatial.log', activeInWeb: true },
  { combo: 'Ctrl+Alt+P', label: 'Przejdź do widoku Uprawnienia i plan', scope: 'spatial.log', activeInWeb: true },
];

export interface NativeModuleInfo {
  name: string;
  runtime: string;
  role: string;
  keyDeps: string;
}

export const NATIVE_MODULES: NativeModuleInfo[] = [
  {
    name: 'ItachiCore',
    runtime: '.NET 10.0.3 · win-x64',
    role: 'Usługa rdzenia, automatyzacja okien, głos offline i DPAPI',
    keyDeps: 'Itachi.Hands, Interop.UIAutomationClient, sherpa-onnx 2.0.4, ONNX Runtime 1.28.2',
  },
  {
    name: 'ItachiSpatial',
    runtime: '.NET 10.0.3 · Direct3D11',
    role: 'Przestrzenny HUD, animacje z cues.json i dźwięk XAudio2',
    keyDeps: 'Vortice.Direct3D11 / Direct2D1 / XAudio2 3.9.0, SharpGen.Runtime',
  },
  {
    name: 'ItachiSettings',
    runtime: 'WPF · WindowsDesktop 10.0.3',
    role: 'Okno ustawień, kluczy AI i parowania telefonu kodem QR',
    keyDeps: 'QRCoder 1.10.0 (w dokumentacji: 1.9.0)',
  },
  {
    name: 'itachi-cli',
    runtime: '.NET 10.0.3 · CLI / MCP',
    role: 'Import czatów (ChatGPT/Claude/Gemini) i serwer MCP dla Claude',
    keyDeps: 'Itachi.Core 0.9.0, Microsoft.Data.Sqlite 10.0.16, e_sqlite3.dll',
  },
];

export interface CloudRelayEndpoint {
  method: string;
  path: string;
  role: string;
  note: string;
}

export const CLOUD_RELAY_ENDPOINTS: CloudRelayEndpoint[] = [
  { method: 'GET', path: '/v1/snapshot', role: 'PC / Telefon', note: 'Odczyt najnowszego zaszyfrowanego stanu (box base64url)' },
  { method: 'PUT', path: '/v1/snapshot', role: 'Tylko PC', note: 'Monotoniczny zapis seq (starszy snapshot zwraca 409)' },
  { method: 'POST', path: '/v1/inbox', role: 'Tylko telefon', note: 'Kolejka zaszyfrowanych wiadomości (limit 200, inaczej 429)' },
  { method: 'GET', path: '/v1/inbox', role: 'Tylko PC', note: 'Pobranie do 50 najstarszych wiadomości z telefonu' },
  { method: 'DELETE', path: '/v1/inbox/:id', role: 'Tylko PC', note: 'Potwierdzenie i usunięcie wiadomości z kolejki' },
  { method: 'DELETE', path: '/v1/everything', role: 'Tylko PC', note: 'Pełne czyszczenie tabel snapshot i inbox' },
];

export interface IntegrationItem {
  service: string;
  status: 'active_local' | 'manual_setup' | 'limited' | 'unavailable';
  scope: string;
}

export const INTEGRATIONS_MATRIX: IntegrationItem[] = [
  { service: 'Strata (Qwen 4 · /v1)', status: 'active_local', scope: 'Domyślny lokalny mózg (http://127.0.0.1:47831/v1)' },
  { service: 'Audio v2 (18 plików .wav)', status: 'active_local', scope: 'Oryginalne dźwięki i timingi cues.json wbudowane w panel' },
  { service: 'Google (Gmail, Calendar, Drive, Sheets, YouTube)', status: 'manual_setup', scope: 'Własny klient OAuth Desktop (tylko odczyt, opcjonalnie szkice)' },
  { service: 'Cloudflare Worker + D1 (itachi-node)', status: 'manual_setup', scope: 'Szyfrowana skrzynka zero-knowledge PC ↔ telefon (256 KB, Bearer SHA-256)' },
  { service: 'GitHub', status: 'manual_setup', scope: 'Fine-grained token, tylko odczyt publicznych repozytoriów' },
  { service: 'Claude Desktop / Code (MCP)', status: 'manual_setup', scope: 'Lokalnie przez itachi-cli.exe mcp (plan, pamięć, nowe zadania)' },
  { service: 'Import czatów (ChatGPT / Claude / Gemini)', status: 'manual_setup', scope: 'Lokalny import eksportów JSON / Takeout' },
  { service: 'YouTube Studio (przychody, retencja)', status: 'limited', scope: 'Prywatna analityka nie jest odczytywana' },
  { service: 'vidIQ · Instagram · WhatsApp · Discord · Notion', status: 'unavailable', scope: 'Brak oficjalnego dostępu lub niezbudowane' },
];

export interface PermissionMatrixRow {
  category: string;
  examples: string;
  directRequest: string;
  modelRequest: string;
}

export const PERMISSION_MATRIX: PermissionMatrixRow[] = [
  {
    category: 'Odczyt',
    examples: 'zadania, pamięć, publiczna strona',
    directRequest: 'Działa od razu',
    modelRequest: 'Działa od razu',
  },
  {
    category: 'Można cofnąć',
    examples: 'dodanie zadania, otwarcie aplikacji, pauza wideo',
    directRequest: 'Działa od razu',
    modelRequest: 'Zrównoważony / Autonomiczny (w Obserwatorze tylko sugestia)',
  },
  {
    category: 'Z konsekwencjami',
    examples: 'kliknięcie/wpisanie w oknie, zamknięcie karty, zmiana kalendarza',
    directRequest: 'Działa od razu',
    modelRequest: 'Tylko gdy spełnia 4 warunki strażnika (inaczej pyta o zgodę)',
  },
  {
    category: 'Nieodwracalne',
    examples: 'wysyłka maila, publikacja, wydatek, usunięcie plików',
    directRequest: 'Pyta za każdym razem',
    modelRequest: 'Pyta za każdym razem (w kodzie zablokowane)',
  },
];

export const INTENTIONALLY_NOT_BUILT = [
  'Wysyłanie e-maili',
  'Akceptowanie umów sponsorskich',
  'Publikowanie filmów',
  'Wydawanie pieniędzy',
  'Usuwanie plików użytkownika',
  'Uruchamianie komend powłoki',
] as const;

export const DATA_EGRESS_NOTES = [
  { when: 'Wyszukiwanie tematyczne', what: 'Temat pytania', target: 'Wikipedia, Wikidata, Wikimedia Commons, Openverse' },
  { when: 'Badania i pomysły', what: 'Słowa kluczowe', target: 'Google News, arXiv, GitHub, Hacker News' },
  { when: 'Klucz Gemini (głos)', what: 'Strumień mowy po wybudzeniu (bufor 1,6 s)', target: 'Google (darmowy plan bez rozliczeń)' },
  { when: 'Węzeł telefonu (itachi-node)', what: 'Zaszyfrowany ciąg base64url (bez klucza)', target: 'Własne konto Cloudflare (Workers + D1)' },
  { when: 'Ten panel webowy (tryb lokalny)', what: 'Wyłącznie zapytania do localhost / LAN', target: 'http://127.0.0.1:47831/v1 (Strata · 0 PLN)' },
] as const;

export const SOUND_PREVIEW_LIST = [
  { id: 'startup', label: 'Start HUD', duration: '5,1 s' },
  { id: 'advanced', label: 'Mangekyo (deepen)', duration: '6,6 s' },
  { id: 'relax', label: 'Powrót (relax)', duration: '2,0 s' },
  { id: 'panel', label: 'Panel / zakładka', duration: '1,5 s' },
  { id: 'listen', label: 'Nasłuchiwanie', duration: '1,1 s' },
  { id: 'done', label: 'Gotowe', duration: '1,8 s' },
  { id: 'task', label: 'Nowe zadanie', duration: '1,3 s' },
  { id: 'warning', label: 'Ostrzeżenie', duration: '1,2 s' },
] as const;
