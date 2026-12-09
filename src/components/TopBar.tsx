import React, { useState } from 'react';
import { ChevronDown, Crosshair, Menu, Target, Timer } from 'lucide-react';
import { ActiveTimerState, FuturePlan, NavView, StudyChapter, StudySubject, StudySubtopic, TaskItem, UserProfile } from '../types';

interface TopBarProps {
  title: string;
  profile: UserProfile;
  plans: FuturePlan[];
  tasks: TaskItem[];
  subjects: StudySubject[];
  chapters: StudyChapter[];
  subtopics: StudySubtopic[];
  timerState: ActiveTimerState;
  onOpenMobileMenu: () => void;
  onSelectGoal: (goalId: string, goalTitle: string) => Promise<void>;
  onSelectFocusTask: (taskId: string, taskTitle: string, subtopicId?: string) => Promise<void>;
  onNavigate: (view: NavView) => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  title,
  profile,
  plans,
  tasks,
  subjects,
  chapters,
  subtopics,
  timerState,
  onOpenMobileMenu,
  onSelectGoal,
  onSelectFocusTask,
  onNavigate,
}) => {
  const [openMenu, setOpenMenu] = useState<'goal' | 'task' | null>(null);
  const [customGoal, setCustomGoal] = useState('');

  const openTasks = tasks.filter((t) => !t.completed);
  const activePlans = plans.filter((p) => p.status === 'active');

  const formatTimerMini = () => {
    const secs =
      timerState.mode === 'pomodoro'
        ? Math.max(0, timerState.targetSeconds - timerState.elapsedSeconds)
        : timerState.elapsedSeconds;
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  return (
    <header
      className="h-14 px-4 md:px-6 border-b flex items-center justify-between gap-4 shrink-0 relative z-20"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-hairline)',
      }}
    >
      {/* Left: Mobile Menu + View Title */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="md:hidden p-2 rounded-lg border cursor-pointer"
          style={{ borderColor: 'var(--border-hairline)', color: 'var(--accent)' }}
        >
          <Menu className="w-4 h-4" />
        </button>
        <h1 className="text-sm md:text-base font-semibold tracking-tight truncate">{title}</h1>
      </div>

      {/* Top-Right Corner: Long-Term Goal & Current Focus Task + Mini Timer */}
      <div className="flex items-center gap-2 shrink-0">
        {timerState.running && (
          <button
            type="button"
            onClick={() => onNavigate('timer')}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-mono-tabular font-semibold cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--ink-on-accent)',
            }}
          >
            <Timer className="w-3.5 h-3.5" />
            {formatTimerMini()}
          </button>
        )}

        {/* Pinned Long-Term Goal */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenMenu(openMenu === 'goal' ? null : 'goal')}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs transition-colors cursor-pointer max-w-[160px] lg:max-w-[210px]"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--ink-primary)',
            }}
            title={profile.pinnedGoalTitle || 'Pin long-term goal'}
          >
            <Target className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
            <span className="truncate font-medium">
              {profile.pinnedGoalTitle || 'Long-term goal'}
            </span>
            <ChevronDown className="w-3 h-3 shrink-0" style={{ color: 'var(--ink-muted)' }} />
          </button>

          {openMenu === 'goal' && (
            <div
              className="absolute right-0 mt-2 w-72 rounded-xl border p-3 z-40 shadow-lg space-y-2.5"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-strong)',
              }}
            >
              <div className="text-xs font-semibold" style={{ color: 'var(--accent)' }}>
                Top-Right Long-Term Goal
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!customGoal.trim()) return;
                  await onSelectGoal('custom', customGoal.trim());
                  setCustomGoal('');
                  setOpenMenu(null);
                }}
                className="flex gap-1.5"
              >
                <input
                  type="text"
                  value={customGoal}
                  onChange={(e) => setCustomGoal(e.target.value)}
                  placeholder="Type a goal..."
                  className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border outline-none"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--ink-primary)',
                  }}
                />
                <button
                  type="submit"
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }}
                >
                  Pin
                </button>
              </form>

              {activePlans.length > 0 && (
                <div className="space-y-1 max-h-40 overflow-y-auto pt-1 border-t" style={{ borderColor: 'var(--border-hairline)' }}>
                  <div className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                    Or pick from Life Plans
                  </div>
                  {activePlans.map((plan) => (
                    <button
                      key={plan.id}
                      type="button"
                      onClick={async () => {
                        await onSelectGoal(plan.id, plan.title);
                        setOpenMenu(null);
                      }}
                      className="w-full text-left px-2 py-1.5 rounded-md text-xs truncate cursor-pointer"
                      style={{
                        backgroundColor:
                          profile.pinnedGoalId === plan.id ? 'var(--bg-tint)' : 'transparent',
                        color: profile.pinnedGoalId === plan.id ? 'var(--accent)' : 'var(--ink-primary)',
                      }}
                    >
                      {plan.title}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Current Focus Task */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenMenu(openMenu === 'task' ? null : 'task')}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs transition-colors cursor-pointer max-w-[160px] lg:max-w-[220px]"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-strong)',
              color: 'var(--ink-primary)',
            }}
            title={profile.currentFocusTaskTitle || 'Select current focus task'}
          >
            <Crosshair className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
            <span className="truncate font-medium">
              {profile.currentFocusTaskTitle || 'Focus task'}
            </span>
            <ChevronDown className="w-3 h-3 shrink-0" style={{ color: 'var(--ink-muted)' }} />
          </button>

          {openMenu === 'task' && (
            <div
              className="absolute right-0 mt-2 w-72 rounded-xl border p-3 z-40 shadow-lg space-y-2"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-strong)',
              }}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold" style={{ color: 'var(--accent)' }}>
                  Current Focus Task
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onNavigate('timer');
                  }}
                  className="text-[11px] font-medium underline cursor-pointer"
                  style={{ color: 'var(--ink-secondary)' }}
                >
                  Open Timer
                </button>
              </div>
              {openTasks.length === 0 && subtopics.length === 0 ? (
                <p className="text-xs py-2" style={{ color: 'var(--ink-muted)' }}>
                  No open tasks or chapter subtopics yet.
                </p>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {openTasks.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-[10px] font-medium px-1" style={{ color: 'var(--ink-muted)' }}>
                        Tasks
                      </div>
                      {openTasks.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={async () => {
                            await onSelectFocusTask(t.id, t.title, t.linkedSubtopicId || '');
                            setOpenMenu(null);
                          }}
                          className="w-full text-left px-2.5 py-1.5 rounded-md text-xs truncate cursor-pointer flex items-center justify-between gap-2"
                          style={{
                            backgroundColor:
                              profile.currentFocusTaskId === t.id ? 'var(--bg-tint)' : 'transparent',
                            color: profile.currentFocusTaskId === t.id ? 'var(--accent)' : 'var(--ink-primary)',
                          }}
                        >
                          <span className="truncate">{t.title}</span>
                          {t.estimatedMinutes > 0 && (
                            <span className="text-[11px] font-mono-tabular shrink-0" style={{ color: 'var(--ink-muted)' }}>
                              {t.estimatedMinutes}m
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}

                  {subtopics.length > 0 && (
                    <div className="space-y-1 pt-1.5 border-t" style={{ borderColor: 'var(--border-hairline)' }}>
                      <div className="text-[10px] font-medium px-1" style={{ color: 'var(--ink-muted)' }}>
                        Chapter Subtopics
                      </div>
                      {subtopics.slice(0, 12).map((st) => {
                        const subj = subjects.find((s) => s.id === st.subjectId);
                        const ch = chapters.find((c) => c.id === st.chapterId);
                        const isPinned = profile.currentFocusSubtopicId === st.id;
                        return (
                          <button
                            key={st.id}
                            type="button"
                            onClick={async () => {
                              await onSelectFocusTask('', st.title, st.id);
                              setOpenMenu(null);
                            }}
                            className="w-full text-left px-2.5 py-1.5 rounded-md text-xs cursor-pointer flex items-center justify-between gap-2"
                            style={{
                              backgroundColor: isPinned ? 'var(--bg-tint)' : 'transparent',
                              color: isPinned ? 'var(--accent)' : 'var(--ink-primary)',
                            }}
                          >
                            <span className="truncate">{st.title}</span>
                            <span className="text-[10px] font-mono-tabular shrink-0" style={{ color: 'var(--ink-muted)' }}>
                              {subj ? subj.code || subj.title : ''}
                              {ch ? ` · Ch.${ch.chapterNumber || ch.title}` : ''}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
