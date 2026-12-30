import { useEffect, useState } from 'react';
import { Check, Download, FileCode2, Mic2, Pencil, Plus, Square, Terminal, Trash2, Volume2, VolumeX, X } from 'lucide-react';
import { GREETING_MEMORY_ID } from '../data/projectAudit';
import {
  CURATED_ELEVENLABS_FEMALE_VOICES,
  findCuratedVoice,
  type ElevenLabsModelId,
} from '../data/elevenlabsVoices';
import {
  CLOUD_RELAY_ENDPOINTS,
  INTEGRATIONS_MATRIX,
  NATIVE_MODULES,
  ORIGINAL_HOTKEYS,
  SOUND_PREVIEW_LIST,
} from '../data/originalArchitecture';
import type { AutonomyMode, MemoryRecord, RoutineConfig, TaskItem } from '../types/itachi';
import { evaluateActionPermission } from '../utils/security';
import { playSoundCue } from '../utils/sound';
import {
  fetchElevenLabsVoices,
  speakWithElevenLabsOrFallback,
  stopSpeaking,
  type ElevenLabsRemoteVoice,
} from '../utils/voice';
import {
  getElectronInstallerBat,
  getWindowsLauncherBat,
  triggerTextDownload,
} from '../utils/windowsInstaller';
import type { UpdateCheckResult, UpdaterStatus } from '../utils/updater';
import { UpdatePanel } from './UpdatePanel';

interface ControlCenterViewProps {
  autonomyMode: AutonomyMode;
  onChangeAutonomyMode: (mode: AutonomyMode) => void;
  routine: RoutineConfig;
  onUpdateRoutine: (next: RoutineConfig) => void;
  tasks: TaskItem[];
  onAddTask: (task: TaskItem) => void;
  onUpdateTaskStatus: (id: string, status: TaskItem['status']) => void;
  onDeleteTask: (id: string) => void;
  memories: MemoryRecord[];
  onAddMemory: (record: MemoryRecord) => void;
  onUpdateMemory: (id: string, patch: { title: string; content: string; category: MemoryRecord['category'] }) => void;
  onToggleMemoryConfirm: (id: string) => void;
  onDeleteMemory: (id: string) => void;
  onExportBackup: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  masterVolume: number;
  onChangeMasterVolume: (vol: number) => void;
  elevenLabsConfigured: boolean;
  elevenLabsVoiceId: string;
  elevenLabsModelId: ElevenLabsModelId;
  onChangeElevenLabsVoiceId: (voiceId: string) => void;
  onChangeElevenLabsModelId: (modelId: ElevenLabsModelId) => void;
  updaterStatus: UpdaterStatus;
  updateCheckResult: UpdateCheckResult | null;
  onUpdaterStatusChange: (next: UpdaterStatus) => void;
  onUpdateCheckResultChange: (next: UpdateCheckResult | null) => void;
}

const CATEGORY_LABEL: Record<MemoryRecord['category'], string> = {
  preference: 'Preferencja',
  hardware: 'Sprzęt',
  project: 'Projekt',
  decision: 'Decyzja',
  security: 'Bezpieczeństwo',
};

const ACTION_TYPE_LABEL: Record<TaskItem['actionType'], string> = {
  read_only: 'Tylko odczyt',
  draft_local: 'Szkic lokalny',
  open_app: 'Uruchomienie aplikacji',
  file_write: 'Zapis pliku',
  external_send: 'Wysyłka zewnętrzna',
  system_shutdown: 'Wyłączenie komputera',
};

export function ControlCenterView({
  autonomyMode,
  onChangeAutonomyMode,
  routine,
  onUpdateRoutine,
  tasks,
  onAddTask,
  onUpdateTaskStatus,
  onDeleteTask,
  memories,
  onAddMemory,
  onUpdateMemory,
  onToggleMemoryConfirm,
  onDeleteMemory,
  onExportBackup,
  soundEnabled,
  onToggleSound,
  masterVolume,
  onChangeMasterVolume,
  elevenLabsConfigured,
  elevenLabsVoiceId,
  elevenLabsModelId,
  onChangeElevenLabsVoiceId,
  onChangeElevenLabsModelId,
  updaterStatus,
  updateCheckResult,
  onUpdaterStatusChange,
  onUpdateCheckResultChange,
}: ControlCenterViewProps) {
  const [taskTitle, setTaskTitle] = useState('');
  const [taskType, setTaskType] = useState<TaskItem['actionType']>('read_only');
  const [memTitle, setMemTitle] = useState('');
  const [memContent, setMemContent] = useState('');
  const [memCategory, setMemCategory] = useState<MemoryRecord['category']>('decision');
  const [editingMemId, setEditingMemId] = useState<string | null>(null);
  const [editMemTitle, setEditMemTitle] = useState('');
  const [editMemContent, setEditMemContent] = useState('');
  const [editMemCategory, setEditMemCategory] = useState<MemoryRecord['category']>('preference');
  const [remoteVoices, setRemoteVoices] = useState<ElevenLabsRemoteVoice[]>([]);
  const [testingVoice, setTestingVoice] = useState(false);
  const [voiceTestNote, setVoiceTestNote] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      stopSpeaking();
    };
  }, []);

  useEffect(() => {
    if (!elevenLabsConfigured) {
      setRemoteVoices([]);
      return;
    }
    let active = true;
    void fetchElevenLabsVoices().then((res) => {
      if (active && res.voices.length > 0) {
        setRemoteVoices(res.voices);
      }
    });
    return () => {
      active = false;
    };
  }, [elevenLabsConfigured]);

  const curatedIds = new Set(CURATED_ELEVENLABS_FEMALE_VOICES.map((v) => v.id));
  const extraAccountVoices = remoteVoices.filter((v) => !curatedIds.has(v.id));
  const activeVoice = findCuratedVoice(elevenLabsVoiceId);

  const handleTestVoice = () => {
    if (testingVoice) {
      stopSpeaking();
      setTestingVoice(false);
      return;
    }
    setVoiceTestNote(null);
    setTestingVoice(true);
    const sample =
      'Cześć, jestem Magda. Twoja lokalna asystentka jest gotowa i mogę odpowiadać po polsku naturalnym głosem.';
    void speakWithElevenLabsOrFallback(sample, {
      voiceId: elevenLabsVoiceId,
      modelId: elevenLabsModelId,
      stability: activeVoice.stability,
      similarityBoost: activeVoice.similarityBoost,
      style: activeVoice.style,
      speed: activeVoice.speed,
      volume: Math.max(0.25, masterVolume),
      preferElevenLabs: elevenLabsConfigured,
      onStart: (provider) => {
        setVoiceTestNote(
          provider === 'elevenlabs'
            ? `Odtwarzanie przez ElevenLabs (${activeVoice.name} · ${elevenLabsModelId}).`
            : 'Odtwarzanie głosem przeglądarki (brak skonfigurowanego ELEVENLABS_API_KEY po stronie serwera).'
        );
      },
      onFallbackNotice: (msg) => setVoiceTestNote(msg),
      onEnd: () => setTestingVoice(false),
      onError: (_code, msg) => {
        setTestingVoice(false);
        setVoiceTestNote(
          msg ||
            (elevenLabsConfigured
              ? 'Nie udało się odtworzyć próbki głosowej.'
              : 'Brak głosu systemowego i klucza ELEVENLABS_API_KEY w Settings → Secrets.')
        );
      },
    }).then((started) => {
      if (!started) setTestingVoice(false);
    });
  };

  const handleCreateTask = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = taskTitle.trim();
    if (!clean) return;
    const perm = evaluateActionPermission(taskType, autonomyMode, routine.autoShutdownAllowed);
    onAddTask({
      id: `task-${Date.now()}`,
      title: clean,
      description: perm.reason,
      actionType: taskType,
      riskLevel: perm.riskLevel,
      status: perm.requiresApproval
        ? taskType === 'system_shutdown' && !routine.autoShutdownAllowed
          ? 'blocked'
          : 'waiting_approval'
        : 'queued',
      createdAt: new Intl.DateTimeFormat('pl-PL', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date()),
      source: 'user',
      requiresApproval: perm.requiresApproval,
    });
    setTaskTitle('');
  };

  const handleCreateMemory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!memTitle.trim() || !memContent.trim()) return;
    onAddMemory({
      id: `mem-${Date.now()}`,
      title: memTitle.trim(),
      content: memContent.trim(),
      category: memCategory,
      confirmed: true,
      updatedAt: new Date().toISOString().slice(0, 10),
    });
    setMemTitle('');
    setMemContent('');
  };

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <h1 className="text-2xl font-bold tracking-tight text-[#f1f5f9]">
            Uprawnienia, harmonogram i pamięć lokalna
          </h1>
          <p className="text-sm text-[#94a3b8] max-w-3xl">
            Wszystkie ustawienia, zadania i wpisy pamięci są zapisywane wyłącznie lokalnie w Twojej przeglądarce. Akcje ryzykowne zawsze wymagają świadomej zgody.
          </p>
        </div>
        <button
          type="button"
          onClick={onExportBackup}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[#2e3c4f] text-sm font-medium text-[#e2e8f0] hover:bg-[#172130] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-4 h-4" aria-hidden="true" />
          Eksportuj kopię JSON
        </button>
      </header>

      {/* Autonomy & routine */}
      <section className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-stretch">
        <div className="bg-[#111720] border border-[#212b38] rounded-xl p-6 space-y-5">
          <h2 className="text-base font-semibold text-[#f1f5f9]">Tryb autonomii i blokady</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {(
              [
                { id: 'observer', label: 'Obserwator', desc: 'Tylko analiza i podpowiedzi' },
                { id: 'balanced', label: 'Zrównoważony', desc: 'Bezpieczne akcje lokalne' },
                { id: 'autonomous', label: 'Autonomiczny', desc: 'Zatwierdzone zadania lokalne' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeAutonomyMode(opt.id)}
                aria-pressed={autonomyMode === opt.id}
                className={`text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                  autonomyMode === opt.id
                    ? 'bg-[#172130] border-sky-500/70 text-[#f1f5f9]'
                    : 'bg-[#0b0f14] border-[#212b38] text-[#94a3b8] hover:border-[#2e3c4f]'
                }`}
              >
                <p className="text-sm font-semibold">{opt.label}</p>
                <p className="text-xs text-[#94a3b8] mt-1">{opt.desc}</p>
              </button>
            ))}
          </div>

          <div className="space-y-3 pt-3 border-t border-[#212b38] text-sm">
            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <p className="font-medium text-[#e2e8f0]">Tryb cichy (nie przerywaj nagrywania)</p>
                <p className="text-xs text-[#94a3b8]">Wycisza powiadomienia i proaktywne komunikaty.</p>
              </div>
              <input
                type="checkbox"
                checked={routine.quietMode}
                onChange={(e) => onUpdateRoutine({ ...routine, quietMode: e.target.checked })}
                className="mt-1 accent-sky-500"
              />
            </label>

            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <p className="font-medium text-[#e2e8f0]">Zezwalaj na kolejkowanie wyłączania PC</p>
                <p className="text-xs text-[#94a3b8]">
                  Nawet po włączeniu akcja wymaga ręcznego kliknięcia „Zatwierdź”.
                </p>
              </div>
              <input
                type="checkbox"
                checked={routine.autoShutdownAllowed}
                onChange={(e) => onUpdateRoutine({ ...routine, autoShutdownAllowed: e.target.checked })}
                className="mt-1 accent-sky-500"
              />
            </label>
          </div>
        </div>

        <div className="bg-[#111720] border border-[#212b38] rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-[#f1f5f9]">Rytm dnia (Europe/Warsaw)</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            <div className="space-y-1">
              <label htmlFor="rt-pstart" className="block text-xs text-[#94a3b8]">Czas prywatny od</label>
              <input
                id="rt-pstart"
                type="time"
                value={routine.personalStart}
                onChange={(e) => onUpdateRoutine({ ...routine, personalStart: e.target.value })}
                className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-sm font-mono tabular-nums text-[#f1f5f9]"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="rt-pend" className="block text-xs text-[#94a3b8]">Czas prywatny do</label>
              <input
                id="rt-pend"
                type="time"
                value={routine.personalEnd}
                onChange={(e) => onUpdateRoutine({ ...routine, personalEnd: e.target.value })}
                className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-sm font-mono tabular-nums text-[#f1f5f9]"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="rt-work" className="block text-xs text-[#94a3b8]">Start pracy</label>
              <input
                id="rt-work"
                type="time"
                value={routine.workStart}
                onChange={(e) => onUpdateRoutine({ ...routine, workStart: e.target.value })}
                className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-sm font-mono tabular-nums text-[#f1f5f9]"
              />
            </div>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-[#212b38]">
            <label htmlFor="rt-discipline" className="block text-xs text-[#94a3b8]">
              Przypomnienia o skupieniu
            </label>
            <select
              id="rt-discipline"
              value={routine.disciplineMode}
              onChange={(e) =>
                onUpdateRoutine({
                  ...routine,
                  disciplineMode: e.target.value as RoutineConfig['disciplineMode'],
                })
              }
              className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-sm text-[#f1f5f9]"
            >
              <option value="disabled">Wyłączone</option>
              <option value="gentle">Delikatne przypomnienia</option>
              <option value="contextual">Kontekstowe (z wyjaśnieniem)</option>
            </select>
          </div>
          <p className="text-xs text-[#64748b]">
            Strefa czasowa: {routine.timezone} · Limit wydatków chmurowych: 0 PLN
          </p>
        </div>
      </section>

      {/* Task Queue */}
      <section className="bg-[#111720] border border-[#212b38] rounded-xl p-6 space-y-5">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-[#f1f5f9]">Kolejka zadań i brama zatwierdzeń</h2>
          <p className="text-xs text-[#94a3b8]">
            Każde nowe zadanie jest automatycznie oceniane pod kątem uprawnień przed wykonaniem.
          </p>
        </div>

        <form onSubmit={handleCreateTask} className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <label htmlFor="new-task-title" className="sr-only">Nazwa nowego zadania</label>
          <input
            id="new-task-title"
            type="text"
            value={taskTitle}
            onChange={(e) => setTaskTitle(e.target.value)}
            placeholder="Opisz nowe zadanie..."
            className="md:col-span-6 rounded-lg bg-[#0b0f14] border border-[#212b38] px-3.5 py-2 text-sm text-[#f1f5f9] focus:outline-none focus:border-sky-500"
          />
          <label htmlFor="new-task-type" className="sr-only">Typ uprawnień zadania</label>
          <select
            id="new-task-type"
            value={taskType}
            onChange={(e) => setTaskType(e.target.value as TaskItem['actionType'])}
            className="md:col-span-4 rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-sm text-[#f1f5f9]"
          >
            {Object.entries(ACTION_TYPE_LABEL).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={!taskTitle.trim()}
            className="md:col-span-2 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-sky-500 text-[#07111a] text-sm font-semibold hover:bg-sky-400 disabled:opacity-45 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Dodaj
          </button>
        </form>

        <div className="divide-y divide-[#212b38] border border-[#212b38] rounded-lg bg-[#0b0f14]">
          {tasks.length === 0 ? (
            <p className="p-6 text-sm text-[#94a3b8] text-center">Brak zadań w kolejce.</p>
          ) : (
            tasks.map((task) => (
              <div key={task.id} className="p-4 flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1 min-w-0 flex-1">
                  <p className="text-sm font-medium text-[#f1f5f9]">{task.title}</p>
                  <p className="text-xs text-[#94a3b8]">{task.description}</p>
                  <p className="text-xs text-[#64748b] font-mono tabular-nums">
                    {ACTION_TYPE_LABEL[task.actionType]} · {task.createdAt} ·{' '}
                    {task.status === 'waiting_approval'
                      ? 'Czeka na zgodę'
                      : task.status === 'blocked'
                        ? 'Zablokowane'
                        : task.status === 'succeeded'
                          ? 'Wykonane'
                          : task.status === 'cancelled'
                            ? 'Anulowane'
                            : 'W kolejce'}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {(task.status === 'waiting_approval' || task.status === 'queued') && (
                    <button
                      type="button"
                      onClick={() => onUpdateTaskStatus(task.id, 'succeeded')}
                      aria-label={`Zatwierdź i wykonaj zadanie ${task.title}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-emerald-800/80 text-xs font-medium text-emerald-300 hover:bg-emerald-950/40 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      Zatwierdź
                    </button>
                  )}
                  {task.status !== 'cancelled' && task.status !== 'succeeded' && (
                    <button
                      type="button"
                      onClick={() => onUpdateTaskStatus(task.id, 'cancelled')}
                      aria-label={`Anuluj zadanie ${task.title}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#2e3c4f] text-xs font-medium text-[#cbd5e1] hover:bg-[#172130] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                      Anuluj
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDeleteTask(task.id)}
                    aria-label={`Usuń zadanie ${task.title}`}
                    className="p-1.5 rounded-md text-[#64748b] hover:text-red-400 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Local Memory */}
      <section className="bg-[#111720] border border-[#212b38] rounded-xl p-6 space-y-5">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-[#f1f5f9]">Pamięć trwała lokalnego agenta</h2>
          <p className="text-xs text-[#94a3b8]">
            Potwierdzone wpisy są dołączane do kontekstu podczas rozmowy z lokalnym modelem AI.
          </p>
        </div>

        <form onSubmit={handleCreateMemory} className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <label htmlFor="mem-title" className="sr-only">Tytuł wpisu pamięci</label>
          <input
            id="mem-title"
            type="text"
            value={memTitle}
            onChange={(e) => setMemTitle(e.target.value)}
            placeholder="Tytuł (np. Priorytet tygodnia)"
            className="md:col-span-3 rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-sm text-[#f1f5f9]"
          />
          <label htmlFor="mem-content" className="sr-only">Treść wpisu pamięci</label>
          <input
            id="mem-content"
            type="text"
            value={memContent}
            onChange={(e) => setMemContent(e.target.value)}
            placeholder="Treść decyzji lub preferencji..."
            className="md:col-span-5 rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-sm text-[#f1f5f9]"
          />
          <label htmlFor="mem-cat" className="sr-only">Kategoria wpisu</label>
          <select
            id="mem-cat"
            value={memCategory}
            onChange={(e) => setMemCategory(e.target.value as MemoryRecord['category'])}
            className="md:col-span-2 rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-sm text-[#f1f5f9]"
          >
            {Object.entries(CATEGORY_LABEL).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={!memTitle.trim() || !memContent.trim()}
            className="md:col-span-2 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg border border-[#2e3c4f] text-sm font-medium text-[#f1f5f9] hover:bg-[#172130] disabled:opacity-45 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Zapisz
          </button>
        </form>

        <div className="divide-y divide-[#212b38]">
          {memories.map((mem) => {
            const isEditing = editingMemId === mem.id;
            const isGreeting = mem.id === GREETING_MEMORY_ID;

            return (
              <div key={mem.id} className="py-3.5 space-y-2.5">
                {isEditing ? (
                  <div className="rounded-lg bg-[#0b0f14] border border-sky-500/50 p-3.5 space-y-2.5">
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                      <input
                        type="text"
                        aria-label="Edytuj tytuł wpisu pamięci"
                        value={editMemTitle}
                        onChange={(e) => setEditMemTitle(e.target.value)}
                        className="md:col-span-4 rounded-lg bg-[#111720] border border-[#212b38] px-3 py-1.5 text-sm text-[#f1f5f9] focus:outline-none focus:border-sky-500"
                      />
                      <select
                        aria-label="Edytuj kategorię wpisu pamięci"
                        value={editMemCategory}
                        onChange={(e) => setEditMemCategory(e.target.value as MemoryRecord['category'])}
                        className="md:col-span-3 rounded-lg bg-[#111720] border border-[#212b38] px-3 py-1.5 text-sm text-[#f1f5f9]"
                      >
                        {Object.entries(CATEGORY_LABEL).map(([id, label]) => (
                          <option key={id} value={id}>
                            {label}
                          </option>
                        ))}
                      </select>
                      <div className="md:col-span-5 flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (!editMemTitle.trim() || !editMemContent.trim()) return;
                            onUpdateMemory(mem.id, {
                              title: editMemTitle.trim(),
                              content: editMemContent.trim(),
                              category: editMemCategory,
                            });
                            setEditingMemId(null);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500 text-[#07111a] text-xs font-semibold hover:bg-sky-400 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          Zapisz zmiany
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingMemId(null)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#2e3c4f] text-xs text-[#cbd5e1] hover:bg-[#172130] cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                          Anuluj
                        </button>
                      </div>
                    </div>
                    <textarea
                      rows={2}
                      aria-label="Edytuj treść wpisu pamięci"
                      value={editMemContent}
                      onChange={(e) => setEditMemContent(e.target.value)}
                      className="w-full rounded-lg bg-[#111720] border border-[#212b38] px-3 py-2 text-xs text-[#f1f5f9] focus:outline-none focus:border-sky-500 resize-y"
                    />
                    {isGreeting && (
                      <p className="text-[11px] text-[#64748b]">
                        Podpowiedź: możesz użyć zmiennej <code className="text-sky-300">{'{pora_dnia}'}</code> („Dzień dobry” / „Dobry wieczór”). Po powitaniu Magda automatycznie sprawdzi kolejkę zadań i odczyta ją na głos.
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1 flex-1 min-w-0">
                      <p className="text-sm font-medium text-[#f1f5f9]">
                        {mem.title}
                        <span className="ml-2 text-xs font-normal text-[#64748b]">
                          · {CATEGORY_LABEL[mem.category]} · {mem.updatedAt}
                        </span>
                      </p>
                      <p className="text-xs text-[#94a3b8]">{mem.content}</p>
                      {isGreeting && (
                        <p className="text-[11px] text-sky-400/90">
                          Aktywne powitanie głosowe wyłącznie po przejściu do okna czatu HUD + automatyczne sprawdzanie listy zadań.
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingMemId(mem.id);
                          setEditMemTitle(mem.title);
                          setEditMemContent(mem.content);
                          setEditMemCategory(mem.category);
                        }}
                        aria-label={`Edytuj wpis pamięci ${mem.title}`}
                        className="inline-flex items-center gap-1 text-xs font-medium text-sky-400 hover:text-sky-300 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        Edytuj
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleMemoryConfirm(mem.id)}
                        className={`text-xs font-medium cursor-pointer ${
                          mem.confirmed ? 'text-emerald-400' : 'text-[#64748b] hover:text-[#cbd5e1]'
                        }`}
                      >
                        {mem.confirmed ? 'Aktywny w kontekście' : 'Nieaktywny'}
                      </button>
                      {!isGreeting && (
                        <button
                          type="button"
                          onClick={() => onDeleteMemory(mem.id)}
                          aria-label={`Usuń wpis pamięci ${mem.title}`}
                          className="p-1 text-[#64748b] hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* GitHub 1-click Auto-Update */}
      <UpdatePanel
        status={updaterStatus}
        checkResult={updateCheckResult}
        onStatusChange={onUpdaterStatusChange}
        onCheckResultChange={onUpdateCheckResultChange}
      />

      {/* Windows 11 One-Time Installer Kit */}
      <section className="bg-[#111720] border border-[#212b38] rounded-xl p-6 space-y-4">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-[#f1f5f9]">
            Jednorazowy instalator .exe dla Windows 11
          </h2>
          <p className="text-xs text-[#94a3b8] leading-relaxed max-w-3xl">
            Rdzeń aplikacji desktopowej budujesz na Windows 11 tylko raz — późniejsze zmiany w panelu i funkcjach pobierasz już jednym kliknięciem z GitHub powyżej.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => triggerTextDownload('buduj-instalator-magda.bat', getElectronInstallerBat())}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[#2e3c4f] text-sm font-medium text-[#e2e8f0] hover:bg-[#172130] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileCode2 className="w-4 h-4" aria-hidden="true" />
            Pobierz kreator .exe (.bat)
          </button>
          <button
            type="button"
            onClick={() => triggerTextDownload('start-magda-strata.bat', getWindowsLauncherBat())}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[#2e3c4f] text-sm font-medium text-[#e2e8f0] hover:bg-[#172130] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Terminal className="w-4 h-4" aria-hidden="true" />
            Pobierz starter Strata (.bat)
          </button>
        </div>

        <pre className="p-3.5 rounded-lg bg-[#0b0f14] border border-[#212b38] text-xs text-[#cbd5e1] overflow-x-auto">
          <code>npm.cmd run build &amp;&amp; npx.cmd --yes electron-builder --win --config electron-builder.json</code>
        </pre>
      </section>

      {/* Original ITACHI 0.9.0 Audio & Hotkeys */}
      <section className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-stretch">
        <div className="bg-[#111720] border border-[#212b38] rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-[#f1f5f9]">
                Audio v2 (18 oryginalnych plików .wav)
              </h2>
              <p className="text-xs text-[#94a3b8]">
                Ścieżki 48 kHz stereo z Twojego ITACHI 0.9.0 zsynchronizowane z cues.json i głośnością z spatial.log.
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleSound}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#2e3c4f] text-xs font-medium text-[#e2e8f0] hover:bg-[#172130] whitespace-nowrap cursor-pointer"
            >
              {soundEnabled && !routine.quietMode ? (
                <Volume2 className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
              ) : (
                <VolumeX className="w-3.5 h-3.5 text-[#64748b]" aria-hidden="true" />
              )}
              {routine.quietMode ? 'Tryb cichy' : soundEnabled ? 'Włączony' : 'Wyciszony'}
            </button>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[#94a3b8]">
              <label htmlFor="master-volume">Głośność ogólna</label>
              <span className="font-mono tabular-nums text-[#e2e8f0]">{Math.round(masterVolume * 100)}%</span>
            </div>
            <input
              id="master-volume"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={masterVolume}
              onChange={(e) => onChangeMasterVolume(Number(e.target.value))}
              className="w-full accent-sky-500 cursor-pointer"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {SOUND_PREVIEW_LIST.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => playSoundCue(item.id, true, masterVolume > 0 ? masterVolume : 0.7)}
                className="text-left px-3 py-2 rounded-lg bg-[#0b0f14] border border-[#212b38] hover:border-[#2e3c4f] transition-colors cursor-pointer"
              >
                <p className="text-xs font-medium text-[#e2e8f0] truncate">{item.label}</p>
                <p className="text-[11px] font-mono tabular-nums text-[#64748b] mt-0.5">{item.duration}</p>
              </button>
            ))}
          </div>
        </div>

        <div className="bg-[#111720] border border-[#212b38] rounded-xl p-6 space-y-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-[#f1f5f9]">
              Skróty klawiszowe (spatial.log i SECURITY.md)
            </h2>
            <p className="text-xs text-[#94a3b8]">
              Działają bezpośrednio w tym panelu — <kbd className="text-[#e2e8f0]">Ctrl+Alt+End</kbd> natychmiast zatrzymuje system.
            </p>
          </div>
          <div className="divide-y divide-[#212b38]">
            {ORIGINAL_HOTKEYS.map((hk) => (
              <div key={hk.combo} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-4 text-xs">
                <span className="text-[#e2e8f0]">{hk.label}</span>
                <kbd className="px-2 py-0.5 rounded bg-[#0b0f14] border border-[#212b38] text-[#cbd5e1] whitespace-nowrap shrink-0">
                  {hk.combo}
                </kbd>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ElevenLabs Polish Female Voice */}
      <section className="bg-[#111720] border border-[#212b38] rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-base font-semibold text-[#f1f5f9]">
                Głos polski kobiecy (ElevenLabs)
              </h2>
              <span
                className={`text-xs font-medium ${
                  elevenLabsConfigured ? 'text-emerald-400' : 'text-amber-300'
                }`}
              >
                {elevenLabsConfigured
                  ? '· Aktywny na serwerze'
                  : '· Oczekuje na ELEVENLABS_API_KEY w sekretach'}
              </span>
            </div>
            <p className="text-xs text-[#94a3b8] max-w-3xl leading-relaxed">
              Domyślnie wybrany jest głos <span className="text-[#e2e8f0] font-medium">Matilda</span> (ciepły, lekko niski alt brzmiący znacznie mniej generycznie niż typowi lektorzy).
              Klucz API przechowujemy wyłącznie po stronie serwera (<code className="text-[#e2e8f0]">Settings → Secrets → ELEVENLABS_API_KEY</code>), bez wpisywania go w przeglądarce.
            </p>
          </div>

          <button
            type="button"
            onClick={handleTestVoice}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              testingVoice
                ? 'border border-red-800/80 text-red-300 hover:bg-red-950/40'
                : 'bg-sky-500 text-[#07111a] hover:bg-sky-400'
            }`}
          >
            {testingVoice ? (
              <>
                <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                Zatrzymaj test
              </>
            ) : (
              <>
                <Mic2 className="w-3.5 h-3.5" aria-hidden="true" />
                Przetestuj głos po polsku
              </>
            )}
          </button>
        </div>

        <div className="divide-y divide-[#212b38] border border-[#212b38] rounded-lg bg-[#0b0f14] overflow-hidden">
          {CURATED_ELEVENLABS_FEMALE_VOICES.map((voice) => {
            const selected = elevenLabsVoiceId === voice.id;
            return (
              <button
                key={voice.id}
                type="button"
                aria-pressed={selected}
                onClick={() => onChangeElevenLabsVoiceId(voice.id)}
                className={`w-full text-left px-4 py-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 transition-colors cursor-pointer ${
                  selected
                    ? 'bg-[#172130] text-[#f1f5f9]'
                    : 'hover:bg-[#111824] text-[#cbd5e1]'
                }`}
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="text-xs font-semibold text-[#f1f5f9]">{voice.labelPl}</p>
                  <p className="text-[11px] text-[#94a3b8] leading-relaxed">{voice.tonePl}</p>
                </div>
                <span
                  className={`text-xs font-medium whitespace-nowrap shrink-0 ${
                    selected ? 'text-sky-400' : 'text-[#64748b]'
                  }`}
                >
                  {selected ? 'Wybrany' : 'Wybierz'}
                </span>
              </button>
            );
          })}
        </div>

        {extraAccountVoices.length > 0 && (
          <div className="space-y-1.5 pt-2 border-t border-[#212b38]">
            <label htmlFor="eleven-extra-voice" className="block text-xs text-[#94a3b8]">
              Dodatkowe głosy kobiece z Twojego konta ElevenLabs
            </label>
            <select
              id="eleven-extra-voice"
              value={extraAccountVoices.some((v) => v.id === elevenLabsVoiceId) ? elevenLabsVoiceId : ''}
              onChange={(e) => {
                if (e.target.value) onChangeElevenLabsVoiceId(e.target.value);
              }}
              className="w-full sm:max-w-sm rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs text-[#f1f5f9]"
            >
              <option value="">Wybierz z konta...</option>
              {extraAccountVoices.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} ({v.category})
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-[#212b38]">
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Model syntezy ElevenLabs">
            {(
              [
                {
                  id: 'eleven_flash_v2_5',
                  label: 'Flash v2.5 · PL (0,5 kredytu/znak)',
                },
                {
                  id: 'eleven_multilingual_v2',
                  label: 'Multilingual v2 · PL (pełna barwa)',
                },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={elevenLabsModelId === opt.id}
                onClick={() => onChangeElevenLabsModelId(opt.id)}
                className={`px-3 py-1.5 rounded-md border text-xs font-medium transition-colors cursor-pointer ${
                  elevenLabsModelId === opt.id
                    ? 'bg-[#172130] border-sky-500/70 text-[#f1f5f9]'
                    : 'bg-[#0b0f14] border-[#212b38] text-[#94a3b8] hover:text-[#e2e8f0]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <p className="text-[11px] font-mono text-[#64748b]">
            language_code: pl · limit: 1200 znaków · 24 zap./min
          </p>
        </div>

        {voiceTestNote && (
          <p className="text-xs text-amber-300">{voiceTestNote}</p>
        )}
      </section>

      {/* Integrations & Cloudflare relay node */}
      <section className="bg-[#111720] border border-[#212b38] rounded-xl p-6 space-y-6">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-[#f1f5f9]">
            Integracje i architektura oryginalnego ITACHI 0.9.0
          </h2>
          <p className="text-xs text-[#94a3b8] max-w-3xl">
            Podsumowanie na podstawie INTEGRATIONS.md, plików .deps.json oraz chmurowego przekaźnika itachi-node (Cloudflare Workers + D1).
          </p>
        </div>

        <div className="overflow-x-auto border border-[#212b38] rounded-lg bg-[#0b0f14]">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#212b38] text-[#64748b]">
                <th className="py-2.5 px-4 font-medium">Usługa</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
                <th className="py-2.5 px-4 font-medium">Zakres</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#212b38]">
              {INTEGRATIONS_MATRIX.map((row) => (
                <tr key={row.service} className="align-top">
                  <td className="py-2.5 px-4 font-medium text-[#e2e8f0]">{row.service}</td>
                  <td className={`py-2.5 px-4 whitespace-nowrap font-medium ${
                    row.status === 'active_local'
                      ? 'text-emerald-400'
                      : row.status === 'manual_setup'
                        ? 'text-sky-400'
                        : row.status === 'limited'
                          ? 'text-amber-400'
                          : 'text-[#64748b]'
                  }`}>
                    {row.status === 'active_local'
                      ? 'Aktywne lokalnie'
                      : row.status === 'manual_setup'
                        ? 'Wymaga konfiguracji'
                        : row.status === 'limited'
                          ? 'Ograniczone'
                          : 'Niedostępne'}
                  </td>
                  <td className="py-2.5 px-4 text-[#94a3b8]">{row.scope}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-stretch">
          <div className="flex flex-col gap-3">
            <h3 className="text-sm font-semibold text-[#f1f5f9]">
              Węzeł chmurowy itachi-node (worker.js + D1)
            </h3>
            <div className="flex-1 divide-y divide-[#212b38] border border-[#212b38] rounded-lg bg-[#0b0f14] text-xs flex flex-col justify-between">
              {CLOUD_RELAY_ENDPOINTS.map((ep) => (
                <div key={`${ep.method}-${ep.path}`} className="px-3.5 py-2.5 flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-mono text-[#e2e8f0]">
                      <span className="text-sky-400">{ep.method}</span> {ep.path}
                    </p>
                    <p className="text-[#94a3b8]">{ep.note}</p>
                  </div>
                  <span className="text-[#64748b] whitespace-nowrap shrink-0">{ep.role}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-3">
            <h3 className="text-sm font-semibold text-[#f1f5f9]">
              Moduły natywne Windows 11 (.NET 10 / win-x64)
            </h3>
            <div className="flex-1 divide-y divide-[#212b38] border border-[#212b38] rounded-lg bg-[#0b0f14] text-xs flex flex-col justify-between">
              {NATIVE_MODULES.map((mod) => (
                <div key={mod.name} className="px-3.5 py-2.5 space-y-0.5">
                  <p className="font-medium text-[#e2e8f0]">
                    {mod.name}{' '}
                    <span className="font-mono font-normal text-[#64748b]">· {mod.runtime}</span>
                  </p>
                  <p className="text-[#94a3b8]">{mod.role}</p>
                  <p className="text-[11px] font-mono text-[#64748b]">{mod.keyDeps}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
