import type { MemoryRecord, ProjectAuditItem, RoutineConfig, TaskItem } from '../types/itachi';

export const PROJECT_AUDIT_SUMMARY = {
  reviewedFiles: 36,
  checkedPackages: 261,
  dependencyVulnerabilities: 0,
  criticalCodeFindings: 0,
  advisoriesCount: 4,
  lastAuditDate: '29 grudnia 2026',
  auditMethod: 'bun audit + analiza kodu źródłowego, worker.js, serve.mjs i dokumentacji ITACHI 0.9.0',
};

export const PROJECT_AUDIT_ITEMS: ProjectAuditItem[] = [
  {
    id: 'deps-clean',
    area: 'Zależności (npm / bun)',
    file: 'package.json · bun.lock',
    severity: 'info',
    status: 'safe',
    summary: 'Brak znanych luk w 261 sprawdzonych pakietach.',
    detail: 'Polecenie bun audit nie wykryło żadnych podatności bezpieczeństwa w zainstalowanych bibliotekach projektu.',
    action: 'Regularnie uruchamiaj bun audit po dodaniu nowych pakietów.',
  },
  {
    id: 'audio-original',
    area: 'Pliki audio v2 (18 × .wav)',
    file: 'assets/aistudio/*.wav · THIRD_PARTY_LICENSES.md',
    severity: 'info',
    status: 'safe',
    summary: 'Wszystkie 18 dźwięków to oryginalne pliki 48 kHz stereo.',
    detail: 'Dokument THIRD_PARTY_LICENSES.md potwierdza, że ścieżki wygenerował skrypt scripts/score.py — brak nagrań z anime, filmów i gier.',
    action: 'Wbudowano je w panel z poziomami głośności z spatial.log.',
  },
  {
    id: 'secrets-clean',
    area: 'Klucze API i sekrety',
    file: '.env.example · .gitignore · src/',
    severity: 'info',
    status: 'safe',
    summary: 'Brak zaszytych kluczy w kodzie źródłowym.',
    detail: 'W oryginale sekrety chroni DPAPI (data\\secrets), a w węźle Cloudflare wyłącznie skróty SHA-256 (PC_HASH / PHONE_HASH).',
    action: 'Ten panel nie używa chmurowych kluczy API ani nie przesyła danych poza localhost.',
  },
  {
    id: 'xss-shell-clean',
    area: 'Wstrzyknięcia kodu (XSS / powłoka)',
    file: 'src/App.tsx · src/components/',
    severity: 'info',
    status: 'safe',
    summary: 'Brak niebezpiecznego renderowania HTML i wywołań powłoki.',
    detail: 'Projekt nie korzysta z dangerouslySetInnerHTML, innerHTML, eval() ani child_process. W worker.js ustawiono ścisłe CSP default-src \'none\'.',
    action: 'Utrzymano ścisłą walidację adresów URL (tylko http:// i https://).',
  },
  {
    id: 'public-spec-file',
    area: 'Ekspozycja plików w katalogu public/',
    file: 'public/assets/aistudio/*',
    severity: 'medium',
    status: 'advisory',
    summary: 'Dołączone pliki referencyjne leżą w folderze publicznie serwowanym przez Vite.',
    detail: 'Wszystkie pliki w katalogu public/ są kopiowane do wersji produkcyjnej i dostępne pod bezpośrednim adresem URL.',
    action: 'Przed publikacją w sieci przenieś dokumenty poza public/ (zostawiając tylko publiczne zasoby audio/czcionek).',
  },
  {
    id: 'worker-decode-uri',
    area: 'Obsługa błędów w worker.js',
    file: 'worker_192980b0.js · DELETE /v1/inbox/:id',
    severity: 'low',
    status: 'advisory',
    summary: 'Brak osłony try/catch dla decodeURIComponent(path.slice(10)).',
    detail: 'Błędnie zakodowany znak % w identyfikatorze wiadomości powoduje odpowiedź HTTP 500 zamiast walidowanego HTTP 400.',
    action: 'W wersji produkcyjnej dodaj walidację regex /^[a-z0-9-]{8,64}$/ przed usunięciem rekordu.',
  },
  {
    id: 'serve-prefix-check',
    area: 'Walidacja ścieżki w serve.mjs',
    file: 'serve_89b55913.mjs · ASSETS.fetch',
    severity: 'low',
    status: 'advisory',
    summary: 'Warunek startsWith(join(here, "app")) nie kończy się separatorem katalogu.',
    detail: 'Teoretycznie pozwala na dopasowanie sąsiedniego katalogu zaczynającego się od nazwy app (np. app2) w środowisku lokalnym.',
    action: 'Porównuj przeciwko join(here, "app") + path.sep (dotyczy tylko lokalnego emulatora).',
  },
  {
    id: 'qrcoder-drift',
    area: 'Rozbieżność wersji w dokumentacji',
    file: 'ItachiSettings.deps.json · THIRD_PARTY_LICENSES.md',
    severity: 'low',
    status: 'advisory',
    summary: 'QRCoder 1.10.0 w buildzie vs 1.9.0 w wykazie licencji.',
    detail: 'Drobna nieaktualność w pliku THIRD_PARTY_LICENSES.md — nie stanowi luki bezpieczeństwa.',
    action: 'Zaktualizuj tabelę wersji podczas kolejnego wydania.',
  },
  {
    id: 'spec-shutdown-risk',
    area: 'Ryzyko specyfikacji: automatyczne wyłączanie PC',
    file: 'SECURITY.md · Sekcja 28',
    severity: 'high',
    status: 'protected',
    summary: 'Oryginalny ITACHI nie zawiera ścieżki kodu do usuwania plików, wydatków i powłoki.',
    detail: 'Zautomatyzowany agent nie może samoczynnie wyłączać komputera ani wysyłać wiadomości bez jawnego potwierdzenia.',
    action: 'Wyłączono automatyczne zamykanie i dodano wyłącznik awaryjny Ctrl+Alt+End (do „wznów”).',
  },
  {
    id: 'spec-prompt-injection',
    area: 'Ochrona przed prompt injection i autoklikiem',
    file: 'SECURITY.md · src/utils/security.ts',
    severity: 'high',
    status: 'protected',
    summary: 'Treść z maili, WWW, kalendarza i importowanych czatów jest oznaczana jako untrusted.',
    detail: 'Po odczytaniu zewnętrznych danych autoklik jest blokowany, a akcje z konsekwencjami wymagają ręcznej zgody.',
    action: 'Zaimplementowano lokalny Skaner treści oraz strażnika 4 warunków (evaluateAutoPressGuard).',
  },
  {
    id: 'endpoint-ssrf',
    area: 'Granice połączeń lokalnego agenta',
    file: 'src/utils/security.ts',
    severity: 'low',
    status: 'protected',
    summary: 'Ograniczono połączenia wyłącznie do localhost / 127.0.0.1 (opcjonalnie LAN).',
    detail: 'Zablokowano schematy javascript:/file:/data:, dane logowania w URL oraz adresy metadanych chmury (169.254.169.254).',
    action: 'Aby użyć innego PC w domu, musisz świadomie włączyć opcję sieci LAN.',
  },
];

export const GREETING_MEMORY_ID = 'mem-greeting';
const LEGACY_DEFAULT_GREETING = '{pora_dnia}, tu ITACHI. W czym mogę pomóc?';

export const DEFAULT_GREETING_MEMORY: MemoryRecord = {
  id: GREETING_MEMORY_ID,
  title: 'Powitanie startowe AI',
  content: '{pora_dnia}, tu Magda. W czym mogę pomóc?',
  category: 'preference',
  confirmed: true,
  updatedAt: '2026-12-29',
};

export function ensureGreetingMemory(records: MemoryRecord[]): MemoryRecord[] {
  const existing = records.find((m) => m.id === GREETING_MEMORY_ID);
  if (existing) {
    if (existing.content.trim() === LEGACY_DEFAULT_GREETING) {
      return records.map((m) =>
        m.id === GREETING_MEMORY_ID
          ? { ...m, content: DEFAULT_GREETING_MEMORY.content }
          : m
      );
    }
    return records;
  }
  return [DEFAULT_GREETING_MEMORY, ...records];
}

export const INITIAL_MEMORIES: MemoryRecord[] = [
  DEFAULT_GREETING_MEMORY,
  {
    id: 'mem-lang',
    title: 'Język pracy i region',
    content: 'Cały interfejs, podsumowania oraz odpowiedzi lokalnego agenta AI działają w języku polskim (Europe/Warsaw).',
    category: 'preference',
    confirmed: true,
    updatedAt: '2026-12-29',
  },
  {
    id: 'mem-brain',
    title: 'Mózg systemu: lokalny silnik Strata (Qwen 4)',
    content: 'Brak płatnych modeli chmurowych. Centrum rozumowania stanowi lokalny serwer Strata pod adresem http://127.0.0.1:47831/v1 z zainstalowanym modelem Qwen 4 (Qwen/Qwen4-35B-A3B).',
    category: 'decision',
    confirmed: true,
    updatedAt: '2026-12-29',
  },
  {
    id: 'mem-budget',
    title: 'Twardy limit kosztów',
    content: 'Dodatkowe wydatki są ustawione na 0 PLN. Żadna funkcja nie może generować opłat bez jawnej zgody.',
    category: 'security',
    confirmed: true,
    updatedAt: '2026-12-29',
  },
];

export const INITIAL_TASKS: TaskItem[] = [
  {
    id: 'task-1',
    title: 'Połączyć ITACHI z lokalnym serwerem Strata (Qwen 4)',
    description: 'Adres http://127.0.0.1:47831/v1 i model Qwen/Qwen4-35B-A3B są już ustawione domyślnie. W zakładce Agent lokalny kliknij „Testuj połączenie”.',
    actionType: 'read_only',
    riskLevel: 'low',
    status: 'queued',
    createdAt: '2026-12-29 07:20',
    source: 'routine',
    requiresApproval: false,
  },
  {
    id: 'task-2',
    title: 'Przenieść plik specyfikacji poza katalog public/',
    description: 'Przed udostępnieniem aplikacji w internecie usuń lub przenieś dokument z public/assets/aistudio/, aby nie był dostępny przez WWW.',
    actionType: 'file_write',
    riskLevel: 'medium',
    status: 'waiting_approval',
    createdAt: '2026-12-29 07:21',
    source: 'local_agent',
    requiresApproval: true,
  },
  {
    id: 'task-3',
    title: 'Automatyczne wyłączenie komputera po zadaniu nocnym',
    description: 'Zablokowane domyślnie przez regułę bezpieczeństwa. Wymaga ręcznej zgody właściciela.',
    actionType: 'system_shutdown',
    riskLevel: 'critical',
    status: 'blocked',
    createdAt: '2026-12-29 07:21',
    source: 'routine',
    requiresApproval: true,
  },
];

export const DEFAULT_ROUTINE: RoutineConfig = {
  timezone: 'Europe/Warsaw',
  personalStart: '13:00',
  personalEnd: '15:00',
  prepTime: '14:50',
  workStart: '15:00',
  focusCheckTime: '15:10',
  quietMode: false,
  disciplineMode: 'gentle',
  autoShutdownAllowed: false,
};
