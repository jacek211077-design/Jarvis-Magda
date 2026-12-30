import { Cpu, GitBranch, LayoutDashboard, SquareTerminal, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import type { AppView, AutonomyMode } from '../types/itachi';

interface SidebarProps {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  autonomyMode: AutonomyMode;
  agentConnected: boolean;
  pendingApprovals: number;
  emergencyStopped: boolean;
}

const NAV_ITEMS: Array<{ id: AppView; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Przegląd', icon: LayoutDashboard },
  { id: 'agent', label: 'Agent lokalny', icon: SquareTerminal },
  { id: 'codex', label: 'Ustawienia', icon: GitBranch },
  { id: 'hardware', label: 'Podzespoły PC', icon: Cpu },
  { id: 'security', label: 'Bezpieczeństwo', icon: ShieldCheck },
  { id: 'control', label: 'Uprawnienia i plan', icon: SlidersHorizontal },
];

const AUTONOMY_LABELS: Record<AutonomyMode, string> = {
  observer: 'Obserwator',
  balanced: 'Zrównoważony',
  autonomous: 'Autonomiczny',
};

export function Sidebar({
  activeView,
  onSelectView,
  autonomyMode,
  agentConnected,
  pendingApprovals,
  emergencyStopped,
}: SidebarProps) {
  return (
    <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 border-r border-[#212b38] bg-[#0e131b] min-h-screen sticky top-0 h-screen">
      <div className="px-6 py-6 border-b border-[#212b38]">
        <div className="font-display text-xl font-bold tracking-tight text-[#f1f5f9] whitespace-nowrap">
          MAGDA
        </div>
        <p className="mt-1 text-xs text-[#94a3b8]">
          Lokalna asystentka AI
        </p>
      </div>

      <nav className="flex-1 px-3 py-5 space-y-1" aria-label="Nawigacja główna">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectView(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 ${
                isActive
                  ? 'bg-[#172130] text-[#f1f5f9] border border-[#2a394e]'
                  : 'text-[#94a3b8] border border-transparent hover:text-[#f1f5f9] hover:bg-[#131a24]'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-sky-400' : 'text-[#64748b]'}`} aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.id === 'control' && pendingApprovals > 0 && (
                <span className="text-xs font-mono tabular-nums text-amber-400 shrink-0">
                  {pendingApprovals}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="px-6 py-5 border-t border-[#212b38] space-y-2.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[#64748b]">Tryb pracy</span>
          <span className={`font-medium ${emergencyStopped ? 'text-red-400' : 'text-[#e2e8f0]'}`}>
            {emergencyStopped ? 'Zatrzymany' : AUTONOMY_LABELS[autonomyMode]}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[#64748b]">Mózg lokalny</span>
          <span className={agentConnected ? 'text-emerald-400 font-medium' : 'text-[#94a3b8]'}>
            {agentConnected ? 'Połączony' : 'Offline'}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[#64748b]">Limit kosztów</span>
          <span className="font-mono tabular-nums text-[#e2e8f0]">0 PLN</span>
        </div>
      </div>
    </aside>
  );
}
