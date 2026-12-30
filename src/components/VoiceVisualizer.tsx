import type { OpticalMode } from '../types/itachi';

export type VoiceVisualizerState = 'idle' | 'listening' | 'processing' | 'speaking';

interface VoiceVisualizerProps {
  state: VoiceVisualizerState;
  opticalMode: OpticalMode;
}

// Symmetric natural envelope so outer bars taper smoothly around the center peak
const BAR_WEIGHTS = [
  0.34, 0.44, 0.56, 0.7, 0.62, 0.84, 0.74, 0.94, 0.88, 1.0,
  0.88, 0.94, 0.74, 0.84, 0.62, 0.7, 0.56, 0.44, 0.34,
];

const BAR_DELAYS = [
  0.12, 0.38, 0.2, 0.52, 0.08, 0.42, 0.16, 0.62, 0.28, 0.0,
  0.3, 0.58, 0.18, 0.46, 0.1, 0.54, 0.24, 0.4, 0.14,
];

const BAR_DURATIONS = [
  0.76, 0.88, 0.7, 0.94, 0.82, 0.72, 0.9, 0.68, 0.84, 0.64,
  0.82, 0.7, 0.92, 0.74, 0.86, 0.78, 0.9, 0.72, 0.8,
];

export function VoiceVisualizer({ state, opticalMode }: VoiceVisualizerProps) {
  const isCrimson = opticalMode !== 'minimal' && state === 'speaking';
  const barColorClass =
    state === 'speaking'
      ? isCrimson
        ? 'bg-red-500'
        : 'bg-sky-400'
      : state === 'listening'
        ? 'bg-sky-400'
        : state === 'processing'
          ? 'bg-slate-300'
          : 'bg-slate-600/70';

  const animClass =
    state === 'speaking'
      ? 'voice-bar-speaking'
      : state === 'listening'
        ? 'voice-bar-listening'
        : state === 'processing'
          ? 'voice-bar-processing'
          : '';

  const stateLabel =
    state === 'speaking'
      ? 'Wizualizacja odpowiedzi głosowej aktywna'
      : state === 'listening'
        ? 'Wizualizacja nasłuchiwania mikrofonu'
        : state === 'processing'
          ? 'Przetwarzanie odpowiedzi'
          : 'Gotowy do rozmowy głosowej';

  return (
    <div
      data-testid="voice-visualizer"
      data-voice-state={state}
      role="img"
      aria-label={stateLabel}
      className="flex items-center justify-center gap-1.5 h-10 px-3 select-none"
    >
      {BAR_WEIGHTS.map((weight, idx) => {
        const maxHeightPx = Math.round(10 + weight * 28);
        const idleScale = state === 'idle' ? 0.16 + weight * 0.08 : 1;
        return (
          <span
            key={idx}
            className={`block w-1 rounded-full transition-colors duration-200 ${barColorClass} ${animClass}`}
            style={{
              height: `${maxHeightPx}px`,
              transform: state === 'idle' ? `scaleY(${idleScale})` : undefined,
              animationDelay: state === 'idle' ? undefined : `${BAR_DELAYS[idx]}s`,
              animationDuration:
                state === 'speaking'
                  ? `${BAR_DURATIONS[idx]}s`
                  : state === 'processing'
                    ? `${1.15 + idx * 0.03}s`
                    : undefined,
            }}
          />
        );
      })}
    </div>
  );
}
