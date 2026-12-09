import React, { useEffect, useState } from 'react';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { fetchAccountabilityReport } from '../services/workspaceDb';
import { AccountabilityReport } from '../types';

export const PartnerReportView: React.FC<{ reportId: string }> = ({ reportId }) => {
  const [report, setReport] = useState<AccountabilityReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchAccountabilityReport(reportId)
      .then((res) => {
        if (!active) return;
        setReport(res);
      })
      .catch(() => {
        if (!active) return;
        setError('Unable to load this accountability report.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reportId]);

  return (
    <div
      className="min-h-screen flex items-center justify-center p-6"
      style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--ink-primary)' }}
    >
      <div
        className="max-w-lg w-full rounded-2xl border p-8 space-y-6"
        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--accent)' }}>
            <ShieldCheck className="w-4 h-4" />
            Accountability Partner Check-In
          </div>
          <a
            href="#/"
            className="inline-flex items-center gap-1 text-xs underline"
            style={{ color: 'var(--ink-secondary)' }}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Open App
          </a>
        </div>

        {loading ? (
          <div className="py-8 text-xs font-mono-tabular" style={{ color: 'var(--ink-muted)' }}>
            Loading check-in summary...
          </div>
        ) : error || !report ? (
          <div className="py-6 text-sm" style={{ color: 'var(--ink-secondary)' }}>
            {error || 'This accountability report could not be found.'}
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <div className="text-xs" style={{ color: 'var(--ink-muted)' }}>
                Shared by {report.senderLabel}
              </div>
              <h1 className="font-serif-editorial text-2xl font-semibold mt-1">
                {report.habitName} · {report.missedDays} days missed
              </h1>
            </div>

            <div
              className="p-4 rounded-xl border space-y-1"
              style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
            >
              <div className="text-[11px] font-semibold" style={{ color: 'var(--ink-muted)' }}>
                Stated Reason / Context
              </div>
              <p className="text-sm leading-relaxed">{report.excuse}</p>
            </div>

            <div
              className="p-4 rounded-xl border space-y-1"
              style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-strong)' }}
            >
              <div className="text-[11px] font-semibold" style={{ color: 'var(--accent)' }}>
                Commitment &amp; Recovery Plan
              </div>
              <p className="text-sm leading-relaxed">{report.recoveryPlan}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
