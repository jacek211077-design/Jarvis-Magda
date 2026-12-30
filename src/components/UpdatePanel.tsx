import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  CheckCircle2,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import {
  applyAppUpdate,
  checkForAppUpdate,
  restoreBuiltinApp,
  rollbackAppUpdate,
  saveUpdateRepo,
  type UpdateCheckResult,
  type UpdaterStatus,
} from '../utils/updater';

interface UpdatePanelProps {
  status: UpdaterStatus;
  checkResult: UpdateCheckResult | null;
  onStatusChange: (next: UpdaterStatus) => void;
  onCheckResultChange: (next: UpdateCheckResult | null) => void;
}

function formatDatePl(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('pl-PL', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function UpdatePanel({
  status,
  checkResult,
  onStatusChange,
  onCheckResultChange,
}: UpdatePanelProps) {
  const [repoDraft, setRepoDraft] = useState(status.repo);
  const [busy, setBusy] = useState<'idle' | 'saving' | 'checking' | 'applying' | 'rollback' | 'restore'>('idle');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    setRepoDraft(status.repo);
  }, [status.repo]);

  const handleSaveAndCheck = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setConfirmOpen(false);
    const trimmed = repoDraft.trim();
    if (!trimmed) {
      setErrorMsg('Wpisz nazwę repozytorium w formacie: użytkownik/repozytorium (np. jacek/magda).');
      return;
    }

    try {
      setBusy('saving');
      const savedStatus = await saveUpdateRepo(trimmed);
      onStatusChange(savedStatus);
      setBusy('checking');
      const result = await checkForAppUpdate();
      onStatusChange(result.status);
      onCheckResultChange(result);
      if (result.updateAvailable) {
        setInfoMsg(
          result.requiresShellUpdate
            ? `Dostępna wersja ${result.latest.version}, wymaga jednorazowej aktualizacji pliku .exe.`
            : `Znaleziono nową wersję: v${result.latest.version}${result.latest.commit ? ` (${result.latest.commit})` : ''}.`
        );
      } else {
        setInfoMsg('Masz już najnowszą dostępną wersję aplikacji.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Nie udało się sprawdzić aktualizacji.');
    } finally {
      setBusy('idle');
    }
  };

  const handleCheckOnly = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setConfirmOpen(false);
    try {
      setBusy('checking');
      const result = await checkForAppUpdate();
      onStatusChange(result.status);
      onCheckResultChange(result);
      if (result.updateAvailable) {
        setInfoMsg(
          result.requiresShellUpdate
            ? `Dostępna wersja ${result.latest.version}, wymaga jednorazowej aktualizacji pliku .exe.`
            : `Znaleziono nową wersję: v${result.latest.version}${result.latest.commit ? ` (${result.latest.commit})` : ''}.`
        );
      } else {
        setInfoMsg('Masz już najnowszą dostępną wersję aplikacji.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Nie udało się sprawdzić aktualizacji.');
    } finally {
      setBusy('idle');
    }
  };

  const handleConfirmApply = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      setBusy('applying');
      const applied = await applyAppUpdate();
      onStatusChange(applied.status);
      onCheckResultChange(null);
      setConfirmOpen(false);
      setInfoMsg(`Zainstalowano wersję v${applied.installedVersion}. Odświeżam okno aplikacji…`);
      window.setTimeout(() => {
        window.location.reload();
      }, 900);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Nie udało się zainstalować aktualizacji.');
      setBusy('idle');
    }
  };

  const handleRollback = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setConfirmOpen(false);
    try {
      setBusy('rollback');
      const next = await rollbackAppUpdate();
      onStatusChange(next);
      onCheckResultChange(null);
      setInfoMsg('Przywrócono poprzednią wersję. Odświeżam okno…');
      window.setTimeout(() => {
        window.location.reload();
      }, 800);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Nie udało się cofnąć aktualizacji.');
      setBusy('idle');
    }
  };

  const handleRestoreBuiltin = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setConfirmOpen(false);
    try {
      setBusy('restore');
      const next = await restoreBuiltinApp();
      onStatusChange(next);
      onCheckResultChange(null);
      setInfoMsg('Przywrócono wersję wbudowaną w instalator. Odświeżam okno…');
      window.setTimeout(() => {
        window.location.reload();
      }, 800);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Nie udało się przywrócić wersji wbudowanej.');
      setBusy('idle');
    }
  };

  const isBusy = busy !== 'idle';

  return (
    <section
      id="aktualizacje-github"
      className="bg-[#111720] border border-[#212b38] rounded-xl p-6 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-base font-semibold text-[#f1f5f9]">
              Aktualizacje z GitHub (bez przebudowywania .exe)
            </h2>
            <span className="text-xs font-mono text-[#94a3b8]">
              v{status.currentVersion}
              {status.currentCommit ? ` (${status.currentCommit})` : ''}
              {' · '}
              {status.source === 'override'
                ? 'aktualizacja lokalna'
                : status.source === 'builtin'
                  ? 'wersja wbudowana'
                  : 'podgląd przeglądarkowy'}
            </span>
          </div>
          <p className="text-xs text-[#94a3b8] leading-relaxed max-w-3xl">
            Nowe zmiany z GitHub pobierają się jako lekki pakiet interfejsu z weryfikacją sumy kontrolnej SHA-256.
            Lokalny silnik <span className="text-[#e2e8f0] font-medium">Strata</span>, historia rozmów i prywatny klucz{' '}
            <span className="text-[#e2e8f0] font-medium">ElevenLabs</span> zostają nienaruszone.
          </p>
        </div>

        <div className="inline-flex items-center gap-1.5 text-xs text-emerald-400 whitespace-nowrap shrink-0">
          <ShieldCheck className="w-4 h-4" aria-hidden="true" />
          <span>Ochrona klucza .env aktywna</span>
        </div>
      </div>

      {!status.supported ? (
        <div className="rounded-lg bg-[#0b0f14] border border-[#212b38] px-4 py-3 text-xs text-[#94a3b8] leading-relaxed">
          Ten podgląd działa w przeglądarce — jednoklikowe pobieranie i instalacja aktualizacji z GitHub
          aktywują się automatycznie w zainstalowanej aplikacji desktopowej <span className="text-[#e2e8f0]">MAGDA</span> na Windows 11.
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end gap-3">
            <div className="flex-1 space-y-1.5">
              <label htmlFor="magda-github-repo" className="block text-xs font-medium text-[#cbd5e1]">
                Repozytorium GitHub (użytkownik/repozytorium)
              </label>
              <input
                id="magda-github-repo"
                type="text"
                value={repoDraft}
                onChange={(e) => setRepoDraft(e.target.value)}
                placeholder="np. jacek/magda"
                disabled={isBusy}
                className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3.5 py-2.5 text-sm font-mono text-[#f1f5f9] placeholder:text-[#64748b] focus:outline-none focus:border-sky-500 disabled:opacity-50"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={isBusy || !repoDraft.trim()}
                onClick={() =>
                  void (repoDraft.trim() !== status.repo ? handleSaveAndCheck() : handleCheckOnly())
                }
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-sky-500 text-[#07111a] text-xs font-semibold hover:bg-sky-400 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {busy === 'saving' || busy === 'checking' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                {repoDraft.trim() !== status.repo ? 'Zapisz i sprawdź' : 'Sprawdź aktualizacje'}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[11px] font-mono text-[#64748b]">
            <span>Rdzeń desktop: v{status.shellVersion}</span>
            <span>Ostatnie sprawdzenie: {formatDatePl(status.lastCheckedAt)}</span>
            {status.installedAt && <span>Zainstalowano: {formatDatePl(status.installedAt)}</span>}
          </div>

          {errorMsg && (
            <div role="alert" className="rounded-lg bg-red-950/35 border border-red-900/70 px-4 py-3 text-xs text-red-200 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {infoMsg && !errorMsg && (
            <div className="rounded-lg bg-emerald-950/25 border border-emerald-900/60 px-4 py-3 text-xs text-emerald-200 flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" aria-hidden="true" />
              <span>{infoMsg}</span>
            </div>
          )}

          {checkResult?.updateAvailable && (
            <div className="rounded-lg bg-[#0b0f14] border border-sky-500/50 p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-[#f1f5f9]">
                    Dostępna aktualizacja: v{checkResult.latest.version}
                    {checkResult.latest.commit ? (
                      <span className="ml-2 text-xs font-mono text-sky-400">{checkResult.latest.commit}</span>
                    ) : null}
                  </p>
                  <p className="text-xs text-[#94a3b8]">
                    Opublikowano: {formatDatePl(checkResult.latest.publishedAt)}
                  </p>
                  {checkResult.latest.notes && (
                    <p className="text-xs text-[#cbd5e1] leading-relaxed pt-1">
                      {checkResult.latest.notes}
                    </p>
                  )}
                </div>

                {!checkResult.requiresShellUpdate && !confirmOpen && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setConfirmOpen(true)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-sky-500 text-[#07111a] text-xs font-semibold hover:bg-sky-400 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45"
                  >
                    <ArrowDownToLine className="w-3.5 h-3.5" aria-hidden="true" />
                    Zainstaluj aktualizację
                  </button>
                )}
              </div>

              {checkResult.requiresShellUpdate && (
                <p className="text-xs text-amber-300">
                  Ta wersja wymaga jednorazowego przebudowania pliku instalatora `.exe` (rdzeń v{checkResult.latest.minShellVersion}).
                </p>
              )}

              {confirmOpen && !checkResult.requiresShellUpdate && (
                <div className="pt-3 border-t border-[#212b38] flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-[#cbd5e1]">
                    Potwierdzić pobranie i instalację? Twoje ustawienia <span className="text-[#f1f5f9]">Strata</span>, pamięć i klucz <span className="text-[#f1f5f9]">ElevenLabs</span> zostaną zachowane.
                  </p>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setConfirmOpen(false)}
                      className="px-3 py-1.5 rounded-lg border border-[#2e3c4f] text-xs font-medium text-[#cbd5e1] hover:bg-[#172130] cursor-pointer disabled:opacity-45"
                    >
                      Anuluj
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleConfirmApply()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-sky-500 text-[#07111a] text-xs font-semibold hover:bg-sky-400 cursor-pointer disabled:opacity-45"
                    >
                      {busy === 'applying' ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                          Pobieranie i weryfikacja…
                        </>
                      ) : (
                        'Potwierdź i zainstaluj'
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {(status.canRollback || status.canRestoreBuiltin) && (
            <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-[#212b38]">
              {status.canRollback && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleRollback()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#2e3c4f] text-xs font-medium text-[#cbd5e1] hover:bg-[#172130] cursor-pointer disabled:opacity-45"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  Cofnij do {status.previousVersion ? `v${status.previousVersion}` : 'poprzedniej wersji'}
                </button>
              )}
              {status.canRestoreBuiltin && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleRestoreBuiltin()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#212b38] text-xs font-medium text-[#94a3b8] hover:text-[#f1f5f9] hover:bg-[#172130] cursor-pointer disabled:opacity-45"
                >
                  Przywróć wersję wbudowaną (.exe)
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
