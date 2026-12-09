import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  BellOff,
  CheckCircle2,
  Crosshair,
  Image as ImageIcon,
  Maximize2,
  Minimize2,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  Save,
  Settings2,
  Target,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import {
  ActiveTimerState,
  DailyStudyLog,
  StudyChapter,
  StudyDeadline,
  StudySubject,
  StudySubtopic,
  TimerAmbientType,
  TimerClockStyle,
  TimerCompanionStyle,
  UserProfile,
} from '../types';
import { updateTimerSettings } from '../services/workspaceDb';
import { clearLocalFocusGif, loadLocalFocusGif, saveLocalFocusGif } from '../utils/focusGifStorage';
import { FlipClockDisplay, OrbitalTimerRing, TimerCompanionScene } from './TimerVisuals';
import { TimerStatsAndReviews } from './TimerStatsAndReviews';

interface TimerViewProps {
  uid: string;
  profile: UserProfile;
  subjects: StudySubject[];
  chapters: StudyChapter[];
  subtopics: StudySubtopic[];
  deadlines: StudyDeadline[];
  studyLogs: DailyStudyLog[];
  timerState: ActiveTimerState;
  onUpdateTimerState: React.Dispatch<React.SetStateAction<ActiveTimerState>>;
  onLogSession: (
    mode: 'pomodoro' | 'stopwatch',
    minutes: number,
    label: string,
    subjectId?: string,
    subtopicId?: string
  ) => Promise<void>;
  popoutActive: boolean;
  popoutError: string;
  onTogglePopout: () => void;
  ambientType: TimerAmbientType;
  ambientVolume: number;
  soundEnabled: boolean;
  onChangeAmbient: (next: TimerAmbientType) => void;
  onChangeAmbientVolume: (vol: number) => void;
  onToggleSound: (enabled: boolean) => void;
}

const POMODORO_PRESETS = [15, 25, 45, 50, 60];

export const TimerView: React.FC<TimerViewProps> = ({
  uid,
  profile,
  subjects,
  chapters,
  subtopics,
  deadlines,
  studyLogs,
  timerState,
  onUpdateTimerState,
  onLogSession,
  popoutActive,
  popoutError,
  onTogglePopout,
  ambientType,
  ambientVolume,
  soundEnabled,
  onChangeAmbient,
  onChangeAmbientVolume,
  onToggleSound,
}) => {
  const [focusMins, setFocusMins] = useState(profile.pomodoroFocusMinutes || 25);
  const [breakMins, setBreakMins] = useState(profile.pomodoroBreakMinutes || 5);
  const [clockStyle, setClockStyle] = useState<TimerClockStyle>(
    profile.timerClockStyle || (profile.timerVisualMode === 'flip' ? 'flip' : 'digital')
  );
  const [companionStyle, setCompanionStyle] = useState<TimerCompanionStyle>(
    profile.timerCompanionStyle || 'hourglass'
  );
  const [gifUrlInput, setGifUrlInput] = useState(profile.focusGifUrl || '');
  const [localGifDataUrl, setLocalGifDataUrl] = useState('');
  const [gifDim, setGifDim] = useState(profile.focusGifDim ?? 62);
  const [showSettings, setShowSettings] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');

  // Full-Screen Focus Mode + Cursor Idle Detection
  const [focusMode, setFocusMode] = useState(false);
  const [cursorIdle, setCursorIdle] = useState(false);
  const idleTimeoutRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setFocusMins(profile.pomodoroFocusMinutes || 25);
    setBreakMins(profile.pomodoroBreakMinutes || 5);
    setClockStyle(
      profile.timerClockStyle || (profile.timerVisualMode === 'flip' ? 'flip' : 'digital')
    );
    setCompanionStyle(profile.timerCompanionStyle || 'hourglass');
    setGifUrlInput(profile.focusGifUrl || '');
    setGifDim(profile.focusGifDim ?? 62);
  }, [
    profile.pomodoroFocusMinutes,
    profile.pomodoroBreakMinutes,
    profile.timerClockStyle,
    profile.timerVisualMode,
    profile.timerCompanionStyle,
    profile.focusGifUrl,
    profile.focusGifDim,
  ]);

  useEffect(() => {
    let active = true;
    void loadLocalFocusGif(uid).then((dataUrl) => {
      if (active && dataUrl) setLocalGifDataUrl(dataUrl);
    });
    return () => {
      active = false;
    };
  }, [uid]);

  useEffect(() => {
    if (!focusMode) {
      setCursorIdle(false);
      return;
    }

    const resetIdle = () => {
      setCursorIdle(false);
      if (idleTimeoutRef.current) window.clearTimeout(idleTimeoutRef.current);
      idleTimeoutRef.current = window.setTimeout(() => {
        setCursorIdle(true);
      }, 2400);
    };

    resetIdle();
    window.addEventListener('mousemove', resetIdle);
    window.addEventListener('mousedown', resetIdle);
    window.addEventListener('keydown', resetIdle);
    window.addEventListener('touchstart', resetIdle);

    return () => {
      if (idleTimeoutRef.current) window.clearTimeout(idleTimeoutRef.current);
      window.removeEventListener('mousemove', resetIdle);
      window.removeEventListener('mousedown', resetIdle);
      window.removeEventListener('keydown', resetIdle);
      window.removeEventListener('touchstart', resetIdle);
    };
  }, [focusMode]);

  const enterFocusMode = async () => {
    setFocusMode(true);
    try {
      if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Fullscreen API may be restricted in iframe; overlay still works seamlessly
    }
  };

  const exitFocusMode = async () => {
    setFocusMode(false);
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore
    }
  };

  // Keyboard shortcuts: Space to start/pause, F to toggle fullscreen focus mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        onUpdateTimerState((prev) => ({ ...prev, running: !prev.running }));
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        if (focusMode) void exitFocusMode();
        else void enterFocusMode();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [focusMode, onUpdateTimerState]);

  const displaySeconds =
    timerState.mode === 'pomodoro'
      ? Math.max(0, timerState.targetSeconds - timerState.elapsedSeconds)
      : timerState.elapsedSeconds;

  const progressRatio =
    timerState.mode === 'pomodoro'
      ? Math.min(1, timerState.elapsedSeconds / Math.max(1, timerState.targetSeconds))
      : Math.min(1, (timerState.elapsedSeconds % 3600) / 3600);

  const switchMode = (mode: 'pomodoro' | 'stopwatch') => {
    onUpdateTimerState((prev) => ({
      ...prev,
      mode,
      phase: 'focus',
      running: false,
      elapsedSeconds: 0,
      targetSeconds: mode === 'pomodoro' ? focusMins * 60 : 0,
    }));
  };

  const handleSaveSession = async () => {
    const mins = Math.max(1, Math.round(timerState.elapsedSeconds / 60));
    const label = timerState.linkedLabel || profile.currentFocusTaskTitle || 'Focus Session';
    const subtopicId = timerState.linkedSubtopicId || undefined;
    await onLogSession(
      timerState.mode,
      mins,
      label,
      timerState.linkedSubjectId || undefined,
      subtopicId
    );
    setSavedNotice(`Logged ${mins}m to your Study Stats & Calendar.`);
    onUpdateTimerState((prev) => ({
      ...prev,
      running: false,
      elapsedSeconds: 0,
      linkedSubtopicId: undefined,
    }));
    if (focusMode) {
      void exitFocusMode();
    }
    window.setTimeout(() => setSavedNotice(''), 3500);
  };

  const persistSettings = async (
    nextFocus: number,
    nextBreak: number,
    nextClock: TimerClockStyle,
    nextCompanion: TimerCompanionStyle,
    nextGifUrl = gifUrlInput,
    nextDim = gifDim
  ) => {
    setFocusMins(nextFocus);
    setBreakMins(nextBreak);
    setClockStyle(nextClock);
    setCompanionStyle(nextCompanion);
    setGifUrlInput(nextGifUrl);
    setGifDim(nextDim);

    await updateTimerSettings(
      uid,
      nextFocus,
      nextBreak,
      nextClock === 'flip' ? 'flip' : 'pixel',
      {
        timerClockStyle: nextClock,
        timerCompanionStyle: nextCompanion,
        focusGifUrl: nextGifUrl,
        focusGifDim: nextDim,
        timerSoundEnabled: soundEnabled,
        timerAmbientType: ambientType,
      }
    );

    if (timerState.mode === 'pomodoro' && !timerState.running) {
      onUpdateTimerState((prev) => ({
        ...prev,
        targetSeconds: (prev.phase === 'focus' ? nextFocus : nextBreak) * 60,
        elapsedSeconds: 0,
      }));
    }
  };

  const handleUploadGif = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const dataUrl = await saveLocalFocusGif(uid, file);
    setLocalGifDataUrl(dataUrl);
    setSavedNotice('Custom focus background saved.');
    window.setTimeout(() => setSavedNotice(''), 2500);
  };

  const handleClearGif = async () => {
    setLocalGifDataUrl('');
    setGifUrlInput('');
    await clearLocalFocusGif(uid);
    await persistSettings(focusMins, breakMins, clockStyle, companionStyle, '', gifDim);
  };

  const handleFocusSuggestedTopic = (st: StudySubtopic) => {
    onUpdateTimerState((prev) => ({
      ...prev,
      phase: 'focus',
      running: true,
      elapsedSeconds: 0,
      targetSeconds: prev.mode === 'pomodoro' ? focusMins * 60 : 0,
      linkedLabel: st.title,
      linkedSubjectId: st.subjectId,
      linkedSubtopicId: st.id,
    }));
  };

  const hrs = Math.floor(displaySeconds / 3600);
  const mins = Math.floor((displaySeconds % 3600) / 60);
  const secs = displaySeconds % 60;
  const formattedClock =
    hrs > 0
      ? `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
      : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  const activeGifBackdrop = localGifDataUrl || gifUrlInput.trim();

  // Full-Screen Focus Mode Overlay with optional Custom Animated GIF Background
  if (focusMode) {
    return (
      <div
        className={`fixed inset-0 z-50 flex flex-col items-center justify-between p-6 md:p-12 select-none overflow-hidden ${
          cursorIdle ? 'cursor-none' : ''
        }`}
        style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--ink-primary)' }}
      >
        {/* Optional Custom GIF Background + Dim Scrim */}
        {activeGifBackdrop && (
          <>
            <img
              src={activeGifBackdrop}
              alt="Custom focus backdrop"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover pointer-events-none"
            />
            <div
              className="absolute inset-0 pointer-events-none"
              style={{ backgroundColor: `rgba(9, 9, 13, ${gifDim / 100})` }}
            />
          </>
        )}

        {/* Top Bar: Goals always stay visible; Exit button fades when cursor goes idle */}
        <div className="relative z-10 w-full max-w-5xl flex items-start justify-between gap-4">
          <div className="space-y-1">
            {profile.pinnedGoalTitle && (
              <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--accent)' }}>
                <Target
                  className={`w-3.5 h-3.5 transition-opacity duration-500 ${
                    cursorIdle ? 'opacity-0' : 'opacity-100'
                  }`}
                />
                <span className="font-medium">Goal: {profile.pinnedGoalTitle}</span>
              </div>
            )}
            <div className="flex items-center gap-2 text-base md:text-lg font-semibold">
              <Crosshair
                className={`w-4 h-4 transition-opacity duration-500 ${
                  cursorIdle ? 'opacity-0' : 'opacity-100'
                }`}
                style={{ color: 'var(--accent)' }}
              />
              <span>{timerState.linkedLabel || profile.currentFocusTaskTitle || 'Deep Focus'}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void exitFocusMode()}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium cursor-pointer transition-opacity duration-500 ${
              cursorIdle ? 'opacity-0 pointer-events-none' : 'opacity-100'
            }`}
            style={{
              backgroundColor: 'rgba(17, 17, 24, 0.72)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--ink-secondary)',
            }}
          >
            <Minimize2 className="w-4 h-4" />
            Exit Focus
          </button>
        </div>

        {/* Center Stage: Surrounding Ring + Visual Companion + 3D Flip or Digital Clock */}
        <div className="relative z-10 flex items-center justify-center w-full max-w-2xl">
          <OrbitalTimerRing
            mode={timerState.mode}
            running={timerState.running}
            progressRatio={progressRatio}
            size={430}
          >
            <div className="flex flex-col items-center gap-4">
              <TimerCompanionScene
                style={companionStyle}
                running={timerState.running}
                progressRatio={progressRatio}
                size="md"
              />
              {clockStyle === 'flip' ? (
                <FlipClockDisplay totalSeconds={displaySeconds} large={companionStyle === 'minimal'} />
              ) : (
                <div className="font-mono-tabular text-6xl md:text-7xl font-semibold tracking-tight">
                  {formattedClock}
                </div>
              )}
              <div className="text-xs font-mono-tabular" style={{ color: 'var(--accent)' }}>
                {timerState.mode === 'pomodoro'
                  ? timerState.phase === 'focus'
                    ? 'Focus Interval'
                    : 'Rest Break'
                  : 'Endless Stopwatch'}
              </div>
            </div>
          </OrbitalTimerRing>
        </div>

        {/* Bottom Controls: Fade away completely when cursor is idle */}
        <div
          className={`relative z-10 flex flex-wrap items-center justify-center gap-3 transition-opacity duration-500 ${
            cursorIdle ? 'opacity-0 pointer-events-none' : 'opacity-100'
          }`}
        >
          <button
            type="button"
            onClick={() => onUpdateTimerState((prev) => ({ ...prev, running: !prev.running }))}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg text-sm font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }}
          >
            {timerState.running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            {timerState.running ? 'Pause' : 'Start'}
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateTimerState((prev) => ({ ...prev, running: false, elapsedSeconds: 0 }))
            }
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-sm font-medium border cursor-pointer"
            style={{
              backgroundColor: 'rgba(17, 17, 24, 0.72)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--ink-primary)',
            }}
          >
            <RotateCcw className="w-4 h-4" />
            Reset
          </button>
          {(timerState.elapsedSeconds >= 30 ||
            (timerState.linkedSubtopicId && timerState.elapsedSeconds >= 1)) && (
            <button
              type="button"
              onClick={() => void handleSaveSession()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-sm font-medium border cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-strong)',
                color: 'var(--accent)',
              }}
            >
              <Save className="w-4 h-4" />
              Finish &amp; Log
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto p-5 md:p-8 space-y-8">
      {/* Top Toolbar: Mode, Clock Type, Companion Style, Pop-Out & Fullscreen */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex items-center gap-1 p-1 rounded-lg border"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
        >
          <button
            type="button"
            onClick={() => switchMode('pomodoro')}
            className="px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-colors whitespace-nowrap"
            style={
              timerState.mode === 'pomodoro'
                ? { backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }
                : { color: 'var(--ink-secondary)' }
            }
          >
            Pomodoro
          </button>
          <button
            type="button"
            onClick={() => switchMode('stopwatch')}
            className="px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-colors whitespace-nowrap"
            style={
              timerState.mode === 'stopwatch'
                ? { backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }
                : { color: 'var(--ink-secondary)' }
            }
          >
            Stopwatch
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Clock Style Toggle */}
          <div
            className="inline-flex items-center gap-1 p-1 rounded-lg border"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
          >
            <button
              type="button"
              onClick={() => void persistSettings(focusMins, breakMins, 'flip', companionStyle)}
              className="px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap"
              style={
                clockStyle === 'flip'
                  ? { backgroundColor: 'var(--bg-tint)', color: 'var(--accent)' }
                  : { color: 'var(--ink-muted)' }
              }
            >
              Flip Clock
            </button>
            <button
              type="button"
              onClick={() => void persistSettings(focusMins, breakMins, 'digital', companionStyle)}
              className="px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap"
              style={
                clockStyle === 'digital'
                  ? { backgroundColor: 'var(--bg-tint)', color: 'var(--accent)' }
                  : { color: 'var(--ink-muted)' }
              }
            >
              Digital
            </button>
          </div>

          {/* Companion Graphic Selector */}
          <select
            value={companionStyle}
            onChange={(e) =>
              void persistSettings(
                focusMins,
                breakMins,
                clockStyle,
                e.target.value as TimerCompanionStyle
              )
            }
            aria-label="Visual companion scene"
            className="px-2.5 py-1.5 text-xs rounded-lg border outline-none cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--ink-primary)',
            }}
          >
            <option value="hourglass">Glass Hourglass</option>
            <option value="desk">Cozy Study Desk</option>
            <option value="orb">Luminous Orb</option>
            <option value="minimal">Clock Only</option>
          </select>

          <button
            type="button"
            onClick={onTogglePopout}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: popoutActive ? 'var(--bg-tint)' : 'var(--bg-surface)',
              borderColor: popoutActive ? 'var(--border-strong)' : 'var(--border-hairline)',
              color: popoutActive ? 'var(--accent)' : 'var(--ink-primary)',
            }}
            title="Pop out floating window over browser tabs"
          >
            <PictureInPicture2 className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
            {popoutActive ? 'Popped Out' : 'Pop Out'}
          </button>

          <button
            type="button"
            onClick={() => void enterFocusMode()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: 'var(--bg-tint)',
              borderColor: 'var(--border-strong)',
              color: 'var(--accent)',
            }}
          >
            <Maximize2 className="w-3.5 h-3.5" />
            Focus Mode
          </button>

          <button
            type="button"
            onClick={() => setShowSettings((s) => !s)}
            className="p-2 rounded-lg border cursor-pointer"
            style={{
              backgroundColor: showSettings ? 'var(--bg-tint)' : 'var(--bg-surface)',
              borderColor: showSettings ? 'var(--border-strong)' : 'var(--border-hairline)',
            }}
            title="Timer durations & custom GIF backdrop"
            aria-label="Timer settings"
          >
            <Settings2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {popoutError && (
        <div
          className="rounded-xl border px-4 py-2.5 text-xs"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
            color: 'var(--ink-secondary)',
          }}
        >
          {popoutError}
        </div>
      )}

      {/* Expandable Duration & Fullscreen GIF Settings */}
      {showSettings && (
        <div
          className="rounded-2xl border p-5 space-y-5"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-strong)' }}
        >
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--ink-secondary)' }}>
                Pomodoro Focus (minutes)
              </label>
              <input
                type="number"
                min={1}
                max={180}
                value={focusMins}
                onChange={(e) =>
                  void persistSettings(
                    Math.max(1, Number(e.target.value) || 25),
                    breakMins,
                    clockStyle,
                    companionStyle
                  )
                }
                className="w-full px-3 py-1.5 text-sm rounded-lg border font-mono-tabular outline-none"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--ink-secondary)' }}>
                Break Duration (minutes)
              </label>
              <input
                type="number"
                min={1}
                max={60}
                value={breakMins}
                onChange={(e) =>
                  void persistSettings(
                    focusMins,
                    Math.max(1, Number(e.target.value) || 5),
                    clockStyle,
                    companionStyle
                  )
                }
                className="w-full px-3 py-1.5 text-sm rounded-lg border font-mono-tabular outline-none"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
              />
            </div>
          </div>

          {/* Custom GIF Backdrop for Fullscreen Focus Mode */}
          <div className="pt-4 border-t space-y-3" style={{ borderColor: 'var(--border-hairline)' }}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                  Fullscreen Focus Custom GIF Backdrop
                </div>
                <p className="text-[11px] mt-0.5" style={{ color: 'var(--ink-muted)' }}>
                  Upload a GIF from your device or paste an HTTPS GIF link to animate behind Fullscreen Focus Mode.
                </p>
              </div>
              {activeGifBackdrop && (
                <button
                  type="button"
                  onClick={() => void handleClearGif()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] cursor-pointer"
                  style={{ borderColor: 'var(--border-hairline)', color: 'var(--ink-secondary)' }}
                >
                  <Trash2 className="w-3 h-3" />
                  Clear Backdrop
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/gif,image/webp,image/png,image/jpeg"
                onChange={(e) => void handleUploadGif(e)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--accent)',
                }}
              >
                <Upload className="w-3.5 h-3.5" />
                Upload GIF
              </button>

              <input
                type="url"
                value={gifUrlInput}
                onChange={(e) => setGifUrlInput(e.target.value)}
                onBlur={() =>
                  void persistSettings(
                    focusMins,
                    breakMins,
                    clockStyle,
                    companionStyle,
                    gifUrlInput,
                    gifDim
                  )
                }
                placeholder="Or paste https://... GIF URL"
                className="flex-1 min-w-[200px] px-3 py-1.5 text-xs rounded-lg border outline-none"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
              />
            </div>

            {activeGifBackdrop && (
              <div className="flex flex-wrap items-center gap-4 pt-1">
                <img
                  src={activeGifBackdrop}
                  alt="Focus GIF preview"
                  referrerPolicy="no-referrer"
                  className="w-24 h-14 rounded-lg object-cover border"
                  style={{ borderColor: 'var(--border-hairline)' }}
                />
                <label className="flex-1 min-w-[180px] space-y-1 text-xs">
                  <div className="flex justify-between">
                    <span style={{ color: 'var(--ink-secondary)' }}>Background Scrim Dim</span>
                    <span className="font-mono-tabular" style={{ color: 'var(--accent)' }}>
                      {gifDim}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={15}
                    max={85}
                    value={gifDim}
                    onChange={(e) =>
                      void persistSettings(
                        focusMins,
                        breakMins,
                        clockStyle,
                        companionStyle,
                        gifUrlInput,
                        Number(e.target.value)
                      )
                    }
                    className="w-full accent-[var(--accent)] cursor-pointer"
                  />
                </label>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Elevated Main Focus Stage (Pops Out Visually) */}
      <div
        className="relative rounded-3xl border p-6 sm:p-8 md:p-10 flex flex-col items-center gap-6 overflow-hidden shadow-2xl"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: timerState.running ? 'var(--border-strong)' : 'var(--border-hairline)',
          boxShadow: timerState.running
            ? '0 28px 64px -18px rgba(0,0,0,0.85), 0 0 42px -16px var(--accent)'
            : '0 24px 52px -18px rgba(0,0,0,0.75)',
        }}
      >
        {/* Subtle radial glow behind stage */}
        <div
          className="absolute -top-24 left-1/2 -translate-x-1/2 w-96 h-96 rounded-full pointer-events-none opacity-15 blur-3xl"
          style={{ backgroundColor: 'var(--accent)' }}
        />

        {/* Phase Header + Quick Pomodoro Preset Chips */}
        <div className="relative z-10 flex flex-wrap items-center justify-center gap-3">
          <span className="text-xs font-semibold tracking-wide" style={{ color: 'var(--accent)' }}>
            {timerState.mode === 'pomodoro'
              ? timerState.phase === 'focus'
                ? `Focus Interval · ${focusMins}m`
                : `Rest Break · ${breakMins}m`
              : 'Open Stopwatch'}
          </span>

          {timerState.mode === 'pomodoro' && !timerState.running && (
            <div className="flex items-center gap-1">
              {POMODORO_PRESETS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() =>
                    void persistSettings(m, breakMins, clockStyle, companionStyle)
                  }
                  className="px-2 py-0.5 rounded-md text-[11px] font-mono-tabular border cursor-pointer transition-colors"
                  style={
                    focusMins === m
                      ? {
                          backgroundColor: 'var(--bg-tint)',
                          borderColor: 'var(--border-strong)',
                          color: 'var(--accent)',
                        }
                      : {
                          backgroundColor: 'var(--bg-canvas)',
                          borderColor: 'var(--border-hairline)',
                          color: 'var(--ink-muted)',
                        }
                  }
                >
                  {m}m
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Surrounding Ring + Visual Companion + Real 3D Flip Clock */}
        <div className="relative z-10 w-full flex items-center justify-center">
          <OrbitalTimerRing
            mode={timerState.mode}
            running={timerState.running}
            progressRatio={progressRatio}
            size={380}
          >
            <div className="flex flex-col items-center gap-3">
              <TimerCompanionScene
                style={companionStyle}
                running={timerState.running}
                progressRatio={progressRatio}
                size="md"
              />

              {clockStyle === 'flip' ? (
                <FlipClockDisplay totalSeconds={displaySeconds} />
              ) : (
                <div className="text-center">
                  <div className="font-mono-tabular text-5xl sm:text-6xl font-semibold tracking-tight">
                    {formattedClock}
                  </div>
                </div>
              )}

              <div className="text-[11px] font-mono-tabular" style={{ color: 'var(--ink-muted)' }}>
                {timerState.running
                  ? timerState.mode === 'stopwatch'
                    ? 'Running endlessly'
                    : 'Focusing now'
                  : 'Ready · Space to start'}
              </div>
            </div>
          </OrbitalTimerRing>
        </div>

        {/* Link Session to Task or Study Subject */}
        <div className="relative z-10 w-full max-w-lg grid sm:grid-cols-2 gap-2.5">
          <input
            type="text"
            value={timerState.linkedLabel}
            onChange={(e) =>
              onUpdateTimerState((prev) => ({ ...prev, linkedLabel: e.target.value }))
            }
            placeholder={profile.currentFocusTaskTitle || 'Session label...'}
            className="px-3 py-2 text-xs rounded-lg border outline-none"
            style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
          />
          <select
            value={timerState.linkedSubjectId}
            onChange={(e) =>
              onUpdateTimerState((prev) => ({ ...prev, linkedSubjectId: e.target.value }))
            }
            className="px-3 py-2 text-xs rounded-lg border outline-none cursor-pointer"
            style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
          >
            <option value="">No subject linked</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code ? `${s.code} · ${s.title}` : s.title}
              </option>
            ))}
          </select>
        </div>

        {/* Linked Subtopic Notice */}
        {timerState.linkedSubtopicId && (
          <div
            className="relative z-10 flex items-center gap-2 text-xs font-medium"
            style={{ color: 'var(--accent)' }}
          >
            <span>Reviewing Subtopic: {timerState.linkedLabel}</span>
            <button
              type="button"
              onClick={() =>
                onUpdateTimerState((prev) => ({ ...prev, linkedSubtopicId: undefined }))
              }
              className="opacity-70 hover:opacity-100 cursor-pointer px-1"
              title="Unlink review subtopic"
            >
              ×
            </button>
          </div>
        )}

        {/* Transport Controls */}
        <div className="relative z-10 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() =>
              onUpdateTimerState((prev) => ({ ...prev, running: !prev.running }))
            }
            className="inline-flex items-center gap-2 px-7 py-2.5 rounded-xl text-sm font-semibold cursor-pointer shadow-lg transition-transform active:scale-[0.98]"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }}
          >
            {timerState.running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            {timerState.running ? 'Pause' : 'Start'}
          </button>

          <button
            type="button"
            onClick={() =>
              onUpdateTimerState((prev) => ({
                ...prev,
                running: false,
                elapsedSeconds: 0,
              }))
            }
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-medium border cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--ink-primary)',
            }}
          >
            <RotateCcw className="w-4 h-4" />
            Reset
          </button>

          {(timerState.elapsedSeconds >= 30 ||
            (timerState.linkedSubtopicId && timerState.elapsedSeconds >= 1)) && (
            <button
              type="button"
              onClick={() => void handleSaveSession()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-medium border cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-strong)',
                color: 'var(--accent)',
              }}
            >
              <Save className="w-4 h-4" />
              {timerState.linkedSubtopicId ? 'Finish & Log Review' : 'Log Session'}
            </button>
          )}
        </div>

        {/* Ambient Rain/Noise & Completion Chime Strip */}
        <div
          className="relative z-10 w-full max-w-xl pt-4 border-t flex flex-wrap items-center justify-between gap-3 text-xs"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 mr-1" style={{ color: 'var(--ink-muted)' }}>
              <Volume2 className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              Ambient:
            </span>
            {(
              [
                ['off', 'Off'],
                ['rain', 'Rain'],
                ['brown', 'Brown Noise'],
                ['pink', 'Pink Noise'],
              ] as Array<[TimerAmbientType, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => onChangeAmbient(key)}
                className="px-2.5 py-1 rounded-md text-[11px] font-medium border cursor-pointer transition-colors"
                style={
                  ambientType === key
                    ? {
                        backgroundColor: 'var(--bg-tint)',
                        borderColor: 'var(--border-strong)',
                        color: 'var(--accent)',
                      }
                    : {
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-hairline)',
                        color: 'var(--ink-secondary)',
                      }
                }
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3">
            {ambientType !== 'off' && (
              <input
                type="range"
                min={0.05}
                max={1}
                step={0.05}
                value={ambientVolume}
                onChange={(e) => onChangeAmbientVolume(Number(e.target.value))}
                aria-label="Ambient volume"
                className="w-20 accent-[var(--accent)] cursor-pointer"
              />
            )}

            <button
              type="button"
              onClick={() => onToggleSound(!soundEnabled)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer"
              style={{
                backgroundColor: soundEnabled ? 'var(--bg-tint)' : 'var(--bg-canvas)',
                borderColor: soundEnabled ? 'var(--border-strong)' : 'var(--border-hairline)',
                color: soundEnabled ? 'var(--accent)' : 'var(--ink-muted)',
              }}
              title="Toggle completion chime"
            >
              {soundEnabled ? <Bell className="w-3 h-3" /> : <BellOff className="w-3 h-3" />}
              {soundEnabled ? 'Chime On' : 'Chime Off'}
            </button>
          </div>
        </div>

        {savedNotice && (
          <div className="relative z-10 inline-flex items-center gap-2 text-xs font-medium" style={{ color: 'var(--accent)' }}>
            <CheckCircle2 className="w-4 h-4" />
            {savedNotice}
          </div>
        )}
      </div>

      {/* Suggested SM-2 Topics & Subject Focus Time Stats */}
      <TimerStatsAndReviews
        studyLogs={studyLogs}
        subjects={subjects}
        chapters={chapters}
        subtopics={subtopics}
        deadlines={deadlines}
        activeSubtopicId={timerState.linkedSubtopicId}
        onFocusReviewSubtopic={handleFocusSuggestedTopic}
      />
    </div>
  );
};
