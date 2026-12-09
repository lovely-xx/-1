import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Maximize2,
  Minimize2,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
} from 'lucide-react';
import { ActiveTimerState } from '../types';

interface DocPipWindow extends Window {
  document: Document;
}

interface DocumentPictureInPictureApi {
  requestWindow: (opts?: { width?: number; height?: number }) => Promise<DocPipWindow>;
}

export function useTimerPopoutController(
  timerState: ActiveTimerState,
  onToggleRun: () => void,
  onReset: () => void,
  defaultLabel: string
) {
  const [popoutActive, setPopoutActive] = useState(false);
  const [popoutError, setPopoutError] = useState('');
  const docPipRef = useRef<DocPipWindow | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const onToggleRunRef = useRef(onToggleRun);
  const onResetRef = useRef(onReset);
  onToggleRunRef.current = onToggleRun;
  onResetRef.current = onReset;

  const displaySeconds =
    timerState.mode === 'pomodoro'
      ? Math.max(0, timerState.targetSeconds - timerState.elapsedSeconds)
      : timerState.elapsedSeconds;

  const progressRatio =
    timerState.mode === 'pomodoro'
      ? Math.min(1, timerState.elapsedSeconds / Math.max(1, timerState.targetSeconds))
      : ((timerState.elapsedSeconds % 60) / 60);

  const hrs = Math.floor(displaySeconds / 3600);
  const mins = Math.floor((displaySeconds % 3600) / 60);
  const secs = displaySeconds % 60;
  const formattedClock =
    hrs > 0
      ? `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
      : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  const activeLabel = timerState.linkedLabel || defaultLabel || 'Deep Focus';

  // Live browser tab title countdown while running
  useEffect(() => {
    if (timerState.running) {
      const phaseTag =
        timerState.mode === 'pomodoro'
          ? timerState.phase === 'focus'
            ? 'Focus'
            : 'Break'
          : 'Timer';
      document.title = `${formattedClock} · ${phaseTag} — Mizan Sanctuary`;
    } else {
      document.title = 'Mizan Sanctuary — Daily Worship, Study & Life Workspace';
    }
    return () => {
      document.title = 'Mizan Sanctuary — Daily Worship, Study & Life Workspace';
    };
  }, [timerState.running, timerState.mode, timerState.phase, formattedClock]);

  // Paint live frame onto offscreen canvas (used for Video PiP fallback)
  const drawCanvasFrame = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const styles = getComputedStyle(document.documentElement);
    const bg = styles.getPropertyValue('--bg-canvas').trim() || '#09090d';
    const surface = styles.getPropertyValue('--bg-surface').trim() || '#111118';
    const accent = styles.getPropertyValue('--accent').trim() || '#d8b4fe';
    const ink = styles.getPropertyValue('--ink-primary').trim() || '#ffffff';
    const muted = styles.getPropertyValue('--ink-muted').trim() || '#8f89a6';
    const track = styles.getPropertyValue('--ring-track').trim() || '#262335';

    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle surface framing
    ctx.fillStyle = surface;
    ctx.beginPath();
    ctx.roundRect(14, 14, w - 28, h - 28, 20);
    ctx.fill();

    // Progress ring
    const cx = w / 2;
    const cy = h / 2 + 4;
    const r = 92;
    ctx.strokeStyle = track;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = accent;
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (timerState.mode === 'pomodoro') {
      ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + progressRatio * Math.PI * 2);
    } else {
      const start = ((Date.now() / 1200) % (Math.PI * 2)) - Math.PI / 2;
      ctx.arc(cx, cy, r, start, start + Math.PI * 0.65);
    }
    ctx.stroke();

    // Clock readout
    ctx.fillStyle = ink;
    ctx.font = '600 44px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(formattedClock, cx, cy - 2);

    // Phase label
    ctx.fillStyle = accent;
    ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
    const phaseLabel =
      timerState.mode === 'pomodoro'
        ? timerState.phase === 'focus'
          ? 'Pomodoro Focus'
          : 'Rest Break'
        : 'Stopwatch';
    ctx.fillText(timerState.running ? phaseLabel : `${phaseLabel} · Paused`, cx, cy + 34);

    // Task/Subject label at bottom
    ctx.fillStyle = muted;
    ctx.font = '500 13px "Plus Jakarta Sans", sans-serif';
    const clipped = activeLabel.length > 34 ? `${activeLabel.slice(0, 32)}…` : activeLabel;
    ctx.fillText(clipped, cx, h - 32);
  }, [timerState.mode, timerState.phase, timerState.running, progressRatio, formattedClock, activeLabel]);

  // Keep Document PiP DOM synced cleanly
  useEffect(() => {
    const pipWin = docPipRef.current;
    if (!pipWin || pipWin.closed) return;
    const doc = pipWin.document;
    const clockEl = doc.getElementById('mizan-pip-clock');
    const phaseEl = doc.getElementById('mizan-pip-phase');
    const labelEl = doc.getElementById('mizan-pip-label');
    const ringEl = doc.getElementById('mizan-pip-arc');
    const toggleBtn = doc.getElementById('mizan-pip-toggle');

    if (clockEl) clockEl.textContent = formattedClock;
    if (phaseEl) {
      phaseEl.textContent =
        timerState.mode === 'pomodoro'
          ? timerState.phase === 'focus'
            ? 'Pomodoro Focus'
            : 'Rest Break'
          : 'Stopwatch';
    }
    if (labelEl) labelEl.textContent = activeLabel;
    if (toggleBtn) toggleBtn.textContent = timerState.running ? 'Pause' : 'Start';
    if (ringEl) {
      const circ = 2 * Math.PI * 56;
      if (timerState.mode === 'pomodoro') {
        ringEl.setAttribute('stroke-dasharray', `${circ}`);
        ringEl.setAttribute('stroke-dashoffset', `${circ * (1 - progressRatio)}`);
      } else {
        ringEl.setAttribute('stroke-dasharray', `${circ * 0.28} ${circ * 0.72}`);
        ringEl.setAttribute('stroke-dashoffset', `${-((timerState.elapsedSeconds * 24) % circ)}`);
      }
    }
  }, [formattedClock, timerState.mode, timerState.phase, timerState.running, timerState.elapsedSeconds, progressRatio, activeLabel]);

  // Keep Canvas Video PiP updating smoothly while active
  useEffect(() => {
    if (!popoutActive || docPipRef.current) return;
    drawCanvasFrame();
    const id = window.setInterval(drawCanvasFrame, 250);
    return () => window.clearInterval(id);
  }, [popoutActive, drawCanvasFrame]);

  const closePopout = useCallback(async () => {
    if (docPipRef.current && !docPipRef.current.closed) {
      docPipRef.current.close();
    }
    docPipRef.current = null;
    if (document.pictureInPictureElement) {
      try {
        await document.exitPictureInPicture();
      } catch {
        // Ignore
      }
    }
    setPopoutActive(false);
  }, []);

  const openPopout = useCallback(async () => {
    setPopoutError('');
    if (popoutActive) {
      await closePopout();
      return;
    }

    const styles = getComputedStyle(document.documentElement);
    const bg = styles.getPropertyValue('--bg-canvas').trim() || '#09090d';
    const surface = styles.getPropertyValue('--bg-surface').trim() || '#111118';
    const accent = styles.getPropertyValue('--accent').trim() || '#d8b4fe';
    const ink = styles.getPropertyValue('--ink-primary').trim() || '#ffffff';
    const muted = styles.getPropertyValue('--ink-muted').trim() || '#8f89a6';
    const border = styles.getPropertyValue('--border-hairline').trim() || '#262335';
    const inkOnAccent = styles.getPropertyValue('--ink-on-accent').trim() || '#09090d';

    // 1. Try Document Picture-in-Picture API first (true interactive floating DOM window)
    const docPipApi = (window as unknown as { documentPictureInPicture?: DocumentPictureInPictureApi })
      .documentPictureInPicture;

    if (docPipApi?.requestWindow) {
      try {
        const pipWin = await docPipApi.requestWindow({ width: 320, height: 250 });
        docPipRef.current = pipWin;
        const doc = pipWin.document;
        doc.body.style.margin = '0';
        doc.body.style.background = bg;
        doc.body.style.color = ink;
        doc.body.style.fontFamily = '"Plus Jakarta Sans", system-ui, sans-serif';
        doc.body.style.display = 'flex';
        doc.body.style.alignItems = 'center';
        doc.body.style.justifyContent = 'center';
        doc.body.style.height = '100vh';
        doc.body.style.overflow = 'hidden';

        const circ = (2 * Math.PI * 56).toFixed(2);
        doc.body.innerHTML = `
          <div style="width:100%;height:100%;padding:16px;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:space-between;background:${surface};">
            <div id="mizan-pip-phase" style="font-size:11px;font-weight:600;color:${accent};letter-spacing:0.04em;"></div>
            <div style="position:relative;width:136px;height:136px;display:flex;align-items:center;justify-content:center;">
              <svg viewBox="0 0 136 136" style="position:absolute;inset:0;width:100%;height:100%;transform:rotate(-90deg);">
                <circle cx="68" cy="68" r="56" fill="none" stroke="${border}" stroke-width="5" />
                <circle id="mizan-pip-arc" cx="68" cy="68" r="56" fill="none" stroke="${accent}" stroke-width="5" stroke-linecap="round" stroke-dasharray="${circ}" stroke-dashoffset="0" style="transition:stroke-dashoffset 400ms linear;" />
              </svg>
              <div id="mizan-pip-clock" style="font-family:'JetBrains Mono',ui-monospace,monospace;font-size:28px;font-weight:600;font-variant-numeric:tabular-nums;"></div>
            </div>
            <div id="mizan-pip-label" style="font-size:11px;color:${muted};max-width:260px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;"></div>
            <div style="display:flex;gap:8px;">
              <button id="mizan-pip-toggle" style="padding:6px 14px;border-radius:8px;border:none;background:${accent};color:${inkOnAccent};font-size:12px;font-weight:600;cursor:pointer;"></button>
              <button id="mizan-pip-reset" style="padding:6px 12px;border-radius:8px;border:1px solid ${border};background:transparent;color:${ink};font-size:12px;cursor:pointer;">Reset</button>
            </div>
          </div>
        `;

        doc.getElementById('mizan-pip-toggle')?.addEventListener('click', () => onToggleRunRef.current());
        doc.getElementById('mizan-pip-reset')?.addEventListener('click', () => onResetRef.current());
        pipWin.addEventListener('pagehide', () => {
          docPipRef.current = null;
          setPopoutActive(false);
        });
        setPopoutActive(true);
        return;
      } catch {
        // Fallback to Canvas Video Picture-in-Picture when blocked in iframe or unsupported
        docPipRef.current = null;
      }
    }

    // 2. Canvas-Backed Video Picture-in-Picture Fallback (works across tabs & iframes without window.open)
    try {
      if (!canvasRef.current) {
        const c = document.createElement('canvas');
        c.width = 420;
        c.height = 300;
        canvasRef.current = c;
      }
      if (!videoRef.current) {
        const v = document.createElement('video');
        v.muted = true;
        v.playsInline = true;
        v.style.position = 'fixed';
        v.style.width = '1px';
        v.style.height = '1px';
        v.style.opacity = '0';
        v.style.pointerEvents = 'none';
        document.body.appendChild(v);
        v.addEventListener('leavepictureinpicture', () => {
          setPopoutActive(false);
        });
        videoRef.current = v;
      }

      drawCanvasFrame();
      const stream = canvasRef.current.captureStream(8);
      videoRef.current.srcObject = stream;
      await videoRef.current.play();
      await videoRef.current.requestPictureInPicture();
      setPopoutActive(true);
    } catch {
      setPopoutError('Picture-in-Picture is restricted in this browser frame. Live countdown remains active in your tab title and mini-timer.');
    }
  }, [popoutActive, closePopout, drawCanvasFrame]);

  useEffect(() => {
    return () => {
      if (docPipRef.current && !docPipRef.current.closed) {
        docPipRef.current.close();
      }
      if (videoRef.current && videoRef.current.parentNode) {
        videoRef.current.parentNode.removeChild(videoRef.current);
      }
    };
  }, []);

  return {
    popoutActive,
    popoutError,
    openPopout,
    closePopout,
  };
}

interface FloatingMiniTimerProps {
  timerState: ActiveTimerState;
  defaultLabel: string;
  popoutActive: boolean;
  onToggleRun: () => void;
  onReset: () => void;
  onOpenTimerView: () => void;
  onTogglePopout: () => void;
}

export const FloatingMiniTimer: React.FC<FloatingMiniTimerProps> = ({
  timerState,
  defaultLabel,
  popoutActive,
  onToggleRun,
  onReset,
  onOpenTimerView,
  onTogglePopout,
}) => {
  const [collapsed, setCollapsed] = useState(false);

  const displaySeconds =
    timerState.mode === 'pomodoro'
      ? Math.max(0, timerState.targetSeconds - timerState.elapsedSeconds)
      : timerState.elapsedSeconds;

  const progressRatio =
    timerState.mode === 'pomodoro'
      ? Math.min(1, timerState.elapsedSeconds / Math.max(1, timerState.targetSeconds))
      : 0.25;

  const hrs = Math.floor(displaySeconds / 3600);
  const mins = Math.floor((displaySeconds % 3600) / 60);
  const secs = displaySeconds % 60;
  const formattedClock =
    hrs > 0
      ? `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
      : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  const radius = 19;
  const circ = 2 * Math.PI * radius;
  const dashOffset = circ * (1 - progressRatio);
  const activeLabel = timerState.linkedLabel || defaultLabel || 'Focus Session';

  if (collapsed) {
    return (
      <div className="fixed bottom-5 right-5 z-40">
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border shadow-2xl cursor-pointer transition-transform hover:-translate-y-0.5"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-strong)',
            boxShadow: '0 14px 36px -8px rgba(0,0,0,0.75)',
          }}
        >
          <span className="font-mono-tabular text-sm font-semibold" style={{ color: 'var(--accent)' }}>
            {formattedClock}
          </span>
          <Maximize2 className="w-3.5 h-3.5" style={{ color: 'var(--ink-secondary)' }} />
        </button>
      </div>
    );
  }

  return (
    <div
      className="fixed bottom-5 right-5 z-40 w-[300px] rounded-2xl border p-3.5 space-y-3 shadow-2xl transition-all"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-strong)',
        boxShadow: '0 22px 48px -12px rgba(0,0,0,0.82)',
      }}
    >
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-3 min-w-0">
          {/* Mini Orbital / Progress Ring */}
          <div className="relative w-12 h-12 shrink-0 flex items-center justify-center">
            <svg viewBox="0 0 46 46" className="w-full h-full">
              <circle
                cx="23"
                cy="23"
                r={radius}
                fill="none"
                stroke="var(--ring-track)"
                strokeWidth="3.2"
              />
              {timerState.mode === 'pomodoro' ? (
                <circle
                  cx="23"
                  cy="23"
                  r={radius}
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  strokeDasharray={circ}
                  strokeDashoffset={dashOffset}
                  transform="rotate(-90 23 23)"
                />
              ) : (
                <circle
                  cx="23"
                  cy="23"
                  r={radius}
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  strokeDasharray={`${circ * 0.28} ${circ * 0.72}`}
                  className="orbit-ring-spin"
                  style={{
                    transformOrigin: '23px 23px',
                    animationPlayState: timerState.running ? 'running' : 'paused',
                  }}
                />
              )}
            </svg>
            <span className="absolute text-[9px] font-mono-tabular font-semibold" style={{ color: 'var(--accent)' }}>
              {timerState.mode === 'pomodoro' ? (timerState.phase === 'focus' ? 'FOC' : 'BRK') : 'RUN'}
            </span>
          </div>

          <div className="min-w-0">
            <div className="font-mono-tabular text-xl font-semibold leading-none tracking-tight">
              {formattedClock}
            </div>
            <div className="text-xs truncate mt-1" style={{ color: 'var(--ink-secondary)' }} title={activeLabel}>
              {activeLabel}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setCollapsed(true)}
          title="Minimize mini-timer"
          aria-label="Minimize mini-timer"
          className="p-1.5 rounded-lg opacity-65 hover:opacity-100 cursor-pointer"
        >
          <Minimize2 className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex items-center justify-between gap-1.5 pt-2 border-t" style={{ borderColor: 'var(--border-hairline)' }}>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleRun}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }}
          >
            {timerState.running ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            {timerState.running ? 'Pause' : 'Resume'}
          </button>
          <button
            type="button"
            onClick={onReset}
            title="Reset timer"
            aria-label="Reset timer"
            className="p-1.5 rounded-lg border cursor-pointer"
            style={{ borderColor: 'var(--border-hairline)', color: 'var(--ink-secondary)' }}
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onTogglePopout}
            title="Pop out floating window over browser tabs"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: popoutActive ? 'var(--bg-tint)' : 'var(--bg-canvas)',
              borderColor: popoutActive ? 'var(--border-strong)' : 'var(--border-hairline)',
              color: popoutActive ? 'var(--accent)' : 'var(--ink-secondary)',
            }}
          >
            <PictureInPicture2 className="w-3 h-3" />
            Pop Out
          </button>
          <button
            type="button"
            onClick={onOpenTimerView}
            title="Return to Focus Timer"
            className="p-1.5 rounded-lg border cursor-pointer"
            style={{ borderColor: 'var(--border-hairline)', color: 'var(--accent)' }}
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
