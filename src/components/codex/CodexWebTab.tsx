import { useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  Globe,
  Loader2,
  Paperclip,
  Search,
  ShieldCheck,
} from 'lucide-react';
import type { CodexContextAttachment, CodexWebSource } from '../../utils/codex';
import { getSafeHref } from '../../utils/security';
import { fetchWebPageOnline, searchWebOnline, type WebFetchResponse } from '../../utils/webClient';

interface CodexWebTabProps {
  activeThreadTitle: string;
  allowedDomains: string;
  webAccessEnabled: boolean;
  onToggleWebAccess: () => void;
  onAttachContext: (attachment: CodexContextAttachment) => void;
  onAllowDomainInSandbox: (domain: string) => void;
  onSendSourcesToChat: (query: string, sources: CodexWebSource[]) => void;
}

function WebAiAccessSwitch({
  enabled,
  onToggle,
}: {
  enabled: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      onClick={onToggle}
      aria-label="Dostęp modelu AI do internetu i wyszukiwarki"
      className={`inline-flex items-center gap-2.5 px-3.5 py-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
        enabled
          ? 'bg-emerald-950/40 border-emerald-700/70 text-emerald-200 hover:bg-emerald-950/60'
          : 'bg-[#0b0f14] border-[#2e3c4f] text-[#94a3b8] hover:text-[#e2e8f0]'
      }`}
    >
      <span>Dostęp dla AI</span>
      <span
        aria-hidden="true"
        className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${
          enabled ? 'bg-emerald-500' : 'bg-[#2a3647]'
        }`}
      >
        <span
          className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${
            enabled ? 'translate-x-3.5' : 'translate-x-0.5'
          }`}
        />
      </span>
      <span className={`font-mono text-[11px] tabular-nums ${enabled ? 'text-emerald-300' : 'text-[#64748b]'}`}>
        {enabled ? 'ON' : 'OFF'}
      </span>
    </button>
  );
}

export function CodexWebTab({
  activeThreadTitle,
  allowedDomains,
  webAccessEnabled,
  onToggleWebAccess,
  onAttachContext,
  onAllowDomainInSandbox,
  onSendSourcesToChat,
}: CodexWebTabProps) {
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchProvider, setSearchProvider] = useState<string | null>(null);
  const [results, setResults] = useState<CodexWebSource[]>([]);

  const [urlInput, setUrlInput] = useState('');
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [pageData, setPageData] = useState<WebFetchResponse | null>(null);

  const [attachedNotice, setAttachedNotice] = useState<string | null>(null);

  const showNotice = (text: string) => {
    setAttachedNotice(text);
    window.setTimeout(() => setAttachedNotice(null), 2600);
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = query.trim();
    if (!clean || searching) return;
    setSearching(true);
    setSearchError(null);
    try {
      const data = await searchWebOnline(clean);
      setResults(data.results);
      setSearchProvider(data.provider);
      if (data.results.length === 0) {
        setSearchError('Nie znaleziono pasujących wyników. Spróbuj krótszego lub bardziej ogólnego zapytania.');
      }
    } catch (err) {
      setResults([]);
      setSearchError(err instanceof Error ? err.message : 'Błąd połączenia z wyszukiwarką.');
    } finally {
      setSearching(false);
    }
  };

  const handleFetchUrl = async (targetUrl?: string) => {
    const clean = (targetUrl ?? urlInput).trim();
    if (!clean || fetching) return;
    if (targetUrl) setUrlInput(targetUrl);
    setFetching(true);
    setFetchError(null);
    try {
      const data = await fetchWebPageOnline(clean);
      setPageData(data);
    } catch (err) {
      setPageData(null);
      setFetchError(err instanceof Error ? err.message : 'Nie udało się pobrać wskazanej strony.');
    } finally {
      setFetching(false);
    }
  };

  const isDomainAllowed = (domain: string) => {
    if (!domain) return false;
    return allowedDomains
      .toLowerCase()
      .split(/[\s,;]+/)
      .some((d) => d === domain.toLowerCase());
  };

  return (
    <div className="space-y-6">
      <section className="bg-[#111720] border border-[#212b38] rounded-xl p-5 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5 max-w-3xl">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-sky-400" aria-hidden="true" />
            <h2 className="text-base font-semibold text-[#f1f5f9]">
              Dostęp do internetu (wyszukiwarka i czytnik stron)
            </h2>
          </div>
          <p className="text-xs text-[#94a3b8] leading-relaxed">
            Wyszukuj aktualną dokumentację i pobieraj czysty tekst stron publicznych przez bezpieczne proxy serwera (0 PLN, bez kluczy API). Treści z internetu są traktowane jako dane niezaufane zgodnie z <code className="text-[#e2e8f0]">SECURITY.md</code>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <WebAiAccessSwitch enabled={webAccessEnabled} onToggle={onToggleWebAccess} />
          <div className="inline-flex items-center gap-2 text-xs text-emerald-300 bg-emerald-950/30 border border-emerald-800/50 rounded-lg px-3 py-1.5 shrink-0">
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Ochrona adresów lokalnych aktywna</span>
          </div>
        </div>
      </section>

      {attachedNotice && (
        <div
          role="status"
          className="px-4 py-2.5 rounded-lg bg-sky-500/10 border border-sky-500/40 text-xs text-sky-200"
        >
          {attachedNotice}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Live web search */}
        <section className="xl:col-span-6 bg-[#111720] border border-[#212b38] rounded-xl p-5 space-y-4">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-[#f1f5f9]">Wyszukiwarka internetowa</h3>
            <p className="text-xs text-[#94a3b8]">
              Wyniki możesz w jednym kliknięciu przekazać do czatu „{activeThreadTitle}”.
            </p>
          </div>

          <form onSubmit={(e) => void handleSearch(e)} className="flex gap-2">
            <label htmlFor="codex-web-query" className="sr-only">
              Zapytanie do wyszukiwarki
            </label>
            <input
              id="codex-web-query"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="np. PowerShell 7.5 MSI download Windows 11"
              className="flex-1 min-w-0 rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs text-[#f1f5f9] focus:outline-none focus:border-sky-500"
            />
            <button
              type="submit"
              disabled={!query.trim() || searching}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-500 text-[#07111a] text-xs font-semibold hover:bg-sky-400 disabled:opacity-40 whitespace-nowrap cursor-pointer"
            >
              {searching ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <Search className="w-3.5 h-3.5" aria-hidden="true" />}
              Szukaj
            </button>
          </form>

          {searchError && (
            <div className="flex items-start gap-2 rounded-lg bg-amber-950/30 border border-amber-800/60 px-3 py-2.5 text-xs text-amber-200">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{searchError}</span>
            </div>
          )}

          {results.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748b]">
                <span>Wyniki ({results.length}) · źródło: {searchProvider || 'duckduckgo'}</span>
                <button
                  type="button"
                  onClick={() => onSendSourcesToChat(query.trim() || 'Wyszukiwanie WWW', results.slice(0, 5))}
                  className="text-sky-400 hover:text-sky-300 font-medium cursor-pointer"
                >
                  Wyślij top 5 do aktywnego czatu →
                </button>
              </div>

              <div className="divide-y divide-[#212b38] border border-[#212b38] rounded-lg bg-[#0b0f14] overflow-hidden">
                {results.map((item) => {
                  const safeHref = getSafeHref(item.url);
                  return (
                    <article key={item.url} className="p-3.5 space-y-1.5">
                      <div className="flex items-start justify-between gap-3">
                        {safeHref ? (
                          <a
                            href={safeHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs font-semibold text-sky-300 hover:text-sky-200 inline-flex items-center gap-1 leading-snug"
                          >
                            <span>{item.title}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                          </a>
                        ) : (
                          <span className="text-xs font-semibold text-[#e2e8f0]">{item.title}</span>
                        )}
                        <span className="text-[10px] font-mono text-[#64748b] shrink-0">{item.domain}</span>
                      </div>
                      {item.snippet && (
                        <p className="text-xs text-[#94a3b8] leading-relaxed">{item.snippet}</p>
                      )}
                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        <button
                          type="button"
                          onClick={() => void handleFetchUrl(item.url)}
                          className="text-[11px] text-[#cbd5e1] hover:text-white cursor-pointer"
                        >
                          Otwórz w czytniku
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onAttachContext({
                              id: `web-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                              label: `${item.domain}: ${item.title.slice(0, 40)}`,
                              content: `${item.snippet || item.title}\nŹródło: ${item.url}`,
                              kind: 'web_page',
                              sourceUrl: item.url,
                            });
                            showNotice(`Dołączono źródło „${item.domain}” do aktywnego czatu.`);
                          }}
                          className="inline-flex items-center gap-1 text-[11px] text-sky-400 hover:text-sky-300 cursor-pointer"
                        >
                          <Paperclip className="w-3 h-3" aria-hidden="true" />
                          Dołącz do czatu
                        </button>
                        {item.domain && !isDomainAllowed(item.domain) && (
                          <button
                            type="button"
                            onClick={() => {
                              onAllowDomainInSandbox(item.domain);
                              showNotice(`Dodano domenę ${item.domain} do listy dozwolonych w sandboxie.`);
                            }}
                            className="text-[11px] text-emerald-400 hover:text-emerald-300 cursor-pointer"
                          >
                            + Allowlist sandbox
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          )}

          {!searching && results.length === 0 && !searchError && (
            <div className="rounded-lg border border-dashed border-[#212b38] p-6 text-center text-xs text-[#64748b]">
              Wpisz hasło powyżej, np. dokumentację Windows 11, PowerShell 7 lub .NET 10, aby pobrać aktualne wyniki z sieci.
            </div>
          )}
        </section>

        {/* Right: Safe webpage reader */}
        <section className="xl:col-span-6 bg-[#111720] border border-[#212b38] rounded-xl p-5 space-y-4">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-[#f1f5f9]">Bezpieczny czytnik strony (URL)</h3>
            <p className="text-xs text-[#94a3b8]">
              Pobiera treść tekstową z publicznych adresów <code className="text-[#cbd5e1]">https://</code> (blokuje localhost, sieć LAN oraz zasoby prywatne).
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleFetchUrl();
            }}
            className="flex gap-2"
          >
            <label htmlFor="codex-web-url" className="sr-only">
              Adres strony URL
            </label>
            <input
              id="codex-web-url"
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://learn.microsoft.com/..."
              className="flex-1 min-w-0 rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs font-mono text-[#f1f5f9] focus:outline-none focus:border-sky-500"
            />
            <button
              type="submit"
              disabled={!urlInput.trim() || fetching}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#2e3c4f] text-xs font-medium text-[#f1f5f9] hover:bg-[#172130] disabled:opacity-40 whitespace-nowrap cursor-pointer"
            >
              {fetching ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <Globe className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />}
              Pobierz
            </button>
          </form>

          {fetchError && (
            <div className="flex items-start gap-2 rounded-lg bg-red-950/30 border border-red-900/60 px-3 py-2.5 text-xs text-red-200">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{fetchError}</span>
            </div>
          )}

          {pageData ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#212b38]">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#f1f5f9] truncate">{pageData.title}</p>
                  <p className="text-[11px] font-mono text-[#64748b] truncate">
                    {pageData.domain} · {pageData.contentType}
                    {pageData.truncated ? ' · skrócono do limitu' : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {pageData.domain && !isDomainAllowed(pageData.domain) && (
                    <button
                      type="button"
                      onClick={() => {
                        onAllowDomainInSandbox(pageData.domain);
                        showNotice(`Dodano ${pageData.domain} do dozwolonych domen w sandboxie.`);
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-emerald-800/60 text-[11px] text-emerald-300 hover:bg-emerald-950/40 cursor-pointer"
                    >
                      + Allowlist
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onAttachContext({
                        id: `page-${Date.now()}`,
                        label: `${pageData.domain}: ${pageData.title.slice(0, 36)}`,
                        content: `${pageData.text.slice(0, 2200)}\n\nŹródło: ${pageData.url}`,
                        kind: 'web_page',
                        sourceUrl: pageData.url,
                      });
                      showNotice(`Dołączono treść strony „${pageData.domain}” do aktywnego czatu.`);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-sky-500 text-[#07111a] text-xs font-semibold hover:bg-sky-400 cursor-pointer"
                  >
                    <Paperclip className="w-3.5 h-3.5" aria-hidden="true" />
                    Dołącz do czatu
                  </button>
                </div>
              </div>

              <pre className="max-h-[340px] overflow-auto rounded-lg bg-[#0b0f14] border border-[#212b38] p-3.5 text-xs font-mono text-[#cbd5e1] whitespace-pre-wrap leading-relaxed">
                {pageData.text || 'Strona nie zawiera czytelnego tekstu.'}
              </pre>
            </div>
          ) : (
            !fetching &&
            !fetchError && (
              <div className="rounded-lg border border-dashed border-[#212b38] p-6 text-center text-xs text-[#64748b]">
                Wklej dowolny publiczny adres URL (np. <code className="text-[#94a3b8]">https://example.com</code>) lub kliknij „Otwórz w czytniku” przy wyniku wyszukiwania.
              </div>
            )
          )}
        </section>
      </div>
    </div>
  );
}
