export type ElevenLabsModelId = 'eleven_flash_v2_5' | 'eleven_multilingual_v2';

export interface ElevenLabsVoiceOption {
  id: string;
  name: string;
  labelPl: string;
  tonePl: string;
  stability: number;
  similarityBoost: number;
  style: number;
  speed: number;
  source: 'curated' | 'account';
}

export const DEFAULT_ELEVENLABS_VOICE_ID = 'XrExE9yKIg1WjnnlVkGX'; // Matilda
export const DEFAULT_ELEVENLABS_MODEL_ID: ElevenLabsModelId = 'eleven_flash_v2_5';

export const ALLOWED_ELEVENLABS_MODELS: ReadonlySet<string> = new Set<ElevenLabsModelId>([
  'eleven_flash_v2_5',
  'eleven_multilingual_v2',
]);

export const VOICE_ID_PATTERN = /^[A-Za-z0-9]{10,40}$/;

/**
 * Curated ElevenLabs female voices tuned for natural, non-generic Polish speech.
 * Uses lower stability and mild style lift so intonation sounds human instead of robotic.
 */
export const CURATED_ELEVENLABS_FEMALE_VOICES: ElevenLabsVoiceOption[] = [
  {
    id: 'XrExE9yKIg1WjnnlVkGX',
    name: 'Matilda',
    labelPl: 'Matilda · ciepły alt (domyślny)',
    tonePl: 'Spokojny, lekko niski i naturalny — brzmi najmniej syntetycznie w dłuższych odpowiedziach po polsku.',
    stability: 0.42,
    similarityBoost: 0.78,
    style: 0.28,
    speed: 0.98,
    source: 'curated',
  },
  {
    id: 'pFZP5JQG7iQjIQuC4Bku',
    name: 'Lily',
    labelPl: 'Lily · aksamitny, opanowany',
    tonePl: 'Ciepła, matowa barwa z naturalnymi pauzami — dobrze pasuje do spokojnego trybu HUD.',
    stability: 0.4,
    similarityBoost: 0.8,
    style: 0.24,
    speed: 0.97,
    source: 'curated',
  },
  {
    id: 'EXAVITQu4vr4xnSDxMaL',
    name: 'Sarah',
    labelPl: 'Sarah · miękki, rozmowny',
    tonePl: 'Pewny i bezpośredni kobiecy głos do krótkich odpowiedzi w trybie asystenta.',
    stability: 0.44,
    similarityBoost: 0.76,
    style: 0.22,
    speed: 1.0,
    source: 'curated',
  },
  {
    id: 'cgSgspJ2msm6clMCkdW9',
    name: 'Jessica',
    labelPl: 'Jessica · żywy, ekspresyjny',
    tonePl: 'Jaśniejszy, swobodniejszy ton z wyraźniejszą modulacją zdań pytających.',
    stability: 0.38,
    similarityBoost: 0.75,
    style: 0.32,
    speed: 1.0,
    source: 'curated',
  },
  {
    id: 'Xb7hH8MSUJpSbSDYk0k2',
    name: 'Alice',
    labelPl: 'Alice · wyraźny, skupiony',
    tonePl: 'Klarowna dykcja, idealna do podsumowań technicznych, audytów i list zadań.',
    stability: 0.48,
    similarityBoost: 0.78,
    style: 0.18,
    speed: 0.99,
    source: 'curated',
  },
];

export function findCuratedVoice(voiceId: string): ElevenLabsVoiceOption {
  return (
    CURATED_ELEVENLABS_FEMALE_VOICES.find((v) => v.id === voiceId) ||
    CURATED_ELEVENLABS_FEMALE_VOICES[0]
  );
}

export function isValidVoiceId(voiceId: string): boolean {
  return VOICE_ID_PATTERN.test(voiceId.trim());
}

export function normalizeModelId(modelId?: string): ElevenLabsModelId {
  if (modelId && ALLOWED_ELEVENLABS_MODELS.has(modelId)) {
    return modelId as ElevenLabsModelId;
  }
  return DEFAULT_ELEVENLABS_MODEL_ID;
}

export function clampVoiceParam(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}
