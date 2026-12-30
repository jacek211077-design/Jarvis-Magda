import { GREETING_MEMORY_ID } from '../data/projectAudit';
import type { MemoryRecord, TaskItem } from '../types/itachi';

export interface SpeechRecognitionResultEventLike {
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string };
  }>;
}

export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: SpeechRecognitionResultEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
}

export function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export function isSpeechRecognitionSupported(): boolean {
  return getSpeechRecognitionCtor() !== null;
}

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
}

/**
 * Strips markdown, code fences, bullet markers, and raw URLs so Polish TTS
 * reads replies naturally instead of spelling out punctuation.
 */
export function sanitizeTextForSpeech(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, ' Fragment kodu pominięto. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/https?:\/\/\S+/g, 'adres lokalny')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_~>#]+/g, ' ')
    .replace(/^[•\-–]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1200);
}

export function buildTimeGreetingPl(hour: number): string {
  if (hour >= 5 && hour < 12) return 'Dzień dobry';
  if (hour >= 12 && hour < 18) return 'Dzień dobry';
  if (hour >= 18 && hour < 22) return 'Dobry wieczór';
  return 'Cicha godzina robocza';
}

export type PromptInputSource = 'voice' | 'text';

export function shouldAutoSpeakReply(params: {
  inputSource: PromptInputSource;
  voiceReplyEnabled: boolean;
  quietMode: boolean;
  emergencyStopped: boolean;
  inHud?: boolean;
}): boolean {
  if (params.inHud === false) return false;
  if (params.inputSource !== 'voice') return false;
  return params.voiceReplyEnabled && !params.quietMode && !params.emergencyStopped;
}

export function shouldPlayGreetingInView(params: {
  hudOpen: boolean;
  voiceReplyEnabled: boolean;
  quietMode: boolean;
  emergencyStopped: boolean;
  autoListenTriggered?: boolean;
}): boolean {
  if (!params.hudOpen) return false;
  if (params.autoListenTriggered) return false;
  return params.voiceReplyEnabled && !params.quietMode && !params.emergencyStopped;
}

export function buildBriefingTextPl(params: {
  hour: number;
  tasks: TaskItem[];
  connected: boolean;
  modelName: string;
}): string {
  const greeting = buildTimeGreetingPl(params.hour);
  const waiting = params.tasks.filter((t) => t.status === 'waiting_approval').length;
  const queued = params.tasks.filter((t) => t.status === 'queued').length;
  const engineState = params.connected
    ? `Silnik Strata jest połączony z modelem ${params.modelName}.`
    : 'Silnik Strata oczekuje na lokalne połączenie; ścieżka szybka jest aktywna.';

  if (waiting > 0) {
    return `${greeting}. ${engineState} Masz ${waiting} zadanie oczekujące na zatwierdzenie i ${queued} w kolejce.`;
  }
  return `${greeting}. ${engineState} Aktywne zadania w kolejce: ${queued}.`;
}

export function buildTaskCheckSpeechPl(tasks: TaskItem[]): string {
  const waiting = tasks.filter((t) => t.status === 'waiting_approval');
  const queued = tasks.filter((t) => t.status === 'queued');

  if (waiting.length > 0 && queued.length > 0) {
    const waitingTitles = waiting.slice(0, 2).map((t) => t.title).join(', ');
    const queuedTitles = queued.slice(0, 2).map((t) => t.title).join(', ');
    return `Sprawdziłam Twoje zadania: ${waiting.length} czeka na zatwierdzenie (${waitingTitles}), a ${queued.length} jest w kolejce (${queuedTitles}).`;
  }

  if (waiting.length > 0) {
    const word = waiting.length === 1 ? 'zadanie oczekujące' : waiting.length < 5 ? 'zadania oczekujące' : 'zadań oczekujących';
    const titles = waiting.slice(0, 2).map((t) => t.title).join(', ');
    return `Sprawdziłam Twoje zadania: masz ${waiting.length} ${word} na zatwierdzenie — ${titles}.`;
  }

  if (queued.length > 0) {
    const word = queued.length === 1 ? 'zadanie' : queued.length < 5 ? 'zadania' : 'zadań';
    const titles = queued.slice(0, 2).map((t) => t.title).join(', ');
    return `Sprawdziłam Twoje zadania: masz ${queued.length} ${word} w kolejce — ${titles}.`;
  }

  return 'Sprawdziłam listę zadań — obecnie nie masz żadnych oczekujących zadań.';
}

export function buildStartupGreetingPl(params: {
  hour: number;
  tasks: TaskItem[];
  connected: boolean;
  modelName: string;
  memories?: MemoryRecord[];
}): string {
  const timeGreeting = buildTimeGreetingPl(params.hour);
  const greetingRecord = params.memories?.find(
    (m) => m.id === GREETING_MEMORY_ID && m.confirmed
  );
  const template =
    greetingRecord?.content.trim() || `${timeGreeting}, tu Magda. W czym mogę pomóc?`;
  const customGreeting = template.replace(/\{pora_dnia\}/gi, timeGreeting).trim();
  const withPunctuation = /[.!?…]$/.test(customGreeting)
    ? customGreeting
    : `${customGreeting}.`;
  const taskSummary = buildTaskCheckSpeechPl(params.tasks);
  return `${withPunctuation} ${taskSummary}`;
}

export function pickPolishVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  if (!voices.length) return null;
  const exactPl = voices.find((v) => v.lang.toLowerCase() === 'pl-pl' && /natural|online|google|paulina|marek|zosia|ewa/i.test(v.name));
  if (exactPl) return exactPl;
  const anyPl = voices.find((v) => v.lang.toLowerCase().startsWith('pl'));
  return anyPl || null;
}

let activeUtterance: SpeechSynthesisUtterance | null = null;
let activeAudio: HTMLAudioElement | null = null;
let activeAudioUrl: string | null = null;
let activeTtsAbort: AbortController | null = null;

export interface ElevenLabsStatus {
  configured: boolean;
  provider: string;
  defaultVoiceId: string;
  defaultModelId: string;
}

export interface ElevenLabsRemoteVoice {
  id: string;
  name: string;
  category: string;
  gender: string;
  accent: string;
  description: string;
}

export async function fetchElevenLabsStatus(): Promise<ElevenLabsStatus> {
  try {
    const res = await fetch('/api/tts/status', { cache: 'no-store' });
    if (!res.ok) {
      return {
        configured: false,
        provider: 'elevenlabs',
        defaultVoiceId: 'XrExE9yKIg1WjnnlVkGX',
        defaultModelId: 'eleven_flash_v2_5',
      };
    }
    return (await res.json()) as ElevenLabsStatus;
  } catch {
    return {
      configured: false,
      provider: 'elevenlabs',
      defaultVoiceId: 'XrExE9yKIg1WjnnlVkGX',
      defaultModelId: 'eleven_flash_v2_5',
    };
  }
}

export async function fetchElevenLabsVoices(): Promise<{
  configured: boolean;
  voices: ElevenLabsRemoteVoice[];
  message?: string;
}> {
  try {
    const res = await fetch('/api/tts/voices', { cache: 'no-store' });
    const data = (await res.json()) as {
      configured?: boolean;
      voices?: ElevenLabsRemoteVoice[];
      message?: string;
    };
    return {
      configured: Boolean(data.configured),
      voices: Array.isArray(data.voices) ? data.voices : [],
      message: data.message,
    };
  } catch {
    return { configured: false, voices: [] };
  }
}

function cleanupActiveAudio(): void {
  if (activeTtsAbort) {
    activeTtsAbort.abort();
    activeTtsAbort = null;
  }
  if (activeAudio) {
    activeAudio.pause();
    activeAudio.src = '';
    activeAudio.onplay = null;
    activeAudio.onended = null;
    activeAudio.onerror = null;
    activeAudio = null;
  }
  if (activeAudioUrl) {
    URL.revokeObjectURL(activeAudioUrl);
    activeAudioUrl = null;
  }
}

export interface UnifiedSpeakOptions {
  voiceId: string;
  modelId: 'eleven_flash_v2_5' | 'eleven_multilingual_v2';
  stability?: number;
  similarityBoost?: number;
  style?: number;
  speed?: number;
  volume?: number;
  preferElevenLabs?: boolean;
  onStart?: (provider: 'elevenlabs' | 'browser') => void;
  onEnd?: () => void;
  onError?: (errorCode?: string, message?: string) => void;
  onFallbackNotice?: (message: string) => void;
}

/**
 * Plays natural Polish speech via server-side ElevenLabs proxy (/api/tts) when configured,
 * falling back seamlessly to browser speechSynthesis without blocking the UI.
 */
export async function speakWithElevenLabsOrFallback(
  text: string,
  options: UnifiedSpeakOptions
): Promise<boolean> {
  const clean = sanitizeTextForSpeech(text);
  if (!clean) return false;

  cleanupActiveAudio();
  if (isSpeechSynthesisSupported()) {
    try {
      activeUtterance = null;
      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // Ignore cancel errors
    }
  }

  if (options.preferElevenLabs !== false) {
    const controller = new AbortController();
    activeTtsAbort = controller;

    try {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: clean,
          voiceId: options.voiceId,
          modelId: options.modelId,
          stability: options.stability ?? 0.42,
          similarityBoost: options.similarityBoost ?? 0.78,
          style: options.style ?? 0.28,
          speed: options.speed ?? 0.98,
        }),
        signal: controller.signal,
      });

      if (controller.signal.aborted) return false;
      activeTtsAbort = null;

      if (res.ok && res.headers.get('content-type')?.includes('audio/')) {
        const blob = await res.blob();
        if (controller.signal.aborted) return false;

        const audioUrl = URL.createObjectURL(blob);
        const audio = new Audio(audioUrl);
        audio.volume = Math.min(1, Math.max(0, options.volume ?? 0.9));
        activeAudio = audio;
        activeAudioUrl = audioUrl;

        audio.onplay = () => {
          if (activeAudio !== audio) return;
          options.onStart?.('elevenlabs');
        };
        audio.onended = () => {
          if (activeAudio !== audio) return;
          cleanupActiveAudio();
          options.onEnd?.();
        };
        audio.onerror = () => {
          if (activeAudio !== audio) return;
          cleanupActiveAudio();
          options.onError?.('audio-playback-failed', 'Nie udało się odtworzyć audio z ElevenLabs.');
        };

        try {
          await audio.play();
          return true;
        } catch (playErr) {
          cleanupActiveAudio();
          const isAutoplayBlocked =
            playErr instanceof DOMException && playErr.name === 'NotAllowedError';
          if (isAutoplayBlocked) {
            options.onError?.('not-allowed');
            return false;
          }
          throw playErr;
        }
      }

      if (res.status !== 503) {
        try {
          const errPayload = (await res.json()) as { message?: string };
          if (errPayload.message) {
            options.onFallbackNotice?.(errPayload.message);
          }
        } catch {
          // Ignore malformed error body
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return false;
      }
      activeTtsAbort = null;
    }
  }

  return speakPolish(clean, {
    volume: options.volume,
    rate: options.speed ?? 1.0,
    onStart: () => options.onStart?.('browser'),
    onEnd: options.onEnd,
    onError: (code) => options.onError?.(code),
  });
}

export function speakPolish(
  text: string,
  options: {
    volume?: number;
    rate?: number;
    onStart?: () => void;
    onEnd?: () => void;
    onError?: (errorCode?: string) => void;
  } = {}
): boolean {
  if (!isSpeechSynthesisSupported()) return false;
  const clean = sanitizeTextForSpeech(text);
  if (!clean) return false;

  try {
    if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
      window.speechSynthesis.cancel();
    }
    const utterance = new SpeechSynthesisUtterance(clean);
    activeUtterance = utterance;
    utterance.lang = 'pl-PL';
    utterance.volume = Math.min(1, Math.max(0, options.volume ?? 0.9));
    utterance.rate = Math.min(1.4, Math.max(0.75, options.rate ?? 1.02));
    const voice = pickPolishVoice(window.speechSynthesis.getVoices());
    if (voice) utterance.voice = voice;
    utterance.onstart = () => {
      if (activeUtterance !== utterance) return;
      options.onStart?.();
    };
    utterance.onend = () => {
      if (activeUtterance !== utterance) return;
      activeUtterance = null;
      options.onEnd?.();
    };
    utterance.onerror = (event) => {
      if (activeUtterance !== utterance) return;
      activeUtterance = null;
      options.onError?.(event.error);
    };
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    activeUtterance = null;
    options.onError?.('synthesis-failed');
    return false;
  }
}

export function stopSpeaking(): void {
  cleanupActiveAudio();
  activeUtterance = null;
  if (!isSpeechSynthesisSupported()) return;
  try {
    if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
      window.speechSynthesis.cancel();
    }
  } catch {
    // Ignore synth cancel errors on restricted browsers
  }
}

export function mapSpeechErrorPl(code?: string): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Brak dostępu do mikrofonu. Zezwól aplikacji na użycie mikrofonu w ustawieniach Windows.';
    case 'no-speech':
      return 'Nie usłyszano mowy. Spróbuj ponownie bliżej mikrofonu.';
    case 'audio-capture':
      return 'Nie wykryto podłączonego mikrofonu.';
    case 'network':
      return 'Rozpoznawanie mowy w oknie aplikacji nie ma dostępu do usługi Google — skonfiguruj ELEVENLABS_API_KEY (z uprawnieniem Speech to Text), aby mówić po polsku.';
    case 'aborted':
      return 'Nasłuchiwanie zostało przerwane.';
    default:
      return 'Nie udało się rozpoznać mowy. Możesz też wpisać polecenie ręcznie.';
  }
}

export function isElectronRuntime(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /electron/i.test(navigator.userAgent || '');
}

export function isMediaRecorderSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof MediaRecorder !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia)
  );
}

export interface ElevenLabsMicRecorder {
  stop: () => void;
  abort: () => void;
}

const MAX_RECORDING_MS = 25000;

function pickPreferredAudioMime(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/mp4',
  ];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) || '';
}

export async function startElevenLabsMicRecorder(callbacks: {
  onStart: () => void;
  onProcessing: () => void;
  onTranscript: (text: string) => void;
  onError: (message: string) => void;
  onFinish: () => void;
}): Promise<ElevenLabsMicRecorder | null> {
  if (!isMediaRecorderSupported()) {
    callbacks.onError('Nie wykryto obsługi mikrofonu w tym środowisku.');
    callbacks.onFinish();
    return null;
  }

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      callbacks.onError('Brak dostępu do mikrofonu. Zezwól aplikacji MAGDA na użycie mikrofonu w ustawieniach Windows.');
    } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      callbacks.onError('Nie wykryto podłączonego mikrofonu.');
    } else {
      callbacks.onError('Nie udało się otworzyć mikrofonu.');
    }
    callbacks.onFinish();
    return null;
  }

  const mimeType = pickPreferredAudioMime();
  let recorder: MediaRecorder;
  try {
    recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
  } catch {
    stream.getTracks().forEach((track) => track.stop());
    callbacks.onError('Nie udało się uruchomić nagrywania audio.');
    callbacks.onFinish();
    return null;
  }

  const chunks: BlobPart[] = [];
  let aborted = false;
  let stopped = false;
  let autoStopTimer: number | null = null;

  const releaseStream = () => {
    if (autoStopTimer !== null) {
      window.clearTimeout(autoStopTimer);
      autoStopTimer = null;
    }
    stream.getTracks().forEach((track) => track.stop());
  };

  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) {
      chunks.push(event.data);
    }
  };

  recorder.onerror = () => {
    releaseStream();
    if (!aborted) {
      callbacks.onError('Wystąpił błąd nagrywania z mikrofonu.');
    }
    callbacks.onFinish();
  };

  recorder.onstop = () => {
    releaseStream();
    if (aborted) {
      callbacks.onFinish();
      return;
    }

    const blobType = (recorder.mimeType || mimeType || 'audio/webm').split(';')[0];
    const audioBlob = new Blob(chunks, { type: blobType });
    if (audioBlob.size < 256) {
      callbacks.onError('Nagranie jest zbyt krótkie. Powiedz polecenie i kliknij mikrofon ponownie.');
      callbacks.onFinish();
      return;
    }

    callbacks.onProcessing();
    void (async () => {
      try {
        const res = await fetch('/api/stt', {
          method: 'POST',
          headers: {
            'Content-Type': blobType,
          },
          body: audioBlob,
        });
        const data = (await res.json().catch(() => ({}))) as {
          text?: string;
          message?: string;
        };
        if (!res.ok) {
          callbacks.onError(data.message || 'Nie udało się rozpoznać mowy przez ElevenLabs.');
          return;
        }
        const text = typeof data.text === 'string' ? data.text.trim() : '';
        if (!text) {
          callbacks.onError('Nie usłyszano mowy. Spróbuj ponownie bliżej mikrofonu.');
          return;
        }
        callbacks.onTranscript(text);
      } catch {
        callbacks.onError('Nie udało się wysłać nagrania do rozpoznawania mowy.');
      } finally {
        callbacks.onFinish();
      }
    })();
  };

  try {
    recorder.start(250);
  } catch {
    releaseStream();
    callbacks.onError('Nie udało się rozpocząć nagrywania.');
    callbacks.onFinish();
    return null;
  }

  callbacks.onStart();
  autoStopTimer = window.setTimeout(() => {
    if (!stopped && !aborted && recorder.state !== 'inactive') {
      stopped = true;
      recorder.stop();
    }
  }, MAX_RECORDING_MS);

  return {
    stop: () => {
      if (stopped || aborted) return;
      stopped = true;
      if (recorder.state !== 'inactive') {
        recorder.stop();
      } else {
        releaseStream();
        callbacks.onFinish();
      }
    },
    abort: () => {
      if (aborted) return;
      aborted = true;
      if (recorder.state !== 'inactive') {
        recorder.stop();
      } else {
        releaseStream();
        callbacks.onFinish();
      }
    },
  };
}
