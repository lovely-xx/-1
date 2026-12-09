import React, { useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Pin,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import { FuturePlan } from '../types';
import { formatShortDate } from '../utils/date';
import {
  createFuturePlan,
  deleteFuturePlan,
  updateFuturePlan,
} from '../services/workspaceDb';

interface LifeViewProps {
  uid: string;
  plans: FuturePlan[];
  pinnedGoalId: string;
  onPinGoal: (goalId: string, title: string) => Promise<void>;
}

const RECOMMENDED_HORIZONS = ['1 Week', '2 Weeks', '1 Month', '3 Months', '6 Months', '1 Year'];

export const LifeView: React.FC<LifeViewProps> = ({
  uid,
  plans,
  pinnedGoalId,
  onPinGoal,
}) => {
  const [planTitle, setPlanTitle] = useState('');
  const [planHorizon, setPlanHorizon] = useState('1 Month');
  const [planCategory, setPlanCategory] = useState('Personal');
  const [planTargetDate, setPlanTargetDate] = useState('');
  const [planDescription, setPlanDescription] = useState('');
  const [milestoneInputs, setMilestoneInputs] = useState<Record<string, string>>({});
  const [expandedJourney, setExpandedJourney] = useState<Record<string, boolean>>({});

  const handleCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planTitle.trim()) return;
    await createFuturePlan(uid, {
      title: planTitle,
      horizon: planHorizon.trim() || '1 Month',
      category: planCategory,
      targetDate: planTargetDate,
      description: planDescription,
    });
    setPlanTitle('');
    setPlanTargetDate('');
    setPlanDescription('');
  };

  return (
    <div className="max-w-5xl mx-auto p-5 md:p-8 space-y-6">
      <form
        onSubmit={handleCreatePlan}
        className="rounded-xl border p-4 space-y-3"
        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold" style={{ color: 'var(--accent)' }}>
            New Flexible Plan
          </span>
          <span className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
            Pick a timeframe or type your own
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {RECOMMENDED_HORIZONS.map((preset) => {
            const active = planHorizon === preset;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => setPlanHorizon(preset)}
                className="px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors"
                style={{
                  backgroundColor: active ? 'var(--accent)' : 'var(--bg-canvas)',
                  color: active ? 'var(--ink-on-accent)' : 'var(--ink-secondary)',
                  borderColor: active ? 'var(--accent)' : 'var(--border-hairline)',
                }}
              >
                {preset}
              </button>
            );
          })}
        </div>

        <div className="grid sm:grid-cols-4 gap-2.5">
          <input
            type="text"
            value={planTitle}
            onChange={(e) => setPlanTitle(e.target.value)}
            placeholder="What do you want to explore or build?"
            className="sm:col-span-2 px-3 py-2 text-xs rounded-lg border outline-none"
            style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
          />
          <input
            type="text"
            value={planHorizon}
            onChange={(e) => setPlanHorizon(e.target.value)}
            placeholder="Custom length (e.g. 10 days)"
            className="px-3 py-2 text-xs rounded-lg border outline-none"
            style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
          />
          <input
            type="date"
            value={planTargetDate}
            onChange={(e) => setPlanTargetDate(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border font-mono-tabular outline-none"
            style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
          />
        </div>
        <div className="flex flex-wrap gap-2.5">
          <input
            type="text"
            value={planCategory}
            onChange={(e) => setPlanCategory(e.target.value)}
            placeholder="Area (Personal, Study, Health...)"
            className="w-44 px-3 py-1.5 text-xs rounded-lg border outline-none"
            style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
          />
          <input
            type="text"
            value={planDescription}
            onChange={(e) => setPlanDescription(e.target.value)}
            placeholder="Gentle note or intention..."
            className="flex-1 min-w-[200px] px-3 py-1.5 text-xs rounded-lg border outline-none"
            style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
          />
          <button
            type="submit"
            disabled={!planTitle.trim()}
            className="px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-40"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }}
          >
            Save Plan
          </button>
        </div>
      </form>

      {plans.length === 0 ? (
        <div
          className="rounded-xl border p-10 text-center space-y-2"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
        >
          <Target className="w-6 h-6 mx-auto" style={{ color: 'var(--accent)' }} />
          <p className="text-sm font-medium">No plans yet</p>
          <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
            Start small with a 1-week or 1-month intention, break it into milestones, and sketch a journey plan for each step.
          </p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {plans.map((plan) => {
            const isPinned = pinnedGoalId === plan.id;
            const mText = milestoneInputs[plan.id] || '';
            const doneCount = plan.milestones.filter((m) => m.done).length;
            return (
              <div
                key={plan.id}
                className="rounded-xl border p-5 space-y-4 flex flex-col justify-between"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-mono-tabular mb-1" style={{ color: 'var(--accent)' }}>
                        {plan.horizon} · {plan.category}
                        {plan.targetDate ? ` · ${formatShortDate(plan.targetDate)}` : ''}
                      </div>
                      <h3 className="text-base font-semibold leading-snug">{plan.title}</h3>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => void onPinGoal(plan.id, plan.title)}
                        title="Pin to top-right corner"
                        className="p-1.5 rounded-lg border cursor-pointer"
                        style={{
                          backgroundColor: isPinned ? 'var(--accent)' : 'transparent',
                          color: isPinned ? 'var(--ink-on-accent)' : 'var(--ink-muted)',
                          borderColor: isPinned ? 'var(--accent)' : 'var(--border-hairline)',
                        }}
                      >
                        <Pin className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteFuturePlan(uid, plan.id)}
                        className="p-1.5 rounded-lg cursor-pointer opacity-50 hover:opacity-100"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {plan.description && (
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
                      {plan.description}
                    </p>
                  )}

                  {/* Milestones with Per-Milestone Journey Plan */}
                  <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--border-hairline)' }}>
                    <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                      <span>Milestones &amp; Journey Plans</span>
                      <span className="font-mono-tabular">
                        {doneCount}/{plan.milestones.length}
                      </span>
                    </div>

                    <div className="space-y-2">
                      {plan.milestones.map((ms) => {
                        const jOpen = expandedJourney[ms.id] ?? Boolean(ms.journeyPlan);
                        return (
                          <div
                            key={ms.id}
                            className="rounded-lg border p-2.5 space-y-2"
                            style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  const next = plan.milestones.map((m) =>
                                    m.id === ms.id ? { ...m, done: !m.done } : m
                                  );
                                  void updateFuturePlan(uid, { ...plan, milestones: next });
                                }}
                                className="flex items-center gap-2 text-left text-xs cursor-pointer min-w-0 flex-1"
                              >
                                <span
                                  className="w-4 h-4 rounded border flex items-center justify-center shrink-0"
                                  style={{
                                    borderColor: ms.done ? 'var(--accent)' : 'var(--border-strong)',
                                    backgroundColor: ms.done ? 'var(--accent)' : 'transparent',
                                    color: 'var(--ink-on-accent)',
                                  }}
                                >
                                  {ms.done && <Check className="w-3 h-3" />}
                                </span>
                                <span className={`truncate ${ms.done ? 'line-through opacity-55' : ''}`}>
                                  {ms.text}
                                </span>
                              </button>

                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedJourney((prev) => ({ ...prev, [ms.id]: !jOpen }))
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] border cursor-pointer"
                                  style={{
                                    borderColor: 'var(--border-hairline)',
                                    color: ms.journeyPlan ? 'var(--accent)' : 'var(--ink-muted)',
                                  }}
                                >
                                  {jOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                  Journey
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const next = plan.milestones.filter((m) => m.id !== ms.id);
                                    void updateFuturePlan(uid, { ...plan, milestones: next });
                                  }}
                                  className="p-1 opacity-50 hover:opacity-100 cursor-pointer"
                                  aria-label="Remove milestone"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            </div>

                            {jOpen && (
                              <textarea
                                rows={2}
                                value={ms.journeyPlan || ''}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  const next = plan.milestones.map((m) =>
                                    m.id === ms.id ? { ...m, journeyPlan: val } : m
                                  );
                                  void updateFuturePlan(uid, { ...plan, milestones: next });
                                }}
                                placeholder="How will you get to this milestone? Steps, checkpoints, gentle reminders..."
                                className="w-full p-2 text-[11px] rounded-md border outline-none resize-none leading-relaxed"
                                style={{
                                  backgroundColor: 'var(--bg-surface)',
                                  borderColor: 'var(--border-hairline)',
                                }}
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex gap-1.5 pt-1">
                      <input
                        type="text"
                        value={mText}
                        onChange={(e) =>
                          setMilestoneInputs((prev) => ({ ...prev, [plan.id]: e.target.value }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && mText.trim()) {
                            e.preventDefault();
                            const newId = `ms_${Date.now().toString(36)}`;
                            const next = [
                              ...plan.milestones,
                              { id: newId, text: mText.trim(), done: false, journeyPlan: '' },
                            ];
                            setMilestoneInputs((prev) => ({ ...prev, [plan.id]: '' }));
                            setExpandedJourney((prev) => ({ ...prev, [newId]: true }));
                            void updateFuturePlan(uid, { ...plan, milestones: next });
                          }
                        }}
                        placeholder="Add milestone & press Enter..."
                        className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border outline-none"
                        style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
