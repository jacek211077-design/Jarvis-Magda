import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpenCheck,
  Check,
  CheckCircle2,
  Copy,
  FileCode2,
  MessageSquare,
  Mic,
  MicOff,
  PlugZap,
  Send,
  Square,
  Terminal,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  buildActiveAgentRulesPrompt,
  countActiveAgentRules,
  type AgentRuleSection,
} from '../utils/agentRules';
import { AgentRulesEditor } from './AgentRulesEditor';
import type {
  AutonomyMode,
  ChatMessage,
  HardwareProfile,
  LocalAgentConfig,
  LocalProviderType,
  MemoryRecord,
  ResourceProfile,
} from '../types/itachi';
import {
  buildPolishSystemPrompt,
  runDeterministicFastPath,
  sendLocalAgentMessageWithMcp,
  testLocalAgentConnection,
} from '../utils/localAgent';
import type {
  McpServerConfig,
  McpServerRuntimeState,
} from '../utils/mcp';
import { validateLocalEndpointUrl } from '../utils/security';
import { playSoundCue } from '../utils/sound';
import {
  getSpeechRecognitionCtor,
  isElectronRuntime,
  isMediaRecorderSupported,
  isSpeechRecognitionSupported,
  isSpeechSynthesisSupported,
  mapSpeechErrorPl,
  startElevenLabsMicRecorder,
  stopSpeaking,
  type ElevenLabsMicRecorder,
  type SpeechRecognitionLike,
} from '../utils/voice';
import {
  getElectronInstallerBat,
  getWindowsInstallerPs1,
  getWindowsLauncherBat,
  triggerTextDownload,
} from '../utils/windowsInstaller';

interface LocalAgentViewProps {
  config: LocalAgentConfig;
  onUpdateConfig: (next: LocalAgentConfig) => void;
  hardware: HardwareProfile;
  resourceProfile: ResourceProfile;
  autonomyMode: AutonomyMode;
  memories: MemoryRecord[];
  tasksCount: number;
  messages: ChatMessage[];
  onAddMessage: (msg: ChatMessage) => void;
  onClearMessages: () => void;
  onCreateTaskFromAgent: (title: string) => void;
  onAddMemoryFromAgent?: (entry: {
    title: string;
    content: string;
    category: MemoryRecord['category'];
  }) => void;
  connectionState: {
    connected: boolean;
    models: string[];
    latencyMs: number;
    error?: string;
    hint?: string;
  };
  onUpdateConnectionState: (state: LocalAgentViewProps['connectionState']) => void;
  emergencyStopped: boolean;
  onBusyChange: (busy: boolean) => void;
  voiceReplyEnabled: boolean;
  onToggleVoiceReply: () => void;
  soundEnabled: boolean;
  quietMode: boolean;
  agentRules: AgentRuleSection[];
  onUpdateAgentRules: (next: AgentRuleSection[]) => void;
  onResetAgentRules: () => void;
  initialSubTab?: 'chat' | 'rules';
  activePluginsPrompt?: string;
  activeMcpPrompt?: string;
  mcpServers?: McpServerConfig[];
  mcpRuntimeStates?: Record<string, McpServerRuntimeState>;
  mcpSessionTokens?: Record<string, string>;
  elevenLabsConfigured?: boolean;
}

const PROVIDER_DEFAULTS: Record<LocalProviderType, { label: string; endpoint: string }> = {
  strata: { label: 'Strata (domyślny)', endpoint: 'http://127.0.0.1:47831/v1' },
  ollama: { label: 'Ollama', endpoint: 'http://127.0.0.1:11434' },
  lmstudio: { label: 'LM Studio', endpoint: 'http://127.0.0.1:1234' },
  llamacpp: { label: 'llama.cpp server', endpoint: 'http://127.0.0.1:8080' },
  openai_compatible: { label: 'Lokalne API (OpenAI)', endpoint: 'http://127.0.0.1:8000' },
};

export function LocalAgentView({
  config,
  onUpdateConfig,
  hardware,
  resourceProfile,
  autonomyMode,
  memories,
  tasksCount,
  messages,
  onAddMessage,
  onClearMessages,
  onCreateTaskFromAgent,
  onAddMemoryFromAgent,
  connectionState,
  onUpdateConnectionState,
  emergencyStopped,
  onBusyChange,
  voiceReplyEnabled,
  onToggleVoiceReply,
  soundEnabled,
  quietMode,
  agentRules,
  onUpdateAgentRules,
  onResetAgentRules,
  initialSubTab = 'chat',
  activePluginsPrompt,
  activeMcpPrompt,
  mcpServers,
  mcpRuntimeStates,
  mcpSessionTokens,
  elevenLabsConfigured = false,
}: LocalAgentViewProps) {
  const [subTab, setSubTab] = useState<'chat' | 'rules'>(initialSubTab);
  const [input, setInput] = useState('');
  const [testing, setTesting] = useState(false);
  const [sending, setSending] = useState(false);
  const [copiedCurl, setCopiedCurl] = useState(false);
  const [endpointDraftError, setEndpointDraftError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const elevenRecorderRef = useRef<ElevenLabsMicRecorder | null>(null);

  useEffect(() => {
    if (initialSubTab === 'rules') {
      setSubTab('rules');
    }
  }, [initialSubTab]);

  const rulesStats = countActiveAgentRules(agentRules);
  const agentRulesPrompt = buildActiveAgentRulesPrompt(agentRules);

  const effectiveSound = soundEnabled && !quietMode;
  const canUseElevenLabsStt = elevenLabsConfigured && isMediaRecorderSupported();
  const micSupported = isSpeechRecognitionSupported() || canUseElevenLabsStt;
  const ttsSupported = isSpeechSynthesisSupported();

  const stopListening = (abort = false) => {
    if (elevenRecorderRef.current) {
      if (abort) {
        elevenRecorderRef.current.abort();
      } else {
        elevenRecorderRef.current.stop();
      }
      elevenRecorderRef.current = null;
      setListening(false);
      return;
    }
    try {
      if (abort) {
        recognitionRef.current?.abort();
      } else {
        recognitionRef.current?.stop();
      }
    } catch {
      // Ignore already stopped recognition instances
    }
    recognitionRef.current = null;
    setListening(false);
  };

  useEffect(() => {
    if (emergencyStopped) {
      stopListening(true);
      stopSpeaking();
    }
  }, [emergencyStopped]);

  useEffect(() => {
    if (!voiceReplyEnabled || quietMode) {
      stopSpeaking();
    }
  }, [voiceReplyEnabled, quietMode]);

  useEffect(() => {
    return () => {
      elevenRecorderRef.current?.abort();
      elevenRecorderRef.current = null;
      try {
        recognitionRef.current?.abort();
      } catch {
        // Ignore cleanup errors
      }
      stopSpeaking();
    };
  }, []);

  const beginElevenLabsDictation = () => {
    const baseInput = input.trim();
    stopSpeaking();
    setVoiceError(null);
    void startElevenLabsMicRecorder({
      onStart: () => {
        setListening(true);
        playSoundCue('listenStart', effectiveSound);
      },
      onProcessing: () => {
        setListening(false);
        setTranscribing(true);
      },
      onTranscript: (text) => {
        const combined = baseInput ? `${baseInput} ${text}` : text;
        setInput(combined);
      },
      onError: (msg) => {
        setVoiceError(msg);
      },
      onFinish: () => {
        elevenRecorderRef.current = null;
        setListening(false);
        setTranscribing(false);
      },
    }).then((rec) => {
      if (rec) {
        elevenRecorderRef.current = rec;
      }
    });
  };

  const handleToggleMic = () => {
    if (emergencyStopped || transcribing) return;
    if (listening) {
      stopListening(false);
      playSoundCue('listenStop', effectiveSound);
      return;
    }

    // Electron does not bundle Google's Speech API key — use ElevenLabs STT directly when available
    if (canUseElevenLabsStt && (isElectronRuntime() || !getSpeechRecognitionCtor())) {
      beginElevenLabsDictation();
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceError('Twoja przeglądarka nie obsługuje rozpoznawania mowy (użyj Edge lub Chrome).');
      return;
    }

    stopSpeaking();
    setVoiceError(null);

    try {
      const recognition = new Ctor();
      recognition.lang = 'pl-PL';
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      const baseInput = input.trim();

      recognition.onresult = (event) => {
        let transcript = '';
        for (let i = 0; i < event.results.length; i += 1) {
          transcript += event.results[i][0]?.transcript ?? '';
        }
        const combined = baseInput ? `${baseInput} ${transcript.trim()}` : transcript.trim();
        setInput(combined);
      };

      recognition.onerror = (event) => {
        if (event.error === 'network' && canUseElevenLabsStt) {
          recognitionRef.current = null;
          setListening(false);
          beginElevenLabsDictation();
          return;
        }
        if (event.error !== 'aborted') {
          setVoiceError(mapSpeechErrorPl(event.error));
        }
        setListening(false);
        recognitionRef.current = null;
      };

      recognition.onend = () => {
        setListening(false);
        recognitionRef.current = null;
      };

      recognitionRef.current = recognition;
      recognition.start();
      setListening(true);
      playSoundCue('listenStart', effectiveSound);
    } catch {
      setListening(false);
      setVoiceError('Nie udało się uruchomić mikrofonu.');
    }
  };

  const strataCurlTest = 'curl.exe http://127.0.0.1:47831/v1/models';

  const handleCopyCurl = async () => {
    try {
      await navigator.clipboard.writeText(strataCurlTest);
      setCopiedCurl(true);
      window.setTimeout(() => setCopiedCurl(false), 1800);
    } catch {
      setCopiedCurl(false);
    }
  };

  const validation = validateLocalEndpointUrl(config.endpointUrl, config.allowPrivateLan);

  const handleProviderChange = (provider: LocalProviderType) => {
    onUpdateConfig({
      ...config,
      provider,
      endpointUrl: PROVIDER_DEFAULTS[provider].endpoint,
      model:
        provider === 'strata'
          ? 'Qwen/Qwen4-35B-A3B'
          : provider === 'ollama'
            ? 'qwen2.5:7b'
            : config.model,
    });
    setEndpointDraftError(null);
  };

  const handleTestConnection = async () => {
    const check = validateLocalEndpointUrl(config.endpointUrl, config.allowPrivateLan);
    if (!check.valid) {
      setEndpointDraftError(check.error || 'Nieprawidłowy adres.');
      onUpdateConnectionState({ connected: false, models: [], latencyMs: 0, error: check.error });
      return;
    }

    setEndpointDraftError(null);
    setTesting(true);
    try {
      const result = await testLocalAgentConnection(config);
      onUpdateConnectionState({
        connected: result.ok,
        models: result.models,
        latencyMs: result.latencyMs,
        error: result.error,
        hint: result.hint,
      });
      if (result.ok && result.models.length > 0 && !result.models.includes(config.model)) {
        onUpdateConfig({ ...config, model: result.models[0] });
      }
    } finally {
      setTesting(false);
    }
  };

  const handleStop = () => {
    abortRef.current?.abort();
    stopSpeaking();
    setSending(false);
    onBusyChange(false);
    playSoundCue('stop', effectiveSound);
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || sending || emergencyStopped) return;

    setInput('');
    const nowLabel = new Intl.DateTimeFormat('pl-PL', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date());

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: nowLabel,
      source: 'fast_path',
    };
    onAddMessage(userMsg);

    // Always try deterministic fast path first for simple local commands
    let savedMemoryFast = false;
    const fastReply = runDeterministicFastPath({
      text: trimmed,
      hardware,
      resourceProfile,
      memoriesCount: memories.length,
      tasksCount,
      onCreateTask: onCreateTaskFromAgent,
      onWriteMemory: onAddMemoryFromAgent
        ? (entry) => {
            savedMemoryFast = true;
            onAddMemoryFromAgent(entry);
          }
        : undefined,
    });

    if (listening) {
      stopListening();
    }
    setVoiceError(null);

    if (fastReply && (!connectionState.connected || savedMemoryFast)) {
      onAddMessage({
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: fastReply,
        timestamp: nowLabel,
        source: 'fast_path',
      });
      playSoundCue('confirm', effectiveSound);
      return;
    }

    if (!validation.valid) {
      onAddMessage({
        id: `n-${Date.now()}`,
        role: 'system',
        content: validation.error || 'Najpierw popraw adres lokalnego agenta AI.',
        timestamp: nowLabel,
        source: 'notice',
      });
      return;
    }

    setSending(true);
    onBusyChange(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const systemPrompt = buildPolishSystemPrompt({
        hardware,
        resourceProfile,
        autonomyMode,
        memories,
        extraInstruction: config.systemPromptExtra,
        spendingLimitPln: config.spendingLimitPln,
        agentRulesPrompt,
        activePluginsPrompt,
        activeMcpPrompt,
      });

      const response = await sendLocalAgentMessageWithMcp({
        config,
        systemPrompt,
        history: messages,
        userText: trimmed,
        signal: controller.signal,
        mcpServers,
        mcpRuntimeStates,
        mcpSessionTokens,
        onWriteMemory: onAddMemoryFromAgent,
      });

      onUpdateConnectionState({
        ...connectionState,
        connected: true,
        error: undefined,
        hint: undefined,
      });

      onAddMessage({
        id: `llm-${Date.now()}`,
        role: 'assistant',
        content: response.content,
        timestamp: new Intl.DateTimeFormat('pl-PL', {
          hour: '2-digit',
          minute: '2-digit',
        }).format(new Date()),
        source: 'local_llm',
        modelName: response.modelUsed,
        durationMs: response.durationMs,
      });
      playSoundCue('confirm', effectiveSound);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        onAddMessage({
          id: `stop-${Date.now()}`,
          role: 'system',
          content: 'Przerwano oczekiwanie na odpowiedź lokalnego agenta.',
          timestamp: nowLabel,
          source: 'notice',
        });
      } else if (fastReply) {
        onAddMessage({
          id: `fp-${Date.now()}`,
          role: 'assistant',
          content: fastReply,
          timestamp: nowLabel,
          source: 'fast_path',
        });
        playSoundCue('confirm', effectiveSound);
      } else {
        const message = err instanceof Error ? err.message : 'Brak odpowiedzi z lokalnego serwera AI.';
        const corsTip =
          config.provider === 'strata'
            ? 'Upewnij się, że Strata działa lokalnie pod adresem http://127.0.0.1:47831/v1 i otwierasz panel lokalnie.'
            : `Upewnij się, że ${PROVIDER_DEFAULTS[config.provider].label} działa lokalnie i ma skonfigurowane OLLAMA_ORIGINS.`;
        onAddMessage({
          id: `err-${Date.now()}`,
          role: 'system',
          content: `${message} ${corsTip} Nadal możesz używać lokalnych komend szybkich: „jaki model”, „status”, „dodaj zadanie <nazwa>”.`,
          timestamp: nowLabel,
          source: 'notice',
        });
      }
    } finally {
      abortRef.current = null;
      setSending(false);
      onBusyChange(false);
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <h1 className="text-2xl font-bold tracking-tight text-[#f1f5f9]">
            Mózg systemu: Twoja lokalna asystentka Magda
          </h1>
          <p className="text-sm text-[#94a3b8] max-w-3xl">
            Rozmowa i rozumowanie łączą się bezpośrednio z Twoim serwerem <span className="text-[#e2e8f0] font-medium">Strata</span> (oraz alternatywnie Ollama, LM Studio lub llama.cpp). Dane pozostają na komputerze, a dodatkowe koszty wynoszą 0 PLN.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Widoki lokalnego agenta"
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#0e131b] border border-[#212b38] shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'chat'}
            onClick={() => setSubTab('chat')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium cursor-pointer ${
              subTab === 'chat'
                ? 'bg-[#172130] text-[#f1f5f9]'
                : 'text-[#94a3b8] hover:text-[#e2e8f0]'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
            Konsola rozmowy
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'rules'}
            onClick={() => setSubTab('rules')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium cursor-pointer ${
              subTab === 'rules'
                ? 'bg-[#172130] text-[#f1f5f9]'
                : 'text-[#94a3b8] hover:text-[#e2e8f0]'
            }`}
          >
            <BookOpenCheck className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
            <span>Zasady agenta (AGENTS.md)</span>
            <span className="font-mono tabular-nums text-[11px] text-sky-400">
              {rulesStats.activeSections}/{rulesStats.totalSections}
            </span>
          </button>
        </div>
      </header>

      {subTab === 'rules' ? (
        <AgentRulesEditor
          sections={agentRules}
          onChangeSections={onUpdateAgentRules}
          onResetDefaults={onResetAgentRules}
        />
      ) : (
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Connection config */}
        <section className="xl:col-span-4 bg-[#111720] border border-[#212b38] rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[#f1f5f9]">Konfiguracja połączenia lokalnego</h2>

          <div className="space-y-1.5">
            <label htmlFor="agent-provider" className="block text-xs font-medium text-[#cbd5e1]">
              Silnik lokalny
            </label>
            <select
              id="agent-provider"
              value={config.provider}
              onChange={(e) => handleProviderChange(e.target.value as LocalProviderType)}
              className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-sm text-[#f1f5f9] focus:outline-none focus:border-sky-500"
            >
              {Object.entries(PROVIDER_DEFAULTS).map(([id, info]) => (
                <option key={id} value={id}>
                  {info.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="agent-endpoint" className="block text-xs font-medium text-[#cbd5e1]">
              Adres serwera lokalnego
            </label>
            <input
              id="agent-endpoint"
              type="url"
              value={config.endpointUrl}
              onChange={(e) => {
                onUpdateConfig({ ...config, endpointUrl: e.target.value });
                setEndpointDraftError(null);
              }}
              placeholder={config.provider === 'strata' ? 'http://127.0.0.1:47831/v1' : 'http://127.0.0.1:11434'}
              className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-sm font-mono text-[#f1f5f9] focus:outline-none focus:border-sky-500"
            />
            {config.provider === 'strata' && (
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onUpdateConfig({ ...config, endpointUrl: 'http://127.0.0.1:47831/v1' })}
                  className={`px-2.5 py-1 rounded border text-[11px] font-mono transition-colors cursor-pointer ${
                    config.endpointUrl.includes(':47831')
                      ? 'bg-[#1a2433] border-sky-500/70 text-[#f1f5f9]'
                      : 'border-[#212b38] text-[#94a3b8] hover:text-[#f1f5f9]'
                  }`}
                >
                  Strata: 47831/v1
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateConfig({ ...config, endpointUrl: 'http://127.0.0.1:8080/v1' })}
                  className={`px-2.5 py-1 rounded border text-[11px] font-mono transition-colors cursor-pointer ${
                    config.endpointUrl.includes(':8080')
                      ? 'bg-[#1a2433] border-sky-500/70 text-[#f1f5f9]'
                      : 'border-[#212b38] text-[#94a3b8] hover:text-[#f1f5f9]'
                  }`}
                >
                  CLI: 8080/v1
                </button>
              </div>
            )}
            {(endpointDraftError || !validation.valid) && (
              <p className="text-xs text-red-400">
                {endpointDraftError || validation.error}
              </p>
            )}
            {validation.valid && validation.warning && (
              <p className="text-xs text-amber-400">{validation.warning}</p>
            )}
          </div>

          <label className="flex items-start gap-2.5 text-xs text-[#94a3b8] cursor-pointer">
            <input
              type="checkbox"
              checked={config.allowPrivateLan}
              onChange={(e) => onUpdateConfig({ ...config, allowPrivateLan: e.target.checked })}
              className="mt-0.5 rounded border-[#2e3c4f] bg-[#0b0f14] accent-sky-500"
            />
            <span>Zezwalaj na inny komputer w domowej sieci LAN (np. 192.168.x.x).</span>
          </label>

          <div className="space-y-1.5">
            <label htmlFor="agent-model" className="block text-xs font-medium text-[#cbd5e1]">
              Aktywny model
            </label>
            {connectionState.models.length > 0 ? (
              <select
                id="agent-model"
                value={config.model}
                onChange={(e) => onUpdateConfig({ ...config, model: e.target.value })}
                className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-sm font-mono text-[#f1f5f9] focus:outline-none focus:border-sky-500"
              >
                {connectionState.models.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id="agent-model"
                type="text"
                value={config.model}
                onChange={(e) => onUpdateConfig({ ...config, model: e.target.value })}
                placeholder="np. qwen2.5:7b"
                className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-3 py-2 text-sm font-mono text-[#f1f5f9] focus:outline-none focus:border-sky-500"
              />
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="agent-ctx" className="block text-xs text-[#cbd5e1]">
                Kontekst (tokeny)
              </label>
              <input
                id="agent-ctx"
                type="number"
                min={1024}
                max={65536}
                step={1024}
                value={config.maxContext}
                onChange={(e) =>
                  onUpdateConfig({ ...config, maxContext: Math.max(1024, Number(e.target.value) || 4096) })
                }
                className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-2.5 py-1.5 text-xs font-mono tabular-nums text-[#f1f5f9]"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="agent-temp" className="block text-xs text-[#cbd5e1]">
                Temperatura
              </label>
              <input
                id="agent-temp"
                type="number"
                min={0}
                max={1.5}
                step={0.1}
                value={config.temperature}
                onChange={(e) =>
                  onUpdateConfig({ ...config, temperature: Math.min(1.5, Math.max(0, Number(e.target.value))) })
                }
                className="w-full rounded-lg bg-[#0b0f14] border border-[#212b38] px-2.5 py-1.5 text-xs font-mono tabular-nums text-[#f1f5f9]"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={handleTestConnection}
            disabled={testing}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-sky-500 text-[#07111a] text-sm font-semibold hover:bg-sky-400 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <PlugZap className="w-4 h-4" aria-hidden="true" />
            {testing ? 'Sprawdzam połączenie...' : 'Testuj połączenie'}
          </button>

          {connectionState.connected ? (
            <div className="p-3 rounded-lg bg-[#0e151d] border border-emerald-900/60 text-xs space-y-1">
              <p className="flex items-center gap-1.5 font-medium text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                Połączono ({connectionState.latencyMs} ms)
              </p>
              <p className="text-[#94a3b8]">
                Wykryto modeli: <span className="font-mono tabular-nums text-[#e2e8f0]">{connectionState.models.length}</span>
              </p>
            </div>
          ) : connectionState.error ? (
            <div className="p-3.5 rounded-lg bg-[#161214] border border-amber-900/60 text-xs space-y-2.5">
              <p className="flex items-start gap-1.5 font-medium text-amber-300">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{connectionState.error}</span>
              </p>
              {connectionState.hint && (
                <p className="text-[#cbd5e1] leading-relaxed">{connectionState.hint}</p>
              )}

              <div className="pt-2 border-t border-amber-900/40 space-y-2">
                <p className="text-[#94a3b8]">
                  Sprawdź w PowerShell na Windows 11, czy Strata odpowiada:
                </p>
                <div className="flex items-center justify-between gap-2 bg-[#0b0f14] border border-[#212b38] rounded px-2.5 py-1.5">
                  <code className="text-[11px] text-[#e2e8f0] truncate">{strataCurlTest}</code>
                  <button
                    type="button"
                    onClick={handleCopyCurl}
                    aria-label="Kopiuj komendę testową Strata"
                    className="text-[#94a3b8] hover:text-[#f1f5f9] shrink-0 cursor-pointer"
                  >
                    {copiedCurl ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                  </button>
                </div>

                <div className="flex flex-col gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => triggerTextDownload('start-magda-strata.bat', getWindowsLauncherBat())}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md border border-[#2e3c4f] text-xs font-medium text-[#f1f5f9] hover:bg-[#1a2433] transition-colors cursor-pointer"
                  >
                    <Terminal className="w-3.5 h-3.5" aria-hidden="true" />
                    Pobierz starter lokalny (.bat)
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerTextDownload('buduj-instalator-magda.bat', getElectronInstallerBat())}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md border border-sky-500/60 bg-sky-500/10 text-xs font-semibold text-sky-300 hover:bg-sky-500/20 transition-colors cursor-pointer"
                  >
                    <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Pobierz skrypt tworzenia instalatora (.exe)
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerTextDownload('build-exe-windows11.ps1', getWindowsInstallerPs1())}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md border border-[#2e3c4f] text-xs font-medium text-[#cbd5e1] hover:bg-[#1a2433] transition-colors cursor-pointer"
                  >
                    <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Pobierz kreator Tauri .exe (.ps1)
                  </button>
                </div>
              </div>
            </div>
          ) : null}
        </section>

        {/* Chat workspace */}
        <section className="xl:col-span-8 bg-[#111720] border border-[#212b38] rounded-xl flex flex-col min-h-[540px] max-h-[720px]">
          <div className="px-5 py-3.5 border-b border-[#212b38] flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-[#94a3b8] flex flex-wrap items-center gap-2">
              <span className="font-medium text-[#e2e8f0]">Konsola rozmowy po polsku</span>
              <span aria-hidden="true">·</span>
              <span>{connectionState.connected ? `Model: ${config.model}` : 'Tryb offline (ścieżka szybka aktywna)'}</span>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => setSubTab('rules')}
                className="text-sky-400 hover:text-sky-300 font-mono cursor-pointer"
              >
                AGENTS.md: {rulesStats.activeSections}/{rulesStats.totalSections}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {ttsSupported && (
                <button
                  type="button"
                  onClick={onToggleVoiceReply}
                  aria-pressed={voiceReplyEnabled}
                  className={`inline-flex items-center gap-1.5 text-xs whitespace-nowrap shrink-0 cursor-pointer ${
                    voiceReplyEnabled && !quietMode
                      ? 'text-sky-300 hover:text-sky-200'
                      : 'text-[#94a3b8] hover:text-[#f1f5f9]'
                  }`}
                >
                  {voiceReplyEnabled && !quietMode ? (
                    <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  {quietMode ? 'Tryb cichy' : voiceReplyEnabled ? 'Głos w HUD: wł.' : 'Głos w HUD: wył.'}
                </button>
              )}
              <button
                type="button"
                onClick={onClearMessages}
                disabled={messages.length === 0}
                className="inline-flex items-center gap-1.5 text-xs text-[#94a3b8] hover:text-[#f1f5f9] disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                Wyczyść historię
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto gap-3 py-10">
                <p className="text-sm font-medium text-[#e2e8f0]">
                  Rozpocznij rozmowę z Magdą
                </p>
                <p className="text-xs text-[#94a3b8] leading-relaxed">
                  Gdy lokalny serwer jest połączony, pełne pytania trafiają prosto do Twojego modelu AI. Bez połączenia działają komendy szybkie: „jaki model”, „status”, „dodaj zadanie ...”.
                </p>
                <div className="flex flex-wrap justify-center gap-2 pt-2">
                  {[
                    'Jaki model AI pasuje do moich podzespołów?',
                    'Status systemu i pamięci',
                    'Dodaj zadanie Sprawdzić port Strata',
                  ].map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => setInput(sample)}
                      className="px-3 py-1.5 rounded-lg border border-[#2e3c4f] text-xs text-[#cbd5e1] hover:bg-[#172130] transition-colors cursor-pointer"
                    >
                      {sample}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col gap-1 ${
                    msg.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                      msg.role === 'user'
                        ? 'bg-sky-500/15 border border-sky-500/40 text-[#f1f5f9]'
                        : msg.role === 'system'
                          ? 'bg-[#1a1614] border border-amber-900/60 text-amber-200 text-xs'
                          : 'bg-[#0b0f14] border border-[#212b38] text-[#e2e8f0]'
                    }`}
                  >
                    {msg.content}
                  </div>
                  <p className="text-[11px] text-[#64748b] font-mono tabular-nums px-1">
                    {msg.timestamp}
                    {msg.source === 'local_llm' && msg.modelName ? ` · ${msg.modelName}` : ''}
                    {msg.source === 'fast_path' && msg.role === 'assistant' ? ' · Ścieżka szybka' : ''}
                    {msg.durationMs ? ` · ${msg.durationMs} ms` : ''}
                  </p>
                </div>
              ))
            )}
          </div>

          <form onSubmit={handleSubmit} className="p-4 border-t border-[#212b38] space-y-2">
            {emergencyStopped && (
              <p className="text-xs text-red-400">
                Aktywne awaryjne zatrzymanie — wznów system na górnym pasku, aby wysyłać polecenia.
              </p>
            )}
            {voiceError && (
              <p role="alert" className="text-xs text-amber-300">
                {voiceError}
              </p>
            )}
            <div className="flex items-end gap-2">
              <label htmlFor="agent-prompt" className="sr-only">
                Wiadomość do lokalnego agenta AI
              </label>
              <textarea
                id="agent-prompt"
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSubmit();
                  }
                }}
                disabled={emergencyStopped}
                placeholder={
                  transcribing
                    ? 'Przetwarzam mowę (ElevenLabs)...'
                    : listening
                      ? 'Nagrywam po polsku… kliknij mikrofon ponownie, aby zakończyć.'
                      : 'Napisz lub podyktuj polecenie po polsku (np. „Jaki model AI pasuje do moich podzespołów?”)...'
                }
                className="flex-1 rounded-lg bg-[#0b0f14] border border-[#212b38] px-3.5 py-2.5 text-sm text-[#f1f5f9] placeholder:text-[#64748b] focus:outline-none focus:border-sky-500 resize-none disabled:opacity-50"
              />
              {micSupported && (
                <button
                  type="button"
                  onClick={handleToggleMic}
                  disabled={emergencyStopped || sending || transcribing}
                  aria-label={listening ? 'Zatrzymaj dyktowanie' : transcribing ? 'Przetwarzam mowę' : 'Dyktuj polecenie po polsku'}
                  aria-pressed={listening}
                  className={`inline-flex items-center justify-center h-[40px] w-[40px] rounded-lg border transition-colors shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    listening
                      ? 'bg-red-600/20 border-red-500 text-red-300 hover:bg-red-600/30'
                      : 'border-[#2e3c4f] text-[#cbd5e1] hover:bg-[#172130]'
                  }`}
                >
                  {listening ? (
                    <MicOff className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Mic className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              )}
              {sending ? (
                <button
                  type="button"
                  onClick={handleStop}
                  className="inline-flex items-center gap-1.5 h-[40px] px-4 rounded-lg bg-red-600 text-white text-sm font-medium hover:bg-red-500 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Square className="w-4 h-4" aria-hidden="true" />
                  Przerwij
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!input.trim() || emergencyStopped}
                  className="inline-flex items-center gap-1.5 h-[40px] px-4 rounded-lg bg-sky-500 text-[#07111a] text-sm font-semibold hover:bg-sky-400 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Send className="w-4 h-4" aria-hidden="true" />
                  Wyślij
                </button>
              )}
            </div>
          </form>
        </section>
      </div>
      )}
    </div>
  );
}
