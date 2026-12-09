import React, { useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Calendar,
  Check,
  Clock,
  Crosshair,
  HeartPulse,
  Home,
  Phone,
  Play,
  Plus,
  Repeat,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import {
  IrlPresetKind,
  StudyChapter,
  StudySubject,
  StudySubtopic,
  Subtask,
  TaskDomain,
  TaskFolder,
  TaskItem,
  TaskRecurrence,
} from '../types';
import { formatEstimate, formatShortDate, todayStr } from '../utils/date';
import {
  completeTaskWithRecurrence,
  createTask,
  deleteTask,
  toggleTaskCompleted,
  updateTaskDetails,
  updateTaskSubtasks,
} from '../services/workspaceDb';
import { IrlSpacesStrip, SpaceIcon } from './IrlSpacesStrip';

export type BoardDomainFilter = 'irl' | 'study' | 'all';

interface TasksViewProps {
  uid: string;
  filterMode: 'board' | 'completed';
  spaces: TaskFolder[];
  tasks: TaskItem[];
  subjects: StudySubject[];
  chapters: StudyChapter[];
  subtopics: StudySubtopic[];
  currentFocusTaskId: string;
  currentFocusSubtopicId?: string;
  onSetFocusTask: (taskId: string, title: string, subtopicId?: string) => Promise<void>;
  onStartTimerForSubtopic: (subtopic: StudySubtopic) => void;
}

const ESTIMATE_PRESETS = [0, 15, 30, 45, 60, 90, 120];

const RECURRENCE_LABELS: Record<TaskRecurrence, string> = {
  none: 'Once',
  daily: 'Daily',
  weekly: 'Weekly',
  monthly: 'Monthly',
};

const PRESET_LABELS: Record<Exclude<IrlPresetKind, ''>, string> = {
  errand: 'Errand',
  chore: 'Home Chore',
  call: 'Call / Text',
  health: 'Health',
};

const IRL_PRESETS: Array<{
  kind: Exclude<IrlPresetKind, ''>;
  label: string;
  placeholder: string;
  defaultMinutes: number;
  defaultRecurrence: TaskRecurrence;
  preferredSpaceHint: string;
  icon: React.ReactNode;
}> = [
  {
    kind: 'errand',
    label: 'Errand',
    placeholder: 'Pick up groceries, drop off parcel, pharmacy run...',
    defaultMinutes: 30,
    defaultRecurrence: 'none',
    preferredSpaceHint: 'errand',
    icon: <ShoppingBag className="w-3.5 h-3.5" />,
  },
  {
    kind: 'chore',
    label: 'Home Chore',
    placeholder: 'Laundry, wipe kitchen, take out trash...',
    defaultMinutes: 20,
    defaultRecurrence: 'weekly',
    preferredSpaceHint: 'home',
    icon: <Home className="w-3.5 h-3.5" />,
  },
  {
    kind: 'call',
    label: 'Call / Text',
    placeholder: 'Call dentist, reply to family, schedule checkup...',
    defaultMinutes: 15,
    defaultRecurrence: 'none',
    preferredSpaceHint: 'call',
    icon: <Phone className="w-3.5 h-3.5" />,
  },
  {
    kind: 'health',
    label: 'Health',
    placeholder: 'Refill prescription, 20m walk, stretch...',
    defaultMinutes: 30,
    defaultRecurrence: 'daily',
    preferredSpaceHint: 'health',
    icon: <HeartPulse className="w-3.5 h-3.5" />,
  },
];

function getTaskDomain(task: TaskItem): TaskDomain {
  if (task.taskDomain === 'irl' || task.taskDomain === 'study') {
    return task.taskDomain;
  }
  if (task.linkedSubjectId || task.linkedChapterId || task.linkedSubtopicId) {
    return 'study';
  }
  return 'irl';
}

const SubtaskCompletionRing: React.FC<{ subtasks: Subtask[] }> = ({ subtasks }) => {
  const total = subtasks.length;
  if (total === 0) return null;
  const done = subtasks.filter((s) => s.done).length;
  const ratio = done / total;
  const radius = 8;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - ratio);

  return (
    <div
      className="inline-flex items-center gap-1.5 shrink-0"
      title={`${done} of ${total} subtasks completed`}
    >
      <svg width="20" height="20" viewBox="0 0 20 20" className="-rotate-90">
        <circle
          cx="10"
          cy="10"
          r={radius}
          fill="none"
          stroke="var(--ring-track)"
          strokeWidth="2.4"
        />
        <circle
          cx="10"
          cy="10"
          r={radius}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
        />
      </svg>
      <span className="text-[11px] font-mono-tabular" style={{ color: 'var(--ink-secondary)' }}>
        {done}/{total}
      </span>
    </div>
  );
};

export const TasksView: React.FC<TasksViewProps> = ({
  uid,
  filterMode,
  spaces,
  tasks,
  subjects,
  chapters,
  subtopics,
  currentFocusTaskId,
  currentFocusSubtopicId,
  onSetFocusTask,
  onStartTimerForSubtopic,
}) => {
  const today = todayStr();
  const titleInputRef = useRef<HTMLInputElement | null>(null);

  const [boardDomain, setBoardDomain] = useState<BoardDomainFilter>('irl');
  const [selectedSpaceId, setSelectedSpaceId] = useState<string>('');

  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [estimatedMinutes, setEstimatedMinutes] = useState<number>(30);
  const [folderId, setFolderId] = useState<string>('');
  const [recurrence, setRecurrence] = useState<TaskRecurrence>('none');
  const [quickPreset, setQuickPreset] = useState<IrlPresetKind>('');
  const [quickSubjectId, setQuickSubjectId] = useState('');
  const [quickChapterId, setQuickChapterId] = useState('');
  const [quickSubtopicId, setQuickSubtopicId] = useState('');

  // Standalone chapter-subtopic focus picker inside Study mode
  const [showSubtopicPicker, setShowSubtopicPicker] = useState(false);
  const [pickerSubjectId, setPickerSubjectId] = useState('');
  const [pickerChapterId, setPickerChapterId] = useState('');

  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [recurrenceNotice, setRecurrenceNotice] = useState<{
    title: string;
    nextDate: string;
  } | null>(null);

  const spaceMap = useMemo(() => {
    const map = new Map<string, TaskFolder>();
    spaces.forEach((f) => map.set(f.id, f));
    return map;
  }, [spaces]);

  const subjectMap = useMemo(() => {
    const map = new Map<string, StudySubject>();
    subjects.forEach((s) => map.set(s.id, s));
    return map;
  }, [subjects]);

  const chapterMap = useMemo(() => {
    const map = new Map<string, StudyChapter>();
    chapters.forEach((c) => map.set(c.id, c));
    return map;
  }, [chapters]);

  const subtopicMap = useMemo(() => {
    const map = new Map<string, StudySubtopic>();
    subtopics.forEach((s) => map.set(s.id, s));
    return map;
  }, [subtopics]);

  const allIrlTasks = useMemo(
    () => tasks.filter((t) => getTaskDomain(t) === 'irl'),
    [tasks]
  );

  const openIrlCount = useMemo(
    () => tasks.filter((t) => !t.completed && getTaskDomain(t) === 'irl').length,
    [tasks]
  );

  const openStudyCount = useMemo(
    () => tasks.filter((t) => !t.completed && getTaskDomain(t) === 'study').length,
    [tasks]
  );

  const scopedTasks = useMemo(() => {
    return tasks.filter((t) => {
      const domain = getTaskDomain(t);
      if (boardDomain === 'irl') {
        if (domain !== 'irl') return false;
        if (selectedSpaceId && t.folderId !== selectedSpaceId) return false;
      } else if (boardDomain === 'study') {
        if (domain !== 'study') return false;
      }
      return true;
    });
  }, [tasks, boardDomain, selectedSpaceId]);

  // Quick-add filtered chapters & subtopics
  const quickChapters = useMemo(
    () =>
      chapters
        .filter((c) => !quickSubjectId || c.subjectId === quickSubjectId)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [chapters, quickSubjectId]
  );

  const quickSubtopics = useMemo(
    () =>
      subtopics.filter(
        (s) =>
          (!quickSubjectId || s.subjectId === quickSubjectId) &&
          (!quickChapterId || s.chapterId === quickChapterId)
      ),
    [subtopics, quickSubjectId, quickChapterId]
  );

  // Focus picker filtered chapters & subtopics
  const pickerChapters = useMemo(
    () =>
      chapters
        .filter((c) => !pickerSubjectId || c.subjectId === pickerSubjectId)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [chapters, pickerSubjectId]
  );

  const pickerSubtopics = useMemo(
    () =>
      subtopics
        .filter(
          (s) =>
            (!pickerSubjectId || s.subjectId === pickerSubjectId) &&
            (!pickerChapterId || s.chapterId === pickerChapterId)
        )
        .sort((a, b) => a.nextReviewDate.localeCompare(b.nextReviewDate)),
    [subtopics, pickerSubjectId, pickerChapterId]
  );

  // 3 Columns for the Tasks Board
  const inboxTasks = useMemo(
    () => scopedTasks.filter((t) => !t.completed && !t.dueDate),
    [scopedTasks]
  );

  const todayTasks = useMemo(
    () =>
      scopedTasks
        .filter((t) => !t.completed && Boolean(t.dueDate) && t.dueDate <= today)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [scopedTasks, today]
  );

  const upcomingTasks = useMemo(
    () =>
      scopedTasks
        .filter((t) => !t.completed && Boolean(t.dueDate) && t.dueDate > today)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [scopedTasks, today]
  );

  const completedListTasks = useMemo(() => {
    if (filterMode !== 'completed') return [];
    return scopedTasks.filter((t) => t.completed);
  }, [scopedTasks, filterMode]);

  const selectedTask = tasks.find((t) => t.id === selectedTaskId) || null;

  const handleSelectSpace = (spaceId: string) => {
    setSelectedSpaceId(spaceId);
    setFolderId(spaceId);
  };

  const handleApplyPreset = (preset: (typeof IRL_PRESETS)[number]) => {
    if (quickPreset === preset.kind) {
      setQuickPreset('');
      setRecurrence('none');
      return;
    }
    setQuickPreset(preset.kind);
    setEstimatedMinutes(preset.defaultMinutes);
    setRecurrence(preset.defaultRecurrence);
    if (!dueDate) {
      setDueDate(today);
    }
    if (!folderId && !selectedSpaceId) {
      const matched = spaces.find((s) =>
        s.name.toLowerCase().includes(preset.preferredSpaceHint)
      );
      if (matched) setFolderId(matched.id);
    }
    titleInputRef.current?.focus();
  };

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const linkedSt = quickSubtopicId ? subtopicMap.get(quickSubtopicId) : undefined;
    const effectiveTitle = title.trim() || linkedSt?.title || '';
    if (!effectiveTitle || submitting) return;

    const hasStudyLink = Boolean(quickSubjectId || quickChapterId || quickSubtopicId);
    const domain: TaskDomain =
      boardDomain === 'study'
        ? 'study'
        : boardDomain === 'irl'
        ? 'irl'
        : hasStudyLink
        ? 'study'
        : 'irl';

    const effectiveDueDate =
      dueDate || (domain === 'irl' && recurrence !== 'none' ? today : '');

    setSubmitting(true);
    try {
      await createTask(uid, {
        title: effectiveTitle,
        folderId: domain === 'irl' ? folderId || selectedSpaceId : '',
        dueDate: effectiveDueDate,
        estimatedMinutes,
        taskDomain: domain,
        recurrence: domain === 'irl' || boardDomain === 'all' ? recurrence : 'none',
        irlPreset: domain === 'irl' ? quickPreset : '',
        linkedSubjectId: domain === 'study' ? quickSubjectId || linkedSt?.subjectId || '' : '',
        linkedChapterId: domain === 'study' ? quickChapterId || linkedSt?.chapterId || '' : '',
        linkedSubtopicId: domain === 'study' ? quickSubtopicId || '' : '',
      });
      setTitle('');
      setQuickSubtopicId('');
      setQuickPreset('');
      setRecurrence('none');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleCheckoff = async (task: TaskItem) => {
    const result = await completeTaskWithRecurrence(uid, task);
    if (result.advancedTo) {
      setRecurrenceNotice({
        title: task.title,
        nextDate: result.advancedTo,
      });
    }
  };

  const handleAddSubtask = async (task: TaskItem) => {
    if (!newSubtaskTitle.trim()) return;
    const next: Subtask[] = [
      ...task.subtasks,
      { id: `sub_${Date.now().toString(36)}`, title: newSubtaskTitle.trim(), done: false },
    ];
    setNewSubtaskTitle('');
    await updateTaskSubtasks(uid, task.id, next);
  };

  const activePresetObj = IRL_PRESETS.find((p) => p.kind === quickPreset);
  const showStudyControls = boardDomain === 'study' || boardDomain === 'all';
  const showIrlControls = boardDomain === 'irl' || boardDomain === 'all';

  const renderTaskCard = (task: TaskItem) => {
    const isSelected = selectedTaskId === task.id;
    const domain = getTaskDomain(task);
    const linkedSubtopic = task.linkedSubtopicId ? subtopicMap.get(task.linkedSubtopicId) : undefined;
    const linkedChapter = task.linkedChapterId
      ? chapterMap.get(task.linkedChapterId)
      : linkedSubtopic
      ? chapterMap.get(linkedSubtopic.chapterId)
      : undefined;
    const linkedSubject = task.linkedSubjectId
      ? subjectMap.get(task.linkedSubjectId)
      : linkedSubtopic
      ? subjectMap.get(linkedSubtopic.subjectId)
      : undefined;

    const isFocused =
      currentFocusTaskId === task.id ||
      (Boolean(linkedSubtopic) && currentFocusSubtopicId === linkedSubtopic?.id);
    const space = task.folderId ? spaceMap.get(task.folderId) : undefined;
    const isOverdue = !task.completed && Boolean(task.dueDate) && task.dueDate < today;
    const taskRecurrence = task.recurrence || 'none';
    const presetLabel = task.irlPreset ? PRESET_LABELS[task.irlPreset] : '';

    const metaParts: React.ReactNode[] = [];
    if (taskRecurrence !== 'none') {
      metaParts.push(
        <span key="rec" className="inline-flex items-center gap-1" style={{ color: 'var(--accent)' }}>
          <Repeat className="w-3 h-3" />
          {RECURRENCE_LABELS[taskRecurrence]}
        </span>
      );
    }
    if (presetLabel) {
      metaParts.push(
        <span key="preset" className="font-sans">
          {presetLabel}
        </span>
      );
    }
    if (task.estimatedMinutes > 0) {
      metaParts.push(
        <span key="est" style={{ color: 'var(--accent)' }}>
          {formatEstimate(task.estimatedMinutes)}
        </span>
      );
    }
    if (task.dueDate) {
      metaParts.push(
        <span key="due" style={isOverdue ? { color: 'var(--pink-text)' } : undefined}>
          {isOverdue ? `Overdue (${formatShortDate(task.dueDate)})` : formatShortDate(task.dueDate)}
        </span>
      );
    }
    if (space) {
      metaParts.push(
        <span key="space" className="font-sans inline-flex items-center gap-1">
          <SpaceIcon iconName={space.iconName} className="w-3 h-3" />
          {space.name}
        </span>
      );
    }
    if (boardDomain === 'all' && domain === 'irl' && !space && !presetLabel) {
      metaParts.push(
        <span key="dom" className="font-sans">
          Real Life
        </span>
      );
    }

    return (
      <div
        key={task.id}
        onClick={() => setSelectedTaskId(task.id)}
        className="p-3 rounded-xl border flex items-start justify-between gap-2.5 cursor-pointer transition-colors"
        style={{
          backgroundColor: isSelected ? 'var(--bg-tint)' : 'var(--bg-surface)',
          borderColor: isSelected ? 'var(--border-strong)' : 'var(--border-hairline)',
        }}
      >
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              void handleToggleCheckoff(task);
            }}
            aria-label={
              task.completed
                ? 'Mark task incomplete'
                : taskRecurrence !== 'none'
                ? 'Complete cycle and schedule next occurrence'
                : 'Mark task complete'
            }
            title={
              !task.completed && taskRecurrence !== 'none'
                ? `Log done today & schedule next (${RECURRENCE_LABELS[taskRecurrence].toLowerCase()})`
                : undefined
            }
            className="w-4 h-4 mt-0.5 rounded border flex items-center justify-center shrink-0 cursor-pointer transition-colors"
            style={{
              borderColor: task.completed ? 'var(--accent)' : 'var(--border-strong)',
              backgroundColor: task.completed ? 'var(--accent)' : 'transparent',
              color: 'var(--ink-on-accent)',
            }}
          >
            {task.completed && <Check className="w-3 h-3" />}
          </button>

          <div className="min-w-0 flex-1">
            <div className={`text-sm font-medium leading-snug ${task.completed ? 'line-through opacity-55' : ''}`}>
              {task.title}
            </div>

            {(linkedSubject || linkedChapter || linkedSubtopic) && (
              <div className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--accent)' }}>
                {[
                  linkedSubject ? (linkedSubject.code || linkedSubject.title) : '',
                  linkedChapter ? `Ch. ${linkedChapter.chapterNumber || linkedChapter.title}` : '',
                  linkedSubtopic ? linkedSubtopic.title : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            )}

            {metaParts.length > 0 && (
              <div
                className="flex items-center flex-wrap gap-1.5 text-[11px] mt-1 font-mono-tabular"
                style={{ color: 'var(--ink-muted)' }}
              >
                {metaParts.map((part, idx) => (
                  <React.Fragment key={idx}>
                    {idx > 0 && <span aria-hidden="true">·</span>}
                    {part}
                  </React.Fragment>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <SubtaskCompletionRing subtasks={task.subtasks} />
          {!task.completed && linkedSubtopic && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onStartTimerForSubtopic(linkedSubtopic);
              }}
              title={`Start timer on ${linkedSubtopic.title}`}
              className="p-1.5 rounded-lg border cursor-pointer transition-colors"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                color: 'var(--accent)',
                borderColor: 'var(--border-hairline)',
              }}
            >
              <Play className="w-3.5 h-3.5" />
            </button>
          )}
          {!task.completed && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void onSetFocusTask(
                  task.id,
                  linkedSubtopic ? linkedSubtopic.title : task.title,
                  linkedSubtopic?.id || ''
                );
              }}
              title={isFocused ? 'Currently focused in top-right' : 'Pin as current focus'}
              className="p-1.5 rounded-lg border cursor-pointer transition-colors"
              style={{
                backgroundColor: isFocused ? 'var(--accent)' : 'transparent',
                color: isFocused ? 'var(--ink-on-accent)' : 'var(--ink-muted)',
                borderColor: isFocused ? 'var(--accent)' : 'var(--border-hairline)',
              }}
            >
              <Crosshair className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    );
  };

  const renderColumn = (colTitle: string, subtitle: string, items: TaskItem[], emptyNote: string) => {
    const totalEst = items.reduce((acc, t) => acc + (t.estimatedMinutes || 0), 0);
    return (
      <div
        className="rounded-2xl border p-4 flex flex-col gap-3 min-h-[340px]"
        style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-hairline)' }}
      >
        <div className="flex items-center justify-between gap-2 pb-2 border-b" style={{ borderColor: 'var(--border-hairline)' }}>
          <div>
            <h2 className="text-sm font-semibold">{colTitle}</h2>
            <p className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
              {subtitle}
            </p>
          </div>
          <span className="text-[11px] font-mono-tabular shrink-0" style={{ color: 'var(--accent)' }}>
            {items.length}
            {totalEst > 0 ? ` · ${formatEstimate(totalEst)}` : ''}
          </span>
        </div>

        {items.length === 0 ? (
          <div className="flex-1 flex items-center justify-center text-center p-4">
            <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
              {emptyNote}
            </p>
          </div>
        ) : (
          <div className="space-y-2">{items.map(renderTaskCard)}</div>
        )}
      </div>
    );
  };

  const selectedTaskChapters = useMemo(() => {
    if (!selectedTask?.linkedSubjectId) return chapters;
    return chapters
      .filter((c) => c.subjectId === selectedTask.linkedSubjectId)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }, [chapters, selectedTask?.linkedSubjectId]);

  const selectedTaskSubtopics = useMemo(() => {
    if (!selectedTask) return [];
    return subtopics.filter(
      (s) =>
        (!selectedTask.linkedSubjectId || s.subjectId === selectedTask.linkedSubjectId) &&
        (!selectedTask.linkedChapterId || s.chapterId === selectedTask.linkedChapterId)
    );
  }, [subtopics, selectedTask]);

  return (
    <div className="flex h-full min-h-[calc(100vh-3.5rem)]">
      <div className="flex-1 p-5 md:p-6 max-w-7xl mx-auto w-full space-y-5">
        {/* Top Domain Toggle: Real Life | Study | All */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            className="inline-flex items-center p-1 rounded-xl border"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
          >
            {(
              [
                { key: 'irl', label: `Real Life (${openIrlCount})` },
                { key: 'study', label: `Study (${openStudyCount})` },
                { key: 'all', label: `All (${openIrlCount + openStudyCount})` },
              ] as Array<{ key: BoardDomainFilter; label: string }>
            ).map((tab) => {
              const active = boardDomain === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setBoardDomain(tab.key);
                    if (tab.key === 'study') {
                      setQuickPreset('');
                    }
                  }}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  style={
                    active
                      ? { backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }
                      : { color: 'var(--ink-secondary)' }
                  }
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {filterMode !== 'completed' && showStudyControls && (
            <button
              type="button"
              onClick={() => setShowSubtopicPicker((s) => !s)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: showSubtopicPicker ? 'var(--bg-tint)' : 'var(--bg-surface)',
                borderColor: showSubtopicPicker ? 'var(--border-strong)' : 'var(--border-hairline)',
                color: showSubtopicPicker ? 'var(--accent)' : 'var(--ink-secondary)',
              }}
            >
              <BookOpen className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              Focus Chapter Subtopics
            </button>
          )}
        </div>

        {/* IRL Spaces Strip (Real Life mode) */}
        {filterMode !== 'completed' && boardDomain === 'irl' && (
          <IrlSpacesStrip
            uid={uid}
            spaces={spaces}
            irlTasks={allIrlTasks}
            selectedSpaceId={selectedSpaceId}
            onSelectSpace={handleSelectSpace}
          />
        )}

        {/* Inline Recurring Routine Feedback */}
        {recurrenceNotice && (
          <div
            className="rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
            style={{
              backgroundColor: 'var(--bg-tint)',
              borderColor: 'var(--border-strong)',
              color: 'var(--ink-primary)',
            }}
          >
            <div className="flex items-center gap-2">
              <Repeat className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
              <span>
                Logged <span className="font-semibold">{recurrenceNotice.title}</span> for today · next due{' '}
                <span className="font-mono-tabular font-semibold" style={{ color: 'var(--accent)' }}>
                  {formatShortDate(recurrenceNotice.nextDate)}
                </span>
              </span>
            </div>
            <button
              type="button"
              onClick={() => setRecurrenceNotice(null)}
              aria-label="Dismiss notice"
              className="p-1 opacity-65 hover:opacity-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Quick Add Bar + Quick IRL Presets + Chapter Subtopics Picker */}
        {filterMode !== 'completed' && (
          <div className="space-y-3">
            <form
              onSubmit={handleQuickAdd}
              className="rounded-xl border p-3.5 space-y-3"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
              }}
            >
              {/* Quick IRL Presets Row */}
              {showIrlControls && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-medium mr-1" style={{ color: 'var(--ink-muted)' }}>
                    Quick preset:
                  </span>
                  {IRL_PRESETS.map((preset) => {
                    const active = quickPreset === preset.kind;
                    return (
                      <button
                        key={preset.kind}
                        type="button"
                        onClick={() => handleApplyPreset(preset)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer transition-colors"
                        style={{
                          backgroundColor: active ? 'var(--bg-tint)' : 'var(--bg-canvas)',
                          borderColor: active ? 'var(--border-strong)' : 'var(--border-hairline)',
                          color: active ? 'var(--accent)' : 'var(--ink-secondary)',
                        }}
                      >
                        <span style={{ color: active ? 'var(--accent)' : 'var(--ink-muted)' }}>
                          {preset.icon}
                        </span>
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="flex items-center gap-2.5">
                <Plus className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
                <input
                  ref={titleInputRef}
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    activePresetObj
                      ? activePresetObj.placeholder
                      : boardDomain === 'study'
                      ? 'Add a study task (leave blank to use selected subtopic)...'
                      : 'Add an errand, chore, call, or routine...'
                  }
                  className="flex-1 text-sm bg-transparent outline-none"
                  style={{ color: 'var(--ink-primary)' }}
                />
                <button
                  type="submit"
                  disabled={(!title.trim() && !quickSubtopicId) || submitting}
                  className="px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-40 whitespace-nowrap"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }}
                >
                  Add Task
                </button>
              </div>

              <div
                className="flex flex-wrap items-center gap-3.5 pt-2 border-t text-xs"
                style={{ borderColor: 'var(--border-hairline)' }}
              >
                <label className="inline-flex items-center gap-1.5" style={{ color: 'var(--ink-secondary)' }}>
                  <Calendar className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="bg-transparent outline-none font-mono-tabular text-xs"
                    style={{ color: 'var(--ink-primary)' }}
                  />
                  {dueDate !== today && (
                    <button
                      type="button"
                      onClick={() => setDueDate(today)}
                      className="text-[11px] underline cursor-pointer"
                      style={{ color: 'var(--accent)' }}
                    >
                      Today
                    </button>
                  )}
                  {dueDate && (
                    <button
                      type="button"
                      onClick={() => setDueDate('')}
                      className="text-[11px] underline cursor-pointer"
                      style={{ color: 'var(--ink-muted)' }}
                    >
                      Clear
                    </button>
                  )}
                </label>

                <label className="inline-flex items-center gap-1.5" style={{ color: 'var(--ink-secondary)' }}>
                  <Clock className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                  <span>Est.</span>
                  <select
                    value={estimatedMinutes}
                    onChange={(e) => setEstimatedMinutes(Number(e.target.value))}
                    className="rounded px-1.5 py-0.5 border outline-none font-mono-tabular text-xs cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--ink-primary)',
                    }}
                  >
                    {ESTIMATE_PRESETS.map((m) => (
                      <option key={m} value={m}>
                        {m === 0 ? 'None' : formatEstimate(m)}
                      </option>
                    ))}
                  </select>
                </label>

                {showIrlControls && (
                  <label className="inline-flex items-center gap-1.5" style={{ color: 'var(--ink-secondary)' }}>
                    <Repeat className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                    <select
                      value={recurrence}
                      onChange={(e) => setRecurrence(e.target.value as TaskRecurrence)}
                      className="rounded px-1.5 py-0.5 border outline-none text-xs cursor-pointer"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-hairline)',
                        color: 'var(--ink-primary)',
                      }}
                    >
                      <option value="none">Once</option>
                      <option value="daily">Daily</option>
                      <option value="weekly">Weekly</option>
                      <option value="monthly">Monthly</option>
                    </select>
                  </label>
                )}

                {showIrlControls && (
                  <label className="inline-flex items-center gap-1.5" style={{ color: 'var(--ink-secondary)' }}>
                    <Home className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                    <select
                      value={folderId}
                      onChange={(e) => setFolderId(e.target.value)}
                      className="rounded px-1.5 py-0.5 border outline-none text-xs cursor-pointer"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-hairline)',
                        color: 'var(--ink-primary)',
                      }}
                    >
                      <option value="">No Space</option>
                      {spaces.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                {/* Link Chapter Subtopic Cascade */}
                {showStudyControls && subjects.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
                    <select
                      value={quickSubjectId}
                      onChange={(e) => {
                        setQuickSubjectId(e.target.value);
                        setQuickChapterId('');
                        setQuickSubtopicId('');
                      }}
                      className="rounded px-1.5 py-0.5 border outline-none text-xs cursor-pointer max-w-[130px]"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-hairline)',
                        color: 'var(--ink-primary)',
                      }}
                    >
                      <option value="">Link Subject...</option>
                      {subjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.code ? `${s.code} · ${s.title}` : s.title}
                        </option>
                      ))}
                    </select>

                    {quickSubjectId && (
                      <select
                        value={quickChapterId}
                        onChange={(e) => {
                          setQuickChapterId(e.target.value);
                          setQuickSubtopicId('');
                        }}
                        className="rounded px-1.5 py-0.5 border outline-none text-xs cursor-pointer max-w-[140px]"
                        style={{
                          backgroundColor: 'var(--bg-canvas)',
                          borderColor: 'var(--border-hairline)',
                          color: 'var(--ink-primary)',
                        }}
                      >
                        <option value="">All Chapters</option>
                        {quickChapters.map((c) => (
                          <option key={c.id} value={c.id}>
                            Ch. {c.chapterNumber || '—'} · {c.title}
                          </option>
                        ))}
                      </select>
                    )}

                    {(quickSubjectId || quickChapterId) && (
                      <select
                        value={quickSubtopicId}
                        onChange={(e) => setQuickSubtopicId(e.target.value)}
                        className="rounded px-1.5 py-0.5 border outline-none text-xs cursor-pointer max-w-[170px]"
                        style={{
                          backgroundColor: 'var(--bg-canvas)',
                          borderColor: 'var(--border-hairline)',
                          color: 'var(--ink-primary)',
                        }}
                      >
                        <option value="">Pick Subtopic...</option>
                        {quickSubtopics.map((st) => (
                          <option key={st.id} value={st.id}>
                            {st.title}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                )}
              </div>
            </form>

            {/* Expandable Chapter Subtopics Focus Picker */}
            {showStudyControls && showSubtopicPicker && (
              <div
                className="rounded-xl border p-4 space-y-3"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-strong)' }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold" style={{ color: 'var(--accent)' }}>
                      Focus on Chapter Subtopics
                    </h3>
                    <p className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                      Pin any subtopic from your study chapters as your active focus or launch the timer immediately.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSubtopicPicker(false)}
                    className="p-1 rounded opacity-65 hover:opacity-100 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={pickerSubjectId}
                    onChange={(e) => {
                      setPickerSubjectId(e.target.value);
                      setPickerChapterId('');
                    }}
                    className="px-2.5 py-1.5 text-xs rounded-lg border outline-none cursor-pointer"
                    style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                  >
                    <option value="">All Subjects</option>
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code ? `${s.code} · ${s.title}` : s.title}
                      </option>
                    ))}
                  </select>

                  <select
                    value={pickerChapterId}
                    onChange={(e) => setPickerChapterId(e.target.value)}
                    className="px-2.5 py-1.5 text-xs rounded-lg border outline-none cursor-pointer"
                    style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                  >
                    <option value="">All Chapters</option>
                    {pickerChapters.map((c) => (
                      <option key={c.id} value={c.id}>
                        Ch. {c.chapterNumber || '—'} · {c.title}
                      </option>
                    ))}
                  </select>
                </div>

                {pickerSubtopics.length === 0 ? (
                  <p className="text-xs py-2" style={{ color: 'var(--ink-muted)' }}>
                    No chapter subtopics found. Add subjects, chapters, and subtopics in Study Curricula first.
                  </p>
                ) : (
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-56 overflow-y-auto pr-1">
                    {pickerSubtopics.map((st) => {
                      const sub = subjectMap.get(st.subjectId);
                      const ch = chapterMap.get(st.chapterId);
                      const isPinned = currentFocusSubtopicId === st.id;
                      const isDue = st.nextReviewDate <= today;
                      return (
                        <div
                          key={st.id}
                          className="p-2.5 rounded-lg border flex items-center justify-between gap-2"
                          style={{
                            backgroundColor: isPinned ? 'var(--bg-tint)' : 'var(--bg-canvas)',
                            borderColor: isPinned ? 'var(--border-strong)' : 'var(--border-hairline)',
                          }}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-medium truncate">{st.title}</div>
                            <div className="text-[10px] font-mono-tabular truncate mt-0.5" style={{ color: 'var(--ink-muted)' }}>
                              {sub ? sub.code || sub.title : 'Subject'}
                              {ch ? ` · Ch. ${ch.chapterNumber || ch.title}` : ''}
                              {isDue ? ' · Due' : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => void onSetFocusTask('', st.title, st.id)}
                              title="Pin as active focus"
                              className="p-1.5 rounded border cursor-pointer"
                              style={{
                                backgroundColor: isPinned ? 'var(--accent)' : 'transparent',
                                color: isPinned ? 'var(--ink-on-accent)' : 'var(--ink-secondary)',
                                borderColor: isPinned ? 'var(--accent)' : 'var(--border-hairline)',
                              }}
                            >
                              <Crosshair className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onStartTimerForSubtopic(st)}
                              title="Start focus timer on subtopic"
                              className="p-1.5 rounded border cursor-pointer"
                              style={{
                                backgroundColor: 'var(--bg-surface)',
                                color: 'var(--accent)',
                                borderColor: 'var(--border-hairline)',
                              }}
                            >
                              <Play className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Unified 3-Column Tasks Board OR Separate Completed View */}
        {filterMode === 'board' ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
            {renderColumn(
              'Unorganized Inbox',
              'Unscheduled capture',
              inboxTasks,
              boardDomain === 'study'
                ? 'Drop study tasks here without a date.'
                : 'Drop quick errands or ideas here without a date.'
            )}
            {renderColumn(
              "Today's Tasks",
              'Due today & overdue',
              todayTasks,
              'Nothing due today yet.'
            )}
            {renderColumn(
              'Upcoming & Routines',
              'Scheduled ahead',
              upcomingTasks,
              'Future tasks and recurring routines appear here.'
            )}
          </div>
        ) : completedListTasks.length === 0 ? (
          <div
            className="rounded-xl border p-10 text-center space-y-2"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
          >
            <p className="text-sm font-medium">No completed tasks yet</p>
            <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
              One-off checked-off tasks move cleanly into this Completed view.
            </p>
          </div>
        ) : (
          <div className="space-y-2 max-w-3xl">{completedListTasks.map(renderTaskCard)}</div>
        )}
      </div>

      {/* Right Slide-Over Task Inspector */}
      {selectedTask && (
        <aside
          className="w-full md:w-96 border-l p-5 space-y-5 shrink-0 overflow-y-auto fixed md:static inset-0 z-30"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
          }}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold" style={{ color: 'var(--accent)' }}>
              Task Details
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={async () => {
                  const id = selectedTask.id;
                  setSelectedTaskId(null);
                  await deleteTask(uid, id);
                }}
                aria-label="Delete task"
                className="p-1.5 rounded-lg cursor-pointer opacity-60 hover:opacity-100"
              >
                <Trash2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setSelectedTaskId(null)}
                aria-label="Close inspector"
                className="p-1.5 rounded-lg cursor-pointer opacity-60 hover:opacity-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <input
            type="text"
            value={selectedTask.title}
            onChange={(e) =>
              void updateTaskDetails(uid, selectedTask.id, {
                ...selectedTask,
                title: e.target.value,
              })
            }
            className="w-full text-base font-semibold bg-transparent outline-none border-b pb-2"
            style={{ borderColor: 'var(--border-hairline)' }}
          />

          {/* Domain Switch: Real Life vs Study */}
          <div>
            <label className="block text-[11px] font-medium mb-1.5" style={{ color: 'var(--ink-muted)' }}>
              Task Area
            </label>
            <div
              className="grid grid-cols-2 gap-1 p-1 rounded-lg border"
              style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
            >
              {(['irl', 'study'] as TaskDomain[]).map((dom) => {
                const active = getTaskDomain(selectedTask) === dom;
                return (
                  <button
                    key={dom}
                    type="button"
                    onClick={() => {
                      if (dom === 'irl') {
                        void updateTaskDetails(uid, selectedTask.id, {
                          ...selectedTask,
                          taskDomain: 'irl',
                          linkedSubjectId: '',
                          linkedChapterId: '',
                          linkedSubtopicId: '',
                        });
                      } else {
                        void updateTaskDetails(uid, selectedTask.id, {
                          ...selectedTask,
                          taskDomain: 'study',
                          irlPreset: '',
                        });
                      }
                    }}
                    className="py-1 rounded text-xs font-semibold cursor-pointer"
                    style={
                      active
                        ? { backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }
                        : { color: 'var(--ink-secondary)' }
                    }
                  >
                    {dom === 'irl' ? 'Real Life' : 'Study'}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--ink-muted)' }}>
                Due Date
              </label>
              <input
                type="date"
                value={selectedTask.dueDate}
                onChange={(e) =>
                  void updateTaskDetails(uid, selectedTask.id, {
                    ...selectedTask,
                    dueDate: e.target.value,
                  })
                }
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border font-mono-tabular outline-none"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-hairline)',
                }}
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--ink-muted)' }}>
                Estimated Time (min)
              </label>
              <input
                type="number"
                min={0}
                max={1440}
                value={selectedTask.estimatedMinutes}
                onChange={(e) =>
                  void updateTaskDetails(uid, selectedTask.id, {
                    ...selectedTask,
                    estimatedMinutes: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border font-mono-tabular outline-none"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-hairline)',
                }}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--ink-muted)' }}>
                IRL Space
              </label>
              <select
                value={selectedTask.folderId}
                onChange={(e) =>
                  void updateTaskDetails(uid, selectedTask.id, {
                    ...selectedTask,
                    folderId: e.target.value,
                  })
                }
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border outline-none"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                <option value="">No Space</option>
                {spaces.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--ink-muted)' }}>
                Recurrence
              </label>
              <select
                value={selectedTask.recurrence || 'none'}
                onChange={(e) =>
                  void updateTaskDetails(uid, selectedTask.id, {
                    ...selectedTask,
                    recurrence: e.target.value as TaskRecurrence,
                  })
                }
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border outline-none"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                <option value="none">Once</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </select>
            </div>
          </div>

          {getTaskDomain(selectedTask) === 'irl' && (
            <div>
              <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--ink-muted)' }}>
                Real-Life Type
              </label>
              <select
                value={selectedTask.irlPreset || ''}
                onChange={(e) =>
                  void updateTaskDetails(uid, selectedTask.id, {
                    ...selectedTask,
                    irlPreset: e.target.value as IrlPresetKind,
                  })
                }
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border outline-none"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                <option value="">None</option>
                <option value="errand">Errand</option>
                <option value="chore">Home Chore</option>
                <option value="call">Call / Text</option>
                <option value="health">Health</option>
              </select>
            </div>
          )}

          {selectedTask.recurrence && selectedTask.recurrence !== 'none' && !selectedTask.completed && (
            <div
              className="p-2.5 rounded-lg border flex items-center justify-between gap-2 text-xs"
              style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
            >
              <span style={{ color: 'var(--ink-muted)' }}>
                {selectedTask.lastCompletedDate
                  ? `Last done ${formatShortDate(selectedTask.lastCompletedDate)}`
                  : 'Repeats automatically on check-off'}
              </span>
              <button
                type="button"
                onClick={() => void toggleTaskCompleted(uid, selectedTask.id, true)}
                className="px-2 py-1 rounded border text-[11px] font-medium cursor-pointer shrink-0"
                style={{
                  borderColor: 'var(--border-strong)',
                  color: 'var(--accent)',
                }}
              >
                Retire Task
              </button>
            </div>
          )}

          {/* Linked Chapter Subtopic Section */}
          {(getTaskDomain(selectedTask) === 'study' ||
            Boolean(
              selectedTask.linkedSubjectId ||
                selectedTask.linkedChapterId ||
                selectedTask.linkedSubtopicId
            )) && (
            <div className="space-y-2.5 pt-2 border-t" style={{ borderColor: 'var(--border-hairline)' }}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold flex items-center gap-1.5" style={{ color: 'var(--accent)' }}>
                  <BookOpen className="w-3.5 h-3.5" />
                  Linked Chapter Subtopic
                </span>
                {selectedTask.linkedSubtopicId && subtopicMap.get(selectedTask.linkedSubtopicId) && (
                  <button
                    type="button"
                    onClick={() => {
                      const st = subtopicMap.get(selectedTask.linkedSubtopicId!);
                      if (st) onStartTimerForSubtopic(st);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold cursor-pointer"
                    style={{ backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }}
                  >
                    <Play className="w-3 h-3" />
                    Focus Timer
                  </button>
                )}
              </div>

              <div className="space-y-2">
                <select
                  value={selectedTask.linkedSubjectId || ''}
                  onChange={(e) =>
                    void updateTaskDetails(uid, selectedTask.id, {
                      ...selectedTask,
                      linkedSubjectId: e.target.value,
                      linkedChapterId: '',
                      linkedSubtopicId: '',
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border outline-none"
                  style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                >
                  <option value="">No Subject Linked</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code ? `${s.code} · ${s.title}` : s.title}
                    </option>
                  ))}
                </select>

                {selectedTask.linkedSubjectId && (
                  <select
                    value={selectedTask.linkedChapterId || ''}
                    onChange={(e) =>
                      void updateTaskDetails(uid, selectedTask.id, {
                        ...selectedTask,
                        linkedChapterId: e.target.value,
                        linkedSubtopicId: '',
                      })
                    }
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border outline-none"
                    style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                  >
                    <option value="">All Chapters</option>
                    {selectedTaskChapters.map((c) => (
                      <option key={c.id} value={c.id}>
                        Ch. {c.chapterNumber || '—'} · {c.title}
                      </option>
                    ))}
                  </select>
                )}

                {(selectedTask.linkedSubjectId || selectedTask.linkedChapterId) && (
                  <select
                    value={selectedTask.linkedSubtopicId || ''}
                    onChange={(e) => {
                      const nextStId = e.target.value;
                      const st = nextStId ? subtopicMap.get(nextStId) : undefined;
                      void updateTaskDetails(uid, selectedTask.id, {
                        ...selectedTask,
                        linkedSubjectId: st ? st.subjectId : selectedTask.linkedSubjectId,
                        linkedChapterId: st ? st.chapterId : selectedTask.linkedChapterId,
                        linkedSubtopicId: nextStId,
                      });
                    }}
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border outline-none"
                    style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                  >
                    <option value="">Select Chapter Subtopic...</option>
                    {selectedTaskSubtopics.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.title}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>
          )}

          {/* Subtasks Section */}
          <div className="space-y-2.5 pt-2 border-t" style={{ borderColor: 'var(--border-hairline)' }}>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold" style={{ color: 'var(--accent)' }}>
                Subtasks
              </span>
              <SubtaskCompletionRing subtasks={selectedTask.subtasks} />
            </div>

            <div className="space-y-1.5">
              {selectedTask.subtasks.map((sub) => (
                <div
                  key={sub.id}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border"
                  style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      const next = selectedTask.subtasks.map((s) =>
                        s.id === sub.id ? { ...s, done: !s.done } : s
                      );
                      void updateTaskSubtasks(uid, selectedTask.id, next);
                    }}
                    className="flex items-center gap-2 text-left flex-1 min-w-0 cursor-pointer"
                  >
                    <span
                      className="w-4 h-4 rounded border flex items-center justify-center shrink-0"
                      style={{
                        borderColor: sub.done ? 'var(--accent)' : 'var(--border-strong)',
                        backgroundColor: sub.done ? 'var(--accent)' : 'transparent',
                        color: 'var(--ink-on-accent)',
                      }}
                    >
                      {sub.done && <Check className="w-3 h-3" />}
                    </span>
                    <span className={`text-xs truncate ${sub.done ? 'line-through opacity-55' : ''}`}>
                      {sub.title}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = selectedTask.subtasks.filter((s) => s.id !== sub.id);
                      void updateTaskSubtasks(uid, selectedTask.id, next);
                    }}
                    className="p-1 cursor-pointer opacity-50 hover:opacity-100"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex gap-1.5">
              <input
                type="text"
                value={newSubtaskTitle}
                onChange={(e) => setNewSubtaskTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleAddSubtask(selectedTask);
                  }
                }}
                placeholder="Add subtask..."
                className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border outline-none"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-hairline)',
                }}
              />
              <button
                type="button"
                onClick={() => void handleAddSubtask(selectedTask)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }}
              >
                Add
              </button>
            </div>
          </div>

          {/* Notes */}
          <div className="pt-2 border-t" style={{ borderColor: 'var(--border-hairline)' }}>
            <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--ink-muted)' }}>
              Notes
            </label>
            <textarea
              rows={5}
              value={selectedTask.notes}
              onChange={(e) =>
                void updateTaskDetails(uid, selectedTask.id, {
                  ...selectedTask,
                  notes: e.target.value,
                })
              }
              placeholder="Write notes or context..."
              className="w-full p-2.5 text-xs rounded-lg border outline-none resize-none leading-relaxed"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-hairline)',
              }}
            />
          </div>
        </aside>
      )}
    </div>
  );
};
