import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  Copy,
  ExternalLink,
  FileDiff,
  FolderPlus,
  GitBranch,
  Globe,
  Loader2,
  Paperclip,
  Pin,
  Plug,
  Plus,
  Send,
  Server,
  Shield,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_CODEX_SANDBOX_POLICY,
  INITIAL_CODEX_AUTOMATIONS,
  INITIAL_CODEX_PROJECTS,
  INITIAL_CODEX_SKILLS,
  INITIAL_CODEX_THREADS,
} from '../data/codexDefaults';
import type { LocalAgentConfig } from '../types/itachi';
import {
  buildCodexThreadSystemPrompt,
  buildWorktreeCommands,
  parseSlashCommand,
  sanitizeBranchName,
  sanitizeWindowsPath,
  type CodexAutomation,
  type CodexContextAttachment,
  type CodexProject,
  type CodexReviewComment,
  type CodexSandboxMode,
  type CodexSandboxPolicy,
  type CodexShellKind,
  type CodexSkill,
  type CodexThread,
  type CodexWebSource,
} from '../utils/codex';
import { sendLocalAgentMessage } from '../utils/localAgent';
import { getSafeHref } from '../utils/security';
import { playSoundCue } from '../utils/sound';
import { searchWebOnline } from '../utils/webClient';
import { CodexDiffTab } from './codex/CodexDiffTab';
import { CodexPluginsTab, type GoogleAuthUiState } from './codex/CodexPluginsTab';
import { CodexSandboxTab } from './codex/CodexSandboxTab';
import { CodexSkillsTab } from './codex/CodexSkillsTab';
import { CodexWebTab } from './codex/CodexWebTab';
import { CodexMcpTab } from './codex/CodexMcpTab';
import {
  countPluginStats,
  type InstalledPlugin,
  type PluginLiveSnapshot,
} from '../utils/plugins';
import {
  countMcpServerStats,
  type McpServerConfig,
  type McpServerRuntimeState,
} from '../utils/mcp';

type CodexTab = 'threads' | 'web' | 'diff' | 'skills' | 'plugins' | 'mcp' | 'sandbox';

interface CodexWorkspaceViewProps {
  agentConfig: LocalAgentConfig;
  agentConnected: boolean;
  emergencyStopped: boolean;
  soundEnabled: boolean;
  quietMode: boolean;
  masterVolume: number;
  agentRulesPrompt?: string;
  activeAgentRulesSummary?: { activeSections: number; totalSections: number };
  onOpenAgentRules?: () => void;
  plugins: InstalledPlugin[];
  pluginSnapshots: Record<string, PluginLiveSnapshot>;
  googleAuth: GoogleAuthUiState;
  activePluginsPrompt?: string;
  mcpServers: McpServerConfig[];
  mcpRuntimeStates: Record<string, McpServerRuntimeState>;
  mcpSessionTokens: Record<string, string>;
  activeMcpPrompt?: string;
  onGoogleSignIn: () => Promise<void>;
  onGoogleSignOut: () => Promise<void>;
  onSyncGooglePlugin: (pluginId: string) => Promise<void>;
  onSyncAllGooglePlugins: () => Promise<void>;
  onSyncExternalPlugin: (pluginId: string, sessionBearerToken?: string) => Promise<void>;
  onTogglePluginInstalled: (pluginId: string) => void;
  onTogglePluginAiAccess: (pluginId: string) => void;
  onAddExternalPlugin: (plugin: InstalledPlugin, sessionBearerToken?: string) => void;
  onDeletePlugin: (pluginId: string) => void;
  onConnectMcpServer: (serverId: string, sessionBearerToken?: string) => Promise<void>;
  onRunMcpServerTool: (serverId: string, toolName: string, argumentsJson: string, sessionBearerToken?: string) => Promise<void>;
  onToggleMcpInstalled: (serverId: string) => void;
  onToggleMcpAiAccess: (serverId: string) => void;
  onAddMcpServer: (server: McpServerConfig, sessionBearerToken?: string) => void;
  onDeleteMcpServer: (serverId: string) => void;
  onSetMcpSessionToken: (serverId: string, token: string) => void;
}

const STORAGE_KEYS = {
  projects: 'itachi.codex.projects.v1',
  threads: 'itachi.codex.threads.v2',
  skills: 'itachi.codex.skills.v1',
  policy: 'itachi.codex.policy.v1',
  automations: 'itachi.codex.automations.v1',
  webEnabled: 'itachi.codex.web_enabled.v1',
};

function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function nowTimeLabel(): string {
  return new Intl.DateTimeFormat('pl-PL', { hour: '2-digit', minute: '2-digit' }).format(new Date());
}

const SANDBOX_LABEL: Record<CodexSandboxMode, string> = {
  read_only: 'Tylko odczyt',
  workspace_write: 'Zapis ACL',
  full_with_approval: 'Pełny z pytaniem',
};

const SLASH_HINTS = [
  { cmd: '/web ', desc: 'Wyszukaj w internecie i dołącz źródła' },
  { cmd: '/plan ', desc: 'Rozpisz plan zmian przed edycją' },
  { cmd: '/diff', desc: 'Przejdź do recenzji Git diff' },
  { cmd: '/skills', desc: 'Otwórz bibliotekę SKILL.md' },
  { cmd: '/wtyczki', desc: 'Zarządzaj wtyczkami Google i zewnętrznymi' },
  { cmd: '/nowy ', desc: 'Załóż nowy czat w bieżącym projekcie' },
];

export function CodexWorkspaceView({
  agentConfig,
  agentConnected,
  emergencyStopped,
  soundEnabled,
  quietMode,
  masterVolume,
  agentRulesPrompt,
  activeAgentRulesSummary,
  onOpenAgentRules,
  plugins,
  pluginSnapshots,
  googleAuth,
  activePluginsPrompt,
  mcpServers,
  mcpRuntimeStates,
  mcpSessionTokens,
  activeMcpPrompt,
  onGoogleSignIn,
  onGoogleSignOut,
  onSyncGooglePlugin,
  onSyncAllGooglePlugins,
  onSyncExternalPlugin,
  onTogglePluginInstalled,
  onTogglePluginAiAccess,
  onAddExternalPlugin,
  onDeletePlugin,
  onConnectMcpServer,
  onRunMcpServerTool,
  onToggleMcpInstalled,
  onToggleMcpAiAccess,
  onAddMcpServer,
  onDeleteMcpServer,
  onSetMcpSessionToken,
}: CodexWorkspaceViewProps) {
  const [activeTab, setActiveTab] = useState<CodexTab>('threads');

  const [projects, setProjects] = useState<CodexProject[]>(() => {
    const saved = readLocal<CodexProject[]>(STORAGE_KEYS.projects, INITIAL_CODEX_PROJECTS);
    return saved.length > 0 ? saved : INITIAL_CODEX_PROJECTS;
  });
  const [selectedProjectId, setSelectedProjectId] = useState<string>(() => {
    const saved = readLocal<CodexProject[]>(STORAGE_KEYS.projects, INITIAL_CODEX_PROJECTS);
    return saved[0]?.id || INITIAL_CODEX_PROJECTS[0].id;
  });

  const [threads, setThreads] = useState<CodexThread[]>(() => {
    const saved = readLocal<CodexThread[]>(STORAGE_KEYS.threads, INITIAL_CODEX_THREADS);
    if (saved.length === 0) return INITIAL_CODEX_THREADS;
    return saved.map((t) => ({
      ...t,
      projectId: t.projectId || INITIAL_CODEX_PROJECTS[0].id,
      attachments: t.attachments || [],
    }));
  });
  const [selectedId, setSelectedId] = useState<string>(() => {
    const saved = readLocal<CodexThread[]>(STORAGE_KEYS.threads, INITIAL_CODEX_THREADS);
    return saved[0]?.id || INITIAL_CODEX_THREADS[0].id;
  });

  const [skills, setSkills] = useState<CodexSkill[]>(() =>
    readLocal(STORAGE_KEYS.skills, INITIAL_CODEX_SKILLS)
  );
  const [policy, setPolicy] = useState<CodexSandboxPolicy>(() =>
    readLocal(STORAGE_KEYS.policy, DEFAULT_CODEX_SANDBOX_POLICY)
  );
  const [automations, setAutomations] = useState<CodexAutomation[]>(() =>
    readLocal(STORAGE_KEYS.automations, INITIAL_CODEX_AUTOMATIONS)
  );
  const [webAccessEnabled, setWebAccessEnabled] = useState<boolean>(() =>
    readLocal(STORAGE_KEYS.webEnabled, true)
  );

  // Project creation form
  const [showNewProjectForm, setShowNewProjectForm] = useState(false);
  const [newProjName, setNewProjName] = useState('');
  const [newProjPath, setNewProjPath] = useState('C:\\Users\\Jacek\\Projects\\');
  const [newProjBranch, setNewProjBranch] = useState('main');
  const [newProjStack, setNewProjStack] = useState('');

  // Thread/chat creation form
  const [showNewForm, setShowNewForm] = useState(false);
  const [newThreadTitle, setNewThreadTitle] = useState('');
  const [newThreadBranch, setNewThreadBranch] = useState('codex/nowy-czat');
  const [newThreadWorktree, setNewThreadWorktree] = useState(false);

  // Context attachment drawer
  const [showContextForm, setShowContextForm] = useState(false);
  const [ctxLabel, setCtxLabel] = useState('');
  const [ctxContent, setCtxContent] = useState('');

  // Composer state
  const [promptInput, setPromptInput] = useState('');
  const [sending, setSending] = useState(false);
  const [webSearching, setWebSearching] = useState(false);
  const [copiedWt, setCopiedWt] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const messagesContainerRef = useRef<HTMLDivElement | null>(null);

  const scrollChatToBottom = () => {
    window.setTimeout(() => {
      const el = messagesContainerRef.current;
      if (el) {
        el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
      }
    }, 60);
  };

  const audioAllowed = soundEnabled && !quietMode && !emergencyStopped;

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.projects, JSON.stringify(projects));
      window.localStorage.setItem(STORAGE_KEYS.threads, JSON.stringify(threads));
      window.localStorage.setItem(STORAGE_KEYS.skills, JSON.stringify(skills));
      window.localStorage.setItem(STORAGE_KEYS.policy, JSON.stringify(policy));
      window.localStorage.setItem(STORAGE_KEYS.automations, JSON.stringify(automations));
      window.localStorage.setItem(STORAGE_KEYS.webEnabled, JSON.stringify(webAccessEnabled));
    } catch {
      // Ignore quota errors
    }
  }, [projects, threads, skills, policy, automations, webAccessEnabled]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const selectedProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) || projects[0],
    [projects, selectedProjectId]
  );

  const projectThreads = useMemo(() => {
    const filtered = threads.filter((t) => t.projectId === selectedProject?.id);
    return [...filtered].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
  }, [threads, selectedProject]);

  const selectedThread = useMemo(() => {
    const inProject = projectThreads.find((t) => t.id === selectedId);
    return inProject || projectThreads[0] || threads[0];
  }, [projectThreads, selectedId, threads]);

  const activeSkills = useMemo(() => skills.filter((s) => s.enabled), [skills]);
  const pluginStats = useMemo(() => countPluginStats(plugins), [plugins]);
  const mcpStats = useMemo(() => countMcpServerStats(mcpServers), [mcpServers]);

  const worktreeCommands = useMemo(
    () => (selectedThread ? buildWorktreeCommands(selectedThread) : ''),
    [selectedThread]
  );

  const updateSelectedThread = (updater: (t: CodexThread) => CodexThread) => {
    if (!selectedThread) return;
    setThreads((prev) => prev.map((t) => (t.id === selectedThread.id ? updater(t) : t)));
  };

  const handleSelectProject = (projectId: string) => {
    setSelectedProjectId(projectId);
    const proj = projects.find((p) => p.id === projectId);
    if (proj) {
      setPolicy((prev) => ({ ...prev, workspacePath: proj.windowsPath }));
    }
    const firstThread = threads.find((t) => t.projectId === projectId);
    if (firstThread) setSelectedId(firstThread.id);
    playSoundCue('cursor', audioAllowed, masterVolume);
  };

  const handleCreateProject = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newProjName.trim();
    if (!name) return;

    const cleanPath = sanitizeWindowsPath(newProjPath);
    const slug =
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/gi, '-')
        .replace(/^-+|-+$/g, '') || 'projekt';
    const branch = sanitizeBranchName(newProjBranch || 'main');
    const timeLabel = nowTimeLabel();
    const projId = `proj-${Date.now()}`;

    const project: CodexProject = {
      id: projId,
      name,
      windowsPath: cleanPath,
      defaultBranch: branch,
      stackNote: newProjStack.trim() || 'Windows 11 · PowerShell 7',
      createdAt: `Dziś · ${timeLabel}`,
    };

    const starterThread: CodexThread = {
      id: `thread-${Date.now()}`,
      projectId: projId,
      title: 'Nowy czat startowy',
      projectPath: cleanPath,
      branch: `codex/${slug}-start`,
      mode: 'local',
      shell: policy.shell,
      sandboxMode: policy.sandboxMode,
      status: 'active',
      updatedAt: `Dziś · ${timeLabel}`,
      diffText: '',
      reviewComments: [],
      diffDecision: 'pending',
      attachments: [],
      messages: [
        {
          id: `cm-init-${Date.now()}`,
          role: 'assistant',
          content: `Założono nowy projekt „${name}” (${cleanPath}). Możesz od razu pisać w czacie, włączyć wyszukiwanie „Web” lub założyć osobny wątek Git worktree.`,
          timestamp: timeLabel,
          source: 'codex_local',
        },
      ],
    };

    setProjects((prev) => [project, ...prev]);
    setThreads((prev) => [starterThread, ...prev]);
    setSelectedProjectId(projId);
    setSelectedId(starterThread.id);
    setPolicy((prev) => ({ ...prev, workspacePath: cleanPath }));
    setNewProjName('');
    setNewProjPath('C:\\Users\\Jacek\\Projects\\');
    setNewProjBranch('main');
    setNewProjStack('');
    setShowNewProjectForm(false);
    setActiveTab('threads');
    playSoundCue('task', audioAllowed, masterVolume);
  };

  const handleDeleteProject = (projId: string) => {
    if (projects.length <= 1) return;
    const remainingProjects = projects.filter((p) => p.id !== projId);
    const remainingThreads = threads.filter((t) => t.projectId !== projId);
    setProjects(remainingProjects);
    setThreads(remainingThreads);
    const nextProj = remainingProjects[0];
    setSelectedProjectId(nextProj.id);
    const nextThread = remainingThreads.find((t) => t.projectId === nextProj.id);
    if (nextThread) setSelectedId(nextThread.id);
    playSoundCue('warning', audioAllowed, masterVolume);
  };

  const createThreadInternal = (title: string, branch: string, worktree: boolean) => {
    if (!selectedProject) return;
    const timeLabel = nowTimeLabel();
    const next: CodexThread = {
      id: `thread-${Date.now()}`,
      projectId: selectedProject.id,
      title: title.trim(),
      projectPath: selectedProject.windowsPath,
      branch: sanitizeBranchName(branch),
      mode: worktree ? 'worktree' : 'local',
      shell: policy.shell,
      sandboxMode: policy.sandboxMode,
      status: 'active',
      updatedAt: `Dziś · ${timeLabel}`,
      diffText: '',
      reviewComments: [],
      diffDecision: 'pending',
      attachments: [],
      messages: [
        {
          id: `cm-init-${Date.now()}`,
          role: 'assistant',
          content: `Otwarto ${worktree ? 'izolowany wątek Git worktree' : 'nowy czat'} „${title.trim()}” w projekcie „${selectedProject.name}” (${policy.shell} · ${SANDBOX_LABEL[policy.sandboxMode]}).`,
          timestamp: timeLabel,
          source: 'codex_local',
        },
      ],
    };
    setThreads((prev) => [next, ...prev]);
    setSelectedId(next.id);
    setActiveTab('threads');
    playSoundCue('task', audioAllowed, masterVolume);
  };

  const handleCreateThread = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newThreadTitle.trim()) return;
    createThreadInternal(newThreadTitle, newThreadBranch, newThreadWorktree);
    setNewThreadTitle('');
    setNewThreadBranch(`codex/czat-${String(threads.length + 1)}`);
    setShowNewForm(false);
  };

  const handleHandoff = () => {
    if (!selectedThread) return;
    const nextMode = selectedThread.mode === 'worktree' ? 'local' : 'worktree';
    updateSelectedThread((t) => ({
      ...t,
      mode: nextMode,
      updatedAt: `Dziś · ${nowTimeLabel()}`,
    }));
    playSoundCue('shift', audioAllowed, masterVolume);
  };

  const handleCopyWorktree = async () => {
    try {
      await navigator.clipboard.writeText(worktreeCommands);
      setCopiedWt(true);
      window.setTimeout(() => setCopiedWt(false), 1800);
    } catch {
      setCopiedWt(false);
    }
  };

  const handleAddContextAttachment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ctxLabel.trim() || !ctxContent.trim()) return;
    updateSelectedThread((t) => ({
      ...t,
      attachments: [
        ...(t.attachments || []),
        {
          id: `ctx-${Date.now()}`,
          label: ctxLabel.trim(),
          content: ctxContent.trim(),
          kind: 'snippet',
        },
      ],
    }));
    setCtxLabel('');
    setCtxContent('');
    setShowContextForm(false);
  };

  const handleRemoveAttachment = (attId: string) => {
    updateSelectedThread((t) => ({
      ...t,
      attachments: (t.attachments || []).filter((a) => a.id !== attId),
    }));
  };

  const handleAllowDomainInSandbox = (domain: string) => {
    const clean = domain.trim().toLowerCase().replace(/[^a-z0-9.-]/g, '');
    if (!clean) return;
    setPolicy((prev) => {
      const existing = prev.allowedDomains
        .split(/[\s,;]+/)
        .map((d) => d.trim().toLowerCase())
        .filter(Boolean);
      if (existing.includes(clean)) {
        return { ...prev, networkMode: 'allowlist' };
      }
      return {
        ...prev,
        networkMode: 'allowlist',
        allowedDomains: [...existing, clean].join(','),
      };
    });
  };

  const handleSendMessage = async (
    textOverride?: string,
    options?: { forceWeb?: boolean; preloadedSources?: CodexWebSource[] }
  ) => {
    const raw = (textOverride ?? promptInput).trim();
    if (!raw || !selectedThread || sending || webSearching || emergencyStopped) return;

    // Handle quick slash commands before sending as a chat turn
    if (!textOverride) {
      const slash = parseSlashCommand(raw);
      if (slash.kind === 'diff') {
        setPromptInput('');
        setActiveTab('diff');
        return;
      }
      if (slash.kind === 'skills') {
        setPromptInput('');
        setActiveTab('skills');
        return;
      }
      if (slash.kind === 'plugins') {
        setPromptInput('');
        setActiveTab('plugins');
        return;
      }
      if (slash.kind === 'new_chat') {
        setPromptInput('');
        createThreadInternal(slash.argument || 'Nowy czat', `codex/czat-${threads.length + 1}`, false);
        return;
      }
      if (slash.kind === 'web') {
        setPromptInput('');
        if (!slash.argument) {
          setActiveTab('web');
          return;
        }
        await handleSendMessage(slash.argument, { forceWeb: true });
        return;
      }
      if (slash.kind === 'plan' && slash.argument) {
        setPromptInput('');
        await handleSendMessage(`Przygotuj zwięzły plan krok po kroku (bez usuwania plików): ${slash.argument}`);
        return;
      }
      setPromptInput('');
    }

    setActiveTab('threads');
    const timeLabel = nowTimeLabel();
    const shouldSearchWeb = Boolean(options?.forceWeb || webAccessEnabled);
    let webSources: CodexWebSource[] = options?.preloadedSources || [];
    let webNote: string | null = null;

    updateSelectedThread((t) => ({
      ...t,
      updatedAt: `Dziś · ${timeLabel}`,
      messages: [
        ...t.messages,
        {
          id: `cm-u-${Date.now()}`,
          role: 'user',
          content: raw,
          timestamp: timeLabel,
          source: 'codex_local',
        },
      ],
    }));

    // Live web search via hardened server proxy when enabled and no sources preloaded
    if (shouldSearchWeb && webSources.length === 0) {
      setWebSearching(true);
      try {
        const searchResp = await searchWebOnline(raw);
        webSources = searchResp.results.slice(0, 5);
        if (webSources.length === 0) {
          webNote = 'Wyszukiwarka nie zwróciła dodatkowych źródeł dla tego zapytania.';
        }
      } catch (err) {
        webNote = err instanceof Error ? err.message : 'Wyszukiwarka WWW była chwilowo niedostępna.';
      } finally {
        setWebSearching(false);
      }
    }

    if (!agentConnected) {
      const cmdPreview = buildWorktreeCommands(selectedThread);
      const replyParts: string[] = [];

      if (webSources.length > 0) {
        replyParts.push(
          `Pobrano ${webSources.length} aktualnych źródeł z internetu dla zapytania „${raw}” (traktowane jako dane niezaufane zgodnie z SECURITY.md).`
        );
      } else if (shouldSearchWeb && webNote) {
        replyParts.push(`Status internetu: ${webNote}`);
      }

      replyParts.push(
        `Plan roboczy czatu „${selectedThread.title}” (Strata offline — tryb lokalnego planowania):`,
        `1. Projekt: ${selectedProject?.name || 'ITACHI'} · aktywne skille (${activeSkills.length}): ${activeSkills.map((s) => s.name).join(', ') || 'brak'}.`,
        `2. Zakres piaskownicy: ${SANDBOX_LABEL[selectedThread.sandboxMode]} · powłoka ${selectedThread.shell}.`,
        `3. Polecenia Windows 11:\n${cmdPreview}`,
        'Po połączeniu z serwerem Strata (zakładka „Agent lokalny”) treść zapytania wraz ze źródłami WWW trafi bezpośrednio do Twojego modelu AI.'
      );

      updateSelectedThread((t) => ({
        ...t,
        messages: [
          ...t.messages,
          {
            id: `cm-a-${Date.now()}`,
            role: 'assistant',
            content: replyParts.join('\n\n'),
            timestamp: nowTimeLabel(),
            source: webSources.length > 0 ? 'web_search' : 'codex_local',
            webSources: webSources.length > 0 ? webSources : undefined,
          },
        ],
      }));
      playSoundCue('done', audioAllowed, masterVolume);
      scrollChatToBottom();
      return;
    }

    setSending(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const systemPrompt = buildCodexThreadSystemPrompt({
        project: selectedProject,
        thread: selectedThread,
        activeSkills,
        policy,
        webSources,
        agentRulesPrompt,
        activePluginsPrompt,
      });
      const history = selectedThread.messages.map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        timestamp: m.timestamp,
        source: 'local_llm' as const,
      }));
      const res = await sendLocalAgentMessage({
        config: agentConfig,
        systemPrompt,
        history,
        userText: raw,
        signal: controller.signal,
      });
      updateSelectedThread((t) => ({
        ...t,
        messages: [
          ...t.messages,
          {
            id: `cm-llm-${Date.now()}`,
            role: 'assistant',
            content: res.content,
            timestamp: nowTimeLabel(),
            source: 'local_llm',
            webSources: webSources.length > 0 ? webSources : undefined,
          },
        ],
      }));
      playSoundCue('done', audioAllowed, masterVolume);
    } catch {
      updateSelectedThread((t) => ({
        ...t,
        messages: [
          ...t.messages,
          {
            id: `cm-err-${Date.now()}`,
            role: 'system',
            content:
              'Nie udało się uzyskać odpowiedzi z lokalnego serwera Strata. Sprawdź połączenie w zakładce „Agent lokalny”.',
            timestamp: nowTimeLabel(),
            source: 'codex_local',
            webSources: webSources.length > 0 ? webSources : undefined,
          },
        ],
      }));
      playSoundCue('warning', audioAllowed, masterVolume);
    } finally {
      abortRef.current = null;
      setSending(false);
      scrollChatToBottom();
    }
  };

  const showSlashMenu = promptInput.trim().startsWith('/') && !promptInput.includes('\n');
  const threadAttachments = selectedThread?.attachments || [];

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <h1 className="text-2xl font-bold tracking-tight text-[#f1f5f9]">
            Ustawienia
          </h1>
          <p className="text-sm text-[#94a3b8] max-w-3xl">
            Projekty, nowe czaty, dostęp do internetu (wyszukiwarka i czytnik WWW), izolacja Git worktree, recenzja diff, biblioteka <code className="text-[#e2e8f0]">SKILL.md</code>, wtyczki Google i zewnętrzne oraz piaskownica PowerShell / ACL.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setActiveTab('threads');
              setShowNewProjectForm((prev) => !prev);
              setShowNewForm(false);
            }}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg border border-[#2e3c4f] text-sm font-medium text-[#e2e8f0] hover:bg-[#172130] transition-colors whitespace-nowrap cursor-pointer"
          >
            <FolderPlus className="w-4 h-4 text-sky-400" aria-hidden="true" />
            Nowy projekt
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('threads');
              setShowNewForm((prev) => !prev);
              setShowNewProjectForm(false);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-sky-500 text-[#07111a] text-sm font-semibold hover:bg-sky-400 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Nowy czat
          </button>
        </div>
      </header>

      {/* Clean segmented tab switcher */}
      <div
        role="tablist"
        aria-label="Moduły ustawień"
        className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#0e131b] border border-[#212b38] w-fit"
      >
        {(
          [
            { id: 'threads', label: 'Czaty i projekty', icon: GitBranch, count: projectThreads.length },
            { id: 'web', label: 'Sieć (Web)', icon: Globe, count: webAccessEnabled ? 'ON' : 'OFF' },
            { id: 'diff', label: 'Diff i recenzja', icon: FileDiff, count: selectedThread?.reviewComments.length || 0 },
            { id: 'skills', label: 'Skills', icon: Sparkles, count: activeSkills.length },
            { id: 'plugins', label: 'Wtyczki', icon: Plug, count: pluginStats.aiEnabledCount },
            { id: 'mcp', label: 'Serwery MCP', icon: Server, count: mcpStats.aiEnabledCount },
            { id: 'sandbox', label: 'Sandbox i automatyzacje', icon: Shield, count: automations.filter((a) => a.enabled).length },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setActiveTab(tab.id);
                playSoundCue('cursor', audioAllowed, masterVolume);
              }}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                active ? 'bg-[#172130] text-[#f1f5f9]' : 'text-[#94a3b8] hover:text-[#e2e8f0]'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${active ? 'text-sky-400' : 'text-[#64748b]'}`} aria-hidden="true" />
              <span>{tab.label}</span>
              <span
                className={`font-mono tabular-nums text-[11px] ${
                  (tab.id === 'web' && webAccessEnabled) || (tab.id === 'plugins' && pluginStats.aiEnabledCount > 0)
                    ? 'text-emerald-400'
                    : 'text-[#64748b]'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {activeTab === 'threads' && selectedProject && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left sidebar: Projects switcher + chats/threads */}
          <aside className="xl:col-span-4 space-y-4">
            {/* Project switcher */}
            <div className="bg-[#111720] border border-[#212b38] rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="codex-project-select" className="text-[11px] font-medium uppercase tracking-wider text-[#94a3b8]">
                  Aktywny projekt ({projects.length})
                </label>
                {projects.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleDeleteProject(selectedProject.id)}
                    aria-label={`Usuń projekt ${selectedProject.name}`}
                    className="text-[11px] text-[#64748b] hover:text-red-400 cursor-pointer"
                  >
                    Usuń projekt
                  </button>
                )}
              </div>

              <select
                id="codex-project-select"
                value={selectedProject.id}
                onChange={(e) => handleSelectProject(e.target.value)}
                className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs font-medium text-[#f1f5f9] focus:outline-none focus:border-sky-500"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({threads.filter((t) => t.projectId === p.id).length})
                  </option>
                ))}
              </select>

              <p className="text-[11px] font-mono text-[#64748b] truncate" title={selectedProject.windowsPath}>
                {selectedProject.windowsPath}
              </p>
              <p className="text-[11px] text-[#94a3b8]">{selectedProject.stackNote}</p>
            </div>

            {showNewProjectForm && (
              <form
                onSubmit={handleCreateProject}
                className="bg-[#111720] border border-sky-500/50 rounded-xl p-4 space-y-3"
              >
                <h2 className="text-xs font-semibold text-[#f1f5f9]">Nowy projekt Windows</h2>
                <div>
                  <label htmlFor="codex-proj-name" className="block text-[11px] text-[#94a3b8] mb-1">
                    Nazwa projektu
                  </label>
                  <input
                    id="codex-proj-name"
                    type="text"
                    value={newProjName}
                    onChange={(e) => setNewProjName(e.target.value)}
                    placeholder="np. Portal klienta PL"
                    className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs text-[#f1f5f9]"
                  />
                </div>
                <div>
                  <label htmlFor="codex-proj-path" className="block text-[11px] text-[#94a3b8] mb-1">
                    Ścieżka na Windows 11
                  </label>
                  <input
                    id="codex-proj-path"
                    type="text"
                    value={newProjPath}
                    onChange={(e) => setNewProjPath(e.target.value)}
                    placeholder="C:\Users\Jacek\Projects\moj-projekt"
                    className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs font-mono text-[#f1f5f9]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="codex-proj-branch" className="block text-[11px] text-[#94a3b8] mb-1">
                      Gałąź główna
                    </label>
                    <input
                      id="codex-proj-branch"
                      type="text"
                      value={newProjBranch}
                      onChange={(e) => setNewProjBranch(e.target.value)}
                      className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs font-mono text-[#f1f5f9]"
                    />
                  </div>
                  <div>
                    <label htmlFor="codex-proj-stack" className="block text-[11px] text-[#94a3b8] mb-1">
                      Stos / opis
                    </label>
                    <input
                      id="codex-proj-stack"
                      type="text"
                      value={newProjStack}
                      onChange={(e) => setNewProjStack(e.target.value)}
                      placeholder="React · .NET"
                      className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs text-[#f1f5f9]"
                    />
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={!newProjName.trim()}
                    className="flex-1 px-3 py-2 rounded-lg bg-sky-500 text-[#07111a] text-xs font-semibold hover:bg-sky-400 disabled:opacity-40 cursor-pointer"
                  >
                    Utwórz projekt
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowNewProjectForm(false)}
                    className="px-3 py-2 rounded-lg border border-[#2e3c4f] text-xs text-[#cbd5e1] cursor-pointer"
                  >
                    Anuluj
                  </button>
                </div>
              </form>
            )}

            {showNewForm && (
              <form
                onSubmit={handleCreateThread}
                className="bg-[#111720] border border-sky-500/50 rounded-xl p-4 space-y-3"
              >
                <h2 className="text-xs font-semibold text-[#f1f5f9]">
                  Nowy czat w „{selectedProject.name}”
                </h2>
                <div>
                  <label htmlFor="codex-new-title" className="block text-[11px] text-[#94a3b8] mb-1">
                    Temat / zadanie
                  </label>
                  <input
                    id="codex-new-title"
                    type="text"
                    value={newThreadTitle}
                    onChange={(e) => setNewThreadTitle(e.target.value)}
                    placeholder="np. Sprawdź zmiany w .NET 10"
                    className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs text-[#f1f5f9]"
                  />
                </div>
                <div>
                  <label htmlFor="codex-new-branch" className="block text-[11px] text-[#94a3b8] mb-1">
                    Gałąź Git
                  </label>
                  <input
                    id="codex-new-branch"
                    type="text"
                    value={newThreadBranch}
                    onChange={(e) => setNewThreadBranch(e.target.value)}
                    className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs font-mono text-[#f1f5f9]"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs text-[#cbd5e1] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newThreadWorktree}
                    onChange={(e) => setNewThreadWorktree(e.target.checked)}
                    className="accent-sky-500"
                  />
                  <span>Izoluj w osobnym Git worktree</span>
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={!newThreadTitle.trim()}
                    className="flex-1 px-3 py-2 rounded-lg bg-sky-500 text-[#07111a] text-xs font-semibold hover:bg-sky-400 disabled:opacity-40 cursor-pointer"
                  >
                    Utwórz czat
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowNewForm(false)}
                    className="px-3 py-2 rounded-lg border border-[#2e3c4f] text-xs text-[#cbd5e1] cursor-pointer"
                  >
                    Anuluj
                  </button>
                </div>
              </form>
            )}

            <div className="divide-y divide-[#212b38] border border-[#212b38] rounded-xl bg-[#111720] overflow-hidden">
              {projectThreads.length === 0 ? (
                <div className="p-5 text-center space-y-2">
                  <p className="text-xs text-[#94a3b8]">Brak czatów w tym projekcie.</p>
                  <button
                    type="button"
                    onClick={() => setShowNewForm(true)}
                    className="text-xs font-medium text-sky-400 hover:text-sky-300 cursor-pointer"
                  >
                    + Utwórz pierwszy czat
                  </button>
                </div>
              ) : (
                projectThreads.map((t) => {
                  const selected = selectedThread?.id === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSelectedId(t.id)}
                      className={`w-full text-left p-4 space-y-1.5 transition-colors cursor-pointer ${
                        selected ? 'bg-[#172130]' : 'hover:bg-[#141c27]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-medium text-[#f1f5f9] leading-snug flex items-center gap-1.5">
                          {t.pinned && <Pin className="w-3 h-3 text-sky-400 shrink-0" aria-hidden="true" />}
                          <span>{t.title}</span>
                        </p>
                        <span
                          className={`text-[11px] font-mono shrink-0 ${
                            t.mode === 'worktree' ? 'text-sky-400' : 'text-[#94a3b8]'
                          }`}
                        >
                          {t.mode}
                        </span>
                      </div>
                      <p className="text-[11px] font-mono text-[#64748b] truncate">{t.branch}</p>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#94a3b8]">
                        <span>{SANDBOX_LABEL[t.sandboxMode]}</span>
                        <span className="tabular-nums">{t.updatedAt}</span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* Right main workspace: Handoff + Worktree command + attachments + dialogue */}
          {selectedThread && (
            <section className="xl:col-span-8 bg-[#111720] border border-[#212b38] rounded-xl flex flex-col min-h-[560px]">
              <div className="p-4 border-b border-[#212b38] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <h2 className="text-base font-semibold text-[#f1f5f9] truncate">{selectedThread.title}</h2>
                    <p className="text-xs font-mono text-[#64748b] truncate">
                      {selectedThread.projectPath} · {selectedThread.branch} · {selectedThread.shell}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      aria-pressed={Boolean(selectedThread.pinned)}
                      aria-label={selectedThread.pinned ? 'Odepnij czat' : 'Przypnij czat'}
                      onClick={() =>
                        updateSelectedThread((t) => ({ ...t, pinned: !t.pinned }))
                      }
                      className={`p-1.5 rounded-lg border cursor-pointer ${
                        selectedThread.pinned
                          ? 'border-sky-500/60 bg-sky-500/15 text-sky-300'
                          : 'border-[#2e3c4f] text-[#94a3b8] hover:text-[#f1f5f9]'
                      }`}
                    >
                      <Pin className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={handleHandoff}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#2e3c4f] text-xs font-medium text-[#e2e8f0] hover:bg-[#172130] cursor-pointer"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                      Handoff → {selectedThread.mode === 'worktree' ? 'local' : 'worktree'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('diff')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#2e3c4f] text-xs text-[#cbd5e1] hover:bg-[#172130] cursor-pointer"
                    >
                      <FileDiff className="w-3.5 h-3.5" aria-hidden="true" />
                      Diff
                    </button>
                    {threads.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          const remaining = threads.filter((t) => t.id !== selectedThread.id);
                          setThreads(remaining);
                          const sameProj = remaining.find((t) => t.projectId === selectedProject.id);
                          setSelectedId((sameProj || remaining[0]).id);
                        }}
                        aria-label={`Usuń czat ${selectedThread.title}`}
                        className="p-1.5 text-[#64748b] hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="rounded-lg bg-[#0b0f14] border border-[#212b38] p-3 flex items-start justify-between gap-3">
                  <pre className="text-[11px] font-mono text-[#cbd5e1] overflow-x-auto leading-relaxed">
                    <code>{worktreeCommands}</code>
                  </pre>
                  <button
                    type="button"
                    onClick={() => void handleCopyWorktree()}
                    aria-label="Kopiuj polecenia Git worktree"
                    className="text-[#94a3b8] hover:text-[#f1f5f9] shrink-0 p-1 cursor-pointer"
                  >
                    {copiedWt ? (
                      <Check className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                    ) : (
                      <Copy className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>

                {threadAttachments.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {threadAttachments.map((att) => (
                      <span
                        key={att.id}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] ${
                          att.kind === 'web_page'
                            ? 'bg-emerald-950/30 border-emerald-800/50 text-emerald-200'
                            : 'bg-[#0b0f14] border-[#212b38] text-[#cbd5e1]'
                        }`}
                      >
                        {att.kind === 'web_page' ? (
                          <Globe className="w-3 h-3 shrink-0" aria-hidden="true" />
                        ) : (
                          <Paperclip className="w-3 h-3 shrink-0" aria-hidden="true" />
                        )}
                        <span className="max-w-[200px] truncate">{att.label}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveAttachment(att.id)}
                          aria-label={`Usuń załącznik ${att.label}`}
                          className="text-[#64748b] hover:text-red-300 cursor-pointer"
                        >
                          <X className="w-3 h-3" aria-hidden="true" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div
                ref={messagesContainerRef}
                className="flex-1 overflow-y-auto p-5 space-y-4 max-h-[380px]"
              >
                {selectedThread.messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col gap-1.5 ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[90%] rounded-xl px-4 py-3 text-xs leading-relaxed whitespace-pre-wrap ${
                        msg.role === 'user'
                          ? 'bg-sky-500/15 border border-sky-500/40 text-[#f1f5f9]'
                          : msg.role === 'system'
                            ? 'bg-[#1a1614] border border-amber-900/60 text-amber-200'
                            : 'bg-[#0b0f14] border border-[#212b38] text-[#e2e8f0]'
                      }`}
                    >
                      {msg.content}
                    </div>

                    {msg.webSources && msg.webSources.length > 0 && (
                      <div className="max-w-[90%] w-full rounded-lg bg-[#0e141d] border border-[#212b38] p-3 space-y-2">
                        <p className="text-[10px] font-medium uppercase tracking-wider text-[#94a3b8] flex items-center gap-1.5">
                          <Globe className="w-3 h-3 text-sky-400" aria-hidden="true" />
                          <span>Źródła z internetu ({msg.webSources.length}) · dane niezaufane</span>
                        </p>
                        <div className="space-y-1.5">
                          {msg.webSources.map((src) => {
                            const href = getSafeHref(src.url);
                            return (
                              <div key={src.url} className="text-[11px] flex items-baseline justify-between gap-2">
                                {href ? (
                                  <a
                                    href={href}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-sky-300 hover:text-sky-200 inline-flex items-center gap-1 truncate"
                                  >
                                    <span className="truncate">{src.title}</span>
                                    <ExternalLink className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                                  </a>
                                ) : (
                                  <span className="text-[#cbd5e1] truncate">{src.title}</span>
                                )}
                                <span className="font-mono text-[10px] text-[#64748b] shrink-0">
                                  {src.domain}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <p className="text-[10px] font-mono text-[#64748b] tabular-nums px-1">
                      {msg.timestamp} ·{' '}
                      {msg.source === 'local_llm'
                        ? agentConfig.model
                        : msg.source === 'web_search'
                          ? 'Internet + Plan lokalny'
                          : 'Plan lokalny Codex'}
                    </p>
                  </div>
                ))}

                {webSearching && (
                  <div className="flex items-center gap-2 text-xs text-sky-300 px-1">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    <span>Szukam aktualnych informacji w internecie...</span>
                  </div>
                )}
              </div>

              {showContextForm && (
                <form
                  onSubmit={handleAddContextAttachment}
                  className="mx-4 mb-2 p-3.5 rounded-lg bg-[#0b0f14] border border-sky-500/40 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#f1f5f9]">
                      Dodaj kontekst (@plik lub fragment kodu)
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowContextForm(false)}
                      className="text-xs text-[#94a3b8] hover:text-white cursor-pointer"
                    >
                      Zamknij
                    </button>
                  </div>
                  <input
                    type="text"
                    value={ctxLabel}
                    onChange={(e) => setCtxLabel(e.target.value)}
                    placeholder="Nazwa, np. server.ts lub Notatka z błędu"
                    className="w-full rounded-md bg-[#111720] border border-[#212b38] px-3 py-1.5 text-xs font-mono text-[#f1f5f9]"
                  />
                  <textarea
                    rows={3}
                    value={ctxContent}
                    onChange={(e) => setCtxContent(e.target.value)}
                    placeholder="Wklej fragment kodu, log błędu lub założenia..."
                    className="w-full rounded-md bg-[#111720] border border-[#212b38] px-3 py-1.5 text-xs font-mono text-[#f1f5f9]"
                  />
                  <button
                    type="submit"
                    disabled={!ctxLabel.trim() || !ctxContent.trim()}
                    className="px-3 py-1.5 rounded-md bg-sky-500 text-[#07111a] text-xs font-semibold hover:bg-sky-400 disabled:opacity-40 cursor-pointer"
                  >
                    Dołącz do czatu
                  </button>
                </form>
              )}

              {showSlashMenu && (
                <div className="mx-4 mb-2 rounded-lg bg-[#0b0f14] border border-[#212b38] divide-y divide-[#1a222d] overflow-hidden">
                  {SLASH_HINTS.map((hint) => (
                    <button
                      key={hint.cmd}
                      type="button"
                      onClick={() => setPromptInput(hint.cmd)}
                      className="w-full px-3 py-2 text-left flex items-center justify-between gap-4 hover:bg-[#141c27] cursor-pointer"
                    >
                      <span className="font-mono text-xs text-sky-400">{hint.cmd.trim()}</span>
                      <span className="text-[11px] text-[#94a3b8]">{hint.desc}</span>
                    </button>
                  ))}
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSendMessage();
                }}
                className="p-4 border-t border-[#212b38] space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      aria-pressed={webAccessEnabled}
                      onClick={() => setWebAccessEnabled((prev) => !prev)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                        webAccessEnabled
                          ? 'bg-emerald-950/40 border-emerald-700/70 text-emerald-300'
                          : 'bg-[#0b0f14] border-[#212b38] text-[#94a3b8] hover:text-[#e2e8f0]'
                      }`}
                    >
                      <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Web {webAccessEnabled ? 'ON' : 'OFF'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowContextForm((prev) => !prev)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#212b38] bg-[#0b0f14] text-xs text-[#cbd5e1] hover:text-white cursor-pointer"
                    >
                      <Paperclip className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Kontekst</span>
                    </button>

                    <select
                      aria-label="Powłoka wątku"
                      value={selectedThread.shell}
                      onChange={(e) =>
                        updateSelectedThread((t) => ({ ...t, shell: e.target.value as CodexShellKind }))
                      }
                      className="rounded-lg bg-[#0b0f14] border border-[#212b38] px-2.5 py-1.5 text-xs text-[#e2e8f0]"
                    >
                      <option value="pwsh">pwsh 7</option>
                      <option value="powershell">PS 5.1</option>
                      <option value="wsl2">WSL 2</option>
                    </select>

                    <select
                      aria-label="Tryb uprawnień piaskownicy wątku"
                      value={selectedThread.sandboxMode}
                      onChange={(e) =>
                        updateSelectedThread((t) => ({
                          ...t,
                          sandboxMode: e.target.value as CodexSandboxMode,
                        }))
                      }
                      className="rounded-lg bg-[#0b0f14] border border-[#212b38] px-2.5 py-1.5 text-xs text-[#e2e8f0]"
                    >
                      <option value="read_only">Tylko odczyt</option>
                      <option value="workspace_write">Zapis ACL</option>
                      <option value="full_with_approval">Pełny z pytaniem</option>
                    </select>
                  </div>

                  <span className="text-[11px] text-[#64748b] font-mono">
                    Komendy: /web /plan /diff /nowy
                  </span>
                </div>

                <div className="flex items-end gap-2">
                  <div className="flex-1 min-w-0">
                    <label htmlFor="codex-thread-prompt" className="sr-only">
                      Polecenie dla czatu Codex
                    </label>
                    <textarea
                      id="codex-thread-prompt"
                      rows={2}
                      value={promptInput}
                      onChange={(e) => setPromptInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          void handleSendMessage();
                        }
                      }}
                      disabled={emergencyStopped}
                      placeholder={
                        webAccessEnabled
                          ? 'Zapytaj lub wpisz /web ..., aby wyszukać w internecie i użyć aktywnych SKILL.md...'
                          : 'Opisz zmianę dla tego czatu (Enter wysyła, Shift+Enter nowa linia)...'
                      }
                      className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-xs text-[#f1f5f9] focus:outline-none focus:border-sky-500 resize-none"
                    />
                  </div>

                  {sending || webSearching ? (
                    <button
                      type="button"
                      onClick={() => {
                        abortRef.current?.abort();
                        setSending(false);
                        setWebSearching(false);
                      }}
                      className="inline-flex items-center gap-1.5 h-[42px] px-4 rounded-lg bg-red-600 text-white text-xs font-semibold cursor-pointer shrink-0"
                    >
                      <Square className="w-3.5 h-3.5" aria-hidden="true" />
                      Stop
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={!promptInput.trim() || emergencyStopped}
                      className="inline-flex items-center gap-1.5 h-[42px] px-4 rounded-lg bg-sky-500 text-[#07111a] text-xs font-semibold hover:bg-sky-400 disabled:opacity-40 cursor-pointer shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" aria-hidden="true" />
                      Wyślij
                    </button>
                  )}
                </div>
              </form>
            </section>
          )}
        </div>
      )}

      {activeTab === 'web' && selectedThread && (
        <CodexWebTab
          activeThreadTitle={selectedThread.title}
          allowedDomains={policy.allowedDomains}
          webAccessEnabled={webAccessEnabled}
          onToggleWebAccess={() => setWebAccessEnabled((prev) => !prev)}
          onAttachContext={(att) =>
            updateSelectedThread((t) => ({
              ...t,
              attachments: [...(t.attachments || []), att],
            }))
          }
          onAllowDomainInSandbox={handleAllowDomainInSandbox}
          onSendSourcesToChat={(q, sources) => {
            void handleSendMessage(`Podsumuj źródła z sieci dla tematu: ${q}`, {
              preloadedSources: sources,
            });
          }}
        />
      )}

      {activeTab === 'diff' && selectedThread && (
        <CodexDiffTab
          thread={selectedThread}
          onUpdateDiffText={(diffText) =>
            updateSelectedThread((t) => ({ ...t, diffText, diffDecision: 'pending' }))
          }
          onAddComment={(comment: CodexReviewComment) =>
            updateSelectedThread((t) => ({
              ...t,
              reviewComments: [...t.reviewComments, comment],
            }))
          }
          onDeleteComment={(commentId) =>
            updateSelectedThread((t) => ({
              ...t,
              reviewComments: t.reviewComments.filter((c) => c.id !== commentId),
            }))
          }
          onDecision={(diffDecision) => {
            updateSelectedThread((t) => ({
              ...t,
              diffDecision,
              status: diffDecision === 'approved' ? 'completed' : 'waiting_review',
            }));
            playSoundCue(diffDecision === 'approved' ? 'done' : 'warning', audioAllowed, masterVolume);
          }}
          onSendCommentsToThread={(formatted) => void handleSendMessage(formatted)}
        />
      )}

      {activeTab === 'skills' && (
        <CodexSkillsTab
          skills={skills}
          onToggleSkill={(skillId) =>
            setSkills((prev) =>
              prev.map((s) => (s.id === skillId ? { ...s, enabled: !s.enabled } : s))
            )
          }
          onAddSkill={(skill) => setSkills((prev) => [skill, ...prev])}
          onDeleteSkill={(skillId) => setSkills((prev) => prev.filter((s) => s.id !== skillId))}
          activeAgentRulesSummary={activeAgentRulesSummary}
          onOpenAgentRules={onOpenAgentRules}
        />
      )}

      {activeTab === 'plugins' && (
        <CodexPluginsTab
          plugins={plugins}
          snapshots={pluginSnapshots}
          googleAuth={googleAuth}
          onGoogleSignIn={onGoogleSignIn}
          onGoogleSignOut={onGoogleSignOut}
          onSyncGooglePlugin={onSyncGooglePlugin}
          onSyncAllGooglePlugins={onSyncAllGooglePlugins}
          onSyncExternalPlugin={onSyncExternalPlugin}
          onToggleInstalled={onTogglePluginInstalled}
          onToggleAiAccess={onTogglePluginAiAccess}
          onAddExternalPlugin={onAddExternalPlugin}
          onDeletePlugin={onDeletePlugin}
        />
      )}

      {activeTab === 'mcp' && (
        <CodexMcpTab
          servers={mcpServers}
          runtimeStates={mcpRuntimeStates}
          sessionTokens={mcpSessionTokens}
          onConnectServer={onConnectMcpServer}
          onRunServerTool={onRunMcpServerTool}
          onToggleInstalled={onToggleMcpInstalled}
          onToggleAiAccess={onToggleMcpAiAccess}
          onAddServer={onAddMcpServer}
          onDeleteServer={onDeleteMcpServer}
          onSetSessionToken={onSetMcpSessionToken}
        />
      )}

      {activeTab === 'sandbox' && (
        <CodexSandboxTab
          policy={policy}
          onUpdatePolicy={setPolicy}
          automations={automations}
          onAddAutomation={(auto) => setAutomations((prev) => [auto, ...prev])}
          onToggleAutomation={(id) =>
            setAutomations((prev) =>
              prev.map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a))
            )
          }
          onDeleteAutomation={(id) => setAutomations((prev) => prev.filter((a) => a.id !== id))}
        />
      )}
    </div>
  );
}
