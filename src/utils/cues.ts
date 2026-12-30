/**
 * Exact choreography markers from the original ITACHI 0.9.0 cues.json (seconds).
 * Synchronizes OpticalCore and HudOverlay transitions with the original 18 .wav assets.
 */
export const ITACHI_CUES = {
  boot: {
    cage: [0.46, 0.64, 0.8] as const,
    gimbal: [1.02, 1.18] as const,
    lens: 1.4,
    ignite: 1.72,
    travel: 2.3,
    dock: 2.92,
  },
  deepen: {
    unlock: 0.16,
    cage: [0.66, 0.92, 1.18] as const,
    spin: 1.95,
    peak: 3.05,
    end: 3.9,
  },
  relax: {
    lock: 0.62,
    end: 0.9,
  },
  panel: {
    lock: 0.28,
    glass: 0.56,
    end: 1.3,
  },
} as const;

export type BootStage = 'init' | 'cage' | 'gimbal' | 'lens' | 'ignite' | 'travel' | 'dock';
export type DeepenStage = 'unlock' | 'cage' | 'spin' | 'peak' | 'ready';
export type RelaxStage = 'unlocking' | 'lock' | 'ready';

export const BOOT_STAGE_LABEL_PL: Record<BootStage, string> = {
  init: 'Inicjalizacja przestrzeni...',
  cage: 'Blokada pierścieni optycznych...',
  gimbal: 'Kalibracja żyroskopu...',
  lens: 'Ostrość soczewki...',
  ignite: 'Zapłon rdzenia...',
  travel: 'Ustawianie HUD...',
  dock: 'Gotowy',
};

export const DEEPEN_STAGE_LABEL_PL: Record<DeepenStage, string> = {
  unlock: 'Odblokowanie wzoru...',
  cage: 'Otwieranie pierścieni...',
  spin: 'Transformacja Mangekyo...',
  peak: 'Maksimum ostrości...',
  ready: 'Tryb zaawansowany aktywny',
};

export function getBootStageAt(elapsedSec: number): BootStage {
  const b = ITACHI_CUES.boot;
  if (elapsedSec >= b.dock) return 'dock';
  if (elapsedSec >= b.travel) return 'travel';
  if (elapsedSec >= b.ignite) return 'ignite';
  if (elapsedSec >= b.lens) return 'lens';
  if (elapsedSec >= b.gimbal[0]) return 'gimbal';
  if (elapsedSec >= b.cage[0]) return 'cage';
  return 'init';
}

export function getDeepenStageAt(elapsedSec: number): DeepenStage {
  const d = ITACHI_CUES.deepen;
  if (elapsedSec >= d.end) return 'ready';
  if (elapsedSec >= d.peak) return 'peak';
  if (elapsedSec >= d.spin) return 'spin';
  if (elapsedSec >= d.cage[0]) return 'cage';
  return 'unlock';
}

export function getRelaxStageAt(elapsedSec: number): RelaxStage {
  const r = ITACHI_CUES.relax;
  if (elapsedSec >= r.end) return 'ready';
  if (elapsedSec >= r.lock) return 'lock';
  return 'unlocking';
}
