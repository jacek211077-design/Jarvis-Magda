import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, Maximize2, Minus, OctagonX, Play, Sparkles, X } from 'lucide-react';
import { CodexWorkspaceView } from './components/CodexWorkspaceView';
import { ControlCenterView } from './components/ControlCenterView';
import { HardwareView } from './components/HardwareView';
import { HudOverlay } from './components/HudOverlay';
import { LocalAgentView } from './components/LocalAgentView';
import { MobileNav } from './components/MobileNav';
import { OverviewView } from './components/OverviewView';
import { SecurityAuditView } from './components/SecurityAuditView';
import { Sidebar } from './components/Sidebar';
import {
  DEFAULT_ROUTINE,
  ensureGreetingMemory,
  INITIAL_MEMORIES,
  INITIAL_TASKS,
} from './data/projectAudit';
import { INITIAL_AGENT_RULES } from './data/agentRulesDefault';
import type {
  AppView,
  AutonomyMode,
  ChatMessage,
  HardwareProfile,
  LocalAgentConfig,
  MemoryRecord,
  OpticalMode,
  ResourceProfile,
  RoutineConfig,
  TaskItem,
} from './types/itachi';
import {
  buildActiveAgentRulesPrompt,
  countActiveAgentRules,
  type AgentRuleSection,
} from './utils/agentRules';
import { HARDWARE_PRESETS, pickBestModelForHardware } from './utils/hardware';
import { triggerTextDownload } from './utils/windowsInstaller';
import {
  DEFAULT_ELEVENLABS_MODEL_ID,
  DEFAULT_ELEVENLABS_VOICE_ID,
  type ElevenLabsModelId,
} from './data/elevenlabsVoices';
import { playSoundCue, stopAllSounds } from './utils/sound';
import { fetchElevenLabsStatus, stopSpeaking } from './utils/voice';
import {
  checkForAppUpdate,
  fetchUpdateStatus,
  type UpdateCheckResult,
  type UpdaterStatus,
} from './utils/updater';
import {
  clearWorkspaceAccessToken,
  fetchGoogleServiceSnapshot,
  getWorkspaceAccessToken,
  initWorkspaceAuth,
  logoutGoogleWorkspace,
  signInGoogleWorkspace,
} from './utils/googleWorkspace';
import { fetchExternalPluginSnapshot } from './utils/pluginClient';
import {
  formatActivePluginsForPrompt,
  INITIAL_PLUGINS,
  mergePluginsWithDefaults,
  type InstalledPlugin,
  type PluginLiveSnapshot,
} from './utils/plugins';
import {
  formatActiveMcpServersForPrompt,
  INITIAL_MCP_SERVERS,
  mergeMcpServersWithDefaults,
  type McpServerConfig,
  type McpServerRuntimeState,
} from './utils/mcp';
import {
  connectAndDiscoverMcpServer,
  callMcpServerTool,
} from './utils/mcpClient';
import type { GoogleAuthUiState } from './components/codex/CodexPluginsTab';

const STORAGE_KEYS = {
  hardware: 'itachi.pl.hardware.v1',
  resource: 'itachi.pl.resource.v1',
  autonomy: 'itachi.pl.autonomy.v1',
  optical: 'itachi.pl.optical.v1',
  agent: 'itachi.pl.agent.v3',
  routine: 'itachi.pl.routine.v1',
  tasks: 'itachi.pl.tasks.v1',
  memories: 'itachi.pl.memories.v1',
  sound: 'itachi.pl.sound.v1',
  volume: 'itachi.pl.volume.v1',
  voiceReply: 'itachi.pl.voicereply.v1',
  elevenVoice: 'itachi.pl.elevenlabs.voice.v1',
  elevenModel: 'itachi.pl.elevenlabs.model.v1',
  agentRules: 'itachi.pl.agent_rules.v1',
  plugins: 'itachi.pl.plugins.v1',
  mcp: 'itachi.pl.mcp.v1',
};

const DEFAULT_AGENT_CONFIG: LocalAgentConfig = {
  provider: 'strata',
  endpointUrl: 'http://127.0.0.1:47831/v1',
  model: 'Qwen/Qwen4-35B-A3B',
  temperature: 0.4,
  maxContext: 8192,
  allowPrivateLan: false,
  systemPromptExtra: '',
  spendingLimitPln: 0,
};

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

const VIEW_TITLES: Record<AppView, string> = {
  overview: 'Przegląd',
  agent: 'Agent lokalny',
  codex: 'Ustawienia',
  hardware: 'Podzespoły PC',
  security: 'Bezpieczeństwo',
  control: 'Uprawnienia i plan',
};

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('overview');
  const [hardware, setHardware] = useState<HardwareProfile>(() =>
    readStorage(STORAGE_KEYS.hardware, HARDWARE_PRESETS[0].profile)
  );
  const [resourceProfile, setResourceProfile] = useState<ResourceProfile>(() =>
    readStorage(STORAGE_KEYS.resource, 'balanced')
  );
  const [autonomyMode, setAutonomyMode] = useState<AutonomyMode>(() =>
    readStorage(STORAGE_KEYS.autonomy, 'balanced')
  );
  const [opticalMode, setOpticalMode] = useState<OpticalMode>(() =>
    readStorage(STORAGE_KEYS.optical, 'standard')
  );
  const [agentConfig, setAgentConfig] = useState<LocalAgentConfig>(() =>
    readStorage(STORAGE_KEYS.agent, DEFAULT_AGENT_CONFIG)
  );
  const [routine, setRoutine] = useState<RoutineConfig>(() =>
    readStorage(STORAGE_KEYS.routine, DEFAULT_ROUTINE)
  );
  const [tasks, setTasks] = useState<TaskItem[]>(() =>
    readStorage(STORAGE_KEYS.tasks, INITIAL_TASKS)
  );
  const [memories, setMemories] = useState<MemoryRecord[]>(() =>
    ensureGreetingMemory(readStorage(STORAGE_KEYS.memories, INITIAL_MEMORIES))
  );
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hudOpen, setHudOpen] = useState(false);
  const [autoListenTrigger, setAutoListenTrigger] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() =>
    readStorage(STORAGE_KEYS.sound, true)
  );
  const [masterVolume, setMasterVolume] = useState<number>(() =>
    readStorage(STORAGE_KEYS.volume, 0.75)
  );
  const [voiceReplyEnabled, setVoiceReplyEnabled] = useState<boolean>(() =>
    readStorage(STORAGE_KEYS.voiceReply, true)
  );
  const [elevenLabsVoiceId, setElevenLabsVoiceId] = useState<string>(() =>
    readStorage(STORAGE_KEYS.elevenVoice, DEFAULT_ELEVENLABS_VOICE_ID)
  );
  const [elevenLabsModelId, setElevenLabsModelId] = useState<ElevenLabsModelId>(() =>
    readStorage(STORAGE_KEYS.elevenModel, DEFAULT_ELEVENLABS_MODEL_ID)
  );
  const [elevenLabsConfigured, setElevenLabsConfigured] = useState(false);
  const [agentRules, setAgentRules] = useState<AgentRuleSection[]>(() =>
    readStorage(STORAGE_KEYS.agentRules, INITIAL_AGENT_RULES)
  );
  const [plugins, setPlugins] = useState<InstalledPlugin[]>(() =>
    mergePluginsWithDefaults(readStorage(STORAGE_KEYS.plugins, INITIAL_PLUGINS))
  );
  const [pluginSnapshots, setPluginSnapshots] = useState<Record<string, PluginLiveSnapshot>>({});
  const [mcpServers, setMcpServers] = useState<McpServerConfig[]>(() =>
    mergeMcpServersWithDefaults(readStorage(STORAGE_KEYS.mcp, INITIAL_MCP_SERVERS))
  );
  const [mcpRuntimeStates, setMcpRuntimeStates] = useState<Record<string, McpServerRuntimeState>>({});
  const [mcpSessionTokens, setMcpSessionTokens] = useState<Record<string, string>>({});
  const [googleAuth, setGoogleAuth] = useState<GoogleAuthUiState>({
    isCheckingAuth: true,
    needsAuth: true,
    userEmail: null,
    userName: null,
    isSigningIn: false,
    notice: null,
  });
  const [agentInitialSubTab, setAgentInitialSubTab] = useState<'chat' | 'rules'>('chat');
  const [emergencyStopped, setEmergencyStopped] = useState(false);
  const [agentBusy, setAgentBusy] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [updaterStatus, setUpdaterStatus] = useState<UpdaterStatus>({
    supported: false,
    repo: '',
    shellVersion: '1.0.0',
    currentVersion: '1.0.0',
    currentCommit: null,
    source: 'preview',
    installedAt: null,
    previousVersion: null,
    canRollback: false,
    canRestoreBuiltin: false,
    lastCheckedAt: null,
  });
  const [updateCheckResult, setUpdateCheckResult] = useState<UpdateCheckResult | null>(null);

  useEffect(() => {
    let active = true;
    void fetchUpdateStatus().then(async (status) => {
      if (!active) return;
      setUpdaterStatus(status);
      if (status.supported && status.repo) {
        try {
          const check = await checkForAppUpdate();
          if (active) {
            setUpdaterStatus(check.status);
            setUpdateCheckResult(check);
          }
        } catch {
          // Silent background check failure keeps UI clean until manual check
        }
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const handleToggleMinimize = () => {
    setMinimized((prev) => !prev);
    playSoundCue('dismiss', soundEnabled && !routine.quietMode, masterVolume);
  };

  const handleToggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
      playSoundCue('panel', soundEnabled && !routine.quietMode, masterVolume);
    } catch {
      // Ignore if fullscreen blocked
    }
  };

  const handleCloseApp = () => {
    stopSpeaking();
    stopAllSounds();
    setEmergencyStopped(true);
    setHudOpen(false);
    setMinimized(false);
    playSoundCue('shutdown', soundEnabled && !routine.quietMode, masterVolume);
  };

  const [connectionState, setConnectionState] = useState<{
    connected: boolean;
    models: string[];
    latencyMs: number;
    error?: string;
    hint?: string;
  }>({
    connected: false,
    models: [],
    latencyMs: 0,
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.hardware, JSON.stringify(hardware));
      window.localStorage.setItem(STORAGE_KEYS.resource, JSON.stringify(resourceProfile));
      window.localStorage.setItem(STORAGE_KEYS.autonomy, JSON.stringify(autonomyMode));
      window.localStorage.setItem(STORAGE_KEYS.optical, JSON.stringify(opticalMode));
      window.localStorage.setItem(STORAGE_KEYS.agent, JSON.stringify(agentConfig));
      window.localStorage.setItem(STORAGE_KEYS.routine, JSON.stringify(routine));
      window.localStorage.setItem(STORAGE_KEYS.tasks, JSON.stringify(tasks));
      window.localStorage.setItem(STORAGE_KEYS.memories, JSON.stringify(memories));
      window.localStorage.setItem(STORAGE_KEYS.sound, JSON.stringify(soundEnabled));
      window.localStorage.setItem(STORAGE_KEYS.volume, JSON.stringify(masterVolume));
      window.localStorage.setItem(STORAGE_KEYS.voiceReply, JSON.stringify(voiceReplyEnabled));
      window.localStorage.setItem(STORAGE_KEYS.elevenVoice, JSON.stringify(elevenLabsVoiceId));
      window.localStorage.setItem(STORAGE_KEYS.elevenModel, JSON.stringify(elevenLabsModelId));
      window.localStorage.setItem(STORAGE_KEYS.agentRules, JSON.stringify(agentRules));
      window.localStorage.setItem(STORAGE_KEYS.plugins, JSON.stringify(plugins));
      window.localStorage.setItem(STORAGE_KEYS.mcp, JSON.stringify(mcpServers));
    } catch {
      // Ignore storage quota errors in restricted browsing contexts
    }
  }, [hardware, resourceProfile, autonomyMode, opticalMode, agentConfig, routine, tasks, memories, soundEnabled, masterVolume, voiceReplyEnabled, elevenLabsVoiceId, elevenLabsModelId, agentRules, plugins, mcpServers]);

  // Initialize Firebase Auth listener for Google Workspace plugins (tokens live strictly in memory)
  useEffect(() => {
    let active = true;
    const unsubscribe = initWorkspaceAuth(
      (signedInUser) => {
        if (!active) return;
        setGoogleAuth({
          isCheckingAuth: false,
          needsAuth: false,
          userEmail: signedInUser.email,
          userName: signedInUser.displayName,
          isSigningIn: false,
          notice: null,
        });
      },
      () => {
        if (!active) return;
        setGoogleAuth((prev) => ({
          isCheckingAuth: false,
          needsAuth: true,
          userEmail: null,
          userName: null,
          isSigningIn: false,
          notice: prev.notice,
        }));
      }
    );
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  // Check server ElevenLabs status silently; AI remains silent outside HUD.
  useEffect(() => {
    let active = true;
    void fetchElevenLabsStatus().then((status) => {
      if (!active) return;
      setElevenLabsConfigured(status.configured);
    });
    return () => {
      active = false;
    };
  }, []);

  const navigateWithCue = (view: AppView) => {
    if (view !== 'agent') {
      setAgentInitialSubTab('chat');
    }
    setActiveView((prev) => {
      if (prev !== view) {
        playSoundCue('panel', soundEnabled && !routine.quietMode && !emergencyStopped, masterVolume);
      }
      return view;
    });
  };

  // Global hotkeys from original ITACHI 0.9.0 (spatial.log + SECURITY.md)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.ctrlKey || !e.altKey) return;
      const key = e.key.toLowerCase();

      if (key === 'end') {
        e.preventDefault();
        stopSpeaking();
        stopAllSounds();
        setEmergencyStopped(true);
        setAgentBusy(false);
        playSoundCue('shutdown', soundEnabled && !routine.quietMode, masterVolume);
        return;
      }

      if (key === 'x') {
        e.preventDefault();
        stopSpeaking();
        stopAllSounds();
        setHudOpen(false);
        playSoundCue('dismiss', soundEnabled && !routine.quietMode, masterVolume);
        return;
      }

      if (key === ' ') {
        e.preventDefault();
        setHudOpen((prev) => {
          if (prev) {
            stopSpeaking();
            playSoundCue('dismiss', soundEnabled && !routine.quietMode, masterVolume);
          }
          return !prev;
        });
        return;
      }

      if (key === 'v') {
        e.preventDefault();
        setHudOpen(true);
        setAutoListenTrigger((n) => n + 1);
        return;
      }

      const routeMap: Record<string, AppView> = {
        h: 'overview',
        y: 'agent',
        c: 'codex',
        n: 'security',
        p: 'control',
      };
      const target = routeMap[key];
      if (target) {
        e.preventDefault();
        setActiveView(target);
        playSoundCue('panel', soundEnabled && !routine.quietMode && !emergencyStopped, masterVolume);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [emergencyStopped, masterVolume, routine.quietMode, soundEnabled]);

  const bestModel = useMemo(
    () => pickBestModelForHardware(hardware, resourceProfile),
    [hardware, resourceProfile]
  );

  const pendingApprovals = useMemo(
    () => tasks.filter((t) => t.status === 'waiting_approval').length,
    [tasks]
  );

  const agentRulesPrompt = useMemo(() => buildActiveAgentRulesPrompt(agentRules), [agentRules]);
  const agentRulesSummary = useMemo(() => countActiveAgentRules(agentRules), [agentRules]);
  const activePluginsPrompt = useMemo(
    () =>
      formatActivePluginsForPrompt({
        plugins,
        snapshots: pluginSnapshots,
        googleSignedIn: !googleAuth.needsAuth,
      }),
    [googleAuth.needsAuth, pluginSnapshots, plugins]
  );

  const syncGooglePluginWithToken = async (plugin: InstalledPlugin, token: string) => {
    if (!plugin.googleService || !plugin.installed) return;
    setPluginSnapshots((prev) => ({
      ...prev,
      [plugin.id]: { pluginId: plugin.id, status: 'loading' },
    }));
    try {
      const snapshot = await fetchGoogleServiceSnapshot(plugin.googleService, plugin.id, token);
      setPluginSnapshots((prev) => ({ ...prev, [plugin.id]: snapshot }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Nie udało się pobrać danych Google.';
      if (msg === 'AUTH_EXPIRED') {
        clearWorkspaceAccessToken();
        setGoogleAuth((prev) => ({
          ...prev,
          needsAuth: true,
          notice: 'Sesja Google wygasła (401). Zaloguj się ponownie przez Google.',
        }));
      }
      setPluginSnapshots((prev) => ({
        ...prev,
        [plugin.id]: {
          pluginId: plugin.id,
          status: 'error',
          error:
            msg === 'AUTH_EXPIRED'
              ? 'Sesja Google wygasła. Kliknij „Zaloguj się przez Google”, aby odnowić dostęp.'
              : msg,
        },
      }));
    }
  };

  const handleSyncGooglePlugin = async (pluginId: string) => {
    const plugin = plugins.find((p) => p.id === pluginId);
    const token = getWorkspaceAccessToken();
    if (!plugin || !token) {
      setGoogleAuth((prev) => ({ ...prev, needsAuth: true }));
      return;
    }
    await syncGooglePluginWithToken(plugin, token);
  };

  const handleSyncAllGooglePlugins = async (overrideToken?: string) => {
    const token = overrideToken || getWorkspaceAccessToken();
    if (!token) {
      setGoogleAuth((prev) => ({ ...prev, needsAuth: true }));
      return;
    }
    const targets = plugins.filter((p) => p.kind === 'google' && p.installed);
    await Promise.all(targets.map((plugin) => syncGooglePluginWithToken(plugin, token)));
  };

  const handleGoogleSignIn = async () => {
    setGoogleAuth((prev) => ({ ...prev, isSigningIn: true, notice: null }));
    try {
      const { user, accessToken } = await signInGoogleWorkspace();
      setGoogleAuth({
        isCheckingAuth: false,
        needsAuth: false,
        userEmail: user.email,
        userName: user.displayName,
        isSigningIn: false,
        notice: null,
      });
      await handleSyncAllGooglePlugins(accessToken);
    } catch {
      setGoogleAuth((prev) => ({
        ...prev,
        isSigningIn: false,
        needsAuth: true,
        notice: 'Logowanie przez Google zostało anulowane lub zablokowane (zezwól na wyskakujące okna i spróbuj ponownie).',
      }));
    }
  };

  const handleGoogleSignOut = async () => {
    await logoutGoogleWorkspace();
    setGoogleAuth({
      isCheckingAuth: false,
      needsAuth: true,
      userEmail: null,
      userName: null,
      isSigningIn: false,
      notice: null,
    });
    setPluginSnapshots((prev) => {
      const next = { ...prev };
      for (const p of plugins) {
        if (p.kind === 'google') delete next[p.id];
      }
      return next;
    });
  };

  const activeMcpPrompt = useMemo(
    () => formatActiveMcpServersForPrompt({ servers: mcpServers, runtimeStates: mcpRuntimeStates }),
    [mcpServers, mcpRuntimeStates]
  );

  const handleConnectMcpServer = async (serverId: string, sessionBearerToken?: string) => {
    const srv = mcpServers.find((s) => s.id === serverId);
    if (!srv) return;
    setMcpRuntimeStates((prev) => ({
      ...prev,
      [serverId]: { serverId, status: 'connecting' },
    }));
    try {
      const state = await connectAndDiscoverMcpServer(srv, sessionBearerToken);
      setMcpRuntimeStates((prev) => ({ ...prev, [serverId]: state }));
      if (state.status === 'connected') {
        playSoundCue('done', soundEnabled && !routine.quietMode && !emergencyStopped, masterVolume);
      } else {
        playSoundCue('warning', soundEnabled && !routine.quietMode && !emergencyStopped, masterVolume);
      }
    } catch (err) {
      setMcpRuntimeStates((prev) => ({
        ...prev,
        [serverId]: {
          serverId,
          status: 'error',
          error: err instanceof Error ? err.message : 'Błąd połączenia z serwerem MCP.',
        },
      }));
      playSoundCue('warning', soundEnabled && !routine.quietMode && !emergencyStopped, masterVolume);
    }
  };

  const handleRunMcpServerTool = async (
    serverId: string,
    toolName: string,
    argumentsJson: string,
    sessionBearerToken?: string
  ) => {
    const srv = mcpServers.find((s) => s.id === serverId);
    if (!srv) return;
    let parsedArgs: Record<string, unknown> = {};
    try {
      parsedArgs = JSON.parse(argumentsJson || '{}');
    } catch {
      parsedArgs = {};
    }

    try {
      const result = await callMcpServerTool({
        server: srv,
        toolName,
        argumentsObj: parsedArgs,
        sessionBearerToken: sessionBearerToken || mcpSessionTokens[serverId],
        sessionId: mcpRuntimeStates[serverId]?.sessionId,
      });

      setMcpRuntimeStates((prev) => {
        const currentRt = prev[serverId] || { serverId, status: 'connected' };
        return {
          ...prev,
          [serverId]: {
            ...currentRt,
            sessionId: result.sessionId || currentRt.sessionId,
            lastToolResult: {
              toolName,
              text: result.text,
              isError: result.isError,
              ranAt: result.ranAt,
            },
          },
        };
      });
      playSoundCue('done', soundEnabled && !routine.quietMode && !emergencyStopped, masterVolume);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Błąd wywołania narzędzia MCP.';
      setMcpRuntimeStates((prev) => {
        const currentRt = prev[serverId] || { serverId, status: 'error' };
        return {
          ...prev,
          [serverId]: {
            ...currentRt,
            lastToolResult: {
              toolName,
              text: errMsg,
              isError: true,
              ranAt: new Intl.DateTimeFormat('pl-PL', { hour: '2-digit', minute: '2-digit' }).format(new Date()),
            },
          },
        };
      });
      playSoundCue('warning', soundEnabled && !routine.quietMode && !emergencyStopped, masterVolume);
    }
  };

  const handleToggleMcpInstalled = (serverId: string) => {
    setMcpServers((prev) =>
      prev.map((s) =>
        s.id === serverId
          ? {
              ...s,
              installed: !s.installed,
              aiAccessEnabled: !s.installed ? s.aiAccessEnabled : false,
            }
          : s
      )
    );
    playSoundCue('cursor', soundEnabled && !routine.quietMode && !emergencyStopped, masterVolume);
  };

  const handleToggleMcpAiAccess = (serverId: string) => {
    setMcpServers((prev) =>
      prev.map((s) =>
        s.id === serverId && s.installed ? { ...s, aiAccessEnabled: !s.aiAccessEnabled } : s
      )
    );
    playSoundCue('cursor', soundEnabled && !routine.quietMode && !emergencyStopped, masterVolume);
  };

  const handleAddMcpServer = (server: McpServerConfig, sessionBearerToken?: string) => {
    setMcpServers((prev) => [...prev, server]);
    if (sessionBearerToken) {
      setMcpSessionTokens((prev) => ({ ...prev, [server.id]: sessionBearerToken }));
    }
    playSoundCue('task', soundEnabled && !routine.quietMode && !emergencyStopped, masterVolume);
    void handleConnectMcpServer(server.id, sessionBearerToken);
  };

  const handleDeleteMcpServer = (serverId: string) => {
    setMcpServers((prev) => prev.filter((s) => s.id !== serverId || Boolean(s.builtIn)));
    setMcpRuntimeStates((prev) => {
      const next = { ...prev };
      delete next[serverId];
      return next;
    });
    setMcpSessionTokens((prev) => {
      const next = { ...prev };
      delete next[serverId];
      return next;
    });
    playSoundCue('dismiss', soundEnabled && !routine.quietMode && !emergencyStopped, masterVolume);
  };

  const handleSetMcpSessionToken = (serverId: string, token: string) => {
    setMcpSessionTokens((prev) => ({ ...prev, [serverId]: token }));
  };

  const handleSyncExternalPlugin = async (pluginId: string, sessionBearerToken?: string) => {
    const plugin = plugins.find((p) => p.id === pluginId);
    if (!plugin || !plugin.installed) return;
    setPluginSnapshots((prev) => ({
      ...prev,
      [pluginId]: { pluginId, status: 'loading' },
    }));
    try {
      const snap = await fetchExternalPluginSnapshot(plugin, sessionBearerToken);
      setPluginSnapshots((prev) => ({ ...prev, [pluginId]: snap }));
    } catch {
      setPluginSnapshots((prev) => ({
        ...prev,
        [pluginId]: {
          pluginId,
          status: 'error',
          error: 'Nie udało się połączyć z zewnętrzną wtyczką.',
        },
      }));
    }
  };

  const handleTogglePluginInstalled = (pluginId: string) => {
    setPlugins((prev) =>
      prev.map((p) =>
        p.id === pluginId
          ? {
              ...p,
              installed: !p.installed,
              aiAccessEnabled: !p.installed ? p.aiAccessEnabled : false,
            }
          : p
      )
    );
    playSoundCue('cursor', soundEnabled && !routine.quietMode && !emergencyStopped, masterVolume);
  };

  const handleTogglePluginAiAccess = (pluginId: string) => {
    setPlugins((prev) =>
      prev.map((p) =>
        p.id === pluginId && p.installed
          ? { ...p, aiAccessEnabled: !p.aiAccessEnabled }
          : p
      )
    );
    playSoundCue('cursor', soundEnabled && !routine.quietMode && !emergencyStopped, masterVolume);
  };

  const handleAddExternalPlugin = (plugin: InstalledPlugin, sessionBearerToken?: string) => {
    setPlugins((prev) => [...prev, plugin]);
    playSoundCue('task', soundEnabled && !routine.quietMode && !emergencyStopped, masterVolume);
    void (async () => {
      setPluginSnapshots((prev) => ({
        ...prev,
        [plugin.id]: { pluginId: plugin.id, status: 'loading' },
      }));
      try {
        const snap = await fetchExternalPluginSnapshot(plugin, sessionBearerToken);
        setPluginSnapshots((prev) => ({ ...prev, [plugin.id]: snap }));
      } catch {
        setPluginSnapshots((prev) => ({
          ...prev,
          [plugin.id]: {
            pluginId: plugin.id,
            status: 'error',
            error: 'Wtyczka została zapisana, ale nie udało się pobrać odpowiedzi startowej.',
          },
        }));
      }
    })();
  };

  const handleDeletePlugin = (pluginId: string) => {
    setPlugins((prev) => prev.filter((p) => p.id !== pluginId || Boolean(p.builtIn)));
    setPluginSnapshots((prev) => {
      const next = { ...prev };
      delete next[pluginId];
      return next;
    });
    playSoundCue('dismiss', soundEnabled && !routine.quietMode && !emergencyStopped, masterVolume);
  };

  const handleCreateTaskFromAgent = (title: string) => {
    const newTask: TaskItem = {
      id: `task-${Date.now()}`,
      title,
      description: 'Utworzone z poziomu lokalnego agenta AI — czeka na weryfikację.',
      actionType: 'draft_local',
      riskLevel: 'low',
      status: 'queued',
      createdAt: new Intl.DateTimeFormat('pl-PL', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date()),
      source: 'local_agent',
      requiresApproval: false,
    };
    setTasks((prev) => [newTask, ...prev]);
    playSoundCue('task', soundEnabled && !routine.quietMode && !emergencyStopped, masterVolume);
  };

  const handleAddMemoryFromAgent = (entry: {
    title: string;
    content: string;
    category: MemoryRecord['category'];
  }) => {
    const newMem: MemoryRecord = {
      id: `mem-ai-${Date.now()}`,
      category: entry.category,
      title: entry.title,
      content: entry.content,
      confirmed: true,
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    setMemories((prev) => [newMem, ...prev]);
    playSoundCue('done', soundEnabled && !routine.quietMode && !emergencyStopped, masterVolume);
  };

  const handleExportBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      language: 'pl-PL',
      hardware,
      resourceProfile,
      autonomyMode,
      agentConfig,
      routine,
      tasks,
      memories,
      agentRules,
    };
    triggerTextDownload(
      `itachi-kopia-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8'
    );
  };

  const handleToggleEmergencyStop = () => {
    setEmergencyStopped((prev) => {
      const next = !prev;
      if (next) {
        stopSpeaking();
        stopAllSounds();
        playSoundCue('shutdown', soundEnabled && !routine.quietMode, masterVolume);
      } else {
        playSoundCue('activate', soundEnabled && !routine.quietMode, masterVolume);
      }
      return next;
    });
    setAgentBusy(false);
  };

  return (
    <div className="min-h-screen flex bg-[#0b0f14] text-[#f1f5f9]">
      <Sidebar
        activeView={activeView}
        onSelectView={navigateWithCue}
        autonomyMode={autonomyMode}
        agentConnected={connectionState.connected}
        pendingApprovals={pendingApprovals}
        emergencyStopped={emergencyStopped}
      />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean single-row Top Bar Contract */}
        <header className="sticky top-0 z-20 flex items-center justify-between gap-4 px-5 sm:px-8 h-16 border-b border-[#212b38] bg-[#0b0f14]/95 backdrop-blur-sm">
          <div className="flex items-center gap-2 min-w-0">
            <span className="lg:hidden font-display font-bold text-base text-[#f1f5f9] whitespace-nowrap shrink-0">
              MAGDA
            </span>
            <span className="lg:hidden text-[#64748b]" aria-hidden="true">
              /
            </span>
            <span className="hidden lg:inline text-sm text-[#64748b] whitespace-nowrap shrink-0">
              MAGDA
            </span>
            <span className="hidden lg:inline text-[#64748b]" aria-hidden="true">
              /
            </span>
            <span className="hidden sm:inline text-sm font-medium text-[#e2e8f0] truncate">
              {VIEW_TITLES[activeView]}
            </span>
            <span className="sm:hidden text-sm font-medium text-[#e2e8f0] whitespace-nowrap">
              {activeView === 'control'
                ? 'Plan'
                : activeView === 'security'
                  ? 'Audyt'
                  : activeView === 'hardware'
                    ? 'Sprzęt'
                    : activeView === 'codex'
                      ? 'Ustawienia'
                      : activeView === 'agent'
                        ? 'Agent'
                        : 'Start'}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {updateCheckResult?.updateAvailable && (
              <button
                type="button"
                onClick={() => {
                  navigateWithCue('control');
                  window.setTimeout(() => {
                    document.getElementById('aktualizacje-github')?.scrollIntoView({ behavior: 'smooth' });
                  }, 120);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-sky-500/60 bg-sky-500/15 text-xs font-medium text-sky-300 hover:bg-sky-500/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowDownToLine className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Nowa wersja</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setHudOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#2e3c4f] text-xs font-medium text-[#e2e8f0] hover:bg-[#172130] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
              <span className="hidden sm:inline">Tryb HUD</span>
              <span className="sm:hidden">HUD</span>
            </button>
            <button
              type="button"
              onClick={handleToggleEmergencyStop}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                emergencyStopped
                  ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                  : 'border border-red-800/80 text-red-300 hover:bg-red-950/50'
              }`}
            >
              {emergencyStopped ? (
                <>
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Wznów system</span>
                  <span className="sm:hidden">Wznów</span>
                </>
              ) : (
                <>
                  <OctagonX className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Zatrzymaj wszystko</span>
                  <span className="sm:hidden">Stop</span>
                </>
              )}
            </button>

            {/* Window control buttons: minimize, maximize/fullscreen, close */}
            <div className="flex items-center gap-1 ml-2 pl-2 border-l border-[#212b38]">
              <button
                type="button"
                onClick={handleToggleMinimize}
                title="Minimalizuj"
                aria-label="Minimalizuj okno"
                className="w-8 h-8 rounded-lg border border-[#2e3c4f] bg-[#111720] flex items-center justify-center text-[#cbd5e1] hover:bg-[#1a2332] hover:text-white transition-colors cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleToggleFullscreen}
                title={isFullscreen ? 'Przywróć okno' : 'Pełne okno'}
                aria-label={isFullscreen ? 'Przywróć okno' : 'Pełne okno'}
                className="w-8 h-8 rounded-lg border border-[#2e3c4f] bg-[#111720] flex items-center justify-center text-[#cbd5e1] hover:bg-[#1a2332] hover:text-white transition-colors cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleCloseApp}
                title="Zamknij"
                aria-label="Zamknij okno"
                className="w-8 h-8 rounded-lg border border-red-900/60 bg-red-950/40 flex items-center justify-center text-red-300 hover:bg-red-900 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </header>

        {minimized && (
          <aside aria-label="Zminimalizowana aplikacja" className="fixed bottom-0 left-0 right-0 z-50 bg-[#0b0f14] border-t border-[#212b38] px-5 py-3 flex items-center justify-between shadow-2xl">
            <div className="flex items-center gap-3">
              <span className="w-3 h-3 rounded-full bg-sky-500 animate-pulse" />
              <span className="text-xs font-medium text-[#f1f5f9]">MAGDA — Aplikacja zminimalizowana w tle</span>
            </div>
            <button
              type="button"
              onClick={() => setMinimized(false)}
              className="px-3.5 py-1.5 rounded-lg bg-sky-500 text-[#07111a] text-xs font-semibold hover:bg-sky-400 cursor-pointer"
            >
              Przywróć okno
            </button>
          </aside>
        )}

        {emergencyStopped && (
          <div
            role="alert"
            className="px-5 sm:px-8 py-3 bg-red-950/40 border-b border-red-900/70 text-xs text-red-200 flex flex-wrap items-center justify-between gap-2"
          >
            <span>
              Awaryjne zatrzymanie jest aktywne — wszystkie nowe wywołania lokalnego agenta AI zostały wstrzymane.
            </span>
            <button
              type="button"
              onClick={() => setEmergencyStopped(false)}
              className="font-semibold underline hover:text-white cursor-pointer"
            >
              Przywróć pracę
            </button>
          </div>
        )}

        <main className="flex-1 px-5 sm:px-8 py-6 sm:py-8 pb-24 lg:pb-10 max-w-[1400px] w-full mx-auto">
          {activeView === 'overview' && (
            <OverviewView
              hardware={hardware}
              bestModel={bestModel}
              resourceProfile={resourceProfile}
              autonomyMode={autonomyMode}
              agentConfig={agentConfig}
              agentConnected={connectionState.connected}
              availableModelsCount={connectionState.models.length}
              opticalMode={opticalMode}
              onChangeOpticalMode={setOpticalMode}
              tasks={tasks}
              memoriesCount={memories.length}
              emergencyStopped={emergencyStopped}
              onNavigate={navigateWithCue}
              onOpenSecurityTest={() => navigateWithCue('security')}
              onOpenHud={() => setHudOpen(true)}
            />
          )}

          {activeView === 'agent' && (
            <LocalAgentView
              config={agentConfig}
              onUpdateConfig={setAgentConfig}
              hardware={hardware}
              resourceProfile={resourceProfile}
              autonomyMode={autonomyMode}
              memories={memories}
              tasksCount={tasks.length}
              messages={messages}
              onAddMessage={(msg) => setMessages((prev) => [...prev, msg])}
              onClearMessages={() => setMessages([])}
              onCreateTaskFromAgent={handleCreateTaskFromAgent}
              onAddMemoryFromAgent={handleAddMemoryFromAgent}
              connectionState={connectionState}
              onUpdateConnectionState={setConnectionState}
              emergencyStopped={emergencyStopped}
              onBusyChange={setAgentBusy}
              voiceReplyEnabled={voiceReplyEnabled}
              onToggleVoiceReply={() => setVoiceReplyEnabled((prev) => !prev)}
              soundEnabled={soundEnabled}
              quietMode={routine.quietMode}
              agentRules={agentRules}
              onUpdateAgentRules={setAgentRules}
              onResetAgentRules={() => setAgentRules(INITIAL_AGENT_RULES)}
              initialSubTab={agentInitialSubTab}
              activePluginsPrompt={activePluginsPrompt}
              activeMcpPrompt={activeMcpPrompt}
              mcpServers={mcpServers}
              mcpRuntimeStates={mcpRuntimeStates}
              mcpSessionTokens={mcpSessionTokens}
              elevenLabsConfigured={elevenLabsConfigured}
            />
          )}

          {activeView === 'codex' && (
            <CodexWorkspaceView
              agentConfig={agentConfig}
              agentConnected={connectionState.connected}
              emergencyStopped={emergencyStopped}
              soundEnabled={soundEnabled}
              quietMode={routine.quietMode}
              masterVolume={masterVolume}
              agentRulesPrompt={agentRulesPrompt}
              activeAgentRulesSummary={agentRulesSummary}
              onOpenAgentRules={() => {
                setAgentInitialSubTab('rules');
                navigateWithCue('agent');
              }}
              plugins={plugins}
              pluginSnapshots={pluginSnapshots}
              googleAuth={googleAuth}
              activePluginsPrompt={activePluginsPrompt}
              mcpServers={mcpServers}
              mcpRuntimeStates={mcpRuntimeStates}
              mcpSessionTokens={mcpSessionTokens}
              activeMcpPrompt={activeMcpPrompt}
              onGoogleSignIn={handleGoogleSignIn}
              onGoogleSignOut={handleGoogleSignOut}
              onSyncGooglePlugin={handleSyncGooglePlugin}
              onSyncAllGooglePlugins={() => handleSyncAllGooglePlugins()}
              onSyncExternalPlugin={handleSyncExternalPlugin}
              onTogglePluginInstalled={handleTogglePluginInstalled}
              onTogglePluginAiAccess={handleTogglePluginAiAccess}
              onAddExternalPlugin={handleAddExternalPlugin}
              onDeletePlugin={handleDeletePlugin}
              onConnectMcpServer={handleConnectMcpServer}
              onRunMcpServerTool={handleRunMcpServerTool}
              onToggleMcpInstalled={handleToggleMcpInstalled}
              onToggleMcpAiAccess={handleToggleMcpAiAccess}
              onAddMcpServer={handleAddMcpServer}
              onDeleteMcpServer={handleDeleteMcpServer}
              onSetMcpSessionToken={handleSetMcpSessionToken}
            />
          )}

          {activeView === 'hardware' && (
            <HardwareView
              hardware={hardware}
              onUpdateHardware={setHardware}
              resourceProfile={resourceProfile}
              onChangeResourceProfile={setResourceProfile}
              onApplyModelToAgent={(modelName, contextSize) => {
                setAgentConfig((prev) => ({
                  ...prev,
                  model: modelName,
                  maxContext: contextSize,
                }));
                setActiveView('agent');
              }}
            />
          )}

          {activeView === 'security' && (
            <SecurityAuditView
              soundEnabled={soundEnabled}
              quietMode={routine.quietMode}
              masterVolume={masterVolume}
            />
          )}

          {activeView === 'control' && (
            <ControlCenterView
              autonomyMode={autonomyMode}
              onChangeAutonomyMode={setAutonomyMode}
              routine={routine}
              onUpdateRoutine={setRoutine}
              tasks={tasks}
              onAddTask={(t) => {
                setTasks((prev) => [t, ...prev]);
                playSoundCue('task', soundEnabled && !routine.quietMode && !emergencyStopped, masterVolume);
              }}
              onUpdateTaskStatus={(id, status) => {
                setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, status } : t)));
                playSoundCue(status === 'succeeded' ? 'done' : 'dismiss', soundEnabled && !routine.quietMode, masterVolume);
              }}
              onDeleteTask={(id) => setTasks((prev) => prev.filter((t) => t.id !== id))}
              memories={memories}
              onAddMemory={(m) => {
                setMemories((prev) => [m, ...prev]);
                playSoundCue('done', soundEnabled && !routine.quietMode, masterVolume);
              }}
              onUpdateMemory={(id, patch) => {
                const stamp = new Date().toISOString().slice(0, 10);
                setMemories((prev) =>
                  prev.map((m) =>
                    m.id === id
                      ? { ...m, title: patch.title, content: patch.content, category: patch.category, updatedAt: stamp }
                      : m
                  )
                );
                playSoundCue('done', soundEnabled && !routine.quietMode, masterVolume);
              }}
              onToggleMemoryConfirm={(id) =>
                setMemories((prev) =>
                  prev.map((m) => (m.id === id ? { ...m, confirmed: !m.confirmed } : m))
                )
              }
              onDeleteMemory={(id) => setMemories((prev) => prev.filter((m) => m.id !== id))}
              onExportBackup={handleExportBackup}
              soundEnabled={soundEnabled}
              onToggleSound={() => setSoundEnabled((prev) => !prev)}
              masterVolume={masterVolume}
              onChangeMasterVolume={setMasterVolume}
              elevenLabsConfigured={elevenLabsConfigured}
              elevenLabsVoiceId={elevenLabsVoiceId}
              elevenLabsModelId={elevenLabsModelId}
              onChangeElevenLabsVoiceId={setElevenLabsVoiceId}
              onChangeElevenLabsModelId={setElevenLabsModelId}
              updaterStatus={updaterStatus}
              updateCheckResult={updateCheckResult}
              onUpdaterStatusChange={setUpdaterStatus}
              onUpdateCheckResultChange={setUpdateCheckResult}
            />
          )}
        </main>
      </div>

      <MobileNav activeView={activeView} onSelectView={navigateWithCue} />

      <HudOverlay
        open={hudOpen}
        autoListenTrigger={autoListenTrigger}
        onClose={() => {
          stopSpeaking();
          setHudOpen(false);
        }}
        opticalMode={opticalMode}
        onChangeOpticalMode={setOpticalMode}
        hardware={hardware}
        resourceProfile={resourceProfile}
        autonomyMode={autonomyMode}
        agentConfig={agentConfig}
        agentConnected={connectionState.connected}
        memories={memories}
        tasks={tasks}
        messages={messages}
        onAddMessage={(msg) => setMessages((prev) => [...prev, msg])}
        onCreateTaskFromAgent={handleCreateTaskFromAgent}
        onAddMemoryFromAgent={handleAddMemoryFromAgent}
        emergencyStopped={emergencyStopped}
        onResumeEmergency={() => {
          setEmergencyStopped(false);
          playSoundCue('activate', soundEnabled && !routine.quietMode, masterVolume);
        }}
        quietMode={routine.quietMode}
        soundEnabled={soundEnabled}
        masterVolume={masterVolume}
        onToggleSound={() => setSoundEnabled((prev) => !prev)}
        voiceReplyEnabled={voiceReplyEnabled}
        onToggleVoiceReply={() => setVoiceReplyEnabled((prev) => !prev)}
        elevenLabsConfigured={elevenLabsConfigured}
        elevenLabsVoiceId={elevenLabsVoiceId}
        elevenLabsModelId={elevenLabsModelId}
        agentRulesPrompt={agentRulesPrompt}
        activePluginsPrompt={activePluginsPrompt}
        activeMcpPrompt={activeMcpPrompt}
        mcpServers={mcpServers}
        mcpRuntimeStates={mcpRuntimeStates}
        mcpSessionTokens={mcpSessionTokens}
      />
    </div>
  );
}
