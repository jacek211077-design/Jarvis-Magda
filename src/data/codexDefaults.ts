import type {
  CodexAutomation,
  CodexProject,
  CodexSandboxPolicy,
  CodexSkill,
  CodexThread,
} from '../utils/codex';

export const INITIAL_CODEX_PROJECTS: CodexProject[] = [
  {
    id: 'proj-itachi-desktop',
    name: 'ITACHI Desktop',
    windowsPath: 'C:\\Users\\Jacek\\ITACHI',
    defaultBranch: 'main',
    stackNote: '.NET 10 · React · Strata Qwen 4',
    createdAt: 'Dziś · 09:40',
  },
  {
    id: 'proj-win11-scripts',
    name: 'Narzędzia Windows 11',
    windowsPath: 'C:\\Users\\Jacek\\Projects\\win11-tools',
    defaultBranch: 'main',
    stackNote: 'PowerShell 7 MSI · ACL · Harmonogram',
    createdAt: 'Wczoraj · 18:15',
  },
];

export const DEFAULT_CODEX_SANDBOX_POLICY: CodexSandboxPolicy = {
  workspacePath: 'C:\\Users\\Jacek\\ITACHI',
  shell: 'pwsh',
  sandboxMode: 'workspace_write',
  elevation: 'unelevated_mxc',
  networkMode: 'allowlist',
  allowedDomains: '127.0.0.1,localhost,duckduckgo.com',
};

export const INITIAL_CODEX_SKILLS: CodexSkill[] = [
  {
    id: 'skill-security-md',
    slug: 'itachi-security-guard',
    name: 'Ochrona SECURITY.md',
    description: 'Pilnuje zasad 0 PLN, braku wycieku kluczy i zgody człowieka przed działaniami nieodwracalnymi.',
    instructions:
      'Przed każdą zmianą sprawdź: brak sekretów w kodzie klienta, brak poleceń shutdown/usuwania plików bez ręcznego zatwierdzenia, oraz blokadę niezaufanych danych z zewnątrz.',
    enabled: true,
    builtIn: true,
  },
  {
    id: 'skill-pwsh-sandbox',
    slug: 'windows-powershell-sandbox',
    name: 'PowerShell 7 MSI i ACL',
    description: 'Generuje komendy zgodne z natywnym Windows 11 i unikające ograniczeń paczek Microsoft Store.',
    instructions:
      'Używaj składni PowerShell 7 (pwsh.exe MSI), ścieżek Windows z pojedynczym apostrofem i ograniczenia zapisu wyłącznie do katalogu roboczego projektu (icacls).',
    enabled: true,
    builtIn: true,
  },
  {
    id: 'skill-diff-review',
    slug: 'unified-diff-reviewer',
    name: 'Recenzja Git Diff',
    description: 'Wymaga krótkiego, bezpiecznego diffa i weryfikacji testów przed zatwierdzeniem zmian.',
    instructions:
      'Zawsze oddzielaj małe zmiany w osobnym wątku worktree, podawaj ujednolicony diff i proponuj komendę testową przed scaleniem.',
    enabled: true,
    builtIn: true,
  },
  {
    id: 'skill-dotnet-audit',
    slug: 'dotnet10-strata-check',
    name: 'Weryfikacja .NET 10 i Strata',
    description: 'Kontroluje spójność modułów ItachiCore/ItachiSpatial oraz lokalnego API Strata /v1.',
    instructions:
      'Przy zmianach w projekcie sprawdź zgodność endpointu http://127.0.0.1:47831/v1, kodów z cues.json i testów jednostkowych.',
    enabled: false,
    builtIn: true,
  },
];

export const INITIAL_CODEX_AUTOMATIONS: CodexAutomation[] = [
  {
    id: 'auto-daily-status',
    name: 'Poranny audit repozytorium',
    prompt: 'Sprawdź git status, zaległe diffy i raport bezpieczeństwa SECURITY.md bez modyfikowania plików.',
    schedule: 'weekdays_0830',
    useWorktree: false,
    sandboxMode: 'read_only',
    enabled: true,
    lastRunLabel: 'Zaplanowane · Pn–Pt 08:30',
  },
  {
    id: 'auto-tests-worktree',
    name: 'Testy jednostkowe w worktree',
    prompt: 'Uruchom testy logiki i sprawdź brak błędów TypeScript w izolowanym katalogu worktree.',
    schedule: 'every_6h',
    useWorktree: true,
    sandboxMode: 'workspace_write',
    enabled: true,
    lastRunLabel: 'Co 6 godz. · izolacja ACL',
  },
];

const SAMPLE_HUD_DIFF = `diff --git a/src/components/HudOverlay.tsx b/src/components/HudOverlay.tsx
--- a/src/components/HudOverlay.tsx
+++ b/src/components/HudOverlay.tsx
@@ -549,7 +549,7 @@ export function HudOverlay({
       role="dialog"
       aria-modal="true"
       aria-label="Tryb HUD i sterowania głosowego ITACHI"
-      className="fixed inset-0 z-50 bg-[#070a0f]/95 backdrop-blur-md flex flex-col justify-between p-5 sm:p-8"
+      className="fixed inset-0 z-50 bg-[#070a0f] flex flex-col justify-between p-5 sm:p-8"
     >
       {/* Top bar inside HUD */}
       <div className="flex items-center justify-between gap-4 max-w-5xl w-full mx-auto">`;

const SAMPLE_VOICE_DIFF = `diff --git a/server.ts b/server.ts
--- a/server.ts
+++ b/server.ts
@@ -162,6 +162,9 @@ app.post('/api/tts', async (req, res) => {
   const rawModelId = typeof body.modelId === 'string' ? body.modelId.trim() : DEFAULT_MODEL_ID;
   const modelId = ALLOWED_MODELS.has(rawModelId) ? rawModelId : DEFAULT_MODEL_ID;
 
+  // Wymuszamy jezyk polski dla modelu Flash v2.5 (oszczedny tryb 0.5 kredytu/znak)
+  if (modelId === 'eleven_flash_v2_5') payload.language_code = 'pl';
+
   const endpoint = \`https://api.elevenlabs.io/v1/text-to-speech/\${encodeURIComponent(rawVoiceId)}\`;`;

export const INITIAL_CODEX_THREADS: CodexThread[] = [
  {
    id: 'thread-hud-polish',
    projectId: 'proj-itachi-desktop',
    title: 'Animacja oka i tło trybu HUD',
    projectPath: 'C:\\Users\\Jacek\\ITACHI',
    branch: 'codex/hud-eye-gaze',
    mode: 'worktree',
    shell: 'pwsh',
    sandboxMode: 'workspace_write',
    status: 'waiting_review',
    pinned: true,
    updatedAt: 'Dziś · 09:51',
    diffText: SAMPLE_HUD_DIFF,
    reviewComments: [
      {
        id: 'rc-1',
        filePath: 'src/components/HudOverlay.tsx',
        lineNumber: 552,
        side: 'add',
        text: 'Dobra zmiana — bez backdrop-blur zniknęło przenikanie tekstu w tle i spada obciążenie CPU.',
        createdAt: '09:52',
      },
    ],
    diffDecision: 'pending',
    attachments: [],
    messages: [
      {
        id: 'cm-1',
        role: 'user',
        content: 'Sprawdź w izolowanym worktree dlaczego w tle HUD przebijał tekst ze strony głównej.',
        timestamp: '09:49',
        source: 'codex_local',
      },
      {
        id: 'cm-2',
        role: 'assistant',
        content:
          'Przygotowałem minimalny diff w HudOverlay.tsx — zamiana półprzezroczystego tła z backdrop-blur na jednolite #070a0f eliminuje przenikanie i przyspiesza rysowanie na CPU. Patch czeka w zakładce „Diff i recenzja”.',
        timestamp: '09:51',
        source: 'codex_local',
      },
    ],
  },
  {
    id: 'thread-voice-pl',
    projectId: 'proj-itachi-desktop',
    title: 'Integracja ElevenLabs PL (Matilda)',
    projectPath: 'C:\\Users\\Jacek\\ITACHI',
    branch: 'codex/elevenlabs-pl',
    mode: 'local',
    shell: 'pwsh',
    sandboxMode: 'read_only',
    status: 'active',
    updatedAt: 'Dziś · 09:58',
    diffText: SAMPLE_VOICE_DIFF,
    reviewComments: [],
    diffDecision: 'pending',
    attachments: [],
    messages: [
      {
        id: 'cm-3',
        role: 'user',
        content: 'Utrzymaj wymuszenie language_code: pl i klucz wyłącznie po stronie serwera.',
        timestamp: '09:56',
        source: 'codex_local',
      },
      {
        id: 'cm-4',
        role: 'assistant',
        content:
          'Proxy /api/tts korzysta wyłącznie z ELEVENLABS_API_KEY po stronie serwera, waliduje voiceId i wymusza polski model eleven_flash_v2_5 (0,5 kredytu/znak).',
        timestamp: '09:58',
        source: 'codex_local',
      },
    ],
  },
  {
    id: 'thread-win11-cleanup',
    projectId: 'proj-win11-scripts',
    title: 'Audyt PowerShell 7 MSI i ACL',
    projectPath: 'C:\\Users\\Jacek\\Projects\\win11-tools',
    branch: 'codex/pwsh-acl-check',
    mode: 'local',
    shell: 'pwsh',
    sandboxMode: 'read_only',
    status: 'active',
    updatedAt: 'Wczoraj · 18:20',
    diffText: '',
    reviewComments: [],
    diffDecision: 'pending',
    attachments: [],
    messages: [
      {
        id: 'cm-5',
        role: 'assistant',
        content:
          'Nowy czat dla projektu „Narzędzia Windows 11”. Możesz włączyć przełącznik „Web”, aby wyszukać aktualną dokumentację Microsoft PowerShell 7 lub uruchomić weryfikację w zakładce „Sandbox i automatyzacje”.',
        timestamp: '18:20',
        source: 'codex_local',
      },
    ],
  },
];
