import { ArrowRight, Maximize2, ShieldAlert, ShieldCheck } from 'lucide-react';
import { PROJECT_AUDIT_SUMMARY } from '../data/projectAudit';
import type {
  AppView,
  AutonomyMode,
  HardwareProfile,
  LocalAgentConfig,
  ModelRecommendation,
  OpticalMode,
  ResourceProfile,
  TaskItem,
} from '../types/itachi';
import { OpticalCore } from './OpticalCore';

interface OverviewViewProps {
  hardware: HardwareProfile;
  bestModel: ModelRecommendation;
  resourceProfile: ResourceProfile;
  autonomyMode: AutonomyMode;
  agentConfig: LocalAgentConfig;
  agentConnected: boolean;
  availableModelsCount: number;
  opticalMode: OpticalMode;
  onChangeOpticalMode: (mode: OpticalMode) => void;
  tasks: TaskItem[];
  memoriesCount: number;
  emergencyStopped: boolean;
  onNavigate: (view: AppView) => void;
  onOpenSecurityTest: () => void;
  onOpenHud: () => void;
}

const RESOURCE_LABEL: Record<ResourceProfile, string> = {
  eco: 'Oszczędny',
  balanced: 'Zrównoważony',
  performance: 'Wydajność',
  gaming: 'Gry',
  recording: 'Nagrywanie',
  heavy_ai: 'Ciężkie AI',
};

const AUTONOMY_LABEL: Record<AutonomyMode, string> = {
  observer: 'Obserwator',
  balanced: 'Zrównoważony',
  autonomous: 'Autonomiczny',
};

export function OverviewView({
  hardware,
  bestModel,
  resourceProfile,
  autonomyMode,
  agentConfig,
  agentConnected,
  availableModelsCount,
  opticalMode,
  onChangeOpticalMode,
  tasks,
  memoriesCount,
  emergencyStopped,
  onNavigate,
  onOpenSecurityTest,
  onOpenHud,
}: OverviewViewProps) {
  const pendingTasks = tasks.filter((t) => t.status === 'waiting_approval' || t.status === 'queued');
  const blockedTasks = tasks.filter((t) => t.status === 'blocked');

  const rawDate = new Intl.DateTimeFormat('pl-PL', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());
  const todayFormatted = rawDate.charAt(0).toUpperCase() + rawDate.slice(1);

  return (
    <div className="space-y-8">
      {/* Main hero split */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <div className="xl:col-span-8 bg-[#111720] border border-[#212b38] rounded-xl p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-3">
            <p className="text-xs text-[#94a3b8]">{todayFormatted} · Europe/Warsaw · 0 PLN limitu dodatkowego</p>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#f1f5f9]">
              Twoja lokalna asystentka Magda jest gotowa po polsku
            </h1>
            <p className="text-sm sm:text-base text-[#94a3b8] leading-relaxed max-w-2xl">
              Audyt projektu nie wykrył zagrożeń hakerskich ani luk w zależnościach (0 podatności w{' '}
              <span className="font-mono tabular-nums text-[#e2e8f0]">{PROJECT_AUDIT_SUMMARY.checkedPackages}</span>{' '}
              pakietach). Panel używa oryginalnej typografii <span className="text-[#e2e8f0] font-medium">Oxanium / Anek</span>, 18 dźwięków <code className="text-[#e2e8f0]">.wav</code> z <code className="text-[#e2e8f0]">cues.json</code>, reguł bezpieczeństwa <code className="text-[#e2e8f0]">SECURITY.md</code> oraz bezpośredniego połączenia z lokalnym serwerem <span className="text-[#e2e8f0] font-medium">Strata</span> (API <code className="text-sky-300">/v1</code>).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('agent')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-sky-500 text-[#07111a] text-sm font-semibold hover:bg-sky-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Połącz ze Strata
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('hardware')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-[#2e3c4f] text-[#e2e8f0] text-sm font-medium hover:bg-[#172130] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Dostosuj podzespoły
            </button>
            <button
              type="button"
              onClick={onOpenSecurityTest}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium text-[#94a3b8] hover:text-[#f1f5f9] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Zobacz pełny audyt
            </button>
          </div>
        </div>

        {/* Optical Core card */}
        <div className="xl:col-span-4 bg-[#111720] border border-[#212b38] rounded-xl p-6 flex flex-col items-center justify-between gap-5">
          <div className="w-full flex items-center justify-between gap-2 text-xs text-[#94a3b8]">
            <span>Rdzeń optyczny</span>
            <span className={emergencyStopped ? 'text-red-400 font-medium' : 'text-[#e2e8f0]'}>
              {emergencyStopped ? 'Zatrzymany' : agentConnected ? 'Gotowa (lokalnie)' : 'Stan spoczynku'}
            </span>
          </div>

          <OpticalCore
            mode={opticalMode}
            active={agentConnected && !emergencyStopped}
            emergencyStopped={emergencyStopped}
            size={140}
          />

          <div
            className="w-full grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#0b0f14] border border-[#212b38]"
            role="group"
            aria-label="Tryb wizualny rdzenia optycznego"
          >
            {(
              [
                { id: 'standard', label: 'Standard' },
                { id: 'advanced', label: 'Zaawans.' },
                { id: 'minimal', label: 'Neutralny' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeOpticalMode(opt.id)}
                aria-pressed={opticalMode === opt.id}
                className={`px-2 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  opticalMode === opt.id
                    ? 'bg-[#1a2433] text-[#f1f5f9]'
                    : 'text-[#64748b] hover:text-[#cbd5e1]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onOpenHud}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-[#2e3c4f] text-xs font-medium text-[#e2e8f0] hover:bg-[#172130] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
            Uruchom tryb HUD
          </button>
        </div>
      </section>

      {/* 4-column summary strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-[#111720] border border-[#212b38] rounded-xl p-5 space-y-1.5">
          <p className="text-xs text-[#64748b]">Wynik audytu kodu</p>
          <p className="text-2xl font-bold tabular-nums text-emerald-400">
            0 luk
          </p>
          <p className="text-xs text-[#94a3b8]">
            {PROJECT_AUDIT_SUMMARY.checkedPackages} pakietów · {PROJECT_AUDIT_SUMMARY.advisoriesCount} zalecenia ochronne
          </p>
        </div>

        <div className="bg-[#111720] border border-[#212b38] rounded-xl p-5 space-y-1.5">
          <p className="text-xs text-[#64748b]">Twój profil sprzętowy</p>
          <p className="text-lg font-semibold text-[#f1f5f9] truncate" title={hardware.gpuModel}>
            {hardware.vramGb > 0 ? `${hardware.vramGb} GB VRAM` : 'Tylko CPU'} · {hardware.ramGb} GB RAM
          </p>
          <p className="text-xs text-[#94a3b8] truncate">
            {hardware.cpuModel.replace(/^Intel Core\s+/i, '')} · {RESOURCE_LABEL[resourceProfile]}
          </p>
        </div>

        <div className="bg-[#111720] border border-[#212b38] rounded-xl p-5 space-y-1.5">
          <p className="text-xs text-[#64748b]">
            {agentConfig.provider === 'strata' ? 'Aktywny silnik Strata' : 'Zalecany model lokalny'}
          </p>
          <p className="text-lg font-semibold text-[#f1f5f9] truncate" title={agentConfig.provider === 'strata' ? agentConfig.model : bestModel.name}>
            {agentConfig.provider === 'strata' ? agentConfig.model : bestModel.family}
          </p>
          <p className="text-xs text-[#94a3b8] font-mono tabular-nums">
            {agentConfig.provider === 'strata'
              ? `API /v1 · ${agentConfig.maxContext} ctx`
              : `${bestModel.paramsLabel} · ${bestModel.quantization} · ${bestModel.recommendedContext} ctx`}
          </p>
        </div>

        <div className="bg-[#111720] border border-[#212b38] rounded-xl p-5 space-y-1.5">
          <p className="text-xs text-[#64748b]">Połączenie z agentem</p>
          <p className={`text-lg font-semibold ${agentConnected ? 'text-emerald-400' : 'text-[#e2e8f0]'}`}>
            {agentConnected ? `Aktywne (${availableModelsCount})` : 'Oczekuje na start'}
          </p>
          <p className="text-xs text-[#94a3b8] font-mono truncate">
            {agentConfig.endpointUrl}
          </p>
        </div>
      </section>

      {/* Two-column operational overview */}
      <section className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-stretch">
        <div className="bg-[#111720] border border-[#212b38] rounded-xl p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-4 border-b border-[#212b38] pb-3">
            <h2 className="text-base font-semibold text-[#f1f5f9]">Kluczowe wnioski bezpieczeństwa</h2>
            <button
              type="button"
              onClick={() => onNavigate('security')}
              className="text-xs font-medium text-sky-400 hover:text-sky-300 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Otwórz skaner
            </button>
          </div>
          <ul className="space-y-3 text-sm">
            <li className="flex items-start gap-3">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-medium text-[#e2e8f0]">Brak złośliwego kodu w projekcie</p>
                <p className="text-xs text-[#94a3b8] mt-0.5">
                  Nie znaleziono wycieków kluczy, wywołań powłoki ani niebezpiecznego HTML. Zależności są czyste.
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3">
              <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-medium text-[#e2e8f0]">Uwaga na plik specyfikacji w katalogu public/</p>
                <p className="text-xs text-[#94a3b8] mt-0.5">
                  Wklejony dokument ITACHI jest dostępny jako plik statyczny. Usuń go stamtąd przed publikacją w internecie.
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3">
              <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-medium text-[#e2e8f0]">Zablokowane ryzykowne akcje ze specyfikacji</p>
                <p className="text-xs text-[#94a3b8] mt-0.5">
                  Automatyczne wyłączanie komputera (<code className="text-[#e2e8f0]">shutdown /s</code>) i wysyłka zewnętrzna wymagają ręcznej zgody.
                </p>
              </div>
            </li>
          </ul>
        </div>

        <div className="bg-[#111720] border border-[#212b38] rounded-xl p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-4 border-b border-[#212b38] pb-3">
            <h2 className="text-base font-semibold text-[#f1f5f9]">
              Kolejka zadań i pamięć
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('control')}
              className="text-xs font-medium text-sky-400 hover:text-sky-300 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Zarządzaj
            </button>
          </div>

          <div className="divide-y divide-[#212b38]">
            {tasks.slice(0, 3).map((task) => (
              <div key={task.id} className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#e2e8f0] truncate">{task.title}</p>
                  <p className="text-xs text-[#94a3b8] mt-0.5">
                    {task.status === 'waiting_approval'
                      ? 'Czeka na Twoje zatwierdzenie'
                      : task.status === 'blocked'
                        ? 'Zablokowane przez politykę bezpieczeństwa'
                        : task.status === 'succeeded'
                          ? 'Zakończone'
                          : task.status === 'cancelled'
                            ? 'Anulowane'
                            : 'W kolejce'}
                  </p>
                </div>
                <span className="text-xs font-mono tabular-nums text-[#64748b] shrink-0">
                  {task.riskLevel === 'critical'
                    ? 'Krytyczne'
                    : task.riskLevel === 'high'
                      ? 'Wysokie'
                      : task.riskLevel === 'medium'
                        ? 'Średnie'
                        : 'Niskie'}
                </span>
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-[#212b38] flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#94a3b8]">
            <span>Tryb: {AUTONOMY_LABEL[autonomyMode]}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">Oczekujące: {pendingTasks.length}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">Zablokowane: {blockedTasks.length}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">Wpisy pamięci: {memoriesCount}</span>
          </div>
        </div>
      </section>
    </div>
  );
}
