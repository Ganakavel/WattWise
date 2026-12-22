import React, { useState } from 'react';
import { CalendarPlus, CheckCircle2, Sparkles, Zap } from 'lucide-react';
import { apiFetch } from '../lib/api';

interface AiInsightsResponse {
  used_gemini: boolean;
  headline: string;
  anomaly_note: string;
  ev_tip: string;
  drivers: string[];
  actions: Array<{
    appliance: string;
    action: string;
    likely_units_saved: number;
    estimated_rupees: number | null;
  }>;
}

export const AiInsightsPanel: React.FC<{ compact?: boolean }> = ({
  compact = false,
}) => {
  const [insights, setInsights] = useState<AiInsightsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [planSavedMsg, setPlanSavedMsg] = useState('');
  const [error, setError] = useState('');

  const runAiAudit = async () => {
    setLoading(true);
    setError('');
    setPlanSavedMsg('');
    try {
      const res = await apiFetch<AiInsightsResponse>('/api/ai/insights', {
        method: 'POST',
      });
      setInsights(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to generate AI audit');
    } finally {
      setLoading(false);
    }
  };

  const applyToSchedule = async () => {
    const res = await apiFetch<{ added_rules: number }>('/api/ai/apply-plan', {
      method: 'POST',
    });
    setPlanSavedMsg(
      res.added_rules > 0
        ? `Added ${res.added_rules} AI rule(s) to your Schedule!`
        : 'AI saving rules are already active in your Schedule.'
    );
  };

  return (
    <div className="ww-card p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#EAF3FF] flex items-center justify-center">
            <Sparkles className="w-4 h-4 text-[#2558D9]" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#0F214D]">
              AI Energy Audit &amp; Anomaly Explainer
            </h2>
            <p className="text-xs text-slate-500">
              Analyzes your old EB bills, EV/AC loads, and today&apos;s ±20% trend
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={runAiAudit}
          disabled={loading}
          className="ww-btn-primary !py-2 !px-4 !text-xs"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>{loading ? 'Analyzing...' : insights ? 'Re-run AI Audit' : 'Run AI Audit'}</span>
        </button>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700 mb-3">
          {error}
        </div>
      )}

      {!insights ? (
        <div className="rounded-2xl bg-slate-50 border border-dashed border-slate-200 p-4 text-xs text-slate-500 flex items-center justify-between gap-3">
          <span>
            Click <strong>Run AI Audit</strong> to get an AI breakdown of why your usage
            changed, EV charging optimization, and top actions to save units.
          </span>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-2xl bg-[#EAF3FF] p-4">
            <div className="flex items-center justify-between gap-2 mb-1">
              <p className="text-sm font-bold text-[#0F214D]">{insights.headline}</p>
              <span className="rounded-full bg-white px-2.5 py-0.5 text-[10px] font-bold text-[#2558D9] shrink-0">
                {insights.used_gemini ? 'Gemini AI' : 'Data-grounded AI'}
              </span>
            </div>
            <p className="text-xs text-slate-700">{insights.anomaly_note}</p>
          </div>

          {!compact && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-2xl bg-slate-50 p-4 space-y-2">
                <p className="text-xs font-bold text-[#0F214D]">Key bill drivers</p>
                <ul className="space-y-1.5 text-xs text-slate-600 list-disc pl-4">
                  {insights.drivers.map((d, i) => (
                    <li key={i}>{d}</li>
                  ))}
                </ul>
              </div>

              <div className="rounded-2xl bg-amber-50/70 border border-amber-200/70 p-4 space-y-2">
                <p className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5 text-[#F59E0B]" />
                  EV &amp; Peak Load Optimizer
                </p>
                <p className="text-xs text-amber-900 leading-relaxed">
                  {insights.ev_tip}
                </p>
              </div>
            </div>
          )}

          {insights.actions.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
              <div className="flex flex-wrap gap-2">
                {insights.actions.map((a, idx) => (
                  <span
                    key={idx}
                    className="rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-semibold text-[#059669]"
                  >
                    {a.appliance}: {a.action} (-{a.likely_units_saved} u)
                  </span>
                ))}
              </div>
              <button
                type="button"
                onClick={applyToSchedule}
                className="ww-btn-secondary !py-1.5 !px-3 !text-xs"
              >
                <CalendarPlus className="w-3.5 h-3.5" />
                <span>Add AI Plan to Schedule</span>
              </button>
            </div>
          )}

          {planSavedMsg && (
            <p className="text-xs font-semibold text-[#059669] flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              {planSavedMsg}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
