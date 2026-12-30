import { useId } from 'react';
import type { OpticalMode } from '../types/itachi';

interface OpticalCoreProps {
  mode: OpticalMode;
  active?: boolean;
  emergencyStopped?: boolean;
  size?: number;
  cuePhase?: 'idle' | 'boot' | 'deepen' | 'relax';
  lookAround?: boolean;
}

export function OpticalCore({
  mode,
  active = false,
  emergencyStopped = false,
  size = 136,
  cuePhase = 'idle',
  lookAround = false,
}: OpticalCoreProps) {
  const uid = useId().replace(/:/g, '');
  const irisGradId = `itachi-iris-grad-${uid}`;
  const socketClipId = `itachi-socket-clip-${uid}`;
  const glassGradId = `itachi-glass-grad-${uid}`;

  const isMinimal = mode === 'minimal';
  const irisFill = emergencyStopped
    ? '#1f2937'
    : isMinimal
      ? '#0f172a'
      : '#8f131b';
  const ringStroke = emergencyStopped
    ? '#64748b'
    : isMinimal
      ? '#38bdf8'
      : '#dc2626';

  const coreMotionClass = emergencyStopped
    ? ''
    : cuePhase === 'deepen'
      ? 'optical-deepen-anim'
      : cuePhase === 'relax'
        ? 'optical-relax-anim'
        : cuePhase === 'boot'
          ? 'optical-ignite-anim'
          : active
            ? 'optical-active-spin'
            : '';

  const gazeActive = lookAround && !emergencyStopped && cuePhase === 'idle';
  const gazeClass = gazeActive
    ? active
      ? 'optical-look-focused'
      : 'optical-look-around'
    : '';
  const pupilParallaxClass = gazeActive && !active ? 'optical-pupil-parallax' : '';

  return (
    <div
      className="relative flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
      data-testid="optical-core"
      data-mode={mode}
      data-cue={cuePhase}
      data-look-around={gazeActive ? 'true' : 'false'}
      aria-label={
        emergencyStopped
          ? 'Rdzeń optyczny zatrzymany awaryjnie'
          : mode === 'advanced'
            ? 'Rdzeń optyczny — tryb zaawansowany'
            : mode === 'minimal'
              ? 'Rdzeń optyczny — tryb neutralny'
              : 'Rdzeń optyczny — tryb standardowy'
      }
      role="img"
    >
      <svg
        viewBox="0 0 220 220"
        className="w-full h-full overflow-visible"
      >
        <defs>
          <radialGradient id={irisGradId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={emergencyStopped ? '#0f172a' : isMinimal ? '#162335' : '#4a060b'} />
            <stop offset="68%" stopColor={irisFill} />
            <stop offset="100%" stopColor={emergencyStopped ? '#090d12' : isMinimal ? '#0a1220' : '#240305'} />
          </radialGradient>
          <radialGradient id={glassGradId} cx="36%" cy="32%" r="65%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.16" />
            <stop offset="35%" stopColor="#ffffff" stopOpacity="0.03" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0.34" />
          </radialGradient>
          <clipPath id={socketClipId}>
            <circle cx="110" cy="110" r="88" />
          </clipPath>
        </defs>

        {/* Outer spatial cage & gimbal rings synchronized with cues.json */}
        <g
          className={cuePhase === 'boot' ? 'optical-cage-ring' : active && !emergencyStopped ? 'optical-gimbal-slow' : ''}
          style={{ transformOrigin: '110px 110px' }}
        >
          <circle
            cx="110"
            cy="110"
            r="104"
            fill="none"
            stroke={emergencyStopped ? '#334155' : isMinimal ? '#38bdf8' : '#64748b'}
            strokeOpacity="0.32"
            strokeWidth="1"
            strokeDasharray="18 10 4 10"
          />
          {[0, 90, 180, 270].map((angle) => (
            <line
              key={angle}
              transform={`rotate(${angle} 110 110)`}
              x1="110"
              y1="2"
              x2="110"
              y2="9"
              stroke={emergencyStopped ? '#475569' : isMinimal ? '#38bdf8' : '#94a3b8'}
              strokeOpacity="0.55"
              strokeWidth="1.5"
            />
          ))}
        </g>

        {/* Outer graphite bezel & recessed eye socket */}
        <circle cx="110" cy="110" r="93" fill="#0b0f14" stroke="#222d3c" strokeWidth="2" />
        <circle cx="110" cy="110" r="88" fill={emergencyStopped ? '#080b10' : isMinimal ? '#070e18' : '#120305'} />

        {/* Clipped iris socket: outer iris rim stays centered while the inner eye pattern & pupil look around naturally */}
        <g clipPath={`url(#${socketClipId})`}>
          {/* Stationary iris disc & rim */}
          <circle cx="110" cy="110" r="78" fill={`url(#${irisGradId})`} stroke={ringStroke} strokeWidth="2.5" />

          <g
            className={`optical-settle-in ${coreMotionClass}`}
            style={{ transformOrigin: '110px 110px' }}
          >
            {/* Gaze-animated inner eye assembly (tomoe ring, Mangekyo blades, or reticle) */}
            <g className={gazeClass}>
              {isMinimal ? (
                <g fill="none">
                  <circle cx="110" cy="110" r="51" stroke="#38bdf8" strokeOpacity="0.45" strokeWidth="1.5" />
                  <circle cx="110" cy="110" r="29" stroke="#e2e8f0" strokeOpacity="0.8" strokeWidth="2" />
                  <g className={pupilParallaxClass}>
                    <circle cx="110" cy="110" r="10" fill={emergencyStopped ? '#64748b' : '#38bdf8'} />
                  </g>
                  <line x1="110" y1="30" x2="110" y2="46" stroke="#38bdf8" strokeWidth="2" strokeOpacity="0.7" />
                  <line x1="110" y1="174" x2="110" y2="190" stroke="#38bdf8" strokeWidth="2" strokeOpacity="0.7" />
                  <line x1="30" y1="110" x2="46" y2="110" stroke="#38bdf8" strokeWidth="2" strokeOpacity="0.7" />
                  <line x1="174" y1="110" x2="190" y2="110" stroke="#38bdf8" strokeWidth="2" strokeOpacity="0.7" />
                </g>
              ) : mode === 'standard' ? (
                <g>
                  {/* Inner guide ring */}
                  <circle cx="110" cy="110" r="47" fill="none" stroke="#0b0f14" strokeWidth="3.5" />
                  {/* Three balanced tomoe at 0, 120, 240 deg */}
                  {[0, 120, 240].map((angle) => (
                    <g key={angle} transform={`rotate(${angle} 110 110)`}>
                      <circle cx="110" cy="63" r="9.8" fill="#090c10" />
                      <path
                        d="M 118.8 58 C 127.2 61.2 130.8 69.8 127.6 76.8 C 124.8 70.2 120 66.5 113.2 66 Z"
                        fill="#090c10"
                      />
                    </g>
                  ))}
                  {/* Central pupil with subtle extra parallax for living depth */}
                  <g className={pupilParallaxClass}>
                    <circle cx="110" cy="110" r="15.5" fill="#090c10" />
                  </g>
                </g>
              ) : (
                <g>
                  {/* Three-bladed curved Mangekyo geometry */}
                  {[0, 120, 240].map((angle) => (
                    <path
                      key={angle}
                      transform={`rotate(${angle} 110 110)`}
                      d="M 110 31 C 131 56, 133 83, 110 110 C 92.5 88.5, 94.5 60, 110 31 Z"
                      fill="#090c10"
                    />
                  ))}
                  {/* Inner ring and crimson pupil with subtle depth shift */}
                  <g className={pupilParallaxClass}>
                    <circle cx="110" cy="110" r="20" fill="#090c10" />
                    <circle cx="110" cy="110" r="9.5" fill={emergencyStopped ? '#475569' : '#dc2626'} />
                  </g>
                </g>
              )}
            </g>
          </g>

          {/* Subtle dark vignette inside the iris rim + crisp outer iris border */}
          <circle cx="110" cy="110" r="75" fill="none" stroke="#090c10" strokeOpacity="0.4" strokeWidth="5" />
          <circle cx="110" cy="110" r="78" fill="none" stroke={ringStroke} strokeWidth="2.5" />
        </g>

        {/* Stationary optical glass dome shading & specular glint for convincing eye depth */}
        <circle cx="110" cy="110" r="88" fill={`url(#${glassGradId})`} pointerEvents="none" />
        <ellipse
          cx="82"
          cy="76"
          rx="11"
          ry="5.5"
          transform="rotate(-32 82 76)"
          fill="#ffffff"
          fillOpacity={emergencyStopped ? '0.08' : '0.26'}
          pointerEvents="none"
        />
        <circle
          cx="97"
          cy="66"
          r="2.4"
          fill="#ffffff"
          fillOpacity={emergencyStopped ? '0.05' : '0.2'}
          pointerEvents="none"
        />

        {/* Inner gimbal ring */}
        <circle
          cx="110"
          cy="110"
          r="86"
          fill="none"
          stroke={emergencyStopped ? '#334155' : isMinimal ? '#38bdf8' : '#dc2626'}
          strokeOpacity="0.24"
          strokeWidth="1"
          strokeDasharray="40 16"
        />
      </svg>
    </div>
  );
}
