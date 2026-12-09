import React, { useEffect, useRef, useState } from 'react';
import { TimerCompanionStyle } from '../types';

/**
 * Authentic 3D mechanical split-flap unit.
 * When `val` changes, the top half physically hinges downward (-90deg) and the
 * incoming bottom half unfolds down (90deg -> 0deg) with perspective depth.
 */
const FlipUnit: React.FC<{ val: string; label: string; large?: boolean }> = ({
  val,
  label,
  large = false,
}) => {
  const prevRef = useRef(val);
  const [displayPair, setDisplayPair] = useState<{ prev: string; curr: string; tick: number }>({
    prev: val,
    curr: val,
    tick: 0,
  });

  useEffect(() => {
    if (val !== prevRef.current) {
      const oldVal = prevRef.current;
      prevRef.current = val;
      setDisplayPair((s) => ({ prev: oldVal, curr: val, tick: s.tick + 1 }));
    }
  }, [val]);

  const sizeCls = large
    ? 'w-24 h-28 sm:w-28 sm:h-32 md:w-32 md:h-36'
    : 'w-20 h-24 sm:w-24 sm:h-28';
  const fontCls = large ? 'text-5xl md:text-6xl' : 'text-4xl md:text-5xl';
  const isAnimating = displayPair.tick > 0 && displayPair.prev !== displayPair.curr;

  return (
    <div className="flex flex-col items-center gap-1.5">
      <div
        className={`relative ${sizeCls} rounded-xl border select-none overflow-hidden flip-stage shadow-lg`}
        style={{
          backgroundColor: 'var(--bg-canvas)',
          borderColor: 'var(--border-strong)',
          boxShadow: '0 10px 26px -10px rgba(0,0,0,0.65)',
        }}
      >
        {/* Static Top Half: shows incoming digit */}
        <div
          className="absolute inset-x-0 top-0 h-1/2 overflow-hidden flex items-end justify-center"
          style={{ backgroundColor: 'var(--bg-canvas)' }}
        >
          <span
            className={`font-mono-tabular ${fontCls} font-semibold tracking-tight leading-none translate-y-1/2`}
            style={{ color: 'var(--ink-primary)' }}
          >
            {displayPair.curr}
          </span>
        </div>

        {/* Static Bottom Half: holds previous digit until bottom flap lands */}
        <div
          className="absolute inset-x-0 bottom-0 h-1/2 overflow-hidden flex items-start justify-center"
          style={{ backgroundColor: 'var(--bg-subtle)' }}
        >
          <span
            className={`font-mono-tabular ${fontCls} font-semibold tracking-tight leading-none -translate-y-1/2`}
            style={{ color: 'var(--ink-primary)' }}
          >
            {isAnimating ? displayPair.prev : displayPair.curr}
          </span>
        </div>

        {/* Animated Top Flap: folds DOWN with previous digit */}
        {isAnimating && (
          <div
            key={`top-${displayPair.tick}`}
            className="absolute inset-x-0 top-0 h-1/2 overflow-hidden flex items-end justify-center flip-top-anim z-10"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderBottom: '1px solid rgba(0,0,0,0.35)',
            }}
          >
            <span
              className={`font-mono-tabular ${fontCls} font-semibold tracking-tight leading-none translate-y-1/2`}
              style={{ color: 'var(--ink-primary)' }}
            >
              {displayPair.prev}
            </span>
          </div>
        )}

        {/* Animated Bottom Flap: unfolds DOWN with new digit */}
        {isAnimating && (
          <div
            key={`bot-${displayPair.tick}`}
            className="absolute inset-x-0 bottom-0 h-1/2 overflow-hidden flex items-start justify-center flip-bottom-anim z-20"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              boxShadow: 'inset 0 4px 10px rgba(0,0,0,0.28)',
            }}
          >
            <span
              className={`font-mono-tabular ${fontCls} font-semibold tracking-tight leading-none -translate-y-1/2`}
              style={{ color: 'var(--ink-primary)' }}
            >
              {displayPair.curr}
            </span>
          </div>
        )}

        {/* Center mechanical hinge line & side pins */}
        <div
          className="absolute inset-x-0 top-1/2 h-[2px] -translate-y-1/2 z-30 opacity-65"
          style={{ backgroundColor: 'var(--bg-canvas)' }}
        />
        <div
          className="absolute inset-x-0 top-1/2 h-px z-30 opacity-45"
          style={{ backgroundColor: 'var(--accent)' }}
        />
        <span
          className="absolute left-1 top-1/2 -translate-y-1/2 w-1 h-2.5 rounded-sm z-30 opacity-60"
          style={{ backgroundColor: 'var(--accent)' }}
        />
        <span
          className="absolute right-1 top-1/2 -translate-y-1/2 w-1 h-2.5 rounded-sm z-30 opacity-60"
          style={{ backgroundColor: 'var(--accent)' }}
        />
      </div>

      <span className="text-[11px] font-mono-tabular tracking-wider" style={{ color: 'var(--accent)' }}>
        {label}
      </span>
    </div>
  );
};

export const FlipClockDisplay: React.FC<{ totalSeconds: number; large?: boolean }> = ({
  totalSeconds,
  large = false,
}) => {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;

  return (
    <div className="flex items-center justify-center gap-2 sm:gap-3">
      {hrs > 0 && (
        <>
          <FlipUnit val={String(hrs).padStart(2, '0')} label="HRS" large={large} />
          <span className="font-mono-tabular text-2xl sm:text-3xl font-semibold pb-5" style={{ color: 'var(--accent)' }}>
            :
          </span>
        </>
      )}
      <FlipUnit val={String(mins).padStart(2, '0')} label="MIN" large={large} />
      <span className="font-mono-tabular text-2xl sm:text-3xl font-semibold pb-5" style={{ color: 'var(--accent)' }}>
        :
      </span>
      <FlipUnit val={String(secs).padStart(2, '0')} label="SEC" large={large} />
    </div>
  );
};

/**
 * Surrounding progress / endless ring around the timer stage.
 * - Pomodoro: exact interval progress arc + glowing leading dot
 * - Stopwatch: endless continuous orbital sweep when running
 */
export const OrbitalTimerRing: React.FC<{
  mode: 'pomodoro' | 'stopwatch';
  running: boolean;
  progressRatio: number;
  size?: number;
  children: React.ReactNode;
}> = ({ mode, running, progressRatio, size = 340, children }) => {
  const strokeWidth = 5;
  const r = (size - strokeWidth * 2 - 12) / 2;
  const cx = size / 2;
  const cy = size / 2;
  const circumference = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(1, progressRatio));
  const dashOffset = circumference * (1 - clamped);
  const angleRad = (clamped * 360 - 90) * (Math.PI / 180);
  const dotX = cx + r * Math.cos(angleRad);
  const dotY = cy + r * Math.sin(angleRad);

  return (
    <div
      className="relative flex items-center justify-center mx-auto"
      style={{ width: size, height: size, maxWidth: '100%' }}
    >
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="absolute inset-0 w-full h-full pointer-events-none"
      >
        <defs>
          <filter id="ring-glow" x="-25%" y="-25%" width="150%" height="150%">
            <feGaussianBlur stdDeviation="3.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Subtle tick track */}
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          stroke="var(--ring-track)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={cx}
          cy={cy}
          r={r - 8}
          fill="none"
          stroke="var(--border-hairline)"
          strokeWidth="1"
          strokeDasharray="2 7"
          opacity="0.7"
        />

        {mode === 'pomodoro' ? (
          <>
            <circle
              cx={cx}
              cy={cy}
              r={r}
              fill="none"
              stroke="var(--accent)"
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              transform={`rotate(-90 ${cx} ${cy})`}
              filter="url(#ring-glow)"
              style={{ transition: 'stroke-dashoffset 600ms linear' }}
            />
            {clamped > 0.005 && (
              <circle
                cx={dotX}
                cy={dotY}
                r={5.5}
                fill="var(--accent-light)"
                filter="url(#ring-glow)"
                style={{ transition: 'cx 600ms linear, cy 600ms linear' }}
              />
            )}
          </>
        ) : (
          <g
            className="orbit-ring-spin"
            style={{
              transformOrigin: `${cx}px ${cy}px`,
              animationPlayState: running ? 'running' : 'paused',
            }}
          >
            <circle
              cx={cx}
              cy={cy}
              r={r}
              fill="none"
              stroke="var(--accent)"
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeDasharray={`${circumference * 0.26} ${circumference * 0.74}`}
              transform={`rotate(-90 ${cx} ${cy})`}
              filter="url(#ring-glow)"
              opacity={running ? 0.95 : 0.45}
            />
            <circle
              cx={cx}
              cy={cy - r}
              r={5}
              fill="var(--accent-light)"
              filter="url(#ring-glow)"
              opacity={running ? 1 : 0.5}
            />
          </g>
        )}
      </svg>

      <div className="relative z-10 flex flex-col items-center justify-center px-4 text-center">
        {children}
      </div>
    </div>
  );
};

/**
 * Polished animated companion graphics replacing the blocky pixel hourglass:
 * - 'hourglass': Smooth luminous crystal sandglass with continuous stream & particles
 * - 'desk': Cozy illustrated study lamp, steaming mug, and window rain
 * - 'orb': Minimal luminous orbital aura orb
 * - 'minimal': Hidden so only clock & ring render
 */
export const TimerCompanionScene: React.FC<{
  style: TimerCompanionStyle;
  running: boolean;
  progressRatio: number;
  size?: 'sm' | 'md' | 'lg';
}> = ({ style, running, progressRatio, size = 'md' }) => {
  if (style === 'minimal') return null;

  const px = size === 'lg' ? 124 : size === 'sm' ? 68 : 96;
  const clamped = Math.max(0.05, Math.min(0.95, progressRatio || 0.25));

  if (style === 'hourglass') {
    const topSandHeight = 32 * (1 - clamped);
    const botSandHeight = 32 * clamped;
    return (
      <div className="relative flex items-center justify-center shrink-0" style={{ width: px, height: px }}>
        <svg viewBox="0 0 120 120" className="w-full h-full">
          <defs>
            <linearGradient id="hg-glass" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="var(--ink-primary)" stopOpacity="0.22" />
              <stop offset="50%" stopColor="var(--accent)" stopOpacity="0.08" />
              <stop offset="100%" stopColor="var(--ink-primary)" stopOpacity="0.16" />
            </linearGradient>
            <linearGradient id="hg-sand" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent-light)" />
              <stop offset="100%" stopColor="var(--accent-deep)" />
            </linearGradient>
            <clipPath id="hg-top-clip">
              <path d="M34 22 C34 44, 56 54, 58 60 L62 60 C64 54, 86 44, 86 22 Z" />
            </clipPath>
            <clipPath id="hg-bot-clip">
              <path d="M58 60 C56 66, 34 76, 34 98 L86 98 C86 76, 64 66, 62 60 Z" />
            </clipPath>
          </defs>

          {/* Soft ambient halo */}
          <circle cx="60" cy="60" r="46" fill="var(--accent)" opacity={running ? 0.1 : 0.04} />

          {/* Outer glass bulbs */}
          <path
            d="M32 20 C32 45, 55 54, 57 60 C55 66, 32 75, 32 100 L88 100 C88 75, 65 66, 63 60 C65 54, 88 45, 88 20 Z"
            fill="url(#hg-glass)"
            stroke="var(--ink-secondary)"
            strokeWidth="1.8"
          />

          {/* Top sand mass */}
          <g clipPath="url(#hg-top-clip)">
            <rect
              x="30"
              y={58 - topSandHeight}
              width="60"
              height={topSandHeight + 4}
              fill="url(#hg-sand)"
              opacity="0.88"
              style={{ transition: 'y 500ms ease, height 500ms ease' }}
            />
          </g>

          {/* Falling luminous stream & particles */}
          {running && (
            <g>
              <line
                x1="60"
                y1="59"
                x2="60"
                y2="96"
                stroke="var(--accent-light)"
                strokeWidth="1.6"
                strokeDasharray="2 3"
                opacity="0.9"
              />
              <circle
                cx="60"
                cy="66"
                r="1.7"
                fill="var(--accent-light)"
                style={{ animation: 'sandDrop 900ms linear infinite' }}
              />
              <circle
                cx="59.4"
                cy="74"
                r="1.3"
                fill="var(--accent)"
                style={{ animation: 'sandDrop 1100ms linear 350ms infinite' }}
              />
            </g>
          )}

          {/* Bottom sand dune */}
          <g clipPath="url(#hg-bot-clip)">
            <path
              d={`M30 100 L30 ${98 - botSandHeight * 0.65} Q60 ${90 - botSandHeight * 1.15} 90 ${98 - botSandHeight * 0.65} L90 100 Z`}
              fill="url(#hg-sand)"
              style={{ transition: 'd 500ms ease' }}
            />
          </g>

          {/* Specular glass reflection */}
          <path d="M39 26 C39 39, 48 48, 54 53" fill="none" stroke="var(--ink-primary)" strokeWidth="1.2" opacity="0.35" strokeLinecap="round" />
          <path d="M39 93 C39 81, 47 73, 53 68" fill="none" stroke="var(--ink-primary)" strokeWidth="1.2" opacity="0.28" strokeLinecap="round" />

          {/* Brass/Accent Top & Bottom Caps */}
          <rect x="26" y="15" width="68" height="6" rx="3" fill="var(--bg-surface)" stroke="var(--accent)" strokeWidth="1.5" />
          <rect x="26" y="99" width="68" height="6" rx="3" fill="var(--bg-surface)" stroke="var(--accent)" strokeWidth="1.5" />
        </svg>
      </div>
    );
  }

  if (style === 'desk') {
    return (
      <div className="relative flex items-center justify-center shrink-0" style={{ width: px, height: px }}>
        <svg viewBox="0 0 120 120" className="w-full h-full">
          <defs>
            <linearGradient id="lamp-glow" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity={running ? 0.34 : 0.14} />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Twilight window with gentle rain */}
          <rect
            x="16"
            y="18"
            width="44"
            height="48"
            rx="5"
            fill="var(--bg-canvas)"
            stroke="var(--border-strong)"
            strokeWidth="1.4"
          />
          <line x1="38" y1="18" x2="38" y2="66" stroke="var(--border-hairline)" strokeWidth="1" />
          <line x1="16" y1="42" x2="60" y2="42" stroke="var(--border-hairline)" strokeWidth="1" />
          <circle cx="48" cy="28" r="4" fill="var(--accent-light)" opacity="0.75" />
          {running && (
            <g stroke="var(--accent)" strokeWidth="1" strokeLinecap="round">
              <line x1="25" y1="24" x2="22" y2="31" style={{ animation: 'rainStreak 1.3s linear infinite' }} />
              <line x1="34" y1="30" x2="31" y2="37" style={{ animation: 'rainStreak 1.1s linear 0.4s infinite' }} />
              <line x1="51" y1="46" x2="48" y2="53" style={{ animation: 'rainStreak 1.4s linear 0.2s infinite' }} />
            </g>
          )}

          {/* Warm desk lamp & cone of light */}
          <polygon points="84,36 58,92 108,92" fill="url(#lamp-glow)" />
          <path d="M96 92 L96 42 Q96 30 84 30" fill="none" stroke="var(--ink-secondary)" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M74 36 L94 36 L88 26 L79 26 Z" fill="var(--accent)" />
          <rect x="86" y="90" width="18" height="3.5" rx="1.5" fill="var(--ink-secondary)" />

          {/* Open book */}
          <path d="M24 88 Q38 83 48 88 L48 93 Q38 89 24 93 Z" fill="var(--bg-subtle)" stroke="var(--ink-secondary)" strokeWidth="1.2" />
          <path d="M48 88 Q58 83 72 88 L72 93 Q58 89 48 93 Z" fill="var(--bg-surface)" stroke="var(--ink-secondary)" strokeWidth="1.2" />

          {/* Steaming tea/coffee mug */}
          <rect x="73" y="79" width="12" height="13" rx="2" fill="var(--accent-soft)" stroke="var(--accent)" strokeWidth="1.2" />
          <path d="M85 82 C89 82, 89 89, 85 89" fill="none" stroke="var(--accent)" strokeWidth="1.2" />
          {running && (
            <g stroke="var(--accent-light)" strokeWidth="1.1" fill="none" strokeLinecap="round">
              <path d="M77 75 Q75 70 78 66" style={{ animation: 'steamFloat 2.1s ease-in-out infinite' }} />
              <path d="M81 76 Q83 71 80 67" style={{ animation: 'steamFloat 2.4s ease-in-out 0.6s infinite' }} />
            </g>
          )}

          {/* Desk surface line */}
          <line x1="12" y1="93" x2="108" y2="93" stroke="var(--border-strong)" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </div>
    );
  }

  // 'orb': Luminous breathing celestial orb
  return (
    <div className="relative flex items-center justify-center shrink-0" style={{ width: px, height: px }}>
      <svg viewBox="0 0 120 120" className="w-full h-full">
        <defs>
          <radialGradient id="orb-core" cx="45%" cy="40%" r="55%">
            <stop offset="0%" stopColor="var(--accent-light)" stopOpacity="0.95" />
            <stop offset="55%" stopColor="var(--accent)" stopOpacity="0.55" />
            <stop offset="100%" stopColor="var(--accent-deep)" stopOpacity="0.05" />
          </radialGradient>
        </defs>
        <g
          className="orbit-ring-spin"
          style={{
            transformOrigin: '60px 60px',
            animationDuration: '14s',
            animationPlayState: running ? 'running' : 'paused',
          }}
        >
          <ellipse
            cx="60"
            cy="60"
            rx="46"
            ry="20"
            fill="none"
            stroke="var(--accent)"
            strokeWidth="1.2"
            opacity="0.45"
            transform="rotate(-24 60 60)"
          />
          <circle cx="102" cy="42" r="2.5" fill="var(--accent-light)" />
        </g>
        <g
          className="orbit-ring-reverse"
          style={{
            transformOrigin: '60px 60px',
            animationPlayState: running ? 'running' : 'paused',
          }}
        >
          <ellipse
            cx="60"
            cy="60"
            rx="44"
            ry="18"
            fill="none"
            stroke="var(--ink-secondary)"
            strokeWidth="1"
            opacity="0.35"
            transform="rotate(32 60 60)"
          />
          <circle cx="23" cy="38" r="2" fill="var(--accent)" />
        </g>
        <circle
          cx="60"
          cy="60"
          r="24"
          fill="url(#orb-core)"
          style={{
            transformOrigin: '60px 60px',
            animation: running ? 'orbBreathe 4.2s ease-in-out infinite' : 'none',
          }}
        />
      </svg>
    </div>
  );
};
