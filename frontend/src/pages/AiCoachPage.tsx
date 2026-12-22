import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarPlus, CheckCircle2, Sparkles } from 'lucide-react';
import { AiInsightsPanel } from '../components/AiInsightsPanel';
import { Layout } from '../components/Layout';
import { apiFetch } from '../lib/api';
import { calculateLocalSlabAmount } from '../lib/slabCalc';
import type { CoachMessage, PredictionData, TariffSlab } from '../types';

const PROMPT_CHIPS = [
  'How do I stay under my target units?',
  'Optimize my EV charging schedule',
  'Why is today high?',
  'Which appliance should I turn off?',
  'Audit my old EB bills and slab risk',
  'Plan next week',
];

function renderFormattedReply(text: string): React.ReactNode {
  return text.split('\n').map((line, lineIdx) => {
    const parts = line.split(/(\*\*[^*]+\*\*|_[^_]+_)/g);
    return (
      <p key={lineIdx} className={lineIdx > 0 ? 'mt-1.5' : ''}>
        {parts.map((part, i) => {
          if (part.startsWith('**') && part.endsWith('**')) {
            return (
              <strong key={i} className="font-bold text-[#0F214D]">
                {part.slice(2, -2)}
              </strong>
            );
          }
          if (part.startsWith('_') && part.endsWith('_')) {
            return (
              <em key={i} className="text-[11px] text-slate-400">
                {part.slice(1, -1)}
              </em>
            );
          }
          return <React.Fragment key={i}>{part}</React.Fragment>;
        })}
      </p>
    );
  });
}

export const AiCoachPage: React.FC = () => {
  const [messages, setMessages] = useState<CoachMessage[]>([]);
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const threadEndRef = useRef<HTMLDivElement | null>(null);

  const [prediction, setPrediction] = useState<PredictionData | null>(null);
  const [slabs, setSlabs] = useState<TariffSlab[]>([]);
  const [acHoursCut, setAcHoursCut] = useState(1);
  const [planMsg, setPlanMsg] = useState('');

  const loadAll = async () => {
    const [hist, predRes, settingsRes] = await Promise.all([
      apiFetch<{ messages: CoachMessage[]; gemini_configured: boolean }>(
        '/api/coach/history'
      ),
      apiFetch<{ prediction: PredictionData }>('/api/predictions'),
      apiFetch<{ slabs: TariffSlab[] }>('/api/settings'),
    ]);
    setMessages(hist.messages);
    setGeminiConfigured(hist.gemini_configured);
    setPrediction(predRes.prediction);
    setSlabs(settingsRes.slabs);
  };

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setInput('');
    setMessages((prev) => [...prev, { role: 'user', content: trimmed }]);
    setSending(true);
    try {
      const res = await apiFetch<{ reply: string }>('/api/coach/chat', {
        method: 'POST',
        body: JSON.stringify({ message: trimmed }),
      });
      setMessages((prev) => [...prev, { role: 'assistant', content: res.reply }]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: err instanceof Error ? err.message : 'Unable to reach AI Coach.',
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const baseUnits = prediction?.predicted_units || 0;
  const savedUnits = Math.round(acHoursCut * 1.5 * 30 * 10) / 10; // ~1.5kW AC * hrs * 30d
  const simUnits = Math.max(0, Math.round((baseUnits - savedUnits) * 10) / 10);
  const simBill = calculateLocalSlabAmount(simUnits, slabs);

  const nextSlabLimit =
    prediction?.bill_calculation.next_slab?.from_unit ??
    prediction?.bill_calculation.current_slab?.to_unit ??
    null;
  const cutNeeded =
    nextSlabLimit && baseUnits > nextSlabLimit
      ? Math.round((baseUnits - nextSlabLimit) * 10) / 10
      : 0;

  return (
    <Layout
      title="Your AI energy coach"
      subtitle="Friendly tips from your usage and slabs"
      headerRightExtra={
        <span className="rounded-full bg-white border border-slate-200 px-3.5 py-1.5 text-xs font-semibold text-slate-600 shadow-sm">
          {geminiConfigured ? 'Gemini Live' : 'Data-grounded'}
        </span>
      }
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: WattWise Coach Chat matching Image 2 */}
        <div className="lg:col-span-7 ww-card border-t-4 border-t-[#2558D9] p-6 flex flex-col min-h-[540px]">
          <div className="flex items-center gap-3 pb-4">
            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#2558D9] to-[#7C3AED] text-white flex items-center justify-center shadow-sm">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#0F214D]">WattWise Coach</h2>
              <p className="text-xs text-slate-500">
                Numbers come from your own data
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pb-4">
            {PROMPT_CHIPS.map((chip, idx) => (
              <button
                key={chip}
                onClick={() => sendMessage(chip)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  idx === 0
                    ? 'bg-gradient-to-r from-[#FFB020] to-[#F59E0B] text-[#0F214D] shadow-sm hover:opacity-95'
                    : idx % 3 === 1
                    ? 'bg-sky-50 border border-sky-200 text-[#2558D9] hover:bg-sky-100'
                    : idx % 3 === 2
                    ? 'bg-emerald-50 border border-emerald-200 text-[#059669] hover:bg-emerald-100'
                    : 'bg-indigo-50 border border-indigo-200 text-indigo-700 hover:bg-indigo-100'
                }`}
              >
                {chip}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto space-y-3 py-2 max-h-[360px] pr-1">
            {messages.length === 0 ? (
              <div className="rounded-2xl bg-slate-50 border border-slate-200/70 p-5 text-xs text-slate-600 leading-relaxed">
                Ask anything about your bills, appliances, or slab thresholds. All numbers
                are calculated from your stored SQLite home data.
              </div>
            ) : (
              messages.map((m, idx) => (
                <div
                  key={idx}
                  className={`flex ${
                    m.role === 'user' ? 'justify-end' : 'justify-start'
                  }`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-xs sm:text-sm leading-relaxed ${
                      m.role === 'user'
                        ? 'bg-gradient-to-r from-[#2558D9] to-[#1D4ED8] text-white font-medium shadow-sm'
                        : 'bg-[#F4F8FF] border border-blue-200/70 text-slate-800'
                    }`}
                  >
                    {m.role === 'assistant'
                      ? renderFormattedReply(m.content)
                      : m.content}
                  </div>
                </div>
              ))
            )}
            {sending && (
              <div className="text-xs text-slate-400 px-2">Analyzing your data...</div>
            )}
            <div ref={threadEndRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage(input);
            }}
            className="pt-4 flex items-center gap-2.5"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask your energy coach anything..."
              className="ww-input flex-1"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="ww-btn-primary shrink-0 px-5"
            >
              Send
            </button>
          </form>
        </div>

        {/* Right: What-if estimator + Avoid the next slab (matches Image 2) */}
        <div className="lg:col-span-5 space-y-5">
          <div className="ww-card border-t-4 border-t-[#10B981] p-6">
            <h2 className="text-base font-bold text-[#0F214D] mb-2">
              What-if estimator
            </h2>
            <p className="text-xs text-slate-600 mb-3">
              AC hours cut per day: <strong>{acHoursCut}</strong>
            </p>
            <input
              type="range"
              min={0}
              max={4}
              step={0.5}
              value={acHoursCut}
              onChange={(e) => setAcHoursCut(Number(e.target.value))}
              className="w-full accent-[#F59E0B] mb-4"
            />

            <div className="rounded-2xl border-2 border-[#10B981] bg-[#ECFDF5]/60 p-4 text-center">
              <p className="text-lg font-extrabold text-[#0F214D]">
                {baseUnits > 0
                  ? `New estimate: ${simUnits} units`
                  : 'Upload a bill to simulate'}
              </p>
              <p className="text-xs font-semibold text-[#047857] mt-0.5">
                Saves {savedUnits} units
                {simBill.configured && simBill.totalAmount !== null
                  ? ` • Est. ₹${simBill.totalAmount.toLocaleString('en-IN')}`
                  : ''}
              </p>
            </div>
          </div>

          <div className="ww-card border-t-4 border-t-[#F59E0B] p-6">
            <h2 className="text-base font-bold text-[#0F214D] mb-4">
              Avoid the next slab
            </h2>
            {!prediction?.bill_calculation.slabs_configured ? (
              <p className="text-xs text-slate-500">
                No slab rates set yet.{' '}
                <Link to="/settings" className="text-[#2558D9] font-semibold underline">
                  Check official TNEB rates in Settings
                </Link>
                .
              </p>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">
                    {prediction.bill_calculation.current_slab?.label || 'Slab limit'}
                  </span>
                  <span className="font-bold text-[#0F214D]">
                    {prediction.bill_calculation.current_slab?.to_unit ?? 'Top'} units
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Predicted</span>
                  <span className="font-bold text-[#0F214D]">{baseUnits} units</span>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                  <span className="text-slate-500">Cut needed</span>
                  <span className="font-bold text-[#059669]">
                    {cutNeeded > 0 ? `${cutNeeded} units` : 'Within slab'}
                  </span>
                </div>
              </div>
            )}

            <div className="mt-4 pt-4 border-t border-slate-100">
              <button
                type="button"
                onClick={async () => {
                  const res = await apiFetch<{ added_rules: number }>('/api/ai/apply-plan', {
                    method: 'POST',
                  });
                  setPlanMsg(
                    res.added_rules > 0
                      ? `Added ${res.added_rules} AI rule(s) to Schedule!`
                      : 'AI saving rules are already in your Schedule.'
                  );
                }}
                className="ww-btn-primary w-full !py-2 !text-xs"
              >
                <CalendarPlus className="w-3.5 h-3.5" />
                <span>Apply AI Saving Plan to Schedule</span>
              </button>
              {planMsg && (
                <p className="mt-2 text-xs font-semibold text-[#059669] flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {planMsg}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-6">
        <AiInsightsPanel />
      </div>
    </Layout>
  );
};
