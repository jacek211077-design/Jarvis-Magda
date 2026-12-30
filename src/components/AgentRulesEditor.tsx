import { useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  ListChecks,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  countActiveAgentRules,
  formatAgentsMarkdown,
  parseAgentsMarkdown,
  type AgentRuleSection,
} from '../utils/agentRules';
import { triggerTextDownload } from '../utils/windowsInstaller';

interface AgentRulesEditorProps {
  sections: AgentRuleSection[];
  onChangeSections: (next: AgentRuleSection[]) => void;
  onResetDefaults: () => void;
}

export function AgentRulesEditor({
  sections,
  onChangeSections,
  onResetDefaults,
}: AgentRulesEditorProps) {
  const [editorMode, setEditorMode] = useState<'sections' | 'markdown'>('sections');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftRulesText, setDraftRulesText] = useState('');

  const [newTitle, setNewTitle] = useState('');
  const [newRulesText, setNewRulesText] = useState('');

  const [markdownDraft, setMarkdownDraft] = useState(() => formatAgentsMarkdown(sections));
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const stats = countActiveAgentRules(sections);

  const flashNotice = (msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => setStatusNotice(null), 2600);
  };

  const handleStartEdit = (section: AgentRuleSection) => {
    setEditingId(section.id);
    setDraftTitle(section.title);
    setDraftRulesText(section.rules.join('\n'));
  };

  const handleSaveEdit = (sectionId: string) => {
    const cleanTitle = draftTitle.trim();
    const cleanRules = draftRulesText
      .split('\n')
      .map((line) => line.replace(/^[-*]\s+/, '').trim())
      .filter(Boolean);
    if (!cleanTitle || cleanRules.length === 0) return;

    const next = sections.map((s) =>
      s.id === sectionId ? { ...s, title: cleanTitle, rules: cleanRules } : s
    );
    onChangeSections(next);
    setMarkdownDraft(formatAgentsMarkdown(next));
    setEditingId(null);
    flashNotice(`Zapisano zmiany w sekcji „${cleanTitle}”.`);
  };

  const handleToggleSection = (sectionId: string) => {
    const next = sections.map((s) =>
      s.id === sectionId ? { ...s, enabled: !s.enabled } : s
    );
    onChangeSections(next);
    setMarkdownDraft(formatAgentsMarkdown(next));
  };

  const handleDeleteSection = (sectionId: string) => {
    const next = sections.filter((s) => s.id !== sectionId);
    onChangeSections(next);
    setMarkdownDraft(formatAgentsMarkdown(next));
    if (editingId === sectionId) setEditingId(null);
  };

  const handleAddSection = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = newTitle.trim();
    const cleanRules = newRulesText
      .split('\n')
      .map((line) => line.replace(/^[-*]\s+/, '').trim())
      .filter(Boolean);
    if (!cleanTitle || cleanRules.length === 0) return;

    const next: AgentRuleSection[] = [
      ...sections,
      {
        id: `rule-custom-${Date.now()}`,
        title: cleanTitle,
        rules: cleanRules,
        enabled: true,
        builtIn: false,
      },
    ];
    onChangeSections(next);
    setMarkdownDraft(formatAgentsMarkdown(next));
    setNewTitle('');
    setNewRulesText('');
    flashNotice(`Dodano nową sekcję zasad „${cleanTitle}”.`);
  };

  const handleApplyMarkdown = () => {
    const parsed = parseAgentsMarkdown(markdownDraft, sections);
    if (parsed.length === 0) {
      flashNotice('Wpisz co najmniej jeden nagłówek ## oraz jedną regułę rozpoczynającą się od myślnika.');
      return;
    }
    onChangeSections(parsed);
    setMarkdownDraft(formatAgentsMarkdown(parsed));
    setEditorMode('sections');
    flashNotice(`Zastosowano ${parsed.length} sekcji z edytora AGENTS.md.`);
  };

  const handleCopyMarkdown = async () => {
    const text = editorMode === 'markdown' ? markdownDraft : formatAgentsMarkdown(sections);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleReset = () => {
    onResetDefaults();
    setEditingId(null);
    setEditorMode('sections');
    flashNotice('Przywrócono domyślne zasady AGENTS.md.');
  };

  return (
    <div className="space-y-6">
      <section className="bg-[#111720] border border-[#212b38] rounded-xl p-5 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5 max-w-3xl">
          <h2 className="text-base font-semibold text-[#f1f5f9]">
            Zasady pracy agenta (<code className="text-sky-400">AGENTS.md</code>)
          </h2>
          <p className="text-xs text-[#94a3b8] leading-relaxed">
            Aktywne sekcje są automatycznie wstrzykiwane do poleceń systemowych w{' '}
            <span className="text-[#e2e8f0]">Agencie lokalnym</span>,{' '}
            <span className="text-[#e2e8f0]">Trybie HUD</span> oraz w wątkach{' '}
            <span className="text-[#e2e8f0]">Ustawienia</span>. Aktywne:{' '}
            <span className="font-mono text-sky-400 tabular-nums">
              {stats.activeSections}/{stats.totalSections} sekcji ({stats.activeRulesCount} reguł)
            </span>
            .
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleCopyMarkdown()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#2e3c4f] text-xs font-medium text-[#cbd5e1] hover:bg-[#172130] cursor-pointer"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
            ) : (
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            {copied ? 'Skopiowano' : 'Kopiuj'}
          </button>

          <button
            type="button"
            onClick={() =>
              triggerTextDownload(
                'AGENTS.md',
                editorMode === 'markdown' ? markdownDraft : formatAgentsMarkdown(sections),
                'text/markdown;charset=utf-8'
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500 text-[#07111a] text-xs font-semibold hover:bg-sky-400 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Pobierz AGENTS.md
          </button>

          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#2e3c4f] text-xs text-[#94a3b8] hover:text-[#f1f5f9] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Przywróć domyślne
          </button>
        </div>
      </section>

      {statusNotice && (
        <div
          role="status"
          className="px-4 py-2.5 rounded-lg bg-sky-500/10 border border-sky-500/40 text-xs text-sky-200"
        >
          {statusNotice}
        </div>
      )}

      {/* Mode switcher: Visual sections vs Raw AGENTS.md Markdown */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Tryb edycji zasad AGENTS.md"
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#0e131b] border border-[#212b38]"
        >
          <button
            type="button"
            aria-pressed={editorMode === 'sections'}
            onClick={() => setEditorMode('sections')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
              editorMode === 'sections'
                ? 'bg-[#172130] text-[#f1f5f9]'
                : 'text-[#94a3b8] hover:text-[#e2e8f0]'
            }`}
          >
            <ListChecks className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
            Sekcje (edycja wizualna)
          </button>
          <button
            type="button"
            aria-pressed={editorMode === 'markdown'}
            onClick={() => {
              setMarkdownDraft(formatAgentsMarkdown(sections));
              setEditorMode('markdown');
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
              editorMode === 'markdown'
                ? 'bg-[#172130] text-[#f1f5f9]'
                : 'text-[#94a3b8] hover:text-[#e2e8f0]'
            }`}
          >
            <Code2 className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
            Surowy plik AGENTS.md
          </button>
        </div>
      </div>

      {editorMode === 'markdown' ? (
        <section className="bg-[#111720] border border-[#212b38] rounded-xl p-5 space-y-4">
          <div className="space-y-1">
            <label htmlFor="agents-raw-markdown" className="block text-sm font-semibold text-[#f1f5f9]">
              Edycja pełnego pliku AGENTS.md (Markdown)
            </label>
            <p className="text-xs text-[#94a3b8]">
              Użyj nagłówków <code className="text-[#e2e8f0]">## Nazwa sekcji</code> oraz punktów{' '}
              <code className="text-[#e2e8f0]">- Treść reguły</code>. Kliknij „Zastosuj z Markdown”, aby zsynchronizować sekcje.
            </p>
          </div>
          <textarea
            id="agents-raw-markdown"
            rows={18}
            value={markdownDraft}
            onChange={(e) => setMarkdownDraft(e.target.value)}
            className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] p-3.5 text-xs font-mono text-[#e2e8f0] leading-relaxed focus:outline-none focus:border-sky-500"
          />
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setMarkdownDraft(formatAgentsMarkdown(sections))}
              className="px-3 py-2 rounded-lg border border-[#2e3c4f] text-xs text-[#cbd5e1] hover:bg-[#172130] cursor-pointer"
            >
              Odrzuć zmiany szkicu
            </button>
            <button
              type="button"
              onClick={handleApplyMarkdown}
              className="px-4 py-2 rounded-lg bg-sky-500 text-[#07111a] text-xs font-semibold hover:bg-sky-400 cursor-pointer"
            >
              Zastosuj z Markdown
            </button>
          </div>
        </section>
      ) : (
        <>
          <div className="divide-y divide-[#212b38] border border-[#212b38] rounded-xl bg-[#111720] overflow-hidden">
            {sections.map((section) => {
              const isEditing = editingId === section.id;
              return (
                <div key={section.id} className="p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1 flex-1 min-w-[240px]">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h3 className="text-sm font-semibold text-[#f1f5f9]">{section.title}</h3>
                        <span className="text-[11px] font-mono text-[#64748b] tabular-nums">
                          {section.rules.length} {section.rules.length === 1 ? 'reguła' : section.rules.length < 5 ? 'reguły' : 'reguł'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        aria-pressed={section.enabled}
                        onClick={() => handleToggleSection(section.id)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                          section.enabled
                            ? 'bg-emerald-950/40 border-emerald-700/70 text-emerald-300'
                            : 'border-[#2e3c4f] text-[#94a3b8] hover:text-[#f1f5f9]'
                        }`}
                      >
                        {section.enabled ? 'Aktywna' : 'Wyłączona'}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          isEditing ? setEditingId(null) : handleStartEdit(section)
                        }
                        aria-label={`Edytuj sekcję ${section.title}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#2e3c4f] text-xs text-[#cbd5e1] hover:bg-[#172130] cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        {isEditing ? 'Zamknij' : 'Edytuj'}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteSection(section.id)}
                        aria-label={`Usuń sekcję ${section.title}`}
                        className="p-1.5 text-[#64748b] hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {isEditing ? (
                    <div className="bg-[#0b0f14] border border-sky-500/50 rounded-lg p-4 space-y-3">
                      <div>
                        <label htmlFor={`edit-title-${section.id}`} className="block text-[11px] text-[#94a3b8] mb-1">
                          Nazwa sekcji
                        </label>
                        <input
                          id={`edit-title-${section.id}`}
                          type="text"
                          value={draftTitle}
                          onChange={(e) => setDraftTitle(e.target.value)}
                          className="w-full rounded-lg bg-[#111720] border border-[#212b38] px-3 py-2 text-xs text-[#f1f5f9]"
                        />
                      </div>
                      <div>
                        <label htmlFor={`edit-rules-${section.id}`} className="block text-[11px] text-[#94a3b8] mb-1">
                          Reguły (każda linia to osobny punkt)
                        </label>
                        <textarea
                          id={`edit-rules-${section.id}`}
                          rows={Math.min(10, Math.max(3, draftRulesText.split('\n').length + 1))}
                          value={draftRulesText}
                          onChange={(e) => setDraftRulesText(e.target.value)}
                          className="w-full rounded-lg bg-[#111720] border border-[#212b38] px-3 py-2 text-xs text-[#e2e8f0] leading-relaxed"
                        />
                      </div>
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="px-3 py-1.5 rounded-lg border border-[#2e3c4f] text-xs text-[#cbd5e1] cursor-pointer"
                        >
                          Anuluj
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(section.id)}
                          disabled={!draftTitle.trim() || !draftRulesText.trim()}
                          className="px-4 py-1.5 rounded-lg bg-sky-500 text-[#07111a] text-xs font-semibold hover:bg-sky-400 disabled:opacity-40 cursor-pointer"
                        >
                          Zapisz sekcję
                        </button>
                      </div>
                    </div>
                  ) : (
                    <ul
                      className={`space-y-1.5 rounded-lg bg-[#0b0f14] border border-[#212b38] px-4 py-3 text-xs leading-relaxed ${
                        section.enabled ? 'text-[#cbd5e1]' : 'text-[#64748b] opacity-75'
                      }`}
                    >
                      {section.rules.map((rule, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="text-sky-400/80 select-none mt-0.5">•</span>
                          <span>{rule}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>

          <form onSubmit={handleAddSection} className="bg-[#111720] border border-[#212b38] rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-[#f1f5f9]">Dodaj nową sekcję zasad agenta</h3>
            <div className="space-y-3">
              <div>
                <label htmlFor="agents-new-title" className="block text-xs text-[#94a3b8] mb-1">
                  Tytuł sekcji
                </label>
                <input
                  id="agents-new-title"
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="np. Zasady bazy danych lub Styl interfejsu"
                  className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs text-[#f1f5f9]"
                />
              </div>
              <div>
                <label htmlFor="agents-new-rules" className="block text-xs text-[#94a3b8] mb-1">
                  Reguły (każda w nowej linii)
                </label>
                <textarea
                  id="agents-new-rules"
                  rows={3}
                  value={newRulesText}
                  onChange={(e) => setNewRulesText(e.target.value)}
                  placeholder="- Zawsze sprawdzaj poprawność typów przed zatwierdzeniem..."
                  className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs text-[#f1f5f9]"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={!newTitle.trim() || !newRulesText.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-500 text-[#07111a] text-xs font-semibold hover:bg-sky-400 disabled:opacity-40 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Dodaj sekcję zasad
            </button>
          </form>
        </>
      )}
    </div>
  );
}
