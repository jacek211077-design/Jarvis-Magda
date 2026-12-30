import { useState } from 'react';
import { Download, Plus, Trash2 } from 'lucide-react';
import { buildSkillMarkdown, type CodexSkill } from '../../utils/codex';
import { triggerTextDownload } from '../../utils/windowsInstaller';

interface CodexSkillsTabProps {
  skills: CodexSkill[];
  onToggleSkill: (skillId: string) => void;
  onAddSkill: (skill: CodexSkill) => void;
  onDeleteSkill: (skillId: string) => void;
  activeAgentRulesSummary?: { activeSections: number; totalSections: number };
  onOpenAgentRules?: () => void;
}

export function CodexSkillsTab({
  skills,
  onToggleSkill,
  onAddSkill,
  onDeleteSkill,
  activeAgentRulesSummary,
  onOpenAgentRules,
}: CodexSkillsTabProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [instructions, setInstructions] = useState('');

  const activeCount = skills.filter((s) => s.enabled).length;

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !instructions.trim()) return;
    const slug = name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/gi, '-')
      .replace(/^-+|-+$/g, '') || `skill-${Date.now()}`;
    onAddSkill({
      id: `skill-${Date.now()}`,
      slug,
      name: name.trim(),
      description: description.trim() || 'Własna instrukcja SKILL.md dla lokalnego agenta.',
      instructions: instructions.trim(),
      enabled: true,
      builtIn: false,
    });
    setName('');
    setDescription('');
    setInstructions('');
  };

  return (
    <div className="space-y-6">
      <div className="bg-[#111720] border border-[#212b38] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-[#f1f5f9]">Biblioteka Skills (format SKILL.md)</h2>
          <p className="text-xs text-[#94a3b8] max-w-2xl">
            Aktywne instrukcje są automatycznie dołączane do kontekstu każdego wątku Codex i lokalnego agenta Strata. Każdy wpis możesz pobrać jako plik <code className="text-[#e2e8f0]">SKILL.md</code>.
          </p>
        </div>
        <span className="text-xs font-mono tabular-nums text-sky-400">
          Aktywne: {activeCount}/{skills.length}
        </span>
      </div>

      {activeAgentRulesSummary && (
        <div className="bg-[#0e141d] border border-[#212b38] rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-[#cbd5e1]">
            <span className="font-semibold text-[#f1f5f9]">Zasady globalne agenta (AGENTS.md):</span>{' '}
            aktywnych sekcji{' '}
            <span className="font-mono text-sky-400 tabular-nums">
              {activeAgentRulesSummary.activeSections}/{activeAgentRulesSummary.totalSections}
            </span>{' '}
            (Windows / DuckDuckGo MCP / Pollinations.ai / Podgląd wizualny)
          </div>
          {onOpenAgentRules && (
            <button
              type="button"
              onClick={onOpenAgentRules}
              className="px-3 py-1.5 rounded-lg border border-[#2e3c4f] text-xs font-medium text-sky-300 hover:bg-[#172130] cursor-pointer"
            >
              Edytuj zasady AGENTS.md →
            </button>
          )}
        </div>
      )}

      <div className="divide-y divide-[#212b38] border border-[#212b38] rounded-xl bg-[#111720] overflow-hidden">
        {skills.map((skill) => (
          <div key={skill.id} className="p-5 flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5 flex-1 min-w-[240px]">
              <div className="flex flex-wrap items-center gap-2.5">
                <p className="text-sm font-semibold text-[#f1f5f9]">{skill.name}</p>
                <span className="text-[11px] font-mono text-[#64748b]">{skill.slug}</span>
              </div>
              <p className="text-xs text-[#94a3b8]">{skill.description}</p>
              <p className="text-xs text-[#cbd5e1] leading-relaxed bg-[#0b0f14] border border-[#212b38] rounded-lg px-3 py-2 mt-2">
                {skill.instructions}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                aria-pressed={skill.enabled}
                onClick={() => onToggleSkill(skill.id)}
                className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                  skill.enabled
                    ? 'bg-sky-500/15 border-sky-500/70 text-sky-300'
                    : 'border-[#2e3c4f] text-[#94a3b8] hover:text-[#f1f5f9]'
                }`}
              >
                {skill.enabled ? 'Aktywny' : 'Wyłączony'}
              </button>
              <button
                type="button"
                onClick={() =>
                  triggerTextDownload(
                    `${skill.slug}.SKILL.md`,
                    buildSkillMarkdown(skill),
                    'text/markdown;charset=utf-8'
                  )
                }
                aria-label={`Pobierz ${skill.name} jako SKILL.md`}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#2e3c4f] text-xs text-[#cbd5e1] hover:bg-[#172130] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                SKILL.md
              </button>
              {!skill.builtIn && (
                <button
                  type="button"
                  onClick={() => onDeleteSkill(skill.id)}
                  aria-label={`Usuń skill ${skill.name}`}
                  className="p-1.5 text-[#64748b] hover:text-red-400 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      <form onSubmit={handleAdd} className="bg-[#111720] border border-[#212b38] rounded-xl p-5 space-y-4">
        <h3 className="text-sm font-semibold text-[#f1f5f9]">Dodaj własny skill</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label htmlFor="codex-skill-name" className="block text-xs text-[#94a3b8] mb-1">Nazwa</label>
            <input
              id="codex-skill-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="np. Testy UI Playwright"
              className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs text-[#f1f5f9]"
            />
          </div>
          <div>
            <label htmlFor="codex-skill-desc" className="block text-xs text-[#94a3b8] mb-1">Krótki opis</label>
            <input
              id="codex-skill-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Kiedy stosować tę instrukcję"
              className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs text-[#f1f5f9]"
            />
          </div>
        </div>
        <div>
          <label htmlFor="codex-skill-inst" className="block text-xs text-[#94a3b8] mb-1">Instrukcje dla agenta</label>
          <textarea
            id="codex-skill-inst"
            rows={3}
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder="Opisz reguły, polecenia testowe i ograniczenia..."
            className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs text-[#f1f5f9]"
          />
        </div>
        <button
          type="submit"
          disabled={!name.trim() || !instructions.trim()}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-500 text-[#07111a] text-xs font-semibold hover:bg-sky-400 disabled:opacity-40 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          Dodaj skill
        </button>
      </form>
    </div>
  );
}
