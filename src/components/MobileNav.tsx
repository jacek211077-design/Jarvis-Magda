import { Cpu, GitBranch, LayoutDashboard, SquareTerminal, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import type { AppView } from '../types/itachi';

interface MobileNavProps {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
}

const ITEMS: Array<{ id: AppView; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Start', icon: LayoutDashboard },
  { id: 'agent', label: 'Agent', icon: SquareTerminal },
  { id: 'codex', label: 'Ustawienia', icon: GitBranch },
  { id: 'hardware', label: 'Sprzęt', icon: Cpu },
  { id: 'security', label: 'Audyt', icon: ShieldCheck },
  { id: 'control', label: 'Plan', icon: SlidersHorizontal },
];

export function MobileNav({ activeView, onSelectView }: MobileNavProps) {
  return (
    <nav
      aria-label="Nawigacja mobilna"
      className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-[#212b38] bg-[#0e131b]/95 backdrop-blur-sm grid grid-cols-6 h-16"
    >
      {ITEMS.map((item) => {
        const Icon = item.icon;
        const active = activeView === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectView(item.id)}
            aria-current={active ? 'page' : undefined}
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
              active ? 'text-sky-400' : 'text-[#94a3b8]'
            }`}
          >
            <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
