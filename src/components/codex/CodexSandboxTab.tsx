import { useMemo, useState } from 'react';
import { Check, Copy, Download, Plus, Trash2 } from 'lucide-react';
import {
  buildWindowsSandboxScript,
  type CodexAutomation,
  type CodexElevationMode,
  type CodexNetworkMode,
  type CodexSandboxMode,
  type CodexSandboxPolicy,
  type CodexShellKind,
} from '../../utils/codex';
import { triggerTextDownload } from '../../utils/windowsInstaller';

interface CodexSandboxTabProps {
  policy: CodexSandboxPolicy;
  onUpdatePolicy: (next: CodexSandboxPolicy) => void;
  automations: CodexAutomation[];
  onAddAutomation: (auto: CodexAutomation) => void;
  onToggleAutomation: (id: string) => void;
  onDeleteAutomation: (id: string) => void;
}

const SCHEDULE_LABELS: Record<CodexAutomation['schedule'], string> = {
  daily_09: 'Codziennie · 09:00',
  weekdays_0830: 'Pn–Pt · 08:30',
  every_6h: 'Co 6 godzin',
};

export function CodexSandboxTab({
  policy,
  onUpdatePolicy,
  automations,
  onAddAutomation,
  onToggleAutomation,
  onDeleteAutomation,
}: CodexSandboxTabProps) {
  const [copied, setCopied] = useState(false);
  const [autoName, setAutoName] = useState('');
  const [autoPrompt, setAutoPrompt] = useState('');
  const [autoSchedule, setAutoSchedule] = useState<CodexAutomation['schedule']>('weekdays_0830');
  const [autoWorktree, setAutoWorktree] = useState(true);

  const scriptText = useMemo(
    () => buildWindowsSandboxScript(policy, automations),
    [policy, automations]
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(scriptText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleAddAutomation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!autoName.trim() || !autoPrompt.trim()) return;
    onAddAutomation({
      id: `auto-${Date.now()}`,
      name: autoName.trim(),
      prompt: autoPrompt.trim(),
      schedule: autoSchedule,
      useWorktree: autoWorktree,
      sandboxMode: policy.sandboxMode,
      enabled: true,
      lastRunLabel: `Zaplanowane · ${SCHEDULE_LABELS[autoSchedule]}`,
    });
    setAutoName('');
    setAutoPrompt('');
  };

  return (
    <div className="space-y-6">
      {/* Native Windows 11 sandbox settings */}
      <section className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-stretch">
        <div className="bg-[#111720] border border-[#212b38] rounded-xl p-5 space-y-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-[#f1f5f9]">Natywna piaskownica Windows 11</h2>
            <p className="text-xs text-[#94a3b8]">
              Ogranicza procesy agenta za pomocą tokenów Windows i list ACL (PowerShell 7 MSI bez konieczności WSL), z opcjonalnym przełącznikiem na WSL 2.
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="codex-ws-path" className="block text-xs text-[#cbd5e1]">Katalog roboczy projektu (ACL)</label>
            <input
              id="codex-ws-path"
              type="text"
              value={policy.workspacePath}
              onChange={(e) => onUpdatePolicy({ ...policy, workspacePath: e.target.value })}
              className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs font-mono text-[#f1f5f9]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="codex-shell" className="block text-xs text-[#cbd5e1]">Powłoka</label>
              <select
                id="codex-shell"
                value={policy.shell}
                onChange={(e) => onUpdatePolicy({ ...policy, shell: e.target.value as CodexShellKind })}
                className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs text-[#f1f5f9]"
              >
                <option value="pwsh">PowerShell 7 (MSI, zalecane)</option>
                <option value="powershell">Windows PowerShell 5.1</option>
                <option value="wsl2">WSL 2 (Ubuntu / Linux)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="codex-sb-mode" className="block text-xs text-[#cbd5e1]">Uprawnienia zapisu</label>
              <select
                id="codex-sb-mode"
                value={policy.sandboxMode}
                onChange={(e) => onUpdatePolicy({ ...policy, sandboxMode: e.target.value as CodexSandboxMode })}
                className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs text-[#f1f5f9]"
              >
                <option value="read_only">Tylko odczyt</option>
                <option value="workspace_write">Zapis w katalogu roboczym (ACL)</option>
                <option value="full_with_approval">Pełny dostęp z pytaniem</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="codex-elev" className="block text-xs text-[#cbd5e1]">Tryb izolacji tokenów</label>
              <select
                id="codex-elev"
                value={policy.elevation}
                onChange={(e) => onUpdatePolicy({ ...policy, elevation: e.target.value as CodexElevationMode })}
                className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs text-[#f1f5f9]"
              >
                <option value="unelevated_mxc">MXC bez admina (unelevated)</option>
                <option value="elevated_acl">Elevated (dedykowany user + ACL)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="codex-net" className="block text-xs text-[#cbd5e1]">Dostęp do sieci</label>
              <select
                id="codex-net"
                value={policy.networkMode}
                onChange={(e) => onUpdatePolicy({ ...policy, networkMode: e.target.value as CodexNetworkMode })}
                className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs text-[#f1f5f9]"
              >
                <option value="offline">Wyłączona (offline)</option>
                <option value="allowlist">Lista dozwolonych domen</option>
              </select>
            </div>
          </div>

          {policy.networkMode === 'allowlist' && (
            <div className="space-y-1.5">
              <label htmlFor="codex-domains" className="block text-xs text-[#cbd5e1]">Dozwolone domeny / hosty</label>
              <input
                id="codex-domains"
                type="text"
                value={policy.allowedDomains}
                onChange={(e) => onUpdatePolicy({ ...policy, allowedDomains: e.target.value })}
                placeholder="127.0.0.1,localhost"
                className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs font-mono text-[#f1f5f9]"
              />
            </div>
          )}
        </div>

        <div className="bg-[#111720] border border-[#212b38] rounded-xl p-5 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#f1f5f9]">
              Skrypt PowerShell (.ps1)
            </h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#2e3c4f] text-xs text-[#cbd5e1] hover:bg-[#172130] cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
                {copied ? 'Skopiowano' : 'Kopiuj'}
              </button>
              <button
                type="button"
                onClick={() => triggerTextDownload('setup-codex-sandbox-windows11.ps1', scriptText)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500 text-[#07111a] text-xs font-semibold hover:bg-sky-400 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Pobierz .ps1
              </button>
            </div>
          </div>

          <pre className="flex-1 max-h-[280px] overflow-auto rounded-lg bg-[#0b0f14] border border-[#212b38] p-3.5 text-[11px] font-mono text-[#cbd5e1] leading-relaxed">
            <code>{scriptText}</code>
          </pre>
        </div>
      </section>

      {/* Automations (scheduled background tasks) */}
      <section className="bg-[#111720] border border-[#212b38] rounded-xl p-5 space-y-5">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-[#f1f5f9]">Automatyzacje (Harmonogram zadań Windows)</h2>
          <p className="text-xs text-[#94a3b8]">
            Włączone zadania trafiają automatycznie do powyższego skryptu <code className="text-[#e2e8f0]">Register-ScheduledTask</code> z opcją izolowanego katalogu worktree.
          </p>
        </div>

        <div className="divide-y divide-[#212b38] border border-[#212b38] rounded-lg bg-[#0b0f14]">
          {automations.map((auto) => (
            <div key={auto.id} className="p-4 flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1 flex-1 min-w-[220px]">
                <p className="text-sm font-medium text-[#f1f5f9]">{auto.name}</p>
                <p className="text-xs text-[#94a3b8]">{auto.prompt}</p>
                <p className="text-[11px] font-mono text-[#64748b]">
                  {SCHEDULE_LABELS[auto.schedule]} · {auto.useWorktree ? 'worktree' : 'local'} · {auto.sandboxMode}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  aria-pressed={auto.enabled}
                  onClick={() => onToggleAutomation(auto.id)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                    auto.enabled
                      ? 'bg-emerald-950/40 border-emerald-700/70 text-emerald-300'
                      : 'border-[#2e3c4f] text-[#94a3b8]'
                  }`}
                >
                  {auto.enabled ? 'Włączona' : 'Wstrzymana'}
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteAutomation(auto.id)}
                  aria-label={`Usuń automatyzację ${auto.name}`}
                  className="p-1.5 text-[#64748b] hover:text-red-400 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <form onSubmit={handleAddAutomation} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-3 space-y-1">
            <label htmlFor="auto-name" className="block text-xs text-[#94a3b8]">Nazwa automatyzacji</label>
            <input
              id="auto-name"
              type="text"
              value={autoName}
              onChange={(e) => setAutoName(e.target.value)}
              placeholder="np. Testy nocne"
              className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs text-[#f1f5f9]"
            />
          </div>
          <div className="md:col-span-4 space-y-1">
            <label htmlFor="auto-prompt" className="block text-xs text-[#94a3b8]">Polecenie</label>
            <input
              id="auto-prompt"
              type="text"
              value={autoPrompt}
              onChange={(e) => setAutoPrompt(e.target.value)}
              placeholder="np. Sprawdź błędy lint i status git"
              className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs text-[#f1f5f9]"
            />
          </div>
          <div className="md:col-span-2 space-y-1">
            <label htmlFor="auto-sched" className="block text-xs text-[#94a3b8]">Harmonogram</label>
            <select
              id="auto-sched"
              value={autoSchedule}
              onChange={(e) => setAutoSchedule(e.target.value as CodexAutomation['schedule'])}
              className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-2.5 py-2 text-xs text-[#f1f5f9]"
            >
              <option value="weekdays_0830">Pn–Pt 08:30</option>
              <option value="daily_09">Codziennie 09:00</option>
              <option value="every_6h">Co 6 godz.</option>
            </select>
          </div>
          <div className="md:col-span-1 flex items-center justify-center pb-2">
            <label className="inline-flex items-center gap-1.5 text-[11px] text-[#cbd5e1] cursor-pointer">
              <input
                type="checkbox"
                checked={autoWorktree}
                onChange={(e) => setAutoWorktree(e.target.checked)}
                className="accent-sky-500"
              />
              <span>WT</span>
            </label>
          </div>
          <button
            type="submit"
            disabled={!autoName.trim() || !autoPrompt.trim()}
            className="md:col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-sky-500 text-[#07111a] text-xs font-semibold hover:bg-sky-400 disabled:opacity-40 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            Dodaj
          </button>
        </form>
      </section>
    </div>
  );
}
