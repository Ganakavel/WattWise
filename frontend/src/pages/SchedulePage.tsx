import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Cloud,
  CloudRain,
  RefreshCw,
  Sun,
} from 'lucide-react';
import { Layout } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';
import type { PredictionData, WeatherDay, WeatherRule } from '../types';

interface CustomRule {
  id: number;
  rule_date: string | null;
  appliance_name: string;
  action_text: string;
  rule_type: string;
}

interface ScheduleResponse {
  forecast: {
    source: string;
    city: string;
    error?: string;
    days: WeatherDay[];
  };
  custom_rules: CustomRule[];
}

function ruleUnitsEstimate(rule: WeatherRule): number {
  if (typeof rule.estimated_units_saved === 'number') {
    return Math.round(rule.estimated_units_saved * 10) / 10;
  }
  if (rule.type === 'ac_off_fan') return 3.5;
  if (rule.type === 'ac_eco_1h' || rule.type === 'ac_eco') return 1.5;
  if (rule.type === 'ac_26_fan') return 1.1;
  if (rule.type === 'ac_eco_30') return 0.8;
  if (rule.type === 'geyser_eco') return 0.7;
  return 0.5;
}

function estimateDayUnitsSaved(day: WeatherDay): number {
  if (typeof day.estimated_units_saved === 'number') {
    return Math.round(day.estimated_units_saved * 10) / 10;
  }
  let saved = 0;
  for (const r of day.rules) {
    saved += ruleUnitsEstimate(r);
  }
  return Math.round(saved * 10) / 10;
}

export const SchedulePage: React.FC = () => {
  const { user } = useAuth();
  const isDark = Boolean(user?.dark_mode);
  const [data, setData] = useState<ScheduleResponse | null>(null);
  const [marginalRate, setMarginalRate] = useState<number | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'month' | 'week' | 'list'>('month');
  const [viewYear, setViewYear] = useState<number>(new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(new Date().getMonth());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadSchedule = async () => {
    setLoading(true);
    setError('');
    try {
      const [schedSettled, predSettled] = await Promise.allSettled([
        apiFetch<ScheduleResponse>('/api/schedule'),
        apiFetch<{ prediction: PredictionData }>('/api/predictions'),
      ]);
      if (schedSettled.status === 'fulfilled') {
        const schedRes = schedSettled.value;
        setData(schedRes);
        if (schedRes.forecast.days.length > 0 && !selectedDate) {
          const first = schedRes.forecast.days[0].date;
          setSelectedDate(first);
          const d = new Date(first + 'T00:00:00');
          setViewYear(d.getFullYear());
          setViewMonth(d.getMonth());
        }
      } else {
        throw schedSettled.reason;
      }
      if (predSettled.status === 'fulfilled') {
        setMarginalRate(predSettled.value.prediction?.bill_calculation?.marginal_rate ?? null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load schedule');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSchedule();
  }, []);

  const days = data?.forecast.days || [];
  const customRules = data?.custom_rules || [];
  const dayMap = new Map(days.map((d) => [d.date, d]));
  const todayIso = days[0]?.date || null;
  const activeDay = (selectedDate && dayMap.get(selectedDate)) || days[0] || null;

  const totalSavedWindow =
    Math.round(days.reduce((s, d) => s + estimateDayUnitsSaved(d), 0) * 10) / 10;

  const formatIso = (dt: Date) =>
    `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
      dt.getDate()
    ).padStart(2, '0')}`;

  const monthAnchor = new Date(viewYear, viewMonth, 1);
  const monthLabel = monthAnchor.toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });
  const firstWeekday = monthAnchor.getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

  interface CalendarCell {
    dayNum: number;
    iso: string;
    isCurrentMonth: boolean;
    shortMonth: string;
  }

  const calendarCells: CalendarCell[] = [];
  for (let i = firstWeekday - 1; i >= 0; i--) {
    const dt = new Date(viewYear, viewMonth, -i);
    calendarCells.push({
      dayNum: dt.getDate(),
      iso: formatIso(dt),
      isCurrentMonth: false,
      shortMonth: dt.toLocaleDateString('en-IN', { month: 'short' }),
    });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const dt = new Date(viewYear, viewMonth, d);
    calendarCells.push({
      dayNum: d,
      iso: formatIso(dt),
      isCurrentMonth: true,
      shortMonth: dt.toLocaleDateString('en-IN', { month: 'short' }),
    });
  }
  const trailingCount = (7 - (calendarCells.length % 7)) % 7;
  for (let i = 1; i <= trailingCount; i++) {
    const dt = new Date(viewYear, viewMonth + 1, i);
    calendarCells.push({
      dayNum: dt.getDate(),
      iso: formatIso(dt),
      isCurrentMonth: false,
      shortMonth: dt.toLocaleDateString('en-IN', { month: 'short' }),
    });
  }

  const shiftMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const jumpToday = () => {
    if (days[0]) {
      const d = new Date(days[0].date + 'T00:00:00');
      setViewYear(d.getFullYear());
      setViewMonth(d.getMonth());
      setSelectedDate(days[0].date);
    }
  };

  const selectForecastDay = (iso: string) => {
    setSelectedDate(iso);
    const dt = new Date(iso + 'T00:00:00');
    setViewYear(dt.getFullYear());
    setViewMonth(dt.getMonth());
  };

  const nextMonthForecastCount = days.filter((d) => {
    const dt = new Date(d.date + 'T00:00:00');
    return (
      dt.getFullYear() > viewYear ||
      (dt.getFullYear() === viewYear && dt.getMonth() > viewMonth)
    );
  }).length;

  const visibleDays =
    viewMode === 'week' ? days.slice(0, 7) : viewMode === 'list' ? days : [];

  const headerPeriodLabel = (() => {
    if (viewMode === 'month') return monthLabel;
    const rangeDays = visibleDays;
    if (rangeDays.length === 0) return monthLabel;
    const startLbl = new Date(rangeDays[0].date + 'T00:00:00').toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
    });
    const endLbl = new Date(
      rangeDays[rangeDays.length - 1].date + 'T00:00:00'
    ).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
    });
    return viewMode === 'week'
      ? `Next 7 Days (${startLbl} – ${endLbl})`
      : `14-Day Forecast (${startLbl} – ${endLbl})`;
  })();

  return (
    <Layout
      title="Schedule and weather calendar"
      subtitle="Which appliances to turn off each day across Open-Meteo 14-day forecasts"
      headerRightExtra={
        <div
          className={`inline-flex rounded-full border p-1 shadow-sm ${
            isDark
              ? 'bg-[#0C193B] border-sky-400/25'
              : 'bg-white border-slate-200'
          }`}
        >
          {[
            { k: 'month', l: 'Month' },
            { k: 'week', l: 'Week' },
            { k: 'list', l: '14-Day List' },
          ].map((tab) => (
            <button
              key={tab.k}
              onClick={() => setViewMode(tab.k as typeof viewMode)}
              className={`px-3 py-1 rounded-full text-xs font-semibold transition ${
                viewMode === tab.k
                  ? 'bg-gradient-to-r from-[#2558D9] to-[#0284C7] text-white shadow-sm'
                  : isDark
                  ? 'text-slate-300 hover:text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.l}
            </button>
          ))}
        </div>
      }
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Repaired Multi-Month Calendar Grid + Week / 14-Day List */}
        <div
          className={`lg:col-span-8 ww-card border-t-4 border-t-[#2558D9] p-6 ${
            isDark
              ? '!bg-gradient-to-br !from-[#0E1E4A] !via-[#0B1738] !to-[#09122D] !border-sky-400/25'
              : ''
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div className="flex items-center gap-3">
              <h2 className="text-base font-bold text-[#0F214D]">{headerPeriodLabel}</h2>
              {viewMode === 'month' && (
                <div
                  className={`inline-flex items-center gap-1 rounded-xl border p-1 ${
                    isDark
                      ? 'bg-[#081330]/90 border-sky-400/25'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => shiftMonth(-1)}
                    className={`p-1.5 rounded-lg transition ${
                      isDark
                        ? 'hover:bg-sky-500/20 text-slate-300 hover:text-white'
                        : 'hover:bg-white text-slate-600'
                    }`}
                    title="Previous month"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={jumpToday}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition ${
                      isDark
                        ? 'bg-[#152B64] hover:bg-[#1E3B85] text-sky-100 border border-sky-400/25'
                        : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200/80'
                    }`}
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    onClick={() => shiftMonth(1)}
                    className={`relative p-1.5 rounded-lg transition ${
                      isDark
                        ? 'hover:bg-sky-500/20 text-slate-300 hover:text-white'
                        : 'hover:bg-white text-slate-600'
                    }`}
                    title="Next month"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                    {nextMonthForecastCount > 0 && (
                      <span className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-sky-400" />
                    )}
                  </button>
                </div>
              )}
            </div>

            {days.length > 0 && (
              <span
                className={`rounded-full px-3.5 py-1 text-xs font-semibold border ${
                  isDark
                    ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300 shadow-[0_0_16px_rgba(16,185,129,0.14)]'
                    : 'bg-[#ECFDF5] border-emerald-200 text-[#047857]'
                }`}
              >
                About {totalSavedWindow} units can be saved (14-day window)
              </span>
            )}
          </div>

          {nextMonthForecastCount > 0 && viewMode === 'month' && (
            <div
              className={`mb-4 rounded-xl px-3.5 py-2.5 text-xs flex items-center justify-between gap-2 border ${
                isDark
                  ? 'bg-gradient-to-r from-[#13295E]/90 to-[#0E204B]/90 border-sky-400/30 text-sky-100'
                  : 'bg-blue-50 border-blue-200 text-slate-700'
              }`}
            >
              <span>
                {nextMonthForecastCount} forecast day(s) extend into next month.
              </span>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                className={`font-bold shrink-0 rounded-lg px-2.5 py-1 transition ${
                  isDark
                    ? 'bg-sky-500/20 hover:bg-sky-500/30 text-sky-300'
                    : 'text-[#2558D9] hover:underline'
                }`}
              >
                View Next Month →
              </button>
            </div>
          )}

          {error && (
            <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700">
              {error}
            </div>
          )}

          {loading ? (
            <div className="py-12 text-center text-sm text-slate-500">
              Fetching Open-Meteo 14-day forecast...
            </div>
          ) : data?.forecast.source !== 'open-meteo' ? (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-6 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-3">
              <span>{data?.forecast.error || 'Weather forecast unavailable offline.'}</span>
              <button
                type="button"
                onClick={loadSchedule}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 font-semibold text-amber-900 border border-amber-300 hover:bg-amber-100/70 transition"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retry forecast
              </button>
            </div>
          ) : viewMode === 'month' ? (
            <div>
              <div className="grid grid-cols-7 gap-2 mb-2.5 text-center text-[11px] font-bold uppercase tracking-wider text-slate-400">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((w) => (
                  <div key={w}>{w}</div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-2.5">
                {calendarCells.map((cell) => {
                  const forecastDay = dayMap.get(cell.iso);
                  const isSelected = activeDay?.date === cell.iso;
                  const isToday = todayIso === cell.iso;
                  const saved = forecastDay ? estimateDayUnitsSaved(forecastDay) : null;
                  const hasCustom = customRules.some(
                    (cr) => cr.rule_date === cell.iso
                  );

                  if (!forecastDay) {
                    return (
                      <div
                        key={cell.iso}
                        className={`min-h-[88px] rounded-2xl border p-2.5 text-xs flex flex-col justify-between transition ${
                          isDark
                            ? cell.isCurrentMonth
                              ? 'border-slate-700/45 bg-[#0A1533]/75 text-slate-400'
                              : 'border-slate-800/40 bg-[#071026]/55 text-slate-600'
                            : cell.isCurrentMonth
                            ? 'border-slate-200/60 bg-slate-50/50 text-slate-400'
                            : 'border-slate-100/80 bg-slate-50/20 text-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold">
                            {cell.dayNum}
                            {!cell.isCurrentMonth ? ` ${cell.shortMonth}` : ''}
                          </span>
                          {hasCustom && (
                            <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />
                          )}
                        </div>
                        <span
                          className={`text-[10px] ${
                            isDark ? 'text-slate-500/75' : 'opacity-60'
                          }`}
                        >
                          {cell.isCurrentMonth ? 'No forecast' : ''}
                        </span>
                      </div>
                    );
                  }

                  const isRainy =
                    forecastDay.condition === 'Rainy' ||
                    forecastDay.condition === 'Thunderstorm';
                  const isHot = forecastDay.tmax >= 31;

                  const tileTint = isDark
                    ? isSelected
                      ? 'border-amber-400 bg-gradient-to-br from-[#1E40AF]/65 via-[#163072] to-[#0E2152] ring-2 ring-amber-400/30 shadow-[0_0_22px_rgba(251,191,36,0.22)]'
                      : isRainy
                      ? 'border-sky-400/40 bg-gradient-to-br from-[#102A60] to-[#0B1C45] hover:border-sky-300/70 hover:shadow-[0_0_16px_rgba(56,189,248,0.18)]'
                      : isHot
                      ? 'border-amber-400/45 bg-gradient-to-br from-[#351D31]/90 via-[#1E1D42] to-[#111C3D] hover:border-amber-300/75 hover:shadow-[0_0_16px_rgba(251,191,36,0.18)]'
                      : 'border-indigo-400/30 bg-gradient-to-br from-[#15285A] to-[#0E1C42] hover:border-sky-400/60'
                    : isSelected
                    ? 'border-[#F59E0B] bg-amber-50 ring-2 ring-[#F59E0B]/40'
                    : isRainy
                    ? 'border-sky-200 bg-sky-50/60 hover:border-[#2558D9]'
                    : isHot
                    ? 'border-amber-200/80 bg-amber-50/40 hover:border-[#F59E0B]'
                    : 'border-slate-200/80 bg-white hover:border-blue-400';

                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      onClick={() => selectForecastDay(cell.iso)}
                      className={`min-h-[88px] rounded-2xl border p-2.5 text-left flex flex-col justify-between transition ${tileTint} ${
                        !cell.isCurrentMonth && !isSelected ? 'opacity-85' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 w-full">
                        <span
                          className={`text-xs font-bold truncate ${
                            isDark ? 'text-white' : 'text-slate-900'
                          }`}
                        >
                          {cell.dayNum}
                          {!cell.isCurrentMonth ? (
                            <span
                              className={`ml-1 text-[10px] font-semibold ${
                                isDark ? 'text-sky-300/80' : 'text-slate-500'
                              }`}
                            >
                              {cell.shortMonth}
                            </span>
                          ) : null}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          {isToday && (
                            <span className="rounded-md bg-gradient-to-r from-[#2558D9] to-[#0284C7] px-1.5 py-0.5 text-[9px] font-bold text-white leading-none shadow-sm">
                              Today
                            </span>
                          )}
                          {hasCustom && (
                            <span
                              className="w-1.5 h-1.5 rounded-full bg-sky-400"
                              title="Custom / AI rule active"
                            />
                          )}
                        </div>
                      </div>
                      <div
                        className={`flex items-center gap-1.5 text-[11px] font-semibold ${
                          isDark ? 'text-slate-200' : 'text-slate-700'
                        }`}
                      >
                        {isRainy ? (
                          <CloudRain
                            className={`w-3.5 h-3.5 shrink-0 ${
                              isDark ? 'text-sky-300' : 'text-[#2558D9]'
                            }`}
                          />
                        ) : isHot ? (
                          <Sun
                            className={`w-3.5 h-3.5 shrink-0 ${
                              isDark ? 'text-amber-400' : 'text-[#F59E0B]'
                            }`}
                          />
                        ) : (
                          <Cloud
                            className={`w-3.5 h-3.5 shrink-0 ${
                              isDark ? 'text-slate-300' : 'text-slate-400'
                            }`}
                          />
                        )}
                        <span>{Math.round(forecastDay.tmax)}°</span>
                      </div>
                      <span
                        className={`text-[11px] font-bold ${
                          isDark ? 'text-emerald-300' : 'text-[#059669]'
                        }`}
                      >
                        {saved && saved > 0 ? `-${saved} u` : '0 u'}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div
                className={`mt-4 pt-3 border-t flex flex-wrap items-center gap-4 text-[11px] ${
                  isDark
                    ? 'border-sky-400/20 text-slate-300'
                    : 'border-slate-100 text-slate-500'
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-gradient-to-r from-[#2558D9] to-[#0284C7]" />
                  Today
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className={`w-2.5 h-2.5 rounded-sm border ${
                      isDark
                        ? 'border-amber-400 bg-[#173374]'
                        : 'border-[#F59E0B] bg-amber-50'
                    }`}
                  />
                  Selected day
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CloudRain
                    className={`w-3.5 h-3.5 ${
                      isDark ? 'text-sky-300' : 'text-[#2558D9]'
                    }`}
                  />
                  Rainy (AC off)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Sun
                    className={`w-3.5 h-3.5 ${
                      isDark ? 'text-amber-400' : 'text-[#F59E0B]'
                    }`}
                  />
                  Hot (≥ 31°C)
                </span>
                <span
                  className={`font-semibold ${
                    isDark ? 'text-emerald-300' : 'text-[#059669]'
                  }`}
                >
                  -u = likely saved
                </span>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {visibleDays.map((d) => {
                const isSelected = activeDay?.date === d.date;
                const isToday = todayIso === d.date;
                const saved = estimateDayUnitsSaved(d);
                return (
                  <button
                    key={d.date}
                    type="button"
                    onClick={() => selectForecastDay(d.date)}
                    className={`rounded-2xl border p-4 text-left transition ${
                      isDark
                        ? isSelected
                          ? 'border-amber-400 bg-gradient-to-br from-[#1E40AF]/60 to-[#112457] ring-1 ring-amber-400/50'
                          : 'border-sky-400/25 bg-[#0E1E4A]/90 hover:border-sky-300/60'
                        : isSelected
                        ? 'border-[#F59E0B] bg-amber-50 ring-1 ring-[#F59E0B]'
                        : 'border-slate-200/80 hover:border-blue-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-sm font-bold ${
                            isDark ? 'text-white' : 'text-slate-900'
                          }`}
                        >
                          {new Date(d.date + 'T00:00:00').toLocaleDateString('en-IN', {
                            weekday: 'short',
                            day: 'numeric',
                            month: 'short',
                          })}
                        </span>
                        {isToday && (
                          <span className="rounded-full bg-[#2558D9] px-2 py-0.5 text-[10px] font-bold text-white">
                            Today
                          </span>
                        )}
                      </div>
                      <span
                        className={`text-xs font-bold shrink-0 ${
                          isDark ? 'text-emerald-300' : 'text-[#059669]'
                        }`}
                      >
                        -{saved} units
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1 flex items-center gap-1.5">
                      {d.condition === 'Rainy' || d.condition === 'Thunderstorm' ? (
                        <CloudRain
                          className={`w-3.5 h-3.5 ${
                            isDark ? 'text-sky-300' : 'text-[#2558D9]'
                          }`}
                        />
                      ) : d.tmax >= 31 ? (
                        <Sun
                          className={`w-3.5 h-3.5 ${
                            isDark ? 'text-amber-400' : 'text-[#F59E0B]'
                          }`}
                        />
                      ) : (
                        <Cloud
                          className={`w-3.5 h-3.5 ${
                            isDark ? 'text-slate-300' : 'text-slate-400'
                          }`}
                        />
                      )}
                      <span>
                        {d.condition} • {d.tmax}°C max / {d.tmin}°C min
                      </span>
                    </p>
                    {d.rules.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {d.rules.map((r, idx) => (
                          <span
                            key={idx}
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              isDark
                                ? 'bg-sky-500/15 border border-sky-400/25 text-sky-200'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {r.badge}
                          </span>
                        ))}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Selected Day Shortlist + How it decides */}
        <div className="lg:col-span-4 space-y-5">
          <div
            className={`ww-card border-t-4 border-t-[#F59E0B] p-6 ${
              isDark
                ? '!bg-gradient-to-br !from-[#0E1E4A] !to-[#0A1533] !border-sky-400/25'
                : ''
            }`}
          >
            {activeDay ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-[#0F214D]">
                    {new Date(activeDay.date + 'T00:00:00').toLocaleDateString('en-IN', {
                      weekday: 'short',
                      day: 'numeric',
                      month: 'short',
                    })}
                  </h2>
                  {activeDay.date === todayIso && (
                    <span className="rounded-full bg-gradient-to-r from-[#2558D9] to-[#0284C7] px-2.5 py-0.5 text-[10px] font-bold text-white">
                      Today
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-1 mb-4">
                  {activeDay.condition === 'Rainy' ||
                  activeDay.condition === 'Thunderstorm' ? (
                    <CloudRain
                      className={`w-3.5 h-3.5 ${
                        isDark ? 'text-sky-300' : 'text-[#2558D9]'
                      }`}
                    />
                  ) : activeDay.tmax >= 31 ? (
                    <Sun
                      className={`w-3.5 h-3.5 ${
                        isDark ? 'text-amber-400' : 'text-[#F59E0B]'
                      }`}
                    />
                  ) : (
                    <Cloud
                      className={`w-3.5 h-3.5 ${
                        isDark ? 'text-slate-300' : 'text-slate-400'
                      }`}
                    />
                  )}
                  <span>
                    {activeDay.condition}
                    {activeDay.precipitation_mm > 0 ? ` (${activeDay.precipitation_mm} mm)` : ''}, high{' '}
                    {activeDay.tmax}°C, low {activeDay.tmin}°C
                  </span>
                </p>

                <p className="text-xs font-bold text-slate-800 mb-2.5">
                  Shortlist: turn off or cut back
                </p>
                <div className="space-y-2.5">
                  {activeDay.rules.length === 0 ? (
                    <p
                      className={`text-xs rounded-xl border p-3 ${
                        isDark
                          ? 'bg-[#091432] border-sky-400/20 text-slate-300'
                          : 'bg-slate-50 border-slate-200/70 text-slate-500'
                      }`}
                    >
                      No matching weather cutbacks for your saved non-essential appliances on this day. Add or unmark AC, Geyser, Washer, or Iron in Appliances to unlock weather savings.
                    </p>
                  ) : (
                    activeDay.rules.map((r, idx) => {
                      const u = ruleUnitsEstimate(r);
                      const rs =
                        marginalRate !== null ? Math.round(u * marginalRate) : null;
                      return (
                        <div
                          key={idx}
                          className={`space-y-0.5 rounded-xl border p-2.5 ${
                            isDark
                              ? 'bg-[#0A1638]/85 border-sky-400/20'
                              : 'bg-slate-50/70 border-slate-200/60'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-slate-800">{r.badge}</span>
                            <span
                              className={`font-bold shrink-0 ${
                                isDark ? 'text-emerald-300' : 'text-[#059669]'
                              }`}
                            >
                              ~{u} units{rs !== null ? ` (₹${rs})` : ''}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 leading-snug">
                            {r.detail}
                          </p>
                        </div>
                      );
                    })
                  )}
                </div>
                <p
                  className={`text-[11px] text-slate-400 mt-4 pt-3 border-t ${
                    isDark ? 'border-sky-400/20' : 'border-slate-100'
                  }`}
                >
                  Rupees saved = units × your slab rate. Likely estimates; hours are
                  assumptions.
                </p>
              </>
            ) : (
              <p className="text-xs text-slate-500">Select a date on the calendar.</p>
            )}
          </div>

          <div
            className={`ww-card border-t-4 border-t-[#10B981] p-6 ${
              isDark
                ? '!bg-gradient-to-br !from-[#0E1E4A] !to-[#0A1533] !border-sky-400/25'
                : ''
            }`}
          >
            <h3 className="text-base font-bold text-[#0F214D] mb-3">
              How it decides
            </h3>
            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-600">Hot day, 31°C or more</span>
                <span
                  className={`rounded-full px-2.5 py-0.5 font-bold ${
                    isDark
                      ? 'bg-rose-500/15 border border-rose-400/35 text-rose-200'
                      : 'bg-rose-50 text-rose-700'
                  }`}
                >
                  AC 26°C + fan
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-600">Warm day, 30°C</span>
                <span
                  className={`rounded-full px-2.5 py-0.5 font-bold ${
                    isDark
                      ? 'bg-amber-500/15 border border-amber-400/35 text-amber-200'
                      : 'bg-amber-50 text-amber-800'
                  }`}
                >
                  AC 1 hr less
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-600">Mild or rainy day (&lt; 30°C)</span>
                <span
                  className={`rounded-full px-2.5 py-0.5 font-bold ${
                    isDark
                      ? 'bg-sky-500/15 border border-sky-400/35 text-sky-200'
                      : 'bg-sky-50 text-[#2558D9]'
                  }`}
                >
                  AC off, use fan
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-600">Warm morning, above 23°C</span>
                <span
                  className={`rounded-full px-2.5 py-0.5 font-bold ${
                    isDark
                      ? 'bg-emerald-500/15 border border-emerald-400/35 text-emerald-200'
                      : 'bg-emerald-50 text-[#059669]'
                  }`}
                >
                  Geyser off earlier
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-600">Weekend</span>
                <span
                  className={`rounded-full px-2.5 py-0.5 font-bold ${
                    isDark
                      ? 'bg-indigo-500/15 border border-indigo-400/35 text-indigo-200'
                      : 'bg-indigo-50 text-indigo-700'
                  }`}
                >
                  Batch washing, ironing
                </span>
              </div>
            </div>
            <p
              className={`text-[11px] text-slate-400 mt-3 pt-3 border-t ${
                isDark ? 'border-sky-400/20' : 'border-slate-100'
              }`}
            >
              Filtered to your non-essential appliances and scaled by their rated watts.
            </p>
          </div>
        </div>
      </div>
    </Layout>
  );
};
