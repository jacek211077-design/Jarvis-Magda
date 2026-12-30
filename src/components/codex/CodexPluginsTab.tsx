import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Globe,
  Loader2,
  LogOut,
  Plug,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import {
  countPluginStats,
  EXTERNAL_PLUGIN_PRESETS,
  validateExternalPluginInput,
  type ExternalPluginCategory,
  type InstalledPlugin,
  type PluginLiveSnapshot,
} from '../../utils/plugins';
import { getSafeHref } from '../../utils/security';

export interface GoogleAuthUiState {
  isCheckingAuth: boolean;
  needsAuth: boolean;
  userEmail: string | null;
  userName: string | null;
  isSigningIn: boolean;
  notice: string | null;
}

interface CodexPluginsTabProps {
  plugins: InstalledPlugin[];
  snapshots: Record<string, PluginLiveSnapshot>;
  googleAuth: GoogleAuthUiState;
  onGoogleSignIn: () => Promise<void>;
  onGoogleSignOut: () => Promise<void>;
  onSyncGooglePlugin: (pluginId: string) => Promise<void>;
  onSyncAllGooglePlugins: () => Promise<void>;
  onSyncExternalPlugin: (pluginId: string, sessionBearerToken?: string) => Promise<void>;
  onToggleInstalled: (pluginId: string) => void;
  onToggleAiAccess: (pluginId: string) => void;
  onAddExternalPlugin: (plugin: InstalledPlugin, sessionBearerToken?: string) => void;
  onDeletePlugin: (pluginId: string) => void;
}

const CATEGORY_LABEL: Record<ExternalPluginCategory, string> = {
  rest_json: 'REST / JSON API',
  webhook: 'Webhook HTTP',
  mcp_http: 'MCP / Zdalne narzędzie',
};

function GoogleLogoSvg() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      className="w-4 h-4 shrink-0"
      aria-hidden="true"
    >
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

function AiAccessSwitch({
  plugin,
  onToggle,
}: {
  plugin: InstalledPlugin;
  onToggle: () => void;
}) {
  const active = plugin.installed && plugin.aiAccessEnabled;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={active}
      disabled={!plugin.installed}
      onClick={onToggle}
      aria-label={`Dostęp modelu AI do wtyczki ${plugin.name}`}
      className={`inline-flex items-center gap-2.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
        active
          ? 'bg-emerald-950/40 border-emerald-700/70 text-emerald-200 hover:bg-emerald-950/60'
          : 'bg-[#0b0f14] border-[#2e3c4f] text-[#94a3b8] hover:text-[#e2e8f0]'
      }`}
    >
      <span>Dostęp dla AI</span>
      <span
        aria-hidden="true"
        className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${
          active ? 'bg-emerald-500' : 'bg-[#2a3647]'
        }`}
      >
        <span
          className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${
            active ? 'translate-x-3.5' : 'translate-x-0.5'
          }`}
        />
      </span>
      <span className={`font-mono text-[11px] tabular-nums ${active ? 'text-emerald-300' : 'text-[#64748b]'}`}>
        {active ? 'ON' : 'OFF'}
      </span>
    </button>
  );
}

export function CodexPluginsTab({
  plugins,
  snapshots,
  googleAuth,
  onGoogleSignIn,
  onGoogleSignOut,
  onSyncGooglePlugin,
  onSyncAllGooglePlugins,
  onSyncExternalPlugin,
  onToggleInstalled,
  onToggleAiAccess,
  onAddExternalPlugin,
  onDeletePlugin,
}: CodexPluginsTabProps) {
  const [name, setName] = useState('');
  const [endpointUrl, setEndpointUrl] = useState('');
  const [category, setCategory] = useState<ExternalPluginCategory>('rest_json');
  const [httpMethod, setHttpMethod] = useState<'GET' | 'POST'>('GET');
  const [description, setDescription] = useState('');
  const [requestBody, setRequestBody] = useState('');
  const [sessionTokenDraft, setSessionTokenDraft] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [sessionTokensByPlugin, setSessionTokensByPlugin] = useState<Record<string, string>>({});
  const [expandedSnapshots, setExpandedSnapshots] = useState<Record<string, boolean>>({});

  const stats = countPluginStats(plugins);
  const googlePlugins = plugins.filter((p) => p.kind === 'google');
  const externalPlugins = plugins.filter((p) => p.kind === 'external');

  const handleApplyPreset = (presetId: string) => {
    const preset = EXTERNAL_PLUGIN_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setName(preset.name);
    setEndpointUrl(preset.endpointUrl);
    setCategory(preset.category);
    setHttpMethod(preset.httpMethod);
    setDescription(preset.description);
    setFormError(null);
  };

  const handleCreateExternal = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateExternalPluginInput({
      name,
      endpointUrl,
      description,
      httpMethod,
    });
    if (!check.valid || !check.cleanName || !check.cleanUrl) {
      setFormError(check.error || 'Sprawdź poprawność danych wtyczki.');
      return;
    }

    const pluginId = `plugin-ext-${Date.now()}`;
    const cleanToken = sessionTokenDraft.trim();
    if (cleanToken) {
      setSessionTokensByPlugin((prev) => ({ ...prev, [pluginId]: cleanToken }));
    }

    onAddExternalPlugin(
      {
        id: pluginId,
        name: check.cleanName,
        kind: 'external',
        category,
        description:
          description.trim() || `Zewnętrzny konektor ${CATEGORY_LABEL[category]} udostępniany modelowi Magda.`,
        endpointUrl: check.cleanUrl,
        httpMethod,
        requestBody: httpMethod === 'POST' ? requestBody.trim() || '{}' : undefined,
        scopes: [`HTTPS · ${httpMethod} · ${CATEGORY_LABEL[category]}`],
        installed: true,
        aiAccessEnabled: true,
        builtIn: false,
      },
      cleanToken || undefined
    );

    setName('');
    setEndpointUrl('');
    setDescription('');
    setRequestBody('');
    setSessionTokenDraft('');
    setFormError(null);
  };

  return (
    <div className="space-y-6">
      {/* Header summary */}
      <div className="bg-[#111720] border border-[#212b38] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-[#f1f5f9]">
            Wtyczki Google i konektory zewnętrzne
          </h2>
          <p className="text-xs text-[#94a3b8] max-w-3xl">
            Podłącz usługi Google (Gmail, Kalendarz Google, Dysk Google) oraz zewnętrzne API HTTPS. Za pomocą przełącznika <strong className="text-[#e2e8f0]">Dostęp dla AI (ON/OFF)</strong> decydujesz, z których zainstalowanych wtyczek model Magda może korzystać w czacie i trybie HUD.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums shrink-0">
          <span className="text-[#94a3b8]">
            Zainstalowane: <strong className="text-[#f1f5f9]">{stats.installedCount}</strong>
          </span>
          <span className="text-sky-400">
            Dostępne dla AI: <strong>{stats.aiEnabledCount}/{stats.installedCount}</strong>
          </span>
        </div>
      </div>

      {/* Section 1: Google Workspace Plugins */}
      <section className="bg-[#111720] border border-[#212b38] rounded-xl overflow-hidden">
        <div className="p-5 border-b border-[#212b38] flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-[#f1f5f9]">
              Wtyczki Google (Gmail, Kalendarz, Dysk)
            </h3>
            <p className="text-xs text-[#94a3b8] max-w-2xl">
              Dostęp w trybie tylko do odczytu za Twoją zgodą. Token sesji Google jest trzymany wyłącznie w pamięci RAM i nigdy nie jest zapisywany na dysku.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {googleAuth.isCheckingAuth ? (
              <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[#212b38] text-xs text-[#94a3b8]">
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                <span>Sprawdzam sesję Google...</span>
              </div>
            ) : googleAuth.needsAuth ? (
              <button
                type="button"
                onClick={() => void onGoogleSignIn()}
                disabled={googleAuth.isSigningIn}
                className="inline-flex items-center gap-2.5 px-4 py-2 rounded-lg bg-white text-[#1f1f1f] border border-[#dadce0] text-xs font-semibold hover:bg-[#f8f9fa] transition-colors shadow-sm disabled:opacity-60 whitespace-nowrap cursor-pointer"
              >
                <GoogleLogoSvg />
                <span>{googleAuth.isSigningIn ? 'Logowanie...' : 'Zaloguj się przez Google'}</span>
              </button>
            ) : (
              <>
                <div className="text-xs text-[#cbd5e1] px-2">
                  <span className="text-[#94a3b8]">Konto: </span>
                  <span className="font-mono text-emerald-300">
                    {googleAuth.userEmail || googleAuth.userName || 'Połączono'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void onSyncAllGooglePlugins()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#2e3c4f] text-xs font-medium text-[#e2e8f0] hover:bg-[#172130] whitespace-nowrap cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                  Odśwież Google
                </button>
                <button
                  type="button"
                  onClick={() => void onGoogleSignOut()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#2e3c4f] text-xs text-[#94a3b8] hover:text-red-300 hover:border-red-900/60 whitespace-nowrap cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  Wyloguj
                </button>
              </>
            )}
          </div>
        </div>

        {googleAuth.notice && (
          <div
            role="alert"
            className="mx-5 mt-4 p-3 rounded-lg bg-[#161214] border border-amber-900/60 text-xs text-amber-200 flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{googleAuth.notice}</span>
          </div>
        )}

        {googleAuth.needsAuth && !googleAuth.isCheckingAuth && (
          <div className="px-5 py-3 bg-[#0d121a] border-b border-[#212b38] text-xs text-[#94a3b8]">
            Nie jesteś jeszcze zalogowany do Google — poniżej zarządzasz instalacją i dostępem modelu AI, a prawdziwe wiadomości e-mail, wydarzenia i pliki pojawią się po kliknięciu <strong className="text-[#e2e8f0]">Zaloguj się przez Google</strong>.
          </div>
        )}

        <div className="divide-y divide-[#212b38]">
          {googlePlugins.map((plugin) => {
            const snap = snapshots[plugin.id];
            const isLoading = snap?.status === 'loading';
            return (
              <div key={plugin.id} className="p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1 flex-1 min-w-[240px]">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <h4 className="text-sm font-semibold text-[#f1f5f9]">{plugin.name}</h4>
                      <span className="text-[#64748b]" aria-hidden="true">·</span>
                      <span className="text-[#94a3b8]">
                        {googleAuth.needsAuth
                          ? 'Wymaga logowania Google'
                          : snap?.status === 'ok'
                            ? `Zsynchronizowano ${snap.fetchedAt || ''}`
                            : 'Połączono z kontem Google'}
                      </span>
                      <span className="text-[#64748b]" aria-hidden="true">·</span>
                      <span className="font-mono text-[11px] text-[#64748b]">
                        {plugin.scopes[0]?.replace('https://www.googleapis.com/auth/', '')}
                      </span>
                    </div>
                    <p className="text-xs text-[#94a3b8]">{plugin.description}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 shrink-0">
                    <label className="inline-flex items-center gap-2 text-xs text-[#cbd5e1] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={plugin.installed}
                        onChange={() => onToggleInstalled(plugin.id)}
                        className="rounded border-[#2e3c4f] bg-[#0b0f14] accent-sky-500 w-3.5 h-3.5 cursor-pointer"
                      />
                      <span>Zainstalowana</span>
                    </label>

                    <AiAccessSwitch plugin={plugin} onToggle={() => onToggleAiAccess(plugin.id)} />

                    {!googleAuth.needsAuth && plugin.installed && (
                      <button
                        type="button"
                        onClick={() => void onSyncGooglePlugin(plugin.id)}
                        disabled={isLoading}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#2e3c4f] text-xs text-[#cbd5e1] hover:bg-[#172130] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                      >
                        {isLoading ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        Pobierz dane
                      </button>
                    )}
                  </div>
                </div>

                {/* Real loading / error / live items states (zero fake data when signed out) */}
                {!googleAuth.needsAuth && isLoading && (
                  <div className="rounded-lg bg-[#0b0f14] border border-[#212b38] p-3 space-y-2 animate-pulse">
                    <div className="h-3 w-1/2 rounded bg-[#1b2432]" />
                    <div className="h-3 w-2/3 rounded bg-[#161e2a]" />
                  </div>
                )}

                {!googleAuth.needsAuth && snap?.status === 'error' && (
                  <div className="rounded-lg bg-[#161214] border border-amber-900/60 p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200">
                    <span>{snap.error}</span>
                    <button
                      type="button"
                      onClick={() => void onGoogleSignIn()}
                      className="text-sky-300 underline hover:text-sky-200 cursor-pointer"
                    >
                      Zaloguj ponownie
                    </button>
                  </div>
                )}

                {!googleAuth.needsAuth && snap?.status === 'ok' && (
                  <div className="rounded-lg bg-[#0b0f14] border border-[#212b38] p-3 space-y-2">
                    {snap.items && snap.items.length > 0 ? (
                      <ul className="space-y-1.5">
                        {snap.items.slice(0, 4).map((item) => {
                          const safeUrl = item.url ? getSafeHref(item.url) : null;
                          return (
                            <li
                              key={item.id}
                              className="flex items-baseline justify-between gap-3 text-xs border-b border-[#161e2a] last:border-b-0 pb-1.5 last:pb-0"
                            >
                              <div className="min-w-0">
                                {safeUrl ? (
                                  <a
                                    href={safeUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-sky-300 hover:text-sky-200 inline-flex items-center gap-1 font-medium truncate max-w-full"
                                  >
                                    <span className="truncate">{item.title}</span>
                                    <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                                  </a>
                                ) : (
                                  <p className="font-medium text-[#e2e8f0] truncate">{item.title}</p>
                                )}
                                {item.subtitle && (
                                  <p className="text-[11px] text-[#94a3b8] truncate">{item.subtitle}</p>
                                )}
                              </div>
                              {item.meta && (
                                <span className="font-mono text-[11px] text-[#64748b] tabular-nums shrink-0">
                                  {item.meta}
                                </span>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <p className="text-xs text-[#94a3b8]">
                        {snap.summaryText || 'Brak pozycji do wyświetlenia na tym koncie.'}
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Section 2: External Plugins */}
      <section className="bg-[#111720] border border-[#212b38] rounded-xl overflow-hidden">
        <div className="p-5 border-b border-[#212b38] flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-[#f1f5f9]">
              Wtyczki zewnętrzne (REST / JSON / Webhook / MCP)
            </h3>
            <p className="text-xs text-[#94a3b8]">
              Zewnętrzne źródła danych pobierane bezpiecznie przez serwer z ochroną przed adresami lokalnymi i prywatnymi IP (SSRF).
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-[#94a3b8]">
            Liczba wtyczek: {externalPlugins.length}
          </span>
        </div>

        {externalPlugins.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#94a3b8]">
            Nie masz jeszcze żadnych wtyczek zewnętrznych. Skorzystaj z formularza poniżej, aby podłączyć pierwszą usługę.
          </div>
        ) : (
          <div className="divide-y divide-[#212b38]">
            {externalPlugins.map((plugin) => {
              const snap = snapshots[plugin.id];
              const isLoading = snap?.status === 'loading';
              const isExpanded = Boolean(expandedSnapshots[plugin.id]);
              return (
                <div key={plugin.id} className="p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1 flex-1 min-w-[240px]">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <Plug className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
                        <h4 className="text-sm font-semibold text-[#f1f5f9]">{plugin.name}</h4>
                        <span className="text-[#64748b]" aria-hidden="true">·</span>
                        <span className="text-[#94a3b8]">
                          {plugin.category ? CATEGORY_LABEL[plugin.category] : 'REST / JSON'}
                        </span>
                        <span className="text-[#64748b]" aria-hidden="true">·</span>
                        <span className="font-mono text-[11px] text-[#64748b]">
                          {plugin.httpMethod || 'GET'}
                        </span>
                        {snap?.status === 'ok' && (
                          <>
                            <span className="text-[#64748b]" aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 text-emerald-400">
                              <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                              Pobrano {snap.fetchedAt}
                            </span>
                          </>
                        )}
                      </div>
                      <p className="text-xs text-[#94a3b8]">{plugin.description}</p>
                      {plugin.endpointUrl && (
                        <p className="text-[11px] font-mono text-[#64748b] truncate" title={plugin.endpointUrl}>
                          {plugin.endpointUrl}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 shrink-0">
                      <label className="inline-flex items-center gap-2 text-xs text-[#cbd5e1] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={plugin.installed}
                          onChange={() => onToggleInstalled(plugin.id)}
                          className="rounded border-[#2e3c4f] bg-[#0b0f14] accent-sky-500 w-3.5 h-3.5 cursor-pointer"
                        />
                        <span>Zainstalowana</span>
                      </label>

                      <AiAccessSwitch plugin={plugin} onToggle={() => onToggleAiAccess(plugin.id)} />

                      <button
                        type="button"
                        onClick={() => void onSyncExternalPlugin(plugin.id, sessionTokensByPlugin[plugin.id])}
                        disabled={isLoading || !plugin.installed}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#2e3c4f] text-xs font-medium text-[#e2e8f0] hover:bg-[#172130] disabled:opacity-40 whitespace-nowrap cursor-pointer"
                      >
                        {isLoading ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Globe className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                        )}
                        Testuj / pobierz
                      </button>

                      <button
                        type="button"
                        onClick={() => onDeletePlugin(plugin.id)}
                        aria-label={`Usuń wtyczkę ${plugin.name}`}
                        className="p-1.5 text-[#64748b] hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {snap?.status === 'error' && (
                    <div
                      role="alert"
                      className="rounded-lg bg-[#161214] border border-amber-900/60 p-3 text-xs text-amber-200 flex items-start gap-2"
                    >
                      <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{snap.error}</span>
                    </div>
                  )}

                  {snap?.status === 'ok' && snap.summaryText && (
                    <div className="rounded-lg bg-[#0b0f14] border border-[#212b38] p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#94a3b8]">
                        <span>Podgląd odpowiedzi (traktowane jako dane niezaufane dla AI)</span>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedSnapshots((prev) => ({ ...prev, [plugin.id]: !prev[plugin.id] }))
                          }
                          className="text-sky-400 hover:text-sky-300 cursor-pointer"
                        >
                          {isExpanded ? 'Zwiń' : 'Rozwiń całość'}
                        </button>
                      </div>
                      <pre
                        className={`text-[11px] font-mono text-[#cbd5e1] overflow-x-auto whitespace-pre-wrap leading-relaxed ${
                          isExpanded ? 'max-h-72 overflow-y-auto' : 'max-h-24 overflow-hidden'
                        }`}
                      >
                        <code>{snap.summaryText}</code>
                      </pre>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 3: Add New External Plugin Form */}
      <form
        onSubmit={handleCreateExternal}
        className="bg-[#111720] border border-[#212b38] rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-[#f1f5f9]">
            Podłącz nową wtyczkę zewnętrzną
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            {EXTERNAL_PLUGIN_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleApplyPreset(preset.id)}
                className="px-2.5 py-1 rounded-md border border-[#2e3c4f] text-[11px] text-[#cbd5e1] hover:bg-[#172130] whitespace-nowrap cursor-pointer"
              >
                + {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label htmlFor="plugin-ext-name" className="block text-xs text-[#94a3b8] mb-1">
              Nazwa wtyczki
            </label>
            <input
              id="plugin-ext-name"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setFormError(null);
              }}
              placeholder="np. CRM API / Kursy NBP / Home Assistant"
              className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs text-[#f1f5f9] focus:outline-none focus:border-sky-500"
            />
          </div>

          <div>
            <label htmlFor="plugin-ext-url" className="block text-xs text-[#94a3b8] mb-1">
              Adres URL endpointu (publiczny HTTPS)
            </label>
            <input
              id="plugin-ext-url"
              type="url"
              value={endpointUrl}
              onChange={(e) => {
                setEndpointUrl(e.target.value);
                setFormError(null);
              }}
              placeholder="https://api.example.com/v1/status"
              className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs font-mono text-[#f1f5f9] focus:outline-none focus:border-sky-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label htmlFor="plugin-ext-cat" className="block text-xs text-[#94a3b8] mb-1">
              Typ wtyczki
            </label>
            <select
              id="plugin-ext-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value as ExternalPluginCategory)}
              className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs text-[#f1f5f9]"
            >
              <option value="rest_json">REST / JSON API</option>
              <option value="webhook">Webhook HTTP</option>
              <option value="mcp_http">MCP / Zdalne narzędzie</option>
            </select>
          </div>

          <div>
            <label htmlFor="plugin-ext-method" className="block text-xs text-[#94a3b8] mb-1">
              Metoda HTTP
            </label>
            <select
              id="plugin-ext-method"
              value={httpMethod}
              onChange={(e) => setHttpMethod(e.target.value === 'POST' ? 'POST' : 'GET')}
              className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs font-mono text-[#f1f5f9]"
            >
              <option value="GET">GET</option>
              <option value="POST">POST (JSON)</option>
            </select>
          </div>

          <div>
            <label htmlFor="plugin-ext-token" className="block text-xs text-[#94a3b8] mb-1">
              Opcjonalny token Bearer (tylko w pamięci sesji)
            </label>
            <input
              id="plugin-ext-token"
              type="password"
              value={sessionTokenDraft}
              onChange={(e) => setSessionTokenDraft(e.target.value)}
              placeholder="Niezapisywany w pamięci trwałej"
              autoComplete="off"
              className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs font-mono text-[#f1f5f9]"
            />
          </div>
        </div>

        <div>
          <label htmlFor="plugin-ext-desc" className="block text-xs text-[#94a3b8] mb-1">
            Opis dla modelu Magda (kiedy i do czego służy wtyczka)
          </label>
          <input
            id="plugin-ext-desc"
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="np. Pobiera aktualne kursy walut lub status zamówień"
            className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs text-[#f1f5f9]"
          />
        </div>

        {httpMethod === 'POST' && (
          <div>
            <label htmlFor="plugin-ext-body" className="block text-xs text-[#94a3b8] mb-1">
              Treść zapytania JSON (POST)
            </label>
            <textarea
              id="plugin-ext-body"
              rows={2}
              value={requestBody}
              onChange={(e) => setRequestBody(e.target.value)}
              placeholder='{"action": "status"}'
              className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs font-mono text-[#f1f5f9]"
            />
          </div>
        )}

        {formError && (
          <p role="alert" className="text-xs text-red-400">
            {formError}
          </p>
        )}

        <button
          type="submit"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-500 text-[#07111a] text-xs font-semibold hover:bg-sky-400 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          Zainstaluj wtyczkę zewnętrzną
        </button>
      </form>
    </div>
  );
}
