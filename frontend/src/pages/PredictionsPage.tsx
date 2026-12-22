import React, { useEffect, useState } from 'react';
import { AiInsightsPanel } from '../components/AiInsightsPanel';
import { Layout } from '../components/Layout';
import { apiFetch } from '../lib/api';
import { evaluatePredictionAlerts } from '../utils/notifications';
import type {
  CalibrationSummary,
  DailyStatus,
  PredictionData,
  TipsResponse,
} from '../types';

interface PredictionsApiResponse {
  prediction: PredictionData;
  tips: TipsResponse;
  calibration: CalibrationSummary;
  daily_status: DailyStatus;
}

export const PredictionsPage: React.FC = () => {
  const [data, setData] = useState<PredictionsApiResponse | null>(null);
  const [acHoursCut, setAcHoursCut] = useState(1);
  const [targetInput, setTargetInput] = useState('');
  const [loading, setLoading] = useState(true);

  const loadData = async (customTarget?: number) => {
    setLoading(true);
    try {
      const qs =
        customTarget !== undefined && !Number.isNaN(customTarget)
          ? `?target_units=${customTarget}`
          : '';
      const res = await apiFetch<PredictionsApiResponse>(`/api/predictions${qs}`);
      setData(res);
      evaluatePredictionAlerts(res.prediction?.predicted_units);
      if (customTarget === undefined && res.tips.target_units !== null) {
        setTargetInput(String(res.tips.target_units));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const pred = data?.prediction;
  const bc = pred?.bill_calculation;
  const tips = data?.tips;
  const predUnits = pred?.predicted_units ?? 0;

  // Find AC watts from user appliances or fallback 1500W for the interactive slider
  const acItem = data?.calibration.items.find((i) =>
    i.name.toLowerCase().includes('ac') || i.name.toLowerCase().includes('air')
  );
  const acKw = acItem ? acItem.watts / 1000 : 1.5;
  const sliderSaved = Math.round(acKw * acHoursCut * 30 * 10) / 10;
  const sliderTotal = Math.max(0, Math.round((predUnits - sliderSaved) * 10) / 10);

  const nextLimit =
    bc?.next_slab?.from_unit ?? bc?.current_slab?.to_unit ?? null;
  const overLimit =
    nextLimit && predUnits > nextLimit
      ? Math.round(predUnits - nextLimit)
      : null;

  return (
    <Layout
      title="Prediction and tips"
      subtitle="Next cycle estimate and how to bring it down"
      headerRightExtra={
        <span className="rounded-full bg-white border border-slate-200 px-3.5 py-1.5 text-xs font-semibold text-slate-600 shadow-sm">
          Estimate
        </span>
      }
    >
      {loading && !data ? (
        <div className="ww-card p-10 text-center text-slate-500">
          Calculating cycle predictions and rule-based tips...
        </div>
      ) : (
        <div className="space-y-6">
          {/* Top 2 Cards matching Reference Image 3 */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Navy Card: Next cycle prediction */}
            <div className="lg:col-span-6 rounded-[22px] bg-gradient-to-br from-[#0F214D] via-[#17306B] to-[#1E40AF] text-white p-7 shadow-card flex flex-col justify-between">
              <div>
                <p className="text-xs font-medium text-blue-200">
                  Next cycle prediction ({pred?.method_label})
                </p>
                <div className="flex items-baseline gap-2 mt-2">
                  <span className="text-5xl font-extrabold tracking-tight">
                    {pred?.has_prediction ? Math.round(predUnits) : '—'}
                  </span>
                  <span className="text-lg font-semibold text-blue-200">units</span>
                </div>
                <p className="text-xs text-blue-200 mt-2">
                  {bc?.slabs_configured && bc.total_amount !== null
                    ? `Estimated bill ₹${bc.total_amount.toLocaleString('en-IN')} (${
                        bc.current_slab?.label || ''
                      })`
                    : 'Configure official TNEB slab rates in Settings to estimate ₹'}
                </p>
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-2">
                {overLimit !== null && nextLimit !== null ? (
                  <span className="rounded-full bg-[#F59E0B] px-3.5 py-1 text-xs font-bold text-[#0F214D]">
                    {overLimit} units over the {nextLimit} limit
                  </span>
                ) : (
                  <span className="rounded-full bg-white/15 px-3.5 py-1 text-xs font-semibold text-blue-100">
                    {pred?.daily_avg
                      ? `${pred.daily_avg} units/day × ${pred.days_in_cycle} days`
                      : 'Upload bills to predict'}
                  </span>
                )}
              </div>
            </div>

            {/* Right White Card: What if you use less AC? */}
            <div className="lg:col-span-6 ww-card border-t-4 border-t-[#2558D9] p-7 flex flex-col justify-between">
              <div>
                <h2 className="text-lg font-bold text-[#0F214D]">
                  What if you use less AC?
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 mb-4">
                  Move the slider to see the new total
                </p>
                <p className="text-xs font-bold text-slate-800 mb-2">
                  Run AC {acHoursCut} hour{acHoursCut === 1 ? '' : 's'} less per day for
                  30 days
                </p>
                <input
                  type="range"
                  min={0}
                  max={4}
                  step={0.5}
                  value={acHoursCut}
                  onChange={(e) => setAcHoursCut(Number(e.target.value))}
                  className="w-full accent-[#2558D9] mb-4"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-3xl font-extrabold text-[#0F214D]">
                    {pred?.has_prediction ? `${sliderTotal} units` : '—'}
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Likely saves {sliderSaved} units ({acKw} units per AC hour)
                  </p>
                </div>
                {nextLimit && (
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-bold ${
                      sliderTotal <= nextLimit
                        ? 'bg-emerald-50 text-[#059669]'
                        : 'bg-amber-50 text-amber-800'
                    }`}
                  >
                    {sliderTotal <= nextLimit
                      ? `Within the ${nextLimit} limit`
                      : `${Math.round(sliderTotal - nextLimit)} over ${nextLimit}`}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Bottom Full-Width Card: Turn these off, biggest first (matches Image 3) */}
          <div className="ww-card border-t-4 border-t-[#10B981] p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="text-base font-bold text-[#0F214D]">
                  Turn these off, biggest first
                </h2>
                <p className="text-xs text-slate-500">
                  Ranked by watts. Fridge and router are never suggested.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500">Target units:</span>
                <input
                  type="number"
                  value={targetInput}
                  onChange={(e) => setTargetInput(e.target.value)}
                  className="ww-input !w-24 !py-1.5 !text-xs"
                />
                <button
                  type="button"
                  onClick={() => loadData(Number(targetInput))}
                  className="ww-btn-primary !py-1.5 !px-3 !text-xs"
                >
                  Apply
                </button>
              </div>
            </div>

            {!tips?.tips.length ? (
              <p className="text-xs text-slate-500 py-4">{tips?.note}</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {tips.tips.map((t, idx) => (
                  <div
                    key={t.appliance_id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs sm:text-sm"
                  >
                    <p className="text-slate-800 flex items-center gap-2.5">
                      <span
                        className={`w-6 h-6 rounded-full inline-flex items-center justify-center text-[11px] font-extrabold shrink-0 ${
                          idx === 0
                            ? 'bg-rose-100 text-rose-700'
                            : idx === 1
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-blue-100 text-[#2558D9]'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <span>
                        <strong className="text-[#0F214D]">{t.appliance_name}</strong> •{' '}
                        {t.watts} W: likely switch off ~{t.hours_off_per_day} hrs/day
                      </span>
                    </p>
                    <span className="rounded-full bg-emerald-50 border border-emerald-200 px-3 py-0.5 font-bold text-[#059669] text-xs shrink-0">
                      {t.likely_units_saved} units
                      {t.estimated_rupees_saved !== null
                        ? ` (est. ₹${t.estimated_rupees_saved})`
                        : ''}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <p className="text-[11px] text-slate-400 mt-4 pt-3 border-t border-slate-100">
              Likely estimates. Rupees saved = units saved × your slab rate.
            </p>
          </div>

          <AiInsightsPanel />
        </div>
      )}
    </Layout>
  );
};
