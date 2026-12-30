import { useMemo, useState } from 'react';
import { Check, Download, MessageSquarePlus, Send, Trash2, X } from 'lucide-react';
import {
  formatReviewCommentsForAgent,
  parseUnifiedDiff,
  type CodexReviewComment,
  type CodexThread,
} from '../../utils/codex';
import { triggerTextDownload } from '../../utils/windowsInstaller';

interface CodexDiffTabProps {
  thread: CodexThread;
  onUpdateDiffText: (diffText: string) => void;
  onAddComment: (comment: CodexReviewComment) => void;
  onDeleteComment: (commentId: string) => void;
  onDecision: (decision: CodexThread['diffDecision']) => void;
  onSendCommentsToThread: (formattedPrompt: string) => void;
}

export function CodexDiffTab({
  thread,
  onUpdateDiffText,
  onAddComment,
  onDeleteComment,
  onDecision,
  onSendCommentsToThread,
}: CodexDiffTabProps) {
  const [editingPatch, setEditingPatch] = useState(false);
  const [patchDraft, setPatchDraft] = useState(thread.diffText);
  const [activeLine, setActiveLine] = useState<{
    filePath: string;
    lineNumber: number;
    side: 'add' | 'remove' | 'context';
  } | null>(null);
  const [commentDraft, setCommentDraft] = useState('');

  const parsedFiles = useMemo(() => parseUnifiedDiff(thread.diffText), [thread.diffText]);
  const totalAdd = parsedFiles.reduce((acc, f) => acc + f.additions, 0);
  const totalDel = parsedFiles.reduce((acc, f) => acc + f.deletions, 0);

  const handleSavePatch = () => {
    onUpdateDiffText(patchDraft);
    setEditingPatch(false);
    setActiveLine(null);
  };

  const handleSubmitComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLine || !commentDraft.trim()) return;
    onAddComment({
      id: `rc-${Date.now()}`,
      filePath: activeLine.filePath,
      lineNumber: activeLine.lineNumber,
      side: activeLine.side,
      text: commentDraft.trim(),
      createdAt: new Intl.DateTimeFormat('pl-PL', { hour: '2-digit', minute: '2-digit' }).format(new Date()),
    });
    setCommentDraft('');
    setActiveLine(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-[#111720] border border-[#212b38] rounded-xl p-4">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="font-semibold text-[#f1f5f9]">{thread.title}</span>
            <span className="font-mono text-emerald-400 tabular-nums">+{totalAdd}</span>
            <span className="font-mono text-red-400 tabular-nums">-{totalDel}</span>
            <span
              className={`font-medium ${
                thread.diffDecision === 'approved'
                  ? 'text-emerald-400'
                  : thread.diffDecision === 'changes_requested'
                    ? 'text-amber-300'
                    : 'text-[#94a3b8]'
              }`}
            >
              {thread.diffDecision === 'approved'
                ? '· Zatwierdzony'
                : thread.diffDecision === 'changes_requested'
                  ? '· Wymaga poprawek'
                  : '· Czeka na decyzję'}
            </span>
          </div>
          <p className="text-[11px] text-[#64748b]">
            Kliknij dowolną linię kodu poniżej, aby dodać uwagę z recenzji przed scaleniem gałęzi <code className="text-[#94a3b8]">{thread.branch}</code>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setPatchDraft(thread.diffText);
              setEditingPatch((prev) => !prev);
            }}
            className="px-3 py-1.5 rounded-lg border border-[#2e3c4f] text-xs font-medium text-[#e2e8f0] hover:bg-[#172130] cursor-pointer"
          >
            {editingPatch ? 'Anuluj edycję' : 'Wklej własny git diff'}
          </button>
          <button
            type="button"
            onClick={() =>
              triggerTextDownload(
                `${thread.branch.replace(/[^a-zA-Z0-9_-]/g, '-')}.patch`,
                thread.diffText,
                'text/x-diff;charset=utf-8'
              )
            }
            disabled={!thread.diffText.trim()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#2e3c4f] text-xs font-medium text-[#cbd5e1] hover:bg-[#172130] disabled:opacity-40 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            .patch
          </button>
          <button
            type="button"
            onClick={() => onDecision('changes_requested')}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-amber-800/70 text-xs font-medium text-amber-300 hover:bg-amber-950/40 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            Poprawki
          </button>
          <button
            type="button"
            onClick={() => onDecision('approved')}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-500 cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
            Zatwierdź
          </button>
        </div>
      </div>

      {editingPatch && (
        <div className="bg-[#111720] border border-[#212b38] rounded-xl p-4 space-y-3">
          <label htmlFor="codex-patch-input" className="block text-xs font-medium text-[#cbd5e1]">
            Wklej wynik komendy <code className="text-sky-400">git diff</code> z PowerShell
          </label>
          <textarea
            id="codex-patch-input"
            rows={8}
            value={patchDraft}
            onChange={(e) => setPatchDraft(e.target.value)}
            placeholder="diff --git a/plik.ts b/plik.ts..."
            className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs font-mono text-[#e2e8f0] focus:outline-none focus:border-sky-500"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={handleSavePatch}
              className="px-4 py-2 rounded-lg bg-sky-500 text-[#07111a] text-xs font-semibold hover:bg-sky-400 cursor-pointer"
            >
              Zastosuj diff do recenzji
            </button>
          </div>
        </div>
      )}

      {parsedFiles.length === 0 ? (
        <div className="bg-[#111720] border border-[#212b38] rounded-xl p-8 text-center text-sm text-[#94a3b8]">
          Brak sparsowanych zmian w tym wątku. Kliknij „Wklej własny git diff”, aby przejrzeć patch linia po linii.
        </div>
      ) : (
        <div className="space-y-4">
          {parsedFiles.map((file) => (
            <div key={file.path} className="bg-[#0b0f14] border border-[#212b38] rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-[#111720] border-b border-[#212b38] flex items-center justify-between gap-4 text-xs">
                <span className="font-mono text-[#e2e8f0] truncate">{file.path}</span>
                <span className="font-mono tabular-nums shrink-0">
                  <span className="text-emerald-400">+{file.additions}</span>
                  <span className="text-[#475569] mx-1.5">/</span>
                  <span className="text-red-400">-{file.deletions}</span>
                </span>
              </div>

              <div className="overflow-x-auto font-mono text-xs">
                {file.lines.map((line, idx) => {
                  const lineNo = line.newLine ?? line.oldLine ?? idx;
                  const lineSide = line.kind === 'add' ? 'add' : line.kind === 'remove' ? 'remove' : 'context';
                  const matchingComments = thread.reviewComments.filter(
                    (c) => c.filePath === file.path && c.lineNumber === lineNo && c.side === lineSide
                  );
                  const isCommentTarget =
                    activeLine?.filePath === file.path &&
                    activeLine?.lineNumber === lineNo &&
                    activeLine?.side === lineSide;

                  if (line.kind === 'meta') {
                    return (
                      <div key={idx} className="px-4 py-1.5 bg-[#0e1520] text-sky-400/90 border-y border-[#1a2433]">
                        {line.content}
                      </div>
                    );
                  }

                  return (
                    <div key={idx}>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveLine({ filePath: file.path, lineNumber: lineNo, side: lineSide });
                          setCommentDraft('');
                        }}
                        className={`w-full text-left flex items-start gap-3 px-3 py-1 transition-colors cursor-pointer group ${
                          line.kind === 'add'
                            ? 'bg-emerald-950/35 hover:bg-emerald-950/55 text-emerald-100'
                            : line.kind === 'remove'
                              ? 'bg-red-950/35 hover:bg-red-950/55 text-red-100'
                              : 'hover:bg-[#131a24] text-[#cbd5e1]'
                        }`}
                      >
                        <span className="w-8 text-right text-[#64748b] tabular-nums select-none shrink-0">
                          {line.oldLine ?? ''}
                        </span>
                        <span className="w-8 text-right text-[#64748b] tabular-nums select-none shrink-0">
                          {line.newLine ?? ''}
                        </span>
                        <span className="w-3 text-center select-none shrink-0">
                          {line.kind === 'add' ? '+' : line.kind === 'remove' ? '-' : ' '}
                        </span>
                        <span className="flex-1 whitespace-pre">{line.content || ' '}</span>
                        <MessageSquarePlus
                          className="w-3.5 h-3.5 text-[#64748b] opacity-0 group-hover:opacity-100 shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                      </button>

                      {matchingComments.map((comment) => (
                        <div
                          key={comment.id}
                          className="mx-12 my-1.5 px-3.5 py-2 rounded-lg bg-[#141e2c] border border-sky-800/60 flex items-start justify-between gap-3 font-sans text-xs"
                        >
                          <div className="space-y-0.5">
                            <p className="text-[#e2e8f0] leading-relaxed">{comment.text}</p>
                            <p className="text-[10px] font-mono text-[#64748b]">
                              Uwaga do linii {comment.lineNumber} · {comment.createdAt}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onDeleteComment(comment.id)}
                            aria-label="Usuń uwagę z recenzji"
                            className="p-1 text-[#64748b] hover:text-red-400 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ))}

                      {isCommentTarget && (
                        <form
                          onSubmit={handleSubmitComment}
                          className="mx-12 my-2 p-3 rounded-lg bg-[#111720] border border-sky-500/60 font-sans flex flex-wrap items-center gap-2"
                        >
                          <label htmlFor="diff-line-comment" className="sr-only">
                            Uwaga do linii {lineNo}
                          </label>
                          <input
                            id="diff-line-comment"
                            type="text"
                            autoFocus
                            value={commentDraft}
                            onChange={(e) => setCommentDraft(e.target.value)}
                            placeholder={`Dodaj uwagę do linii ${lineNo}...`}
                            className="flex-1 min-w-[200px] rounded-md bg-[#0b0f14] border border-[#212b38] px-3 py-1.5 text-xs text-[#f1f5f9] focus:outline-none focus:border-sky-500"
                          />
                          <button
                            type="submit"
                            disabled={!commentDraft.trim()}
                            className="px-3 py-1.5 rounded-md bg-sky-500 text-[#07111a] text-xs font-semibold hover:bg-sky-400 disabled:opacity-40 cursor-pointer"
                          >
                            Zapisz
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveLine(null)}
                            className="px-2.5 py-1.5 rounded-md text-xs text-[#94a3b8] hover:text-[#f1f5f9] cursor-pointer"
                          >
                            Anuluj
                          </button>
                        </form>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {thread.reviewComments.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-[#111720] border border-[#212b38] rounded-xl p-4">
          <p className="text-xs text-[#cbd5e1]">
            Zapisanych uwag w tym wątku: <span className="font-mono text-sky-400 tabular-nums">{thread.reviewComments.length}</span>
          </p>
          <button
            type="button"
            onClick={() =>
              onSendCommentsToThread(formatReviewCommentsForAgent(thread.reviewComments, thread.title))
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-500 text-[#07111a] text-xs font-semibold hover:bg-sky-400 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
            Przekaż uwagi do wątku
          </button>
        </div>
      )}
    </div>
  );
}
