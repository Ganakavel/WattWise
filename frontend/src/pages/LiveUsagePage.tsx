import React, { useEffect, useRef, useState } from 'react';
import {
  FileSpreadsheet,
  Flame,
  ShieldAlert,
  Zap,
} from 'lucide-react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AiInsightsPanel } from '../components/AiInsightsPanel';
import {
  ChartTooltip,
  GraphHighlightLegend,
  useChartTheme,
} from '../components/ChartTheme';
import { Layout } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import { apiFetch, buildLiveWsUrl } from '../lib/api';
import {
  DEFAULT_HIGH_V,
  DEFAULT_LOW_V,
  evaluateTelemetryAlerts,
} from '../utils/notifications';
import type { TelemetrySummary } from '../types';

export const LiveUsagePage: React.FC = () => {
  const { user } = useAuth();
  const ct = useChartTheme();
  const [summary, setSummary] = useState<TelemetrySummary | null>(null);
  const [rangeTab, setRangeTab] = useState<'1d' | '7d' | '14d' | '30d'>('1d');
  const [csvMsg, setCsvMsg] = useState('');
  const [error, setError] = useState('');
  const [uploadingCsv, setUploadingCsv] = useState(false);
  const [nowClock, setNowClock] = useState<Date>(() => new Date());
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNowClock(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const loadInitial = async () => {
    const telRes = await apiFetch<TelemetrySummary>('/api/telemetry/live');
    setSummary(telRes);
    evaluateTelemetryAlerts(telRes.latest, user ?? undefined);
  };

  useEffect(() => {
    loadInitial().catch((e) => setError(e.message));
    const ws = new WebSocket(buildLiveWsUrl());
    wsRef.current = ws;
    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.summary) {
          setSummary(msg.summary);
          evaluateTelemetryAlerts(msg.summary.latest, user ?? undefined);
        }
      } catch {
        // ignore
      }
    };
    ws.onerror = () => {
      // Serverless hosts (e.g. Vercel) do not support persistent WebSockets; polling fallback handles updates.
    };
    const timer = window.setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send('ping');
      } else {
        loadInitial().catch(() => {});
      }
    }, 10000);
    return () => {
      window.clearInterval(timer);
      ws.close();
    };
  }, []);

  const handleCsvImport = async (file: File) => {
    setUploadingCsv(true);
    setCsvMsg('');
    setError('');
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await apiFetch<{ imported_rows: number; summary: TelemetrySummary }>(
        '/api/telemetry/csv',
        { method: 'POST', body: form }
      );
      setSummary(res.summary);
      setCsvMsg(`Imported ${res.imported_rows} readings from ${file.name}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'CSV import failed');
    } finally {
      setUploadingCsv(false);
    }
  };

  const latest = summary?.latest;
  const ds = summary?.daily_status;
  const baselineDaily = ds?.baseline_daily_avg ?? null;
  const fullDayAvg = ds?.full_day_baseline ?? baselineDaily;
  const baselineWatts = fullDayAvg ? Math.round((fullDayAvg * 1000) / 24) : null;

  const recent = summary?.recent_readings || [];
  const istHourParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    hourCycle: 'h23',
  }).format(nowClock);
  const currentHour = parseInt(istHourParts, 10) % 24;
  const currentHourLabel = `${String(currentHour).padStart(2, '0')}:00`;

  const hourlySeries = recent.map((r) => {
    const fallbackWatts = r.watts ?? r.usual_watts ?? 0;
    const uw = r.usual_watts ?? (baselineWatts ? Math.round(fallbackWatts * 0.82) : null);
    const range = r.usual_range ?? (uw !== null ? [Math.round(uw * 0.84), Math.round(uw * 1.16)] : null);
    const hrNum = parseInt((r.time_label || '00').slice(0, 2), 10);
    const isFutureHour = !Number.isNaN(hrNum) && hrNum > currentHour;
    return {
      ...r,
      actual_watts: isFutureHour || r.watts === null ? null : r.watts,
      usual_watts: uw,
      usual_range: range,
    };
  });

  const pastSeries = hourlySeries.filter((p) => p.actual_watts !== null);
  const currentHourPoint =
    hourlySeries.find((p) => p.time_label === currentHourLabel && p.actual_watts !== null) ||
    pastSeries[pastSeries.length - 1] ||
    null;
  const peakReading = pastSeries.reduce(
    (max, r) => ((r.actual_watts ?? 0) > (max?.actual_watts ?? 0) ? r : max),
    pastSeries[0] || null
  );
  const forecastPeak = hourlySeries.reduce(
    (max, r) => ((r.usual_watts ?? 0) > (max?.usual_watts ?? 0) ? r : max),
    hourlySeries[0] || null
  );

  const selectedDaysCount =
    rangeTab === '30d' ? 30 : rangeTab === '14d' ? 14 : 7;
  const recentDays = (summary?.daily_history || []).slice(-selectedDaysCount);
  const baselineDailyWatts = fullDayAvg
    ? Math.round((fullDayAvg * 1000) / 24)
    : recentDays.length > 0
    ? Math.round(
        recentDays.reduce((s, d) => s + (d.avg_watts || 0), 0) / recentDays.length
      )
    : null;

  const multiDaySeries = recentDays.map((d) => ({
    time_label: new Date(d.day + 'T00:00:00').toLocaleDateString('en-IN', {
      month: 'short',
      day: 'numeric',
    }),
    actual_watts: d.avg_watts,
    peak_watts: d.peak_watts,
    daily_units: d.daily_units,
    usual_watts: baselineDailyWatts,
    usual_range:
      baselineDailyWatts !== null
        ? [Math.round(baselineDailyWatts * 0.8), Math.round(baselineDailyWatts * 1.2)]
        : null,
  }));

  const isTodayView = rangeTab === '1d';
  const mainChartSeries = isTodayView ? hourlySeries : multiDaySeries;
  const mainLatestLabel = isTodayView
    ? currentHourLabel
    : multiDaySeries[multiDaySeries.length - 1]?.time_label || '';

  const barDays = recentDays.map((d) => ({
    label: new Date(d.day + 'T00:00:00').toLocaleDateString('en-IN', {
      month: 'short',
      day: 'numeric',
    }),
    daily_units: d.daily_units,
  }));

  return (
    <Layout
      title="Live usage & forecast"
      subtitle={
        isTodayView
          ? "Today's watts compared against your usual day"
          : `Live & daily watt trend over the last ${selectedDaysCount} days`
      }
      headerRightExtra={
        <div className="inline-flex rounded-full bg-white border border-slate-200 p-1 shadow-sm">
          {[
            { k: '1d', l: '1 day' },
            { k: '7d', l: '7 days' },
            { k: '14d', l: '14 days' },
            { k: '30d', l: '30 days' },
          ].map((tab) => (
            <button
              key={tab.k}
              onClick={() => setRangeTab(tab.k as typeof rangeTab)}
              className={`px-3 py-1 rounded-full text-xs font-semibold transition ${
                rangeTab === tab.k
                  ? 'bg-[#2558D9] text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.l}
            </button>
          ))}
        </div>
      }
    >
      <div className="space-y-6">
        {error && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700">
            {error}
          </div>
        )}
        {csvMsg && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800">
            {csvMsg}
          </div>
        )}

        {/* Top 3 KPI Cards matching Reference Live Usage Design */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* 1. Royal Blue Today Used */}
          <div className="rounded-[20px] bg-gradient-to-br from-[#2558D9] to-[#1D4ED8] text-white p-6 shadow-blueGlow flex flex-col justify-between">
            <div>
              <div className="flex items-baseline gap-2">
                <span className="text-4xl font-extrabold tracking-tight">
                  {summary?.today_daily_units !== null &&
                  summary?.today_daily_units !== undefined
                    ? `${summary.today_daily_units.toFixed(1)} kWh`
                    : '—'}
                </span>
                <span className="text-sm font-semibold text-blue-100">
                  used today
                </span>
              </div>
              <div className="mt-3">
                <span
                  className={`inline-block rounded-full px-3 py-0.5 text-xs font-bold ${
                    ds?.pct_diff !== null && ds?.pct_diff !== undefined && ds.pct_diff <= 0
                      ? 'bg-[#10B981] text-white'
                      : 'bg-white text-[#2558D9]'
                  }`}
                >
                  {ds?.pct_diff !== null && ds?.pct_diff !== undefined
                    ? `${Math.abs(Math.round(ds.pct_diff))}% ${
                        ds.pct_diff >= 0 ? 'above' : 'less than'
                      } usual day`
                    : `${ds?.status || 'Unknown'}`}
                </span>
              </div>
            </div>
            <p className="text-xs text-blue-100 mt-4">
              {baselineDaily && fullDayAvg && baselineDaily < fullDayAvg
                ? `Usual by ${currentHourLabel}: ${baselineDaily.toFixed(1)} kWh (Full day: ${fullDayAvg.toFixed(1)} kWh)`
                : fullDayAvg
                ? `Daily baseline avg: ${fullDayAvg.toFixed(1)} kWh`
                : 'latest kwh_total - kwh_total at midnight'}
            </p>
          </div>

          {/* 2. Warm Cream / Amber-bordered Live Meter */}
          <div className="rounded-[20px] bg-[#FFFBEB] border border-amber-300 p-6 flex flex-col justify-between">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-slate-600">
                  Live meter draw •{' '}
                  {nowClock.toLocaleTimeString('en-IN', {
                    timeZone: 'Asia/Kolkata',
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                    hour12: true,
                  })}
                </p>
                <div className="text-3xl font-extrabold text-[#0F214D] mt-2">
                  {latest && latest.watts !== null
                    ? `${Math.round(latest.watts)} W`
                    : currentHourPoint && currentHourPoint.actual_watts !== null
                    ? `${Math.round(currentHourPoint.actual_watts)} W`
                    : '—'}
                </div>
              </div>
              <div className="w-9 h-9 rounded-xl bg-amber-100 text-[#D97706] flex items-center justify-center">
                <Zap className="w-4 h-4" />
              </div>
            </div>
            <p className="text-xs text-slate-600 mt-4 flex flex-wrap items-center gap-2">
              <span>
                {latest
                  ? `${latest.voltage} V • ${latest.current ?? '—'} A • Meter ${latest.kwh_total} kWh`
                  : 'Waiting for smart meter reading'}
              </span>
              {latest &&
                (latest.voltage > (user?.voltage_high_limit ?? DEFAULT_HIGH_V) ||
                  (latest.voltage > 0 && latest.voltage < (user?.voltage_low_limit ?? DEFAULT_LOW_V))) && (
                  <span className="rounded-full bg-rose-100 text-rose-700 px-2 py-0.5 text-[10px] font-bold">
                    {latest.voltage > (user?.voltage_high_limit ?? DEFAULT_HIGH_V)
                      ? 'HIGH VOLTAGE ALERT'
                      : 'LOW VOLTAGE ALERT'}
                  </span>
                )}
            </p>
          </div>

          {/* 3. Soft Rose-bordered Busiest Hour */}
          <div className="rounded-[20px] bg-[#FEF2F2] border border-rose-300 p-6 flex flex-col justify-between">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-slate-600">Busiest hour so far</p>
                <div className="flex items-baseline gap-2 mt-2">
                  <span className="text-3xl font-extrabold text-[#0F214D]">
                    {peakReading ? peakReading.time_label : '—'}
                  </span>
                  <span className="text-sm font-bold text-rose-700">
                    {peakReading && peakReading.actual_watts !== null
                      ? `(${Math.round(peakReading.actual_watts)} W)`
                      : ''}
                  </span>
                </div>
              </div>
              <div className="w-9 h-9 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center">
                <Flame className="w-4 h-4" />
              </div>
            </div>
            <p className="text-xs text-slate-600 mt-4">
              {forecastPeak && forecastPeak.usual_watts !== null
                ? `Usual forecast peak: ${forecastPeak.time_label} (${Math.round(forecastPeak.usual_watts)} W)`
                : 'Peak load up to current hour'}
            </p>
          </div>
        </div>

        {/* Chart 1: Actual usage vs. usual day / multi-day trend (1 / 7 / 14 / 30 days) */}
        <div className="ww-card border-t-4 border-t-[#2558D9] p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-bold text-[#0F214D]">
                {isTodayView
                  ? 'Actual usage vs. usual day'
                  : `Actual usage vs. usual baseline (${selectedDaysCount} days)`}
              </h2>
              <p className="text-xs text-slate-500">
                {!isTodayView
                  ? `Daily average watts and peak draw across the last ${selectedDaysCount} days vs. ±20% usual band`
                  : summary?.hourly_mode === 'estimated_from_daily'
                  ? `Estimated curve up to ${currentHourLabel} • Future hours show usual forecast only`
                  : `Actual watts plotted up to Now (${currentHourLabel}) • Future hours hidden`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <span className="flex items-center gap-1.5 font-semibold text-slate-700">
                <span className="w-2.5 h-2.5 rounded-full bg-[#2558D9]" />{' '}
                {isTodayView ? `Actual (to ${currentHourLabel})` : 'Daily avg W'}
              </span>
              {!isTodayView && (
                <span className="flex items-center gap-1.5 font-semibold text-rose-500">
                  <span className="w-3.5 border-t-2 border-dotted border-rose-400" /> Peak W
                </span>
              )}
              <span className="flex items-center gap-1.5 font-semibold text-slate-500">
                <span className="w-3.5 border-t-2 border-dashed border-[#F59E0B]" />{' '}
                {isTodayView ? 'Usual day band' : 'Usual ±20% band'}
              </span>
            </div>
          </div>

          {mainChartSeries.length === 0 ? (
            <div className="h-60 flex items-center justify-center rounded-2xl bg-slate-50 border border-dashed border-slate-200 text-xs text-slate-500">
              No telemetry data for this range yet. Connect ESP32 or import a CSV below.
            </div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={mainChartSeries}>
                  <defs>
                    <linearGradient id="liveCurveFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={ct.linePrimary} stopOpacity={0.28} />
                      <stop offset="95%" stopColor={ct.linePrimary} stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke={ct.gridStroke}
                  />
                  <XAxis
                    dataKey="time_label"
                    axisLine={false}
                    tickLine={false}
                    interval={
                      rangeTab === '30d' ? 4 : rangeTab === '14d' ? 1 : rangeTab === '7d' ? 0 : 2
                    }
                    tick={{ fontSize: 11, fill: ct.axisTickColor }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `${v} W`}
                    tick={{ fontSize: 11, fill: ct.axisTickColor }}
                  />
                  <Tooltip
                    offset={18}
                    cursor={{
                      stroke: ct.isDark
                        ? 'rgba(56, 189, 248, 0.45)'
                        : 'rgba(37, 88, 217, 0.30)',
                      strokeWidth: 1.5,
                      strokeDasharray: '4 4',
                    }}
                    content={<ChartTooltip unit="W" />}
                  />
                  {isTodayView && (
                    <ReferenceLine
                      x={currentHourLabel}
                      stroke={ct.refLineColor}
                      strokeOpacity={0.45}
                      strokeDasharray="4 4"
                      strokeWidth={1.3}
                      label={{
                        value: `Now (${currentHourLabel})`,
                        position: 'top',
                        fill: ct.linePrimary,
                        fontSize: 11,
                        fontWeight: 700,
                      }}
                    />
                  )}
                  <Area
                    type="monotone"
                    dataKey="usual_range"
                    name="Usual range"
                    stroke="none"
                    fill={ct.bandFill}
                    fillOpacity={1}
                    dot={false}
                    activeDot={false}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="usual_watts"
                    name={isTodayView ? 'Usual day' : 'Usual baseline'}
                    stroke={ct.lineSecondary}
                    strokeWidth={2}
                    strokeDasharray="5 5"
                    dot={false}
                    activeDot={{
                      r: 3.5,
                      fill: ct.lineSecondary,
                      stroke: ct.isDark ? '#0B1633' : '#FFFFFF',
                      strokeWidth: 1.5,
                    }}
                  />
                  {!isTodayView && (
                    <Line
                      type="monotone"
                      dataKey="peak_watts"
                      name="Peak draw"
                      stroke="#FB7185"
                      strokeWidth={1.8}
                      strokeDasharray="3 3"
                      dot={false}
                      activeDot={{
                        r: 3.5,
                        fill: '#FB7185',
                        stroke: ct.isDark ? '#0B1633' : '#FFFFFF',
                        strokeWidth: 1.5,
                      }}
                    />
                  )}
                  <Area
                    type="monotone"
                    dataKey="actual_watts"
                    name={isTodayView ? 'Actual usage' : 'Daily avg usage'}
                    stroke={ct.linePrimary}
                    strokeWidth={3}
                    fill="url(#liveCurveFill)"
                    connectNulls={false}
                    dot={(props: {
                      cx?: number;
                      cy?: number;
                      payload?: { time_label?: string; actual_watts?: number | null };
                    }) => {
                      if (
                        props.cx == null ||
                        props.cy == null ||
                        !props.payload ||
                        props.payload.actual_watts == null
                      ) {
                        return <g />;
                      }
                      const isLatest = props.payload.time_label === mainLatestLabel;
                      if (isLatest) {
                        return (
                          <g className="pointer-events-none">
                            <circle
                              cx={props.cx}
                              cy={props.cy}
                              r={13}
                              fill={ct.linePrimary}
                              fillOpacity={0.16}
                            >
                              {!user?.reduce_animations && (
                                <>
                                  <animate
                                    attributeName="r"
                                    values="9;16;9"
                                    dur="2.4s"
                                    repeatCount="indefinite"
                                  />
                                  <animate
                                    attributeName="fill-opacity"
                                    values="0.24;0.04;0.24"
                                    dur="2.4s"
                                    repeatCount="indefinite"
                                  />
                                </>
                              )}
                            </circle>
                            <circle
                              cx={props.cx}
                              cy={props.cy}
                              r={8}
                              fill="none"
                              stroke={ct.linePrimary}
                              strokeOpacity={0.45}
                              strokeWidth={1.5}
                            />
                            <circle
                              cx={props.cx}
                              cy={props.cy}
                              r={5}
                              fill={ct.linePrimary}
                              stroke={ct.isDark ? '#0B1633' : '#FFFFFF'}
                              strokeWidth={2.5}
                            />
                            <circle
                              cx={props.cx}
                              cy={props.cy}
                              r={1.8}
                              fill="#FFFFFF"
                            />
                          </g>
                        );
                      }
                      return <g />;
                    }}
                    activeDot={(props: {
                      cx?: number;
                      cy?: number;
                      payload?: { actual_watts?: number | null };
                    }) => {
                      if (
                        props.cx == null ||
                        props.cy == null ||
                        props.payload?.actual_watts == null
                      ) {
                        return <g />;
                      }
                      return (
                        <g className="pointer-events-none">
                          <circle
                            cx={props.cx}
                            cy={props.cy}
                            r={11}
                            fill={ct.linePrimary}
                            fillOpacity={0.2}
                          />
                          <circle
                            cx={props.cx}
                            cy={props.cy}
                            r={6}
                            fill={ct.linePrimary}
                            stroke={ct.isDark ? '#0B1633' : '#FFFFFF'}
                            strokeWidth={2.5}
                          />
                          <circle
                            cx={props.cx}
                            cy={props.cy}
                            r={2}
                            fill="#FFFFFF"
                          />
                        </g>
                      );
                    }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Chart 2: Daily Units BarChart (Last 7 / 14 / 30 days) */}
        <div className="ww-card border-t-4 border-t-[#F59E0B] p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-bold text-[#0F214D]">
                Last {selectedDaysCount} days
              </h2>
              <p className="text-xs text-slate-500">
                {fullDayAvg
                  ? `Daily units. Dashed line is the ${fullDayAvg.toFixed(1)} average.`
                  : 'Daily units from smart meter & CSV imports.'}
              </p>
            </div>
            <GraphHighlightLegend />
          </div>
          {barDays.length === 0 ? (
            <div className="h-52 flex items-center justify-center rounded-2xl bg-slate-50 border border-dashed border-slate-200 text-xs text-slate-500">
              No daily history yet.
            </div>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={barDays}>
                  <defs>
                    <linearGradient id="liveBarEff" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={ct.barEfficientStart} />
                      <stop offset="100%" stopColor={ct.barEfficientEnd} />
                    </linearGradient>
                    <linearGradient id="liveBarNorm" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={ct.barNormalStart} />
                      <stop offset="100%" stopColor={ct.barNormalEnd} />
                    </linearGradient>
                    <linearGradient id="liveBarHigh" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={ct.barHighStart} />
                      <stop offset="100%" stopColor={ct.barHighEnd} />
                    </linearGradient>
                    <linearGradient id="liveBarToday" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={ct.barTodayStart} />
                      <stop offset="100%" stopColor={ct.barTodayEnd} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={ct.gridStroke} />
                  <XAxis
                    dataKey="label"
                    axisLine={false}
                    tickLine={false}
                    interval={rangeTab === '30d' ? 4 : rangeTab === '14d' ? 1 : 0}
                    tick={{ fontSize: 11, fill: ct.axisTickColor }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: ct.axisTickColor }}
                  />
                  <Tooltip
                    cursor={{ fill: ct.cursorFill }}
                    content={<ChartTooltip unit="kWh" />}
                  />
                  {fullDayAvg && (
                    <ReferenceLine
                      y={fullDayAvg}
                      stroke={ct.refLineColor}
                      strokeDasharray="5 5"
                      strokeWidth={1.8}
                    />
                  )}
                  <Bar
                    dataKey="daily_units"
                    name="Daily units"
                    radius={[8, 8, 2, 2]}
                    barSize={rangeTab === '30d' ? 14 : rangeTab === '14d' ? 22 : 36}
                  >
                    {barDays.map((entry, idx) => {
                      let fillUrl = 'url(#liveBarNorm)';
                      if (idx === barDays.length - 1) {
                        fillUrl = 'url(#liveBarToday)';
                      } else if (fullDayAvg && entry.daily_units > fullDayAvg * 1.2) {
                        fillUrl = 'url(#liveBarHigh)';
                      } else if (fullDayAvg && entry.daily_units <= fullDayAvg) {
                        fillUrl = 'url(#liveBarEff)';
                      }
                      return <Cell key={idx} fill={fillUrl} />;
                    })}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <AiInsightsPanel compact />

        {/* CSV Import & Hardware Setup */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 ww-card border-t-4 border-t-[#10B981] p-6">
            <h3 className="text-sm font-bold text-[#0F214D] mb-1">
              Import Daily Watts CSV
            </h3>
            <p className="text-xs text-slate-500 mb-3">
              Upload 1-minute smart meter CSV (<code>timestamp,watts,volts,amps,kwh_total</code>) or daily kWh CSV
            </p>
            <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 hover:border-blue-300 bg-slate-50/70 p-4 cursor-pointer">
              <FileSpreadsheet className="w-6 h-6 text-[#2558D9] mb-1.5" />
              <span className="text-xs font-semibold text-slate-700">
                {uploadingCsv ? 'Importing CSV...' : 'Choose CSV File'}
              </span>
              <input
                type="file"
                accept=".csv"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleCsvImport(f);
                }}
              />
            </label>
          </div>

          <div className="lg:col-span-7 ww-card border-t-4 border-t-[#6366F1] p-6 space-y-3">
            <h3 className="text-sm font-bold text-[#0F214D]">
              ESP32 + PZEM-004T v3 Hardware Setup
            </h3>
            <p className="text-xs text-slate-600">
              Send 1-minute smart meter readings via HTTPS POST to <code>/api/telemetry/ingest</code> using your device key from Settings.
            </p>
            <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 flex items-start gap-2.5 text-xs text-rose-900">
              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>
                <strong>Safety:</strong> A licensed electrician must do mains CT
                installation. Never tamper with the TNEB / EB meter.
              </span>
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
};
