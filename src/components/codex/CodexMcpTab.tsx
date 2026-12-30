import { useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Server,
  ShieldAlert,
  Terminal,
  Trash2,
  Wrench,
} from 'lucide-react';
import {
  buildMcpClientsConfigJson,
  buildWindowsMcpBridgeCommand,
  countMcpServerStats,
  MCP_PRESETS,
  parseCustomToolsInput,
  validateMcpServerInput,
  type McpServerConfig,
  type McpServerRuntimeState,
  type McpTransportKind,
} from '../../utils/mcp';
import { triggerTextDownload } from '../../utils/windowsInstaller';

interface CodexMcpTabProps {
  servers: McpServerConfig[];
  runtimeStates: Record<string, McpServerRuntimeState>;
  sessionTokens: Record<string, string>;
  onConnectServer: (serverId: string, sessionBearerToken?: string) => Promise<void>;
  onRunServerTool: (
    serverId: string,
    toolName: string,
    argumentsJson: string,
    sessionBearerToken?: string
  ) => Promise<void>;
  onToggleInstalled: (serverId: string) => void;
  onToggleAiAccess: (serverId: string) => void;
  onAddServer: (server: McpServerConfig, sessionBearerToken?: string) => void;
  onDeleteServer: (serverId: string) => void;
  onSetSessionToken: (serverId: string, token: string) => void;
}

const TRANSPORT_LABEL: Record<McpTransportKind, string> = {
  stdio_bridge: 'Mostek lokalny (Stdio → HTTP)',
  local_http: 'Lokalny endpoint MCP (HTTP)',
  remote_https: 'Zdalny serwer MCP (HTTPS)',
};

function McpAiAccessSwitch({
  server,
  onToggle,
}: {
  server: McpServerConfig;
  onToggle: () => void;
}) {
  const active = server.installed && server.aiAccessEnabled;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={active}
      disabled={!server.installed}
      onClick={onToggle}
      aria-label={`Dostęp modelu AI do serwera MCP ${server.name}`}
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

export function CodexMcpTab({
  servers,
  runtimeStates,
  sessionTokens,
  onConnectServer,
  onRunServerTool,
  onToggleInstalled,
  onToggleAiAccess,
  onAddServer,
  onDeleteServer,
  onSetSessionToken,
}: CodexMcpTabProps) {
  const [name, setName] = useState('');
  const [transport, setTransport] = useState<McpTransportKind>('stdio_bridge');
  const [endpointUrl, setEndpointUrl] = useState('http://127.0.0.1:8768/mcp');
  const [stdioCommand, setStdioCommand] = useState('npx');
  const [stdioArgs, setStdioArgs] = useState('');
  const [bridgePort, setBridgePort] = useState('8768');
  const [description, setDescription] = useState('');
  const [customToolsRaw, setCustomToolsRaw] = useState('');
  const [sessionTokenDraft, setSessionTokenDraft] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const [expandedServers, setExpandedServers] = useState<Record<string, boolean>>({});
  const [toolSelectByServer, setToolSelectByServer] = useState<Record<string, string>>({});
  const [toolArgsByServer, setToolArgsByServer] = useState<Record<string, string>>({});
  const [runningToolServerId, setRunningToolServerId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const stats = countMcpServerStats(servers);

  const handleCopyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      window.setTimeout(() => setCopiedId((curr) => (curr === key ? null : curr)), 1800);
    } catch {
      setCopiedId(null);
    }
  };

  const handleApplyPreset = (presetId: string) => {
    const preset = MCP_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setName(preset.name);
    setTransport(preset.transport);
    setEndpointUrl(preset.endpointUrl);
    setStdioCommand(preset.stdioCommand);
    setStdioArgs(preset.stdioArgs);
    setBridgePort(preset.bridgePort ? String(preset.bridgePort) : '8768');
    setDescription(preset.description);
    setCustomToolsRaw(preset.tools.map((t) => t.name).join(', '));
    setFormError(null);
  };

  const handleTransportChange = (next: McpTransportKind) => {
    setTransport(next);
    setFormError(null);
    if (next === 'remote_https') {
      if (endpointUrl.startsWith('http://127.0.0.1') || endpointUrl.startsWith('http://localhost')) {
        setEndpointUrl('https://');
      }
    } else if (!endpointUrl || endpointUrl === 'https://' || endpointUrl.startsWith('https://')) {
      const port = Number(bridgePort) || 8768;
      setEndpointUrl(`http://127.0.0.1:${port}/mcp`);
    }
  };

  const handleCreateServer = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedPort = Number(bridgePort) || 8768;
    const check = validateMcpServerInput({
      name,
      transport,
      endpointUrl,
      stdioCommand,
      stdioArgs,
      bridgePort: parsedPort,
    });

    if (!check.valid || !check.cleanName || !check.cleanUrl) {
      setFormError(check.error || 'Sprawdź poprawność danych serwera MCP.');
      return;
    }

    const serverId = `mcp-custom-${Date.now()}`;
    const cleanToken = sessionTokenDraft.trim();
    if (cleanToken) {
      onSetSessionToken(serverId, cleanToken);
    }

    const parsedTools = parseCustomToolsInput(customToolsRaw);

    onAddServer(
      {
        id: serverId,
        name: check.cleanName,
        transport,
        endpointUrl: check.cleanUrl,
        stdioCommand: transport === 'stdio_bridge' ? check.cleanCommand : undefined,
        stdioArgs: transport === 'stdio_bridge' ? check.cleanArgs : undefined,
        bridgePort: transport === 'remote_https' ? undefined : check.cleanPort,
        description:
          description.trim() ||
          `Serwer MCP (${TRANSPORT_LABEL[transport]}) udostępniony modelowi Magda.`,
        tools: parsedTools,
        installed: true,
        aiAccessEnabled: true,
        builtIn: false,
      },
      cleanToken || undefined
    );

    setName('');
    setEndpointUrl(transport === 'remote_https' ? 'https://' : 'http://127.0.0.1:8769/mcp');
    setBridgePort('8769');
    setStdioCommand('npx');
    setStdioArgs('');
    setDescription('');
    setCustomToolsRaw('');
    setSessionTokenDraft('');
    setFormError(null);
  };

  const handleRunTestTool = async (srv: McpServerConfig, availableTools: { name: string }[]) => {
    const chosen = toolSelectByServer[srv.id] || availableTools[0]?.name || '';
    if (!chosen) return;
    setRunningToolServerId(srv.id);
    try {
      await onRunServerTool(
        srv.id,
        chosen,
        toolArgsByServer[srv.id] || '{}',
        sessionTokens[srv.id]
      );
    } finally {
      setRunningToolServerId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header summary */}
      <div className="bg-[#111720] border border-[#212b38] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-[#f1f5f9]">
            Serwery MCP (Blender, Godot i własne narzędzia Model Context Protocol)
          </h2>
          <p className="text-xs text-[#94a3b8] max-w-3xl">
            Podłącz dowolny serwer MCP działający lokalnie na Twoim PC (np. Blender MCP, Godot Engine MCP, system plików, Unity) lub zdalnie po HTTPS. Przełącznik <strong className="text-[#e2e8f0]">Dostęp dla AI (ON/OFF)</strong> określa, z których serwerów Magda może korzystać w Trybie HUD, Agencie lokalnym i Ustawieniach.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
            <span className="text-[#94a3b8]">
              Zainstalowane: <strong className="text-[#f1f5f9]">{stats.installedCount}</strong>
            </span>
            <span className="text-sky-400">
              Dostępne dla AI: <strong>{stats.aiEnabledCount}/{stats.installedCount}</strong>
            </span>
          </div>
          <button
            type="button"
            onClick={() =>
              triggerTextDownload(
                'magda-mcp-servers.json',
                buildMcpClientsConfigJson(servers),
                'application/json;charset=utf-8'
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#2e3c4f] text-xs font-medium text-[#e2e8f0] hover:bg-[#172130] whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
            Eksportuj mcp.json
          </button>
        </div>
      </div>

      {/* Configured MCP Servers List */}
      <section className="bg-[#111720] border border-[#212b38] rounded-xl overflow-hidden">
        <div className="p-5 border-b border-[#212b38] flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-[#f1f5f9]">
              Skonfigurowane serwery MCP
            </h3>
            <p className="text-xs text-[#94a3b8]">
              Połączenia lokalne (127.0.0.1 / mostek stdio → HTTP) komunikują się bezpośrednio z Twoim komputerem, a zdalne serwery HTTPS przechodzą przez bezpieczne proxy z blokadą adresów prywatnych.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-[#94a3b8]">
            Łącznie serwerów: {servers.length}
          </span>
        </div>

        {servers.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#94a3b8]">
            Nie masz jeszcze żadnych serwerów MCP. Skorzystaj z przycisków szablonów (Blender, Godot) lub formularza poniżej, aby dodać pierwszy serwer.
          </div>
        ) : (
          <div className="divide-y divide-[#212b38]">
            {servers.map((srv) => {
              const rt = runtimeStates[srv.id];
              const isConnecting = rt?.status === 'connecting';
              const isConnected = rt?.status === 'connected';
              const isExpanded = Boolean(expandedServers[srv.id]);
              const activeTools =
                rt?.discoveredTools && rt.discoveredTools.length > 0 ? rt.discoveredTools : srv.tools;
              const selectedTool = toolSelectByServer[srv.id] || activeTools[0]?.name || '';
              const bridgeCommand =
                srv.transport === 'stdio_bridge' ? buildWindowsMcpBridgeCommand(srv) : '';

              return (
                <div key={srv.id} className="p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1 flex-1 min-w-[260px]">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <Server className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
                        <h4 className="text-sm font-semibold text-[#f1f5f9]">{srv.name}</h4>
                        <span className="text-[#64748b]" aria-hidden="true">·</span>
                        <span className="text-[#94a3b8]">{TRANSPORT_LABEL[srv.transport]}</span>
                        <span className="text-[#64748b]" aria-hidden="true">·</span>
                        {isConnecting ? (
                          <span className="text-sky-300">Łączenie...</span>
                        ) : isConnected ? (
                          <span className="inline-flex items-center gap-1 text-emerald-400">
                            <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                            Połączono · {rt.discoveredTools?.length ?? 0} narzędzi ({rt.latencyMs ?? 0} ms)
                          </span>
                        ) : rt?.status === 'error' ? (
                          <span className="text-amber-300">Niepołączono (błąd)</span>
                        ) : (
                          <span className="text-[#64748b]">Oczekuje na połączenie</span>
                        )}
                      </div>

                      <p className="text-xs text-[#94a3b8]">{srv.description}</p>

                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-[#64748b]">
                        <span className="truncate max-w-full" title={srv.endpointUrl}>
                          {srv.endpointUrl}
                        </span>
                        {srv.transport === 'stdio_bridge' && srv.stdioCommand && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#94a3b8] truncate">
                              {srv.stdioCommand} {srv.stdioArgs}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 shrink-0">
                      <label className="inline-flex items-center gap-2 text-xs text-[#cbd5e1] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={srv.installed}
                          onChange={() => onToggleInstalled(srv.id)}
                          className="rounded border-[#2e3c4f] bg-[#0b0f14] accent-sky-500 w-3.5 h-3.5 cursor-pointer"
                        />
                        <span>Zainstalowana</span>
                      </label>

                      <McpAiAccessSwitch server={srv} onToggle={() => onToggleAiAccess(srv.id)} />

                      <button
                        type="button"
                        onClick={() => void onConnectServer(srv.id, sessionTokens[srv.id])}
                        disabled={isConnecting || !srv.installed}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#2e3c4f] text-xs font-medium text-[#e2e8f0] hover:bg-[#172130] disabled:opacity-40 whitespace-nowrap cursor-pointer"
                      >
                        {isConnecting ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <RefreshCw className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                        )}
                        Połącz i wykryj narzędzia
                      </button>

                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() =>
                          setExpandedServers((prev) => ({ ...prev, [srv.id]: !prev[srv.id] }))
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#212b38] text-xs text-[#cbd5e1] hover:bg-[#172130] whitespace-nowrap cursor-pointer"
                      >
                        <Wrench className="w-3.5 h-3.5 text-[#94a3b8]" aria-hidden="true" />
                        <span>Narzędzia ({activeTools.length})</span>
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => onDeleteServer(srv.id)}
                        aria-label={`Usuń serwer MCP ${srv.name}`}
                        className="p-1.5 text-[#64748b] hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {/* Loading skeleton */}
                  {isConnecting && (
                    <div className="rounded-lg bg-[#0b0f14] p-3 space-y-2 animate-pulse">
                      <div className="h-3 w-1/3 rounded bg-[#1b2432]" />
                      <div className="h-3 w-2/3 rounded bg-[#161e2a]" />
                    </div>
                  )}

                  {/* Connection Error notice */}
                  {rt?.status === 'error' && rt.error && (
                    <div
                      role="alert"
                      className="rounded-lg bg-[#161214] border border-amber-900/60 p-3 text-xs text-amber-200 flex items-start gap-2"
                    >
                      <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                      <div className="space-y-1">
                        <p>{rt.error}</p>
                        {srv.transport === 'stdio_bridge' && (
                          <p className="text-[11px] text-[#cbd5e1]">
                            Rozwiń sekcję <strong className="text-white">Narzędzia</strong>, aby skopiować jednorazową komendę mostka Windows 11 dla {srv.name}.
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Expanded drawer: tools list, live tool test runner, Windows 11 bridge command */}
                  {isExpanded && (
                    <div className="pt-3 border-t border-[#1e2736] space-y-4">
                      {srv.transport === 'stdio_bridge' && bridgeCommand && (
                        <div className="rounded-lg bg-[#0b0f14] p-3 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-medium text-[#e2e8f0] inline-flex items-center gap-1.5">
                              <Terminal className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                              Komenda uruchomienia mostka MCP na Windows 11 (PowerShell)
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleCopyText(`bridge-${srv.id}`, bridgeCommand)}
                              className="inline-flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300 cursor-pointer"
                            >
                              {copiedId === `bridge-${srv.id}` ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                                  Skopiowano
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                                  Kopiuj komendę
                                </>
                              )}
                            </button>
                          </div>
                          <pre className="text-[11px] font-mono text-[#cbd5e1] overflow-x-auto leading-relaxed">
                            <code>{bridgeCommand}</code>
                          </pre>
                        </div>
                      )}

                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-[#e2e8f0]">
                            {rt?.discoveredTools ? 'Narzędzia wykryte na żywo z serwera MCP:' : 'Znane / zadeklarowane narzędzia MCP:'}
                          </span>
                          <span className="text-[11px] text-[#64748b] tabular-nums">
                            {activeTools.length} pozycji
                          </span>
                        </div>

                        {activeTools.length === 0 ? (
                          <p className="text-xs text-[#94a3b8]">
                            Brak zapisanych narzędzi. Kliknij <strong className="text-[#e2e8f0]">Połącz i wykryj narzędzia</strong>, aby pobrać schemat bezpośrednio z serwera MCP.
                          </p>
                        ) : (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                            {activeTools.map((tool) => (
                              <div key={tool.name} className="rounded-lg bg-[#0b0f14] px-3 py-2 space-y-0.5">
                                <p className="font-mono text-xs text-sky-300">{tool.name}</p>
                                {tool.description && (
                                  <p className="text-[11px] text-[#94a3b8] line-clamp-2">{tool.description}</p>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {activeTools.length > 0 && (
                        <div className="rounded-lg bg-[#0b0f14] p-3 space-y-2.5">
                          <p className="text-xs font-medium text-[#e2e8f0]">
                            Testuj wywołanie narzędzia MCP (tools/call)
                          </p>
                          <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-start">
                            <div className="md:col-span-4">
                              <label htmlFor={`mcp-tool-select-${srv.id}`} className="sr-only">
                                Wybierz narzędzie MCP
                              </label>
                              <select
                                id={`mcp-tool-select-${srv.id}`}
                                value={selectedTool}
                                onChange={(e) =>
                                  setToolSelectByServer((prev) => ({
                                    ...prev,
                                    [srv.id]: e.target.value,
                                  }))
                                }
                                className="w-full rounded-lg bg-[#111720] border border-[#212b38] px-2.5 py-2 text-xs font-mono text-[#f1f5f9]"
                              >
                                {activeTools.map((t) => (
                                  <option key={t.name} value={t.name}>
                                    {t.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="md:col-span-6">
                              <label htmlFor={`mcp-tool-args-${srv.id}`} className="sr-only">
                                Argumenty JSON narzędzia
                              </label>
                              <input
                                id={`mcp-tool-args-${srv.id}`}
                                type="text"
                                value={toolArgsByServer[srv.id] ?? '{}'}
                                onChange={(e) =>
                                  setToolArgsByServer((prev) => ({
                                    ...prev,
                                    [srv.id]: e.target.value,
                                  }))
                                }
                                placeholder='{"path": "."}'
                                className="w-full rounded-lg bg-[#111720] border border-[#212b38] px-2.5 py-2 text-xs font-mono text-[#f1f5f9]"
                              />
                            </div>
                            <div className="md:col-span-2">
                              <button
                                type="button"
                                disabled={!srv.installed || runningToolServerId === srv.id}
                                onClick={() => void handleRunTestTool(srv, activeTools)}
                                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-sky-500 text-[#07111a] text-xs font-semibold hover:bg-sky-400 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                              >
                                {runningToolServerId === srv.id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                                ) : (
                                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                                )}
                                Uruchom
                              </button>
                            </div>
                          </div>

                          {rt?.lastToolResult && (
                            <div className="pt-2 border-t border-[#1a2330] space-y-1">
                              <p className="text-[11px] font-mono text-[#94a3b8]">
                                Wynik {rt.lastToolResult.toolName} · {rt.lastToolResult.ranAt}
                                {rt.lastToolResult.isError ? ' · błąd narzędzia' : ' · dane niezaufane dla AI'}
                              </p>
                              <pre className="text-[11px] font-mono text-[#cbd5e1] max-h-40 overflow-auto whitespace-pre-wrap leading-relaxed">
                                <code>{rt.lastToolResult.text}</code>
                              </pre>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Add Custom MCP Server Form */}
      <form
        onSubmit={handleCreateServer}
        className="bg-[#111720] border border-[#212b38] rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-[#f1f5f9]">
            Dodaj własny serwer MCP
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            {MCP_PRESETS.map((preset) => (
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
            <label htmlFor="mcp-name" className="block text-xs text-[#94a3b8] mb-1">
              Nazwa serwera MCP
            </label>
            <input
              id="mcp-name"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setFormError(null);
              }}
              placeholder="np. Blender MCP / Godot / Unity / Krita"
              className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs text-[#f1f5f9] focus:outline-none focus:border-sky-500"
            />
          </div>

          <div>
            <label htmlFor="mcp-transport" className="block text-xs text-[#94a3b8] mb-1">
              Tryb połączenia MCP
            </label>
            <select
              id="mcp-transport"
              value={transport}
              onChange={(e) => handleTransportChange(e.target.value as McpTransportKind)}
              className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs text-[#f1f5f9]"
            >
              <option value="stdio_bridge">Mostek lokalny (Stdio → HTTP na Windows 11)</option>
              <option value="local_http">Lokalny endpoint MCP (Streamable HTTP na PC)</option>
              <option value="remote_https">Zdalny serwer MCP (publiczny HTTPS)</option>
            </select>
          </div>
        </div>

        {transport === 'stdio_bridge' && (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-3">
              <label htmlFor="mcp-stdio-cmd" className="block text-xs text-[#94a3b8] mb-1">
                Komenda uruchomienia
              </label>
              <input
                id="mcp-stdio-cmd"
                type="text"
                value={stdioCommand}
                onChange={(e) => {
                  setStdioCommand(e.target.value);
                  setFormError(null);
                }}
                placeholder="uvx / npx / python"
                className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs font-mono text-[#f1f5f9]"
              />
            </div>

            <div className="md:col-span-6">
              <label htmlFor="mcp-stdio-args" className="block text-xs text-[#94a3b8] mb-1">
                Argumenty / pakiet MCP
              </label>
              <input
                id="mcp-stdio-args"
                type="text"
                value={stdioArgs}
                onChange={(e) => {
                  setStdioArgs(e.target.value);
                  setFormError(null);
                }}
                placeholder="np. blender-mcp lub -y godot-mcp"
                className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs font-mono text-[#f1f5f9]"
              />
            </div>

            <div className="md:col-span-3">
              <label htmlFor="mcp-bridge-port" className="block text-xs text-[#94a3b8] mb-1">
                Port mostka lokalnego
              </label>
              <input
                id="mcp-bridge-port"
                type="number"
                min={1024}
                max={65535}
                value={bridgePort}
                onChange={(e) => {
                  const val = e.target.value;
                  setBridgePort(val);
                  const portNum = Number(val);
                  if (Number.isFinite(portNum) && portNum >= 1024 && portNum <= 65535) {
                    setEndpointUrl(`http://127.0.0.1:${Math.round(portNum)}/mcp`);
                  }
                  setFormError(null);
                }}
                className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs font-mono tabular-nums text-[#f1f5f9]"
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label htmlFor="mcp-endpoint-url" className="block text-xs text-[#94a3b8] mb-1">
              {transport === 'remote_https'
                ? 'Adres URL zdalnego serwera MCP (HTTPS)'
                : 'Lokalny adres HTTP MCP (127.0.0.1 / localhost)'}
            </label>
            <input
              id="mcp-endpoint-url"
              type="url"
              value={endpointUrl}
              onChange={(e) => {
                setEndpointUrl(e.target.value);
                setFormError(null);
              }}
              placeholder={
                transport === 'remote_https'
                  ? 'https://mcp.example.com/mcp'
                  : 'http://127.0.0.1:8765/mcp'
              }
              className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs font-mono text-[#f1f5f9] focus:outline-none focus:border-sky-500"
            />
          </div>

          <div>
            <label htmlFor="mcp-bearer-token" className="block text-xs text-[#94a3b8] mb-1">
              Opcjonalny token Bearer (wyłącznie w pamięci sesji)
            </label>
            <input
              id="mcp-bearer-token"
              type="password"
              value={sessionTokenDraft}
              onChange={(e) => setSessionTokenDraft(e.target.value)}
              placeholder="Niezapisywany na dysku"
              autoComplete="off"
              className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs font-mono text-[#f1f5f9]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label htmlFor="mcp-desc" className="block text-xs text-[#94a3b8] mb-1">
              Opis dla modelu Magda (kiedy używać tego MCP)
            </label>
            <input
              id="mcp-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="np. Tworzenie scen 3D w Blenderze lub obsługa projektu Godot"
              className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs text-[#f1f5f9]"
            />
          </div>

          <div>
            <label htmlFor="mcp-tools-list" className="block text-xs text-[#94a3b8] mb-1">
              Wstępne nazwy narzędzi (opcjonalnie, po przecinku)
            </label>
            <input
              id="mcp-tools-list"
              type="text"
              value={customToolsRaw}
              onChange={(e) => setCustomToolsRaw(e.target.value)}
              placeholder="np. get_scene_info, create_object"
              className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs font-mono text-[#f1f5f9]"
            />
          </div>
        </div>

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
          Dodaj serwer MCP
        </button>
      </form>
    </div>
  );
}
