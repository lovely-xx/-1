import { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { AuthView } from './components/AuthView';
import { CalendarView } from './components/CalendarView';
import { DutiesView } from './components/DutiesView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HomeView } from './components/HomeView';
import { JournalHabitsView } from './components/JournalHabitsView';
import { LifeView } from './components/LifeView';
import { MediaView } from './components/MediaView';
import { PartnerReportView } from './components/PartnerReportView';
import { Sidebar } from './components/Sidebar';
import { StudyView } from './components/StudyView';
import { SubtopicReviewModal } from './components/SubtopicReviewModal';
import { TasksView } from './components/TasksView';
import { TimerView } from './components/TimerView';
import { TopBar } from './components/TopBar';
import { FloatingMiniTimer, useTimerPopoutController } from './components/FloatingTimerPopout';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  DEFAULT_CUSTOM_EMOTIONS,
  ensureUserInitialized,
  logFocusSessionToCalendar,
  updateCurrentFocusTask,
  updatePinnedGoal,
  updateTimerSettings,
  updateUserTheme,
} from './services/workspaceDb';
import { playCompletionChime, setAmbientSound, stopAllTimerAudio } from './utils/timerAudio';
import {
  ActiveTimerState,
  DailyStudyLog,
  DutyGoal,
  DutyLog,
  FandomHub,
  FuturePlan,
  HabitItem,
  JournalEntry,
  LapseLog,
  MediaItem,
  NavView,
  StudyChapter,
  StudyDeadline,
  StudySubject,
  StudySubtopic,
  TaskFolder,
  TaskItem,
  ThemePreference,
  TimerAmbientType,
  UserProfile,
} from './types';
import { todayStr } from './utils/date';

const DEFAULT_PROFILE: UserProfile = {
  ownerId: '',
  displayName: 'Friend',
  themePreference: 'purple-black',
  pinnedGoalId: '',
  pinnedGoalTitle: '',
  currentFocusTaskId: '',
  currentFocusTaskTitle: '',
  partnerName: '',
  partnerContact: '',
  prayerStreakGoal: 30,
  pomodoroFocusMinutes: 25,
  pomodoroBreakMinutes: 5,
  timerVisualMode: 'pixel',
  customEmotions: DEFAULT_CUSTOM_EMOTIONS,
  lastQuranDate: '',
  ramadanMode: false,
};

function WorkspaceApp() {
  const [hashPath, setHashPath] = useState(() => window.location.hash);
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [localTheme, setLocalTheme] = useState<ThemePreference>('purple-black');

  // Navigation
  const [activeView, setActiveView] = useState<NavView>('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Synced Firestore collections
  const [profile, setProfile] = useState<UserProfile>(DEFAULT_PROFILE);
  const [folders, setFolders] = useState<TaskFolder[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [subjects, setSubjects] = useState<StudySubject[]>([]);
  const [chapters, setChapters] = useState<StudyChapter[]>([]);
  const [subtopics, setSubtopics] = useState<StudySubtopic[]>([]);
  const [studyDeadlines, setStudyDeadlines] = useState<StudyDeadline[]>([]);
  const [studyLogs, setStudyLogs] = useState<DailyStudyLog[]>([]);
  const [dutyLogs, setDutyLogs] = useState<DutyLog[]>([]);
  const [dutyGoals, setDutyGoals] = useState<DutyGoal[]>([]);
  const [plans, setPlans] = useState<FuturePlan[]>([]);
  const [mediaItems, setMediaItems] = useState<MediaItem[]>([]);
  const [fandoms, setFandoms] = useState<FandomHub[]>([]);
  const [journalEntries, setJournalEntries] = useState<JournalEntry[]>([]);
  const [habits, setHabits] = useState<HabitItem[]>([]);
  const [lapseLogs, setLapseLogs] = useState<LapseLog[]>([]);

  // Persistent timer state across views
  const [timerState, setTimerState] = useState<ActiveTimerState>({
    mode: 'pomodoro',
    phase: 'focus',
    running: false,
    elapsedSeconds: 0,
    targetSeconds: 25 * 60,
    linkedLabel: '',
    linkedSubjectId: '',
    linkedSubtopicId: undefined,
  });
  const [pendingTimerReview, setPendingTimerReview] = useState<{
    subtopicId: string;
    minutesSpent: number;
  } | null>(null);
  const timerStateRef = useRef(timerState);
  timerStateRef.current = timerState;

  // Audio soundscape & completion chime state
  const [ambientType, setAmbientType] = useState<TimerAmbientType>('off');
  const [ambientVolume, setAmbientVolume] = useState(0.35);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  useEffect(() => {
    if (profile.timerSoundEnabled !== undefined) {
      setSoundEnabled(profile.timerSoundEnabled);
    }
    if (profile.timerAmbientType !== undefined) {
      setAmbientType(profile.timerAmbientType);
    }
  }, [profile.timerSoundEnabled, profile.timerAmbientType]);

  useEffect(() => {
    setAmbientSound(ambientType, ambientVolume);
  }, [ambientType, ambientVolume]);

  useEffect(() => {
    return () => {
      stopAllTimerAudio();
    };
  }, []);

  const popout = useTimerPopoutController(
    timerState,
    () => setTimerState((prev) => ({ ...prev, running: !prev.running })),
    () => setTimerState((prev) => ({ ...prev, running: false, elapsedSeconds: 0 })),
    profile.currentFocusTaskTitle || 'Focus Session'
  );

  // Listen to URL hash for shareable accountability reports
  useEffect(() => {
    const onHash = () => setHashPath(window.location.hash);
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const verifiedUid = authUser && authUser.emailVerified ? authUser.uid : null;

  // Apply dual-tone theme to documentElement
  const activeTheme = verifiedUid ? profile.themePreference : localTheme;
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', activeTheme);
  }, [activeTheme]);

  // Initialize user & attach Firestore real-time listeners when verified
  useEffect(() => {
    if (!verifiedUid || !authUser) return;
    let cancelled = false;

    void ensureUserInitialized(authUser).then((initialProfile) => {
      if (cancelled) return;
      setProfile(initialProfile);
      setTimerState((prev) => ({
        ...prev,
        targetSeconds:
          prev.mode === 'pomodoro' && !prev.running
            ? (initialProfile.pomodoroFocusMinutes || 25) * 60
            : prev.targetSeconds,
      }));
    });

    const unsubs: Array<() => void> = [];

    const userPath = `users/${verifiedUid}`;
    unsubs.push(
      onSnapshot(
        doc(db, userPath),
        (snap) => {
          if (snap.exists()) setProfile(snap.data() as UserProfile);
        },
        (err) => handleFirestoreError(err, OperationType.GET, userPath)
      )
    );

    const watchSub = <T extends { id: string }>(
      subName: string,
      setter: React.Dispatch<React.SetStateAction<T[]>>
    ) => {
      const path = `users/${verifiedUid}/${subName}`;
      const q = query(collection(db, path), where('ownerId', '==', verifiedUid));
      unsubs.push(
        onSnapshot(
          q,
          (snap) => {
            setter(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<T, 'id'>) }) as T));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, path)
        )
      );
    };

    watchSub<TaskFolder>('taskFolders', setFolders);
    watchSub<TaskItem>('tasks', setTasks);
    watchSub<StudySubject>('subjects', setSubjects);
    watchSub<StudyChapter>('chapters', setChapters);
    watchSub<StudySubtopic>('subtopics', setSubtopics);
    watchSub<StudyDeadline>('studyDeadlines', setStudyDeadlines);
    watchSub<DailyStudyLog>('studyLogs', setStudyLogs);
    watchSub<DutyLog>('dutyLogs', setDutyLogs);
    watchSub<DutyGoal>('dutyGoals', setDutyGoals);
    watchSub<FuturePlan>('futurePlans', setPlans);
    watchSub<MediaItem>('mediaItems', setMediaItems);
    watchSub<FandomHub>('fandoms', setFandoms);
    watchSub<JournalEntry>('journalEntries', setJournalEntries);
    watchSub<HabitItem>('habits', setHabits);
    watchSub<LapseLog>('lapseLogs', setLapseLogs);

    return () => {
      cancelled = true;
      unsubs.forEach((fn) => fn());
    };
  }, [verifiedUid, authUser]);

  const today = todayStr();
  const todayLog = useMemo(() => studyLogs.find((l) => l.date === today), [studyLogs, today]);
  const todayDuty = useMemo(() => dutyLogs.find((d) => d.date === today), [dutyLogs, today]);
  const sortedSpaces = useMemo(
    () => [...folders].sort((a, b) => a.sortOrder - b.sortOrder),
    [folders]
  );

  // Global Timer Tick & Pomodoro Auto-Logging
  useEffect(() => {
    if (!timerState.running) return;
    const id = window.setInterval(() => {
      const cur = timerStateRef.current;
      if (!cur.running) return;
      const nextElapsed = cur.elapsedSeconds + 1;

      if (cur.mode === 'pomodoro' && nextElapsed >= cur.targetSeconds) {
        const mins = Math.max(1, Math.round(cur.targetSeconds / 60));
        if (soundEnabledRef.current) {
          playCompletionChime(cur.phase);
        }
        if (cur.phase === 'focus' && verifiedUid) {
          const label = cur.linkedLabel || profile.currentFocusTaskTitle || 'Pomodoro Focus';
          void logFocusSessionToCalendar(
            verifiedUid,
            {
              mode: 'pomodoro',
              minutes: mins,
              label,
              subjectId: cur.linkedSubjectId || undefined,
              subtopicId: cur.linkedSubtopicId || undefined,
            },
            todayLog
          );
          if (cur.linkedSubtopicId) {
            if (document.fullscreenElement && document.exitFullscreen) {
              void document.exitFullscreen().catch(() => {});
            }
            setPendingTimerReview({ subtopicId: cur.linkedSubtopicId, minutesSpent: mins });
          }
        }
        const nextPhase = cur.phase === 'focus' ? 'break' : 'focus';
        const nextTarget =
          (nextPhase === 'focus' ? profile.pomodoroFocusMinutes || 25 : profile.pomodoroBreakMinutes || 5) * 60;
        setTimerState({
          ...cur,
          phase: nextPhase,
          running: false,
          elapsedSeconds: 0,
          targetSeconds: nextTarget,
          linkedSubtopicId: cur.phase === 'focus' ? undefined : cur.linkedSubtopicId,
        });
        return;
      }

      setTimerState((prev) =>
        prev.running ? { ...prev, elapsedSeconds: prev.elapsedSeconds + 1 } : prev
      );
    }, 1000);
    return () => window.clearInterval(id);
  }, [
    timerState.running,
    verifiedUid,
    profile.currentFocusTaskTitle,
    profile.pomodoroFocusMinutes,
    profile.pomodoroBreakMinutes,
    todayLog,
  ]);

  // Public Accountability Partner Report Route (#/report/<reportId>)
  if (hashPath.startsWith('#/report/')) {
    const reportId = hashPath.replace('#/report/', '').trim();
    if (reportId) {
      return <PartnerReportView reportId={reportId} />;
    }
  }

  if (!authReady) {
    return (
      <div
        className="min-h-screen flex items-center justify-center text-xs font-mono-tabular"
        style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--ink-secondary)' }}
      >
        Syncing workspace...
      </div>
    );
  }

  if (!authUser || !authUser.emailVerified) {
    return (
      <AuthView
        theme={localTheme}
        onToggleTheme={setLocalTheme}
        unverifiedUser={authUser && !authUser.emailVerified ? authUser : null}
        onRefreshUser={async () => {
          if (!authUser) return;
          await authUser.reload();
          setAuthUser(auth.currentUser);
        }}
      />
    );
  }

  const handleNavigate = (view: NavView) => {
    setActiveView(view === 'tasks-folder' ? 'tasks-board' : view);
  };

  const handleStartTimerReview = (subtopic: StudySubtopic) => {
    setTimerState((prev) => ({
      ...prev,
      phase: 'focus',
      running: true,
      elapsedSeconds: 0,
      targetSeconds:
        prev.mode === 'pomodoro' ? (profile.pomodoroFocusMinutes || 25) * 60 : 0,
      linkedLabel: subtopic.title,
      linkedSubjectId: subtopic.subjectId,
      linkedSubtopicId: subtopic.id,
    }));
    setActiveView('timer');
  };

  const pendingSubtopic = pendingTimerReview
    ? subtopics.find((s) => s.id === pendingTimerReview.subtopicId) || null
    : null;

  const viewTitles: Record<NavView, string> = {
    home: 'Mizan Sanctuary',
    'tasks-board': 'Tasks & IRL Spaces',
    'tasks-completed': 'Completed Tasks',
    'tasks-folder': 'Tasks & IRL Spaces',
    duties: 'Duties & Accountability',
    journal: 'Mood Journal & Habits',
    timer: 'Focus Timer',
    study: 'Study Materials & SM-2',
    calendar: 'Monthly Calendar & Wisdom',
    'life-plans': 'Life Plans',
    'life-media': 'Books, Movies & Series',
  };

  return (
    <div className="min-h-screen flex" style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--ink-primary)' }}>
      <Sidebar
        displayName={profile.displayName || authUser.displayName || 'Friend'}
        email={authUser.email || ''}
        activeView={activeView}
        theme={profile.themePreference}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onNavigate={handleNavigate}
        onChangeTheme={(next) => void updateUserTheme(authUser.uid, next)}
        onSignOut={() => void signOut(auth)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          title={viewTitles[activeView]}
          profile={profile}
          plans={plans}
          tasks={tasks}
          subjects={subjects}
          chapters={chapters}
          subtopics={subtopics}
          timerState={timerState}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onSelectGoal={(goalId, goalTitle) => updatePinnedGoal(authUser.uid, goalId, goalTitle)}
          onSelectFocusTask={(taskId, taskTitle, subtopicId) =>
            updateCurrentFocusTask(authUser.uid, taskId, taskTitle, subtopicId || '')
          }
          onNavigate={(v) => handleNavigate(v)}
        />

        <main className="flex-1 overflow-y-auto">
          {activeView === 'home' && (
            <HomeView
              uid={authUser.uid}
              profile={profile}
              accountFirstName={
                (authUser.displayName || '').trim().split(/\s+/)[0] ||
                authUser.email?.split('@')[0] ||
                'Friend'
              }
              accountFullName={(authUser.displayName || '').trim()}
              todayJournal={journalEntries.find((j) => j.date === today)}
              tasks={tasks}
              subtopics={subtopics}
              plans={plans}
              mediaItems={mediaItems}
              todayDuty={todayDuty}
              subjectsStudiedToday={todayLog?.subjectIds?.length || 0}
              focusMinutesToday={todayLog?.focusMinutes || 0}
              onNavigate={(v) => handleNavigate(v)}
            />
          )}

          {(activeView === 'tasks-board' ||
            activeView === 'tasks-completed' ||
            activeView === 'tasks-folder') && (
            <TasksView
              uid={authUser.uid}
              filterMode={activeView === 'tasks-completed' ? 'completed' : 'board'}
              spaces={sortedSpaces}
              tasks={tasks}
              subjects={subjects}
              chapters={chapters}
              subtopics={subtopics}
              currentFocusTaskId={profile.currentFocusTaskId}
              currentFocusSubtopicId={profile.currentFocusSubtopicId}
              onSetFocusTask={(taskId, title, subtopicId) =>
                updateCurrentFocusTask(authUser.uid, taskId, title, subtopicId || '')
              }
              onStartTimerForSubtopic={handleStartTimerReview}
            />
          )}

          {activeView === 'duties' && (
            <DutiesView
              uid={authUser.uid}
              profile={profile}
              habits={habits}
              dutyLogs={dutyLogs}
              dutyGoals={dutyGoals}
              lapseLogs={lapseLogs}
            />
          )}

          {activeView === 'journal' && (
            <JournalHabitsView
              uid={authUser.uid}
              profile={profile}
              habits={habits}
              journalEntries={journalEntries}
              dutyLogs={dutyLogs}
              studyLogs={studyLogs}
            />
          )}

          {activeView === 'timer' && (
            <TimerView
              uid={authUser.uid}
              profile={profile}
              subjects={subjects}
              chapters={chapters}
              subtopics={subtopics}
              deadlines={studyDeadlines}
              studyLogs={studyLogs}
              timerState={timerState}
              onUpdateTimerState={setTimerState}
              onLogSession={async (mode, minutes, label, subjectId, subtopicId) => {
                await logFocusSessionToCalendar(
                  authUser.uid,
                  { mode, minutes, label, subjectId, subtopicId },
                  todayLog
                );
                if (subtopicId) {
                  setPendingTimerReview({ subtopicId, minutesSpent: minutes });
                }
              }}
              popoutActive={popout.popoutActive}
              popoutError={popout.popoutError}
              onTogglePopout={() => void popout.openPopout()}
              ambientType={ambientType}
              ambientVolume={ambientVolume}
              soundEnabled={soundEnabled}
              onChangeAmbient={(next) => {
                setAmbientType(next);
                void updateTimerSettings(
                  authUser.uid,
                  profile.pomodoroFocusMinutes || 25,
                  profile.pomodoroBreakMinutes || 5,
                  profile.timerVisualMode || 'pixel',
                  { timerAmbientType: next }
                );
              }}
              onChangeAmbientVolume={setAmbientVolume}
              onToggleSound={(enabled) => {
                setSoundEnabled(enabled);
                void updateTimerSettings(
                  authUser.uid,
                  profile.pomodoroFocusMinutes || 25,
                  profile.pomodoroBreakMinutes || 5,
                  profile.timerVisualMode || 'pixel',
                  { timerSoundEnabled: enabled }
                );
              }}
            />
          )}

          {activeView === 'study' && (
            <StudyView
              uid={authUser.uid}
              subjects={subjects}
              chapters={chapters}
              subtopics={subtopics}
              deadlines={studyDeadlines}
              todayLog={todayLog}
              onStartTimerReview={handleStartTimerReview}
            />
          )}

          {activeView === 'calendar' && (
            <CalendarView
              studyLogs={studyLogs}
              subjects={subjects}
              journalEntries={journalEntries}
              dutyLogs={dutyLogs}
              mediaItems={mediaItems}
              onNavigate={(v) => handleNavigate(v)}
            />
          )}

          {activeView === 'life-plans' && (
            <LifeView
              uid={authUser.uid}
              plans={plans}
              pinnedGoalId={profile.pinnedGoalId}
              onPinGoal={(goalId, title) => updatePinnedGoal(authUser.uid, goalId, title)}
            />
          )}

          {activeView === 'life-media' && (
            <MediaView
              uid={authUser.uid}
              mediaItems={mediaItems}
              fandoms={fandoms}
            />
          )}
        </main>
      </div>

      {/* Elevated Floating Mini-Timer Across In-App Tabs */}
      {activeView !== 'timer' && (timerState.running || timerState.elapsedSeconds > 0) && (
        <FloatingMiniTimer
          timerState={timerState}
          defaultLabel={profile.currentFocusTaskTitle || 'Focus Session'}
          popoutActive={popout.popoutActive}
          onToggleRun={() => setTimerState((prev) => ({ ...prev, running: !prev.running }))}
          onReset={() => setTimerState((prev) => ({ ...prev, running: false, elapsedSeconds: 0 }))}
          onOpenTimerView={() => setActiveView('timer')}
          onTogglePopout={() => void popout.openPopout()}
        />
      )}

      {/* Post-Timer Study Review Log Popup */}
      {pendingSubtopic && pendingTimerReview && (
        <SubtopicReviewModal
          key={`timer-${pendingSubtopic.id}`}
          uid={authUser.uid}
          subtopic={pendingSubtopic}
          subject={subjects.find((s) => s.id === pendingSubtopic.subjectId)}
          chapter={chapters.find((c) => c.id === pendingSubtopic.chapterId)}
          todayLog={todayLog}
          timerMinutesSpent={pendingTimerReview.minutesSpent}
          initialShowRatings={true}
          onClose={() => setPendingTimerReview(null)}
          onAdvanceQueue={() => setPendingTimerReview(null)}
          onStartTimerReview={(st) => {
            setPendingTimerReview(null);
            handleStartTimerReview(st);
          }}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceApp />
    </ErrorBoundary>
  );
}
