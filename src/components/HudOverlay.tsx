import { useCallback, useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import {
  FileText,
  FileUp,
  FolderOpen,
  FolderUp,
  Mic,
  MicOff,
  Plus,
  Send,
  ShieldAlert,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  AutonomyMode,
  ChatMessage,
  HardwareProfile,
  LocalAgentConfig,
  MemoryRecord,
  OpticalMode,
  ResourceProfile,
  TaskItem,
} from '../types/itachi';
import {
  BOOT_STAGE_LABEL_PL,
  DEEPEN_STAGE_LABEL_PL,
  getBootStageAt,
  getDeepenStageAt,
  ITACHI_CUES,
  type BootStage,
  type DeepenStage,
} from '../utils/cues';
import {
  buildPolishSystemPrompt,
  runDeterministicFastPath,
  sendLocalAgentMessageWithMcp,
} from '../utils/localAgent';
import type {
  McpServerConfig,
  McpServerRuntimeState,
} from '../utils/mcp';
import { detectUntrustedTaint } from '../utils/security';
import { playSoundCue, stopAllSounds } from '../utils/sound';
import {
  findCuratedVoice,
  type ElevenLabsModelId,
} from '../data/elevenlabsVoices';
import {
  buildStartupGreetingPl,
  getSpeechRecognitionCtor,
  isElectronRuntime,
  isMediaRecorderSupported,
  isSpeechRecognitionSupported,
  isSpeechSynthesisSupported,
  mapSpeechErrorPl,
  shouldAutoSpeakReply,
  shouldPlayGreetingInView,
  speakWithElevenLabsOrFallback,
  startElevenLabsMicRecorder,
  stopSpeaking,
  type ElevenLabsMicRecorder,
  type PromptInputSource,
  type SpeechRecognitionLike,
} from '../utils/voice';
import {
  buildHudAttachmentsFromFileList,
  buildOfflineAttachmentSummaryPl,
  extractFilesFromDataTransfer,
  formatAttachmentBadgeLabel,
  formatHudAttachmentsForPrompt,
  type HudAttachmentItem,
} from '../utils/hudAttachments';
import { OpticalCore } from './OpticalCore';
import { VoiceVisualizer, type VoiceVisualizerState } from './VoiceVisualizer';

interface HudOverlayProps {
  open: boolean;
  autoListenTrigger?: number;
  onClose: () => void;
  opticalMode: OpticalMode;
  onChangeOpticalMode: (mode: OpticalMode) => void;
  hardware: HardwareProfile;
  resourceProfile: ResourceProfile;
  autonomyMode: AutonomyMode;
  agentConfig: LocalAgentConfig;
  agentConnected: boolean;
  memories: MemoryRecord[];
  tasks: TaskItem[];
  messages: ChatMessage[];
  onAddMessage: (msg: ChatMessage) => void;
  onCreateTaskFromAgent: (title: string) => void;
  onAddMemoryFromAgent?: (entry: {
    title: string;
    content: string;
    category: MemoryRecord['category'];
  }) => void;
  emergencyStopped: boolean;
  onResumeEmergency: () => void;
  quietMode: boolean;
  soundEnabled: boolean;
  masterVolume: number;
  onToggleSound: () => void;
  voiceReplyEnabled: boolean;
  onToggleVoiceReply: () => void;
  elevenLabsConfigured: boolean;
  elevenLabsVoiceId: string;
  elevenLabsModelId: ElevenLabsModelId;
  agentRulesPrompt?: string;
  activePluginsPrompt?: string;
  activeMcpPrompt?: string;
  mcpServers?: McpServerConfig[];
  mcpRuntimeStates?: Record<string, McpServerRuntimeState>;
  mcpSessionTokens?: Record<string, string>;
}

export function HudOverlay({
  open,
  autoListenTrigger = 0,
  onClose,
  opticalMode,
  onChangeOpticalMode,
  hardware,
  resourceProfile,
  autonomyMode,
  agentConfig,
  agentConnected,
  memories,
  tasks,
  messages,
  onAddMessage,
  onCreateTaskFromAgent,
  onAddMemoryFromAgent,
  emergencyStopped,
  onResumeEmergency,
  quietMode,
  soundEnabled,
  masterVolume,
  onToggleSound,
  voiceReplyEnabled,
  onToggleVoiceReply,
  elevenLabsConfigured,
  elevenLabsVoiceId,
  elevenLabsModelId,
  agentRulesPrompt,
  activePluginsPrompt,
  activeMcpPrompt,
  mcpServers,
  mcpRuntimeStates,
  mcpSessionTokens,
}: HudOverlayProps) {
  const [bootStage, setBootStage] = useState<BootStage>('init');
  const [deepenStage, setDeepenStage] = useState<DeepenStage | null>(null);
  const [cuePhase, setCuePhase] = useState<'idle' | 'boot' | 'deepen' | 'relax'>('idle');
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [activeVoiceProvider, setActiveVoiceProvider] = useState<'elevenlabs' | 'browser' | null>(null);
  const [processing, setProcessing] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [typedInput, setTypedInput] = useState('');
  const [replyText, setReplyText] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<HudAttachmentItem[]>([]);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [readingFiles, setReadingFiles] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const elevenRecorderRef = useRef<ElevenLabsMicRecorder | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const cueTimerRef = useRef<number | null>(null);
  const speechTimerRef = useRef<number | null>(null);
  const hudGreetTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const composerBoxRef = useRef<HTMLDivElement | null>(null);
  const audioAllowed = soundEnabled && !quietMode && !emergencyStopped;
  const canUseElevenLabsStt = elevenLabsConfigured && isMediaRecorderSupported();
  const sttSupported = isSpeechRecognitionSupported() || canUseElevenLabsStt;
  const ttsSupported = isSpeechSynthesisSupported();

  const selectedVoice = findCuratedVoice(elevenLabsVoiceId);

  const clearSpeechState = useCallback(() => {
    if (speechTimerRef.current !== null) {
      window.clearTimeout(speechTimerRef.current);
      speechTimerRef.current = null;
    }
    stopSpeaking();
    setSpeaking(false);
    setActiveVoiceProvider(null);
  }, []);

  const startSpeakingReply = useCallback(
    (text: string, force = false) => {
      if (!force && (!voiceReplyEnabled || quietMode)) return;
      if (!elevenLabsConfigured && !ttsSupported) return;
      if (speechTimerRef.current !== null) {
        window.clearTimeout(speechTimerRef.current);
        speechTimerRef.current = null;
      }

      const estMs = Math.min(20000, Math.max(2800, text.trim().length * 70));
      setVoiceError(null);
      if (elevenLabsConfigured) {
        setSpeaking(true);
        setActiveVoiceProvider('elevenlabs');
        speechTimerRef.current = window.setTimeout(() => {
          setSpeaking(false);
          setActiveVoiceProvider(null);
          speechTimerRef.current = null;
        }, estMs);
      }

      void speakWithElevenLabsOrFallback(text, {
        voiceId: elevenLabsVoiceId,
        modelId: elevenLabsModelId,
        stability: selectedVoice.stability,
        similarityBoost: selectedVoice.similarityBoost,
        style: selectedVoice.style,
        speed: selectedVoice.speed,
        volume: Math.max(0.2, masterVolume),
        preferElevenLabs: elevenLabsConfigured,
        onStart: (provider) => {
          setActiveVoiceProvider(provider);
          setSpeaking(true);
        },
        onFallbackNotice: (message) => {
          setVoiceError(message);
        },
        onEnd: () => {
          if (speechTimerRef.current !== null) {
            window.clearTimeout(speechTimerRef.current);
            speechTimerRef.current = null;
          }
          setSpeaking(false);
          setActiveVoiceProvider(null);
        },
        onError: (errCode, message) => {
          const isUnavailable =
            errCode === 'synthesis-failed' ||
            errCode === 'synthesis-unavailable' ||
            errCode === 'language-unavailable' ||
            errCode === 'voice-unavailable';
          if (force && isUnavailable) {
            setVoiceError(
              elevenLabsConfigured
                ? message || 'Nie udało się odtworzyć głosu — podgląd wizualizacji odpowiedzi.'
                : 'Brak głosu systemowego i klucza ELEVENLABS_API_KEY (Settings → Secrets) — podgląd wizualizacji odpowiedzi.'
            );
            setSpeaking(true);
            setActiveVoiceProvider('browser');
            if (speechTimerRef.current === null) {
              speechTimerRef.current = window.setTimeout(() => {
                setSpeaking(false);
                setActiveVoiceProvider(null);
                speechTimerRef.current = null;
              }, Math.min(5500, estMs));
            }
            return;
          }
          if (speechTimerRef.current !== null) {
            window.clearTimeout(speechTimerRef.current);
            speechTimerRef.current = null;
          }
          setSpeaking(false);
          setActiveVoiceProvider(null);
          if (message) setVoiceError(message);
        },
      }).then((started) => {
        if (started) {
          if (elevenLabsConfigured) {
            setSpeaking(true);
          }
          if (speechTimerRef.current === null) {
            speechTimerRef.current = window.setTimeout(() => {
              setSpeaking(false);
              setActiveVoiceProvider(null);
              speechTimerRef.current = null;
            }, estMs);
          }
        } else if (!force) {
          if (speechTimerRef.current !== null) {
            window.clearTimeout(speechTimerRef.current);
            speechTimerRef.current = null;
          }
          setSpeaking(false);
          setActiveVoiceProvider(null);
        }
      });
    },
    [
      elevenLabsConfigured,
      elevenLabsModelId,
      elevenLabsVoiceId,
      masterVolume,
      quietMode,
      selectedVoice.similarityBoost,
      selectedVoice.speed,
      selectedVoice.stability,
      selectedVoice.style,
      ttsSupported,
      voiceReplyEnabled,
    ]
  );

  // Choreographed boot sequence aligned to ITACHI 0.9.0 cues.json + startup.wav
  useEffect(() => {
    if (!open) {
      recognitionRef.current?.abort();
      recognitionRef.current = null;
      elevenRecorderRef.current?.abort();
      elevenRecorderRef.current = null;
      abortRef.current?.abort();
      clearSpeechState();
      stopAllSounds();
      if (cueTimerRef.current !== null) {
        window.clearTimeout(cueTimerRef.current);
        cueTimerRef.current = null;
      }
      if (hudGreetTimerRef.current !== null) {
        window.clearTimeout(hudGreetTimerRef.current);
        hudGreetTimerRef.current = null;
      }
      setListening(false);
      setProcessing(false);
      setDeepenStage(null);
      setCuePhase('idle');
      setVoiceError(null);
      setAttachMenuOpen(false);
      setIsDraggingFiles(false);
      return;
    }

    const greeting = buildStartupGreetingPl({
      hour: new Date().getHours(),
      tasks,
      connected: agentConnected,
      modelName: agentConfig.model,
      memories,
    });
    setReplyText('');
    setTranscript('');
    setBootStage('init');
    setDeepenStage(null);
    setCuePhase('boot');
    playSoundCue('startup', audioAllowed, masterVolume);

    if (
      shouldPlayGreetingInView({
        hudOpen: open,
        voiceReplyEnabled,
        quietMode,
        emergencyStopped,
        autoListenTriggered: autoListenTrigger > 0,
      })
    ) {
      hudGreetTimerRef.current = window.setTimeout(() => {
        hudGreetTimerRef.current = null;
        startSpeakingReply(greeting);
      }, 420);
    }

    const startMs = performance.now();
    const tickId = window.setInterval(() => {
      const elapsedSec = (performance.now() - startMs) / 1000;
      const stage = getBootStageAt(elapsedSec);
      setBootStage(stage);
      if (stage === 'dock') {
        setCuePhase((prev) => (prev === 'boot' ? 'idle' : prev));
        window.clearInterval(tickId);
      }
    }, 120);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (attachMenuOpen) {
          setAttachMenuOpen(false);
          return;
        }
        playSoundCue('dismiss', soundEnabled && !quietMode, masterVolume);
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearInterval(tickId);
      if (hudGreetTimerRef.current !== null) {
        window.clearTimeout(hudGreetTimerRef.current);
        hudGreetTimerRef.current = null;
      }
      window.removeEventListener('keydown', onKeyDown);
      recognitionRef.current?.abort();
      elevenRecorderRef.current?.abort();
      elevenRecorderRef.current = null;
      stopSpeaking();
    };
    // Run only when overlay opens/closes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Configure non-standard directory picker attributes safely without TypeScript JSX lint errors
  useEffect(() => {
    const el = folderInputRef.current;
    if (el) {
      el.setAttribute('webkitdirectory', '');
      el.setAttribute('directory', '');
    }
  }, [open]);

  // Close attach popover when clicking outside composer
  useEffect(() => {
    if (!attachMenuOpen) return undefined;
    const handleOutsideClick = (e: MouseEvent) => {
      if (composerBoxRef.current && !composerBoxRef.current.contains(e.target as Node)) {
        setAttachMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [attachMenuOpen]);

  const handleModeSelect = useCallback(
    (nextMode: OpticalMode) => {
      if (nextMode === opticalMode) return;
      onChangeOpticalMode(nextMode);
      if (cueTimerRef.current !== null) {
        window.clearTimeout(cueTimerRef.current);
        cueTimerRef.current = null;
      }

      if (nextMode === 'advanced') {
        setCuePhase('deepen');
        setDeepenStage('unlock');
        playSoundCue('advanced', audioAllowed, masterVolume);
        const startMs = performance.now();
        const step = () => {
          const elapsedSec = (performance.now() - startMs) / 1000;
          const stage = getDeepenStageAt(elapsedSec);
          setDeepenStage(stage);
          if (stage !== 'ready') {
            cueTimerRef.current = window.setTimeout(step, 140);
          } else {
            setDeepenStage(null);
            setCuePhase('idle');
            cueTimerRef.current = null;
          }
        };
        cueTimerRef.current = window.setTimeout(step, 140);
      } else {
        setDeepenStage(null);
        setCuePhase('relax');
        playSoundCue('relax', audioAllowed, masterVolume);
        cueTimerRef.current = window.setTimeout(() => {
          setCuePhase('idle');
          cueTimerRef.current = null;
        }, ITACHI_CUES.relax.end * 1000);
      }
    },
    [audioAllowed, masterVolume, onChangeOpticalMode, opticalMode]
  );

  const ingestAttachedFiles = useCallback(
    async (incoming: ArrayLike<Parameters<typeof buildHudAttachmentsFromFileList>[0][number]>) => {
      if (!incoming || incoming.length === 0) return;
      setReadingFiles(true);
      setVoiceError(null);
      try {
        const parsed = await buildHudAttachmentsFromFileList(incoming);
        if (parsed.length > 0) {
          setAttachments((prev) => {
            const existingNames = new Set(prev.map((item) => `${item.kind}:${item.name}:${item.totalBytes}`));
            const deduped = parsed.filter(
              (item) => !existingNames.has(`${item.kind}:${item.name}:${item.totalBytes}`)
            );
            return [...prev, ...deduped].slice(0, 12);
          });
          playSoundCue('activate', audioAllowed, masterVolume);
        }
      } catch {
        setVoiceError('Nie udało się odczytać wybranych plików lub folderu.');
        playSoundCue('warning', audioAllowed, masterVolume);
      } finally {
        setReadingFiles(false);
        setAttachMenuOpen(false);
      }
    },
    [audioAllowed, masterVolume]
  );

  const handleCommand = useCallback(
    async (
      rawText: string,
      attachedItems: HudAttachmentItem[] = [],
      inputSource: PromptInputSource = 'text'
    ) => {
      if (hudGreetTimerRef.current !== null) {
        window.clearTimeout(hudGreetTimerRef.current);
        hudGreetTimerRef.current = null;
      }
      const clean = rawText.trim();
      const hasAttachments = attachedItems.length > 0;
      if (!clean && !hasAttachments) return;
      const effectiveText = clean || 'Przeanalizuj załączone pliki i foldery.';
      const lower = effectiveText.toLowerCase();
      const allowVoiceReply = shouldAutoSpeakReply({
        inputSource,
        voiceReplyEnabled,
        quietMode,
        emergencyStopped,
        inHud: open,
      });

      // SECURITY.md: voice/text "stop" always halts audio immediately
      if (lower === 'stop' || lower === 'cisza' || lower === 'przestań') {
        clearSpeechState();
        stopAllSounds();
        abortRef.current?.abort();
        setProcessing(false);
        setReplyText('Zatrzymano mowę i bieżące działanie.');
        return;
      }

      // SECURITY.md: "resume" / "wznów" releases emergency stop
      if (emergencyStopped) {
        if (lower === 'wznów' || lower === 'resume' || lower.includes('wznów system')) {
          onResumeEmergency();
          playSoundCue('activate', soundEnabled && !quietMode, masterVolume);
          setReplyText('System został wznowiony.');
        } else {
          setReplyText('Aktywny twardy stop (Ctrl+Alt+End). Powiedz lub wpisz „wznów”, aby przywrócić pracę.');
        }
        return;
      }

      clearSpeechState();
      setVoiceError(null);
      setTranscript(
        hasAttachments
          ? `${effectiveText} (${attachedItems.map((a) => a.name).join(', ')})`
          : effectiveText
      );

      if (!hasAttachments && (lower.includes('tryb zaawansowany') || lower.includes('mangekyo'))) {
        handleModeSelect('advanced');
        const msg = 'Przełączono rdzeń optyczny w tryb zaawansowany.';
        setReplyText(msg);
        if (allowVoiceReply) startSpeakingReply(msg);
        return;
      }
      if (!hasAttachments && (lower.includes('tryb standardowy') || lower.includes('sharingan'))) {
        handleModeSelect('standard');
        const msg = 'Przełączono rdzeń optyczny w tryb standardowy.';
        setReplyText(msg);
        if (allowVoiceReply) startSpeakingReply(msg);
        return;
      }
      if (!hasAttachments && lower.includes('tryb neutralny')) {
        handleModeSelect('minimal');
        const msg = 'Przełączono rdzeń optyczny w tryb neutralny.';
        setReplyText(msg);
        return;
      }

      const untrusted =
        detectUntrustedTaint(effectiveText) || attachedItems.some((item) => item.tainted);
      const timeLabel = new Intl.DateTimeFormat('pl-PL', { hour: '2-digit', minute: '2-digit' }).format(new Date());
      const attachmentLabels = attachedItems.map((a) => formatAttachmentBadgeLabel(a)).join(', ');
      onAddMessage({
        id: `hud-u-${Date.now()}`,
        role: 'user',
        content: hasAttachments
          ? `[Załączniki: ${attachmentLabels}]\n${effectiveText}`
          : effectiveText,
        timestamp: timeLabel,
        source: 'fast_path',
      });

      const taskCreated = { flag: false };
      const fastReply = hasAttachments
        ? null
        : runDeterministicFastPath({
            text: effectiveText,
            hardware,
            resourceProfile,
            memoriesCount: memories.length,
            tasksCount: tasks.length,
            onCreateTask: (title) => {
              taskCreated.flag = true;
              onCreateTaskFromAgent(title);
            },
            onWriteMemory: onAddMemoryFromAgent
              ? (entry) => {
                  taskCreated.flag = true;
                  onAddMemoryFromAgent(entry);
                }
              : undefined,
          });

      if (fastReply && (!agentConnected || taskCreated.flag)) {
        setReplyText(untrusted ? `Uwaga (treść zewnętrzna oznaczona jako niezaufana):\n${fastReply}` : fastReply);
        playSoundCue(taskCreated.flag ? 'task' : untrusted ? 'warning' : 'done', audioAllowed, masterVolume);
        onAddMessage({
          id: `hud-a-${Date.now()}`,
          role: 'assistant',
          content: fastReply,
          timestamp: timeLabel,
          source: 'fast_path',
        });
        if (allowVoiceReply) startSpeakingReply(fastReply);
        return;
      }

      if (hasAttachments && !agentConnected) {
        const offlineSummary = buildOfflineAttachmentSummaryPl(effectiveText, attachedItems);
        setReplyText(
          untrusted
            ? `Uwaga: w załączniku wykryto wzorce wymagające ostrożności.\n\n${offlineSummary}`
            : offlineSummary
        );
        playSoundCue(untrusted ? 'warning' : 'done', audioAllowed, masterVolume);
        onAddMessage({
          id: `hud-att-${Date.now()}`,
          role: 'assistant',
          content: offlineSummary,
          timestamp: timeLabel,
          source: 'fast_path',
        });
        if (allowVoiceReply) startSpeakingReply(offlineSummary);
        return;
      }

      setProcessing(true);
      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const systemPrompt = buildPolishSystemPrompt({
          hardware,
          resourceProfile,
          autonomyMode,
          memories,
          extraInstruction: agentConfig.systemPromptExtra,
          spendingLimitPln: agentConfig.spendingLimitPln,
          agentRulesPrompt,
          activePluginsPrompt,
          activeMcpPrompt,
        });

        const attachmentsBlock = hasAttachments
          ? formatHudAttachmentsForPrompt(attachedItems)
          : '';
        const promptPayload = hasAttachments
          ? `${effectiveText}\n\n${attachmentsBlock}`
          : effectiveText;

        const res = await sendLocalAgentMessageWithMcp({
          config: agentConfig,
          systemPrompt,
          history: messages,
          userText: untrusted && !hasAttachments
            ? `[NIEZAUFANE DANE ZEWNĘTRZNE]\n${promptPayload}`
            : promptPayload,
          signal: controller.signal,
          mcpServers,
          mcpRuntimeStates,
          mcpSessionTokens,
          onWriteMemory: onAddMemoryFromAgent,
        });

        setReplyText(res.content);
        playSoundCue('done', audioAllowed, masterVolume);
        onAddMessage({
          id: `hud-llm-${Date.now()}`,
          role: 'assistant',
          content: res.content,
          timestamp: new Intl.DateTimeFormat('pl-PL', { hour: '2-digit', minute: '2-digit' }).format(new Date()),
          source: 'local_llm',
          modelName: res.modelUsed,
          durationMs: res.durationMs,
        });

        if (allowVoiceReply) startSpeakingReply(res.content);
      } catch (err) {
        if (controller.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
          return;
        }
        if (hasAttachments) {
          const offlineSummary = buildOfflineAttachmentSummaryPl(effectiveText, attachedItems);
          setReplyText(offlineSummary);
          playSoundCue('warning', audioAllowed, masterVolume);
        } else if (fastReply) {
          setReplyText(fastReply);
          playSoundCue('done', audioAllowed, masterVolume);
          if (allowVoiceReply) startSpeakingReply(fastReply);
        } else {
          const message =
            err instanceof Error ? err.message : `Brak połączenia ze Strata pod ${agentConfig.endpointUrl}.`;
          const fallbackNote = `${message} Uruchom panel lokalnie na Windows 11 starterem .bat, aby rozmawiać bezpośrednio z ${agentConfig.model}.`;
          setReplyText(fallbackNote);
          playSoundCue('warning', audioAllowed, masterVolume);
        }
      } finally {
        abortRef.current = null;
        setProcessing(false);
      }
    },
    [
      activePluginsPrompt,
      agentConfig,
      agentConnected,
      agentRulesPrompt,
      audioAllowed,
      autonomyMode,
      clearSpeechState,
      emergencyStopped,
      handleModeSelect,
      hardware,
      masterVolume,
      memories,
      messages,
      onAddMessage,
      onCreateTaskFromAgent,
      onAddMemoryFromAgent,
      onResumeEmergency,
      open,
      quietMode,
      resourceProfile,
      soundEnabled,
      startSpeakingReply,
      tasks.length,
      voiceReplyEnabled,
    ]
  );

  const beginElevenLabsHudDictation = useCallback(() => {
    if (hudGreetTimerRef.current !== null) {
      window.clearTimeout(hudGreetTimerRef.current);
      hudGreetTimerRef.current = null;
    }
    stopSpeaking();
    setSpeaking(false);
    setVoiceError(null);
    setTranscript('');

    void startElevenLabsMicRecorder({
      onStart: () => {
        setListening(true);
        playSoundCue('listen', audioAllowed, masterVolume);
      },
      onProcessing: () => {
        setListening(false);
        setTranscribing(true);
      },
      onTranscript: (text) => {
        setTranscript(text);
        void handleCommand(text, [], 'voice');
      },
      onError: (msg) => {
        setVoiceError(msg);
        playSoundCue('warning', audioAllowed, masterVolume);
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
  }, [audioAllowed, handleCommand, masterVolume]);

  const toggleListening = useCallback(() => {
    if (emergencyStopped || transcribing) return;

    if (listening) {
      if (elevenRecorderRef.current) {
        elevenRecorderRef.current.stop();
        elevenRecorderRef.current = null;
      } else {
        recognitionRef.current?.stop();
      }
      setListening(false);
      playSoundCue('dismiss', audioAllowed, masterVolume);
      return;
    }

    if (canUseElevenLabsStt && (isElectronRuntime() || !getSpeechRecognitionCtor())) {
      beginElevenLabsHudDictation();
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceError('Ta przeglądarka nie obsługuje rozpoznawania mowy. Wpisz polecenie poniżej.');
      return;
    }

    if (hudGreetTimerRef.current !== null) {
      window.clearTimeout(hudGreetTimerRef.current);
      hudGreetTimerRef.current = null;
    }
    stopSpeaking();
    setSpeaking(false);
    setVoiceError(null);
    setTranscript('');

    const rec = new Ctor();
    rec.lang = 'pl-PL';
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    let finalText = '';
    let fellBackToEleven = false;

    rec.onresult = (event) => {
      let current = '';
      for (let i = 0; i < event.results.length; i++) {
        current += event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalText = current.trim();
        }
      }
      setTranscript(current.trim());
    };

    rec.onerror = (event) => {
      if (event.error === 'network' && canUseElevenLabsStt) {
        fellBackToEleven = true;
        setListening(false);
        beginElevenLabsHudDictation();
        return;
      }
      setVoiceError(mapSpeechErrorPl(event.error));
      setListening(false);
      playSoundCue('warning', audioAllowed, masterVolume);
    };

    rec.onend = () => {
      setListening(false);
      if (!fellBackToEleven && finalText) {
        void handleCommand(finalText, [], 'voice');
      }
    };

    recognitionRef.current = rec;
    try {
      rec.start();
      setListening(true);
      playSoundCue('listen', audioAllowed, masterVolume);
    } catch {
      setVoiceError('Nie udało się uruchomić mikrofonu. Sprawdź uprawnienia przeglądarki.');
      setListening(false);
    }
  }, [
    audioAllowed,
    beginElevenLabsHudDictation,
    canUseElevenLabsStt,
    emergencyStopped,
    handleCommand,
    listening,
    masterVolume,
    transcribing,
  ]);

  // Global Ctrl+Alt+V auto-listen trigger
  useEffect(() => {
    if (open && autoListenTrigger > 0 && !listening && !emergencyStopped) {
      const id = window.setTimeout(() => toggleListening(), 200);
      return () => window.clearTimeout(id);
    }
    return undefined;
    // Only react to explicit trigger increment
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoListenTrigger]);

  const isPromptActive = processing || speaking || listening;

  const handleStopPrompt = useCallback(() => {
    if (hudGreetTimerRef.current !== null) {
      window.clearTimeout(hudGreetTimerRef.current);
      hudGreetTimerRef.current = null;
    }
    abortRef.current?.abort();
    recognitionRef.current?.abort();
    recognitionRef.current = null;
    elevenRecorderRef.current?.abort();
    elevenRecorderRef.current = null;
    setListening(false);
    setTranscribing(false);
    clearSpeechState();
    stopAllSounds();
    setProcessing(false);
    setReplyText('Zatrzymano wykonywanie promptu.');
    playSoundCue('stop', audioAllowed, masterVolume);
  }, [audioAllowed, clearSpeechState, masterVolume]);

  if (!open) return null;

  const submitTypedPrompt = () => {
    const val = typedInput.trim();
    if (!val && attachments.length === 0) return;
    const currentAttachments = attachments;
    setTypedInput('');
    setAttachments([]);
    setAttachMenuOpen(false);
    void handleCommand(val, currentAttachments, 'text');
  };

  const handleTypedSubmit = (e: FormEvent) => {
    e.preventDefault();
    submitTypedPrompt();
  };

  const handleComposerDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDraggingFiles) setIsDraggingFiles(true);
  };

  const handleComposerDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (
      composerBoxRef.current &&
      e.relatedTarget instanceof Node &&
      composerBoxRef.current.contains(e.relatedTarget)
    ) {
      return;
    }
    setIsDraggingFiles(false);
  };

  const handleComposerDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingFiles(false);
    const extracted = await extractFilesFromDataTransfer(e.dataTransfer);
    await ingestAttachedFiles(extracted);
  };

  const pendingTasks = tasks.filter((t) => t.status === 'waiting_approval' || t.status === 'queued').slice(0, 3);
  const statusLine = emergencyStopped
    ? 'Twardy stop aktywny (wpisz „wznów”)'
    : listening
      ? 'Słucham Cię po polsku...'
      : processing
        ? `Przetwarzanie (${agentConfig.model})...`
        : speaking
          ? activeVoiceProvider === 'elevenlabs'
            ? `Odpowiadam głosowo (${selectedVoice.name} · ElevenLabs PL)...`
            : 'Odpowiadam głosowo...'
          : deepenStage
            ? DEEPEN_STAGE_LABEL_PL[deepenStage]
            : cuePhase === 'boot' && bootStage !== 'dock'
              ? BOOT_STAGE_LABEL_PL[bootStage]
              : agentConnected
                ? `Gotowa · Strata (${agentConfig.model})`
                : 'Gotowa lokalnie · Ścieżka szybka';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Tryb HUD i sterowania głosowego Magda"
      className="fixed inset-0 z-50 bg-[#070a0f] flex flex-col justify-between p-5 sm:p-8 overflow-y-auto"
    >
      {/* Top bar inside HUD */}
      <div className="flex items-center justify-between gap-4 max-w-5xl w-full mx-auto">
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-display font-bold text-base tracking-tight text-[#f1f5f9]">
            MAGDA
          </span>
          <span className="text-[#475569]" aria-hidden="true">·</span>
          <span className="text-xs text-[#94a3b8] truncate">
            {statusLine}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleSound}
            aria-label={soundEnabled ? 'Wycisz efekty dźwiękowe' : 'Włącz efekty dźwiękowe'}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#222d3c] text-xs text-[#cbd5e1] hover:bg-[#131a24] transition-colors whitespace-nowrap cursor-pointer"
          >
            {soundEnabled && !quietMode ? (
              <Volume2 className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
            ) : (
              <VolumeX className="w-3.5 h-3.5 text-[#64748b]" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">
              {quietMode ? 'Tryb cichy' : soundEnabled ? 'Dźwięk wł.' : 'Dźwięk wył.'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              stopSpeaking();
              playSoundCue('dismiss', soundEnabled && !quietMode, masterVolume);
              onClose();
            }}
            aria-label="Zamknij tryb HUD"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-[#2e3c4f] text-xs font-medium text-[#e2e8f0] hover:bg-[#172130] transition-colors whitespace-nowrap cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            Zamknij HUD
          </button>
        </div>
      </div>

      {/* Central Optical Core + live voice visualizer & dialogue */}
      <div className="flex-1 flex flex-col items-center justify-center max-w-2xl w-full mx-auto py-3 gap-4 text-center">
        <div className="flex flex-col items-center gap-3">
          <OpticalCore
            mode={opticalMode}
            active={listening || processing || speaking}
            emergencyStopped={emergencyStopped}
            cuePhase={cuePhase}
            lookAround={!emergencyStopped}
            size={228}
          />
          <VoiceVisualizer
            state={
              (speaking
                ? 'speaking'
                : listening
                  ? 'listening'
                  : processing
                    ? 'processing'
                    : 'idle') as VoiceVisualizerState
            }
            opticalMode={opticalMode}
          />
        </div>

        {/* Optical mode selector */}
        <div
          className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#0d131c] border border-[#222d3c]"
          role="group"
          aria-label="Tryb wizualny rdzenia w HUD"
        >
          {(
            [
              { id: 'standard', label: 'Standard (3-tomoe)' },
              { id: 'advanced', label: 'Zaawansowany (Mangekyo)' },
              { id: 'minimal', label: 'Neutralny' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleModeSelect(opt.id)}
              aria-pressed={opticalMode === opt.id}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                opticalMode === opt.id
                  ? 'bg-[#1c2635] text-[#f1f5f9]'
                  : 'text-[#64748b] hover:text-[#cbd5e1]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Live transcript & response (hidden on open until user sends a prompt or voice reply occurs) */}
        {(transcript || replyText || voiceError) && (
          <div className="space-y-3 w-full">
            {transcript && (
              <p className="text-xs font-mono text-sky-300">
                „{transcript}”
              </p>
            )}
            {replyText &&
              (replyText.includes('\n') ? (
                <div className="max-w-lg mx-auto text-left bg-[#0d131c]/90 border border-[#222d3c] rounded-xl px-5 py-4 text-sm text-[#e2e8f0] leading-relaxed whitespace-pre-wrap">
                  {replyText}
                </div>
              ) : (
                <p className="text-sm sm:text-base text-[#e2e8f0] leading-relaxed whitespace-pre-wrap max-w-xl mx-auto">
                  {replyText}
                </p>
              ))}
            {voiceError && (
              <p className="text-xs text-amber-300">{voiceError}</p>
            )}
          </div>
        )}

        {/* Secondary voice controls (Odsłuchaj odpowiedź usunięty zgodnie z trybem głos-do-głosu / tekst-do-tekstu) */}
        {(speaking || ttsSupported || elevenLabsConfigured) && (
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {speaking && (
              <button
                type="button"
                onClick={() => {
                  clearSpeechState();
                  setVoiceError(null);
                  playSoundCue('dismiss', audioAllowed, masterVolume);
                }}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-red-800/80 text-xs font-medium text-red-300 hover:bg-red-950/40 whitespace-nowrap cursor-pointer"
              >
                Przerwij głos
              </button>
            )}

            {(ttsSupported || elevenLabsConfigured) && (
              <button
                type="button"
                onClick={onToggleVoiceReply}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border text-xs font-medium whitespace-nowrap cursor-pointer ${
                  voiceReplyEnabled && !quietMode
                    ? 'border-[#2e3c4f] text-[#e2e8f0] hover:bg-[#172130]'
                    : 'border-[#212b38] text-[#64748b] hover:text-[#cbd5e1]'
                }`}
              >
                {voiceReplyEnabled && !quietMode ? 'Odpowiedzi głosowe: wł.' : 'Odpowiedzi głosowe: wył.'}
              </button>
            )}
          </div>
        )}

        {/* Text + file/folder attachment composer inside HUD */}
        <div
          ref={composerBoxRef}
          onDragOver={handleComposerDragOver}
          onDragLeave={handleComposerDragLeave}
          onDrop={(e) => {
            void handleComposerDrop(e);
          }}
          className={`relative w-full max-w-xl rounded-xl border transition-colors ${
            isDraggingFiles
              ? 'bg-sky-950/25 border-sky-400 border-dashed'
              : 'bg-[#0d131c] border-[#222d3c]'
          }`}
        >
          {/* Hidden file and folder inputs */}
          <input
            ref={fileInputRef}
            type="file"
            multiple
            aria-label="Wybierz pliki do dodania w trybie HUD"
            className="hidden"
            onChange={(e) => {
              const files = e.target.files ? Array.from(e.target.files) : [];
              void ingestAttachedFiles(files);
              e.target.value = '';
            }}
          />
          <input
            ref={folderInputRef}
            type="file"
            multiple
            aria-label="Wybierz folder do dodania w trybie HUD"
            className="hidden"
            onChange={(e) => {
              const files = e.target.files ? Array.from(e.target.files) : [];
              void ingestAttachedFiles(files);
              e.target.value = '';
            }}
          />

          {/* Popover menu for adding files or folders */}
          {attachMenuOpen && (
            <div
              role="menu"
              aria-label="Dodaj pliki lub folder"
              className="absolute bottom-full left-0 mb-2 w-72 rounded-xl bg-[#0e1520] border border-[#2a384b] shadow-2xl p-1.5 text-left z-20"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setAttachMenuOpen(false);
                  fileInputRef.current?.click();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-xs font-medium text-[#e2e8f0] hover:bg-[#172130] transition-colors cursor-pointer"
              >
                <FileUp className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <div>Dodaj plik / pliki</div>
                  <div className="text-[11px] text-[#64748b] font-normal">Kod, dokumenty, JSON, logi, obrazy</div>
                </div>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setAttachMenuOpen(false);
                  folderInputRef.current?.click();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-xs font-medium text-[#e2e8f0] hover:bg-[#172130] transition-colors cursor-pointer"
              >
                <FolderUp className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <div>Dodaj folder</div>
                  <div className="text-[11px] text-[#64748b] font-normal">Automatycznie pomija node_modules i .git</div>
                </div>
              </button>
              <div className="mt-1 pt-1.5 px-3 pb-1 border-t border-[#1c2635] text-[11px] text-[#64748b]">
                Możesz też przeciągnąć i upuścić pliki lub folder na pole poniżej.
              </div>
            </div>
          )}

          {/* Attached files & folders strip */}
          {attachments.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 px-3 pt-2.5 pb-1 border-b border-[#192230]">
              {attachments.map((att) => (
                <span
                  key={att.id}
                  className="inline-flex items-center gap-1.5 max-w-full rounded-md bg-[#131c29] border border-[#283548] px-2.5 py-1 text-xs text-[#e2e8f0]"
                >
                  {att.kind === 'folder' ? (
                    <FolderOpen className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                  ) : (
                    <FileText className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
                  )}
                  <span className="truncate max-w-[290px] font-mono text-[11px]">
                    {formatAttachmentBadgeLabel(att)}
                  </span>
                  {att.tainted && (
                    <span
                      title="Wykryto potencjalne instrukcje w treści pliku — traktowane jako niezaufane"
                      className="text-amber-400 shrink-0"
                    >
                      <ShieldAlert className="w-3 h-3" aria-hidden="true" />
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setAttachments((prev) => prev.filter((item) => item.id !== att.id))
                    }
                    aria-label={`Usuń załącznik ${att.name}`}
                    className="ml-0.5 text-[#64748b] hover:text-[#f1f5f9] cursor-pointer"
                  >
                    <X className="w-3 h-3" aria-hidden="true" />
                  </button>
                </span>
              ))}
              {attachments.length > 1 && (
                <button
                  type="button"
                  onClick={() => setAttachments([])}
                  className="text-[11px] text-[#64748b] hover:text-[#cbd5e1] px-1.5 py-0.5 cursor-pointer"
                >
                  Wyczyść
                </button>
              )}
            </div>
          )}

          {isDraggingFiles && (
            <div className="px-3 py-1.5 text-xs text-sky-300 text-left">
              Upuść tutaj pliki lub folder, aby dodać je jako kontekst dla Magdy...
            </div>
          )}

          <form onSubmit={handleTypedSubmit} className="flex items-center gap-2 p-2">
            <button
              type="button"
              onClick={() => setAttachMenuOpen((prev) => !prev)}
              disabled={processing || readingFiles}
              aria-label="Dodaj plik lub folder"
              aria-haspopup="menu"
              aria-expanded={attachMenuOpen}
              title="Dodaj plik lub folder"
              className={`inline-flex items-center justify-center w-8 h-8 rounded-lg border transition-colors shrink-0 cursor-pointer disabled:opacity-40 ${
                attachMenuOpen
                  ? 'bg-[#1b2738] border-sky-500/70 text-sky-300'
                  : 'bg-[#121925] border-[#273447] text-[#cbd5e1] hover:bg-[#182232] hover:text-[#f1f5f9]'
              }`}
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
            </button>

            <label htmlFor="hud-command-input" className="sr-only">
              Polecenie tekstowe w trybie HUD
            </label>
            <textarea
              id="hud-command-input"
              rows={1}
              value={typedInput}
              onChange={(e) => setTypedInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  submitTypedPrompt();
                }
              }}
              disabled={processing}
              placeholder={
                emergencyStopped
                  ? 'Wpisz „wznów”, aby odblokować system...'
                  : transcribing
                    ? 'Przetwarzam mowę (ElevenLabs)...'
                    : listening
                      ? 'Nagrywam po polsku… kliknij mikrofon ponownie, aby wysłać...'
                      : attachments.length > 0
                        ? 'Zadaj pytanie o załączniki lub naciśnij Wyślij...'
                        : 'Wpisz polecenie, mów po polsku lub upuść pliki / folder...'
              }
              className="flex-1 min-w-0 bg-transparent px-1.5 py-1.5 text-sm text-[#f1f5f9] placeholder:text-[#64748b] focus:outline-none resize-none leading-snug"
            />

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={toggleListening}
                disabled={emergencyStopped || processing || transcribing}
                aria-label={
                  listening
                    ? 'Zatrzymaj słuchanie (Mów po polsku)'
                    : transcribing
                      ? 'Przetwarzam mowę'
                      : sttSupported
                        ? 'Mów po polsku'
                        : 'Mikrofon niedostępny'
                }
                aria-pressed={listening}
                title={
                  listening
                    ? 'Zatrzymaj słuchanie'
                    : sttSupported
                      ? 'Mów po polsku (Ctrl+Alt+V)'
                      : 'Mikrofon niedostępny w tej przeglądarce'
                }
                className={`inline-flex items-center justify-center w-8 h-8 rounded-lg border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  listening
                    ? 'bg-red-600 border-red-500 text-white hover:bg-red-500'
                    : sttSupported
                      ? 'bg-[#121925] border-[#273447] text-[#cbd5e1] hover:bg-[#182232] hover:text-sky-300'
                      : 'bg-[#121925] border-[#212b38] text-[#64748b] hover:text-[#cbd5e1]'
                }`}
              >
                {listening ? (
                  <MicOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Mic className="w-4 h-4" aria-hidden="true" />
                )}
              </button>

              {isPromptActive ? (
                <button
                  type="button"
                  onClick={handleStopPrompt}
                  aria-label="Zatrzymaj prompt w trybie HUD"
                  title="Zatrzymaj prompt (Stop)"
                  className="inline-flex items-center justify-center w-8 h-8 rounded-lg border bg-red-600 border-red-500 text-white hover:bg-red-500 transition-colors cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={(!typedInput.trim() && attachments.length === 0) || readingFiles}
                  aria-label="Wyślij polecenie w trybie HUD"
                  title="Wyślij prompt (Enter)"
                  className={`inline-flex items-center justify-center w-8 h-8 rounded-lg border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    typedInput.trim() || attachments.length > 0
                      ? 'bg-sky-500 border-sky-400 text-[#07111a] hover:bg-sky-400'
                      : 'border-[#2e3c4f] text-[#e2e8f0] hover:bg-[#172130]'
                  }`}
                >
                  <Send className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
            </div>
          </form>
        </div>
      </div>

      {/* Bottom compact priorities strip */}
      <div className="max-w-6xl w-full mx-auto pt-4 border-t border-[#1a2230] flex flex-wrap xl:flex-nowrap items-center justify-between gap-x-6 gap-y-2 text-xs text-[#64748b]">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
          <span className="text-[#94a3b8] shrink-0">Priorytety:</span>
          {pendingTasks.length === 0 ? (
            <span>Brak oczekujących zadań</span>
          ) : (
            pendingTasks.map((t, idx) => (
              <span key={t.id} className="inline-flex items-center gap-2.5 text-[#cbd5e1] min-w-0">
                {idx > 0 && <span className="text-[#475569]" aria-hidden="true">·</span>}
                <span className="truncate">{t.title}</span>
              </span>
            ))
          )}
        </div>
        <span className="font-mono tabular-nums whitespace-nowrap shrink-0">
          ESC · Zamknij · Ctrl+Alt+End · Stop · {agentConfig.endpointUrl}
        </span>
      </div>
    </div>
  );
}
