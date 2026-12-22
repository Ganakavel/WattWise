import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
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
import { apiFetch, buildLiveWsUrl } from '../lib/api';
import {
  evaluatePredictionAlerts,
  evaluateTelemetryAlerts,
} from '../utils/notifications';
import type {
  BillRecord,
  CalibrationSummary,
  PredictionData,
  TelemetrySummary,
  TipsResponse,
  UserProfile,
  WeatherDay,
} from '../types';

interface OverviewResponse {
  user: UserProfile;
  prediction: PredictionData;
  calibration: CalibrationSummary;
  tips: TipsResponse;
  telemetry: TelemetrySummary;
  bills: BillRecord[];
  today_weather: WeatherDay | null;
  active_alerts_count: number;
}

interface HomePin {
  key: string;
  pos: string;
  dot: string;
  border: string;
  title: string;
  sub: string;
}

function getApplianceAnchor(name: string, fallbackIdx: number): { tx: number; ty: number } {
  const n = name.toLowerCase();
  if (/\b(ac|a\/c|air\s*-?\s*conditioner|cooler|hvac)\b/.test(n)) return { tx: 0.755, ty: 0.355 };
  if (/\b(tv|television|monitor)\b/.test(n)) return { tx: 0.76, ty: 0.465 };
  if (/\b(geyser|water\s*-?\s*heater|immersion)\b/.test(n)) return { tx: 0.605, ty: 0.68 };
  if (/\b(washing|washer|laundry)\b/.test(n)) return { tx: 0.505, ty: 0.585 };
  if (/\b(iron|ironing)\b/.test(n)) return { tx: 0.435, ty: 0.705 };
  if (/\b(fridge|refrigerator|freezer)\b/.test(n)) return { tx: 0.21, ty: 0.47 };
  if (/\b(microwave|oven|mixer|kettle|induction|toaster)\b/.test(n)) return { tx: 0.265, ty: 0.39 };
  if (/\b(light|led|lamp|bulb)\b/.test(n)) return { tx: 0.49, ty: 0.27 };
  if (/\b(fan|ceiling)\b/.test(n)) return { tx: 0.555, ty: 0.435 };
  if (/\b(router|wifi|modem)\b/.test(n)) return { tx: 0.675, ty: 0.525 };
  if (/\b(ev|charger)\b/.test(n)) return { tx: 0.355, ty: 0.58 };
  const defaults = [
    { tx: 0.605, ty: 0.68 },
    { tx: 0.755, ty: 0.355 },
    { tx: 0.49, ty: 0.27 },
    { tx: 0.505, ty: 0.585 },
    { tx: 0.21, ty: 0.47 },
    { tx: 0.435, ty: 0.705 },
  ];
  return defaults[fallbackIdx % defaults.length];
}

export const OverviewPage: React.FC = () => {
  const ct = useChartTheme();
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [selectedPin, setSelectedPin] = useState<string>('Main');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const wsRef = useRef<WebSocket | null>(null);

  const homePins = useMemo<HomePin[]>(() => {
    const items = data?.calibration.items || [];
    const tipMap = new Map((data?.tips.tips || []).map((t) => [t.appliance_id, t]));
    const perimeterSlots = [
      { pos: 'top-3 left-1/2 -translate-x-1/2', ax: 0.5, ay: 0.08 },
      { pos: 'top-11 right-3 sm:top-12 sm:right-4', ax: 0.88, ay: 0.24 },
      { pos: 'top-1/2 -translate-y-1/2 right-3 sm:right-4', ax: 0.9, ay: 0.52 },
      { pos: 'bottom-3 right-3 sm:bottom-4 sm:right-4', ax: 0.84, ay: 0.88 },
      { pos: 'bottom-3 left-3 sm:bottom-4 sm:left-5', ax: 0.2, ay: 0.88 },
      { pos: 'top-1/2 -translate-y-1/2 left-3 sm:left-4', ax: 0.1, ay: 0.5 },
    ];
    const visibleItems = items.slice(0, perimeterSlots.length);
    const anchors = visibleItems.map((item, idx) => getApplianceAnchor(item.name, idx));
    let bestAssignment: number[] = visibleItems.map((_, i) => i);
    let minTotalDist = Infinity;
    const used = new Array(perimeterSlots.length).fill(false);
    const current = new Array(visibleItems.length).fill(0);

    const searchSlots = (i: number, sum: number) => {
      if (sum >= minTotalDist) return;
      if (i === visibleItems.length) {
        minTotalDist = sum;
        bestAssignment = [...current];
        return;
      }
      for (let s = 0; s < perimeterSlots.length; s++) {
        if (used[s]) continue;
        used[s] = true;
        current[i] = s;
        const d = Math.hypot(
          anchors[i].tx - perimeterSlots[s].ax,
          anchors[i].ty - perimeterSlots[s].ay
        );
        searchSlots(i + 1, sum + d);
        used[s] = false;
      }
    };
    searchSlots(0, 0);

    const dynamicPins: HomePin[] = visibleItems.map((item, idx) => {
      const anchor = anchors[idx];
      const slotIdx = bestAssignment[idx];

      const tip = tipMap.get(item.id);
      const sub = item.is_essential
        ? `Essential • ${item.share_pct}% bill share`
        : tip
        ? `Save ${tip.likely_units_saved}u (${tip.hours_off_per_day}h less)`
        : `${item.share_pct}% share`;

      return {
        key: `app-${item.id}`,
        pos: perimeterSlots[slotIdx].pos,
        dot: item.is_essential
          ? 'bg-[#10B981]'
          : item.watts >= 1500
          ? 'bg-rose-500'
          : 'bg-[#F59E0B]',
        border: item.is_essential
          ? 'border-[#10B981]'
          : item.watts >= 1500
          ? 'border-rose-400'
          : 'border-amber-400',
        title: `${item.name} · ${item.watts.toLocaleString()} W`,
        sub,
      };
    });

    return [
      {
        key: 'Main',
        pos: 'top-3 left-3 sm:top-4 sm:left-4',
        dot: 'bg-[#2558D9]',
        border: 'border-[#2558D9]',
        title: `Main clamp • ${data?.calibration.total_watts?.toLocaleString() || 0} W rated`,
        sub:
          data?.telemetry.latest?.watts !== null &&
          data?.telemetry.latest?.watts !== undefined
            ? `${Math.round(data.telemetry.latest.watts)} W live • ${items.length} appliances`
            : `${items.length} appliances tracked`,
      },
      ...dynamicPins,
    ];
  }, [data]);

  const loadOverview = () => {
    setLoading(true);
    apiFetch<OverviewResponse>('/api/overview')
      .then((res) => {
        setData(res);
        evaluateTelemetryAlerts(res.telemetry?.latest, res.user);
        evaluatePredictionAlerts(res.prediction?.predicted_units);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadOverview();
    const ws = new WebSocket(buildLiveWsUrl());
    wsRef.current = ws;
    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'telemetry_update' && msg.summary) {
          setData((prev) => {
            if (!prev) return prev;
            evaluateTelemetryAlerts(msg.summary.latest, prev.user);
            return { ...prev, telemetry: msg.summary };
          });
        } else if (msg.type === 'appliances_updated') {
          setData((prev) =>
            prev
              ? {
                  ...prev,
                  calibration: msg.calibration ?? prev.calibration,
                  tips: msg.tips ?? prev.tips,
                }
              : prev
          );
        }
      } catch {
        // ignore parse issues
      }
    };
    ws.onerror = () => {
      // Fallback polling updates overview when serverless hosting does not keep WebSockets open.
    };
    const ping = window.setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send('ping');
      } else {
        loadOverview();
      }
    }, 10000);
    return () => {
      window.clearInterval(ping);
      ws.close();
    };
  }, []);

  const pred = data?.prediction;
  const bc = pred?.bill_calculation;
  const dailyStatus = data?.telemetry.daily_status;
  const latestBill = data?.bills[0] || null;
  const dailyHistory = data?.telemetry.daily_history || [];

  const predUnits = pred?.predicted_units ?? null;
  const rangeLow = predUnits ? Math.round(predUnits * 0.94) : null;
  const rangeHigh = predUnits ? Math.round(predUnits * 1.06) : null;
  const estAmount = bc?.total_amount ?? null;
  const amtLow = estAmount ? Math.round(estAmount * 0.92) : null;
  const amtHigh = estAmount ? Math.round(estAmount * 1.08) : null;

  const nextLimit =
    bc?.next_slab?.from_unit ??
    bc?.current_slab?.to_unit ??
    null;
  const overLimit =
    nextLimit && predUnits && predUnits > nextLimit
      ? Math.round(predUnits - nextLimit)
      : null;

  const pctDiff = dailyStatus?.pct_diff;
  const baselineAvg = dailyStatus?.baseline_daily_avg ?? pred?.daily_avg ?? null;
  const fullDayAvg = dailyStatus?.full_day_baseline ?? pred?.daily_avg ?? baselineAvg;

  const chartDays = dailyHistory.slice(-14).map((d) => ({
    label: new Date(d.day + 'T00:00:00').toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
    }),
    units: d.daily_units,
  }));

  const slabLimitForBar = nextLimit || (predUnits ? Math.round(predUnits * 1.1) : 400);
  const predBarPct = predUnits
    ? Math.min(100, Math.round((predUnits / slabLimitForBar) * 100))
    : 0;
  const usedSoFar =
    data?.telemetry.daily_history.reduce((s, d) => s + d.daily_units, 0) || 0;
  const usedBarPct = Math.min(
    100,
    Math.round((usedSoFar / slabLimitForBar) * 100)
  );

  return (
    <Layout
      title="Overview"
      subtitle="Your bill, prediction and savings at a glance"
      activeAlertsCount={data?.active_alerts_count || 0}
      isSimulated={data?.telemetry.latest?.source === 'simulator'}
      headerRightExtra={
        latestBill ? (
          <span className="hidden md:inline-flex rounded-full bg-white border border-slate-200 px-3.5 py-1.5 text-xs font-medium text-slate-600 shadow-sm">
            Last bill: {latestBill.start_date} to {latestBill.end_date}
          </span>
        ) : undefined
      }
    >
      {loading ? (
        <div className="ww-card p-10 text-center text-slate-500">
          Loading your WattWise overview...
        </div>
      ) : error ? (
        <div className="ww-card p-6 border-rose-200 bg-rose-50 text-rose-700">
          {error}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Interactive Living Home Hero matching Reference Image 3 */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-8 ww-card border-t-4 border-t-[#38BDF8] p-6 relative">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <h2 className="text-base font-bold text-[#0F214D]">Your home, live</h2>
                  <p className="text-xs text-slate-500">
                    Tap a label to inspect rated watts and recommended cutbacks
                  </p>
                </div>
              </div>

              <div
                className={`relative rounded-2xl border p-3 sm:p-5 overflow-hidden transition-colors duration-300 ${
                  ct.isDark
                    ? 'bg-[#0F1D42] border-blue-800/60'
                    : 'bg-[#F4F8FF] border-blue-100/80'
                }`}
              >
                <div className="flex justify-center">
                  <div className="relative w-full max-w-[453px] aspect-[4/3]">
                    <img
                      src={ct.isDark ? '/wattwise-home-dark.png' : '/wattwise-home-clean.png'}
                      alt="Interactive Tamil Nadu smart home appliance overlay"
                      className={`block w-full h-full object-contain transition duration-500 ${
                        ct.isDark ? 'brightness-105' : 'brightness-100'
                      }`}
                    />
                    {/* Always-glowing little room bulbs in Dark Mode aligned to exact lamp centers */}
                    {ct.isDark &&
                      [
                        { key: 'bedroom-lamp', pos: 'top-[27.0%] left-[48.7%]', size: 'w-14 h-14' },
                        { key: 'living-lamp', pos: 'top-[47.7%] left-[83.5%]', size: 'w-16 h-16' },
                        { key: 'kitchen-bulb', pos: 'top-[50.1%] left-[36.1%]', size: 'w-11 h-11' },
                      ].map((bulb) => (
                        <span
                          key={bulb.key}
                          aria-hidden="true"
                          className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 flex items-center justify-center ${bulb.pos}`}
                        >
                          <span
                            className={`${bulb.size} rounded-full animate-pulse`}
                            style={{
                              background:
                                'radial-gradient(circle, rgba(254,240,138,0.68) 0%, rgba(255,176,32,0.32) 40%, rgba(255,176,32,0) 74%)',
                            }}
                          />
                        </span>
                      ))}
                  </div>
                </div>

                {homePins.map((pin) => {
                  const active = selectedPin === pin.key;
                  return (
                    <button
                      key={pin.key}
                      type="button"
                      onClick={() => setSelectedPin(pin.key)}
                      className={`hidden md:flex items-center gap-2 rounded-xl bg-white/95 backdrop-blur-sm border px-2.5 py-1.5 text-left shadow-sm transition hover:scale-[1.03] absolute ${pin.pos} ${
                        active ? `${pin.border} ring-2 ring-[#2558D9]/25 shadow-md` : 'border-slate-200'
                      }`}
                    >
                      <span className={`w-2 h-2 rounded-full shrink-0 ${pin.dot}`} />
                      <span className="leading-tight">
                        <span className="block text-[11px] font-bold text-[#0F214D]">
                          {pin.title}
                        </span>
                        <span className="block text-[10px] text-slate-500">{pin.sub}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>
                  {data?.calibration.items && data.calibration.items.length > 6
                    ? `Showing top 6 of ${data.calibration.items.length} appliances (${data.calibration.total_watts.toLocaleString()} W total)`
                    : `Showing ${data?.calibration.items.length || 0} active appliances (${data?.calibration.total_watts?.toLocaleString() || 0} W total)`}
                </span>
                <Link
                  to="/appliances"
                  className="font-semibold text-[#2558D9] hover:underline"
                >
                  Edit appliances →
                </Link>
              </div>
            </div>

            {/* Right Column: Live Power + Predicted Bill + Cut Back Today (matches Image 3) */}
            <div className="lg:col-span-4 flex flex-col gap-4 justify-between">
              <div className="rounded-[20px] bg-gradient-to-br from-[#2558D9] to-[#1D4ED8] text-white p-5 shadow-blueGlow">
                <p className="text-xs font-medium text-blue-100">
                  Whole-home power right now
                </p>
                <div className="text-4xl font-extrabold mt-1">
                  {data?.telemetry.latest?.watts !== null &&
                  data?.telemetry.latest?.watts !== undefined
                    ? `${Math.round(data.telemetry.latest.watts)} W`
                    : '—'}
                </div>
                <div className="mt-2.5">
                  <span className="inline-block rounded-full bg-white text-[#2558D9] px-3 py-0.5 text-[11px] font-bold">
                    {pctDiff !== null && pctDiff !== undefined
                      ? `${Math.abs(Math.round(pctDiff))}% ${
                          pctDiff >= 0 ? 'above' : 'below'
                        } your usual day`
                      : dailyStatus?.status || 'Live clamp'}
                  </span>
                </div>
                <p className="text-xs text-blue-100 mt-2.5">
                  {dailyStatus?.today_daily_units !== null &&
                  dailyStatus?.today_daily_units !== undefined &&
                  baselineAvg
                    ? `${dailyStatus.today_daily_units.toFixed(1)} units today, usual so far ${baselineAvg.toFixed(1)} units`
                    : 'Connect ESP32 or import meter CSV'}
                </p>
              </div>

              <div className="ww-card border-t-4 border-t-[#F59E0B] p-5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-slate-500">Predicted bill</p>
                  <span className="rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-[10px] font-bold">
                    Estimate
                  </span>
                </div>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="text-3xl font-extrabold text-[#0F214D]">
                    {bc?.slabs_configured && estAmount !== null
                      ? `₹${estAmount.toLocaleString('en-IN')}`
                      : predUnits !== null
                      ? `${Math.round(predUnits)} units`
                      : '—'}
                  </span>
                  <span className="text-xs text-slate-500">estimate</span>
                </div>
                <div className="w-full h-3 rounded-full bg-[#EAF3FF] overflow-hidden mt-3 mb-2">
                  <div
                    className="h-full rounded-full bg-[#F59E0B]"
                    style={{ width: `${predBarPct}%` }}
                  />
                </div>
                <p className="text-[11px] text-slate-500">
                  {predUnits
                    ? nextLimit
                      ? `${Math.round(predUnits)} units predicted${
                          overLimit !== null ? `, ${overLimit} over the ${nextLimit} unit limit` : ` (limit ${nextLimit})`
                        }`
                      : `${Math.round(predUnits)} units predicted for ${pred?.days_in_cycle}-day cycle`
                    : 'Upload bills to predict cycle units'}
                </p>
              </div>

              <div className="ww-card border-t-4 border-t-[#10B981] p-5">
                <h3 className="text-sm font-bold text-[#0F214D] mb-2.5">
                  Turn off or cut back today
                </h3>
                <div className="space-y-2 text-xs">
                  {(data?.tips.tips || []).slice(0, 2).map((t) => (
                    <div key={t.appliance_id} className="flex items-center justify-between gap-2">
                      <span className="text-slate-700">
                        <strong>{t.appliance_name}:</strong> {t.hours_off_per_day} hr less
                      </span>
                      <span className="font-bold text-[#059669] shrink-0">
                        {t.likely_units_saved} units
                      </span>
                    </div>
                  ))}
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
                    <span className="text-slate-700 truncate">
                      <strong>
                        {data?.calibration.items
                          .filter((i) => i.is_essential)
                          .map((i) => i.name)
                          .join(', ') || 'No essentials marked'}
                        :
                      </strong>{' '}
                      {data?.calibration.items.some((i) => i.is_essential)
                        ? 'keep on'
                        : 'mark fridge/router essential'}
                    </span>
                    <span className="rounded-full bg-emerald-50 text-emerald-700 px-2.5 py-0.5 text-[10px] font-bold shrink-0">
                      Essential
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Top 4 KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
            {/* 1. Navy Predicted Bill Card */}
            <div className="rounded-[20px] bg-gradient-to-br from-[#0F214D] via-[#17306B] to-[#1E40AF] text-white p-6 shadow-card flex flex-col justify-between">
              <div>
                <p className="text-xs font-medium text-blue-200">
                  Predicted bill, this cycle
                </p>
                {bc?.slabs_configured && estAmount !== null ? (
                  <>
                    <div className="text-4xl font-extrabold mt-2">
                      ₹{estAmount.toLocaleString('en-IN')}
                    </div>
                    <p className="text-xs text-blue-200 mt-1.5">
                      Range ₹{amtLow?.toLocaleString('en-IN')} to ₹
                      {amtHigh?.toLocaleString('en-IN')}
                    </p>
                  </>
                ) : (
                  <>
                    <div className="text-2xl font-extrabold mt-2">
                      {predUnits !== null ? `${predUnits} units` : 'No bills'}
                    </div>
                    <p className="text-xs text-blue-200 mt-1.5">
                      <Link to="/settings" className="underline text-[#FFB020]">
                        Add slab rates in Settings
                      </Link>{' '}
                      for ₹ estimate
                    </p>
                  </>
                )}
              </div>
              <span className="mt-4 inline-block w-fit rounded-full bg-[#F59E0B] px-3 py-0.5 text-[11px] font-bold text-[#0F214D]">
                Estimate
              </span>
            </div>

            {/* 2. Predicted Units */}
            <div className="ww-card border-t-4 border-t-[#2558D9] p-6 flex flex-col justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-500">Predicted units</p>
                <div className="text-4xl font-extrabold text-[#0F214D] mt-2">
                  {predUnits !== null ? Math.round(predUnits) : '—'}
                </div>
                <p className="text-xs text-slate-500 mt-2">
                  {rangeLow !== null && rangeHigh !== null
                    ? `Range ${rangeLow} to ${rangeHigh} units`
                    : 'Upload bills to predict'}
                </p>
              </div>
              <span className="mt-3 text-[11px] font-semibold text-[#2558D9]">
                {pred?.method === 'random_forest'
                  ? 'RandomForest (6+ bills)'
                  : pred?.method === 'weighted_average'
                  ? 'Weighted avg (0.5/0.3/0.2)'
                  : pred?.method === 'single_bill'
                  ? 'Single bill avg'
                  : 'No data'}
              </span>
            </div>

            {/* 3. Today vs Usual Day */}
            <div
              className={`ww-card border-t-4 p-6 flex flex-col justify-between ${
                dailyStatus?.status === 'High'
                  ? 'border-t-rose-500'
                  : dailyStatus?.status === 'Low'
                  ? 'border-t-[#10B981]'
                  : 'border-t-sky-500'
              }`}
            >
              <div>
                <p className="text-xs font-semibold text-slate-500">
                  Today vs usual day
                </p>
                <div className="text-4xl font-extrabold text-[#0F214D] mt-2">
                  {pctDiff !== null && pctDiff !== undefined
                    ? `${pctDiff > 0 ? '+' : ''}${Math.round(pctDiff)}%`
                    : '—'}
                </div>
              </div>
              <div className="mt-3 flex items-center gap-2 text-xs">
                <span
                  className={`rounded-full px-2.5 py-0.5 font-bold ${
                    dailyStatus?.status === 'High'
                      ? 'bg-rose-50 text-rose-700'
                      : dailyStatus?.status === 'Low'
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-blue-50 text-[#2558D9]'
                  }`}
                >
                  {dailyStatus?.status || 'Unknown'}
                </span>
                <span className="text-slate-500">
                  {dailyStatus?.today_daily_units !== null &&
                  dailyStatus?.today_daily_units !== undefined &&
                  baselineAvg
                    ? `${dailyStatus.today_daily_units.toFixed(1)} vs ${baselineAvg.toFixed(1)} units`
                    : '±20% threshold'}
                </span>
              </div>
            </div>

            {/* 4. Next Slab Guard */}
            <div className="ww-card border-t-4 border-t-[#8B5CF6] p-6 flex flex-col justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-500">
                  {nextLimit ? `Next slab at ${nextLimit} units` : 'Slab Guard'}
                </p>
                <div className="text-3xl font-extrabold text-[#0F214D] mt-2">
                  {!bc?.slabs_configured
                    ? 'Rates empty'
                    : overLimit !== null
                    ? `${overLimit} over`
                    : bc.units_to_next_slab !== null
                    ? `${bc.units_to_next_slab} left`
                    : 'Safe'}
                </div>
              </div>
              <div className="mt-3">
                <Link
                  to={bc?.slabs_configured ? '/billing' : '/settings'}
                  className={`inline-block rounded-full px-3 py-0.5 text-[11px] font-bold ${
                    bc?.slab_warning
                      ? 'bg-amber-100 text-amber-900'
                      : 'bg-emerald-50 text-emerald-700'
                  }`}
                >
                  {!bc?.slabs_configured
                    ? 'Set rates in Settings'
                    : bc.slab_warning
                    ? 'Slab alert'
                    : 'Within limit'}
                </Link>
              </div>
            </div>
          </div>

          {/* Middle Row: 14-Day Daily Units BarChart + Slab Meter & Top Ways to Save */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left 8 cols: Daily units, last 14 days */}
            <div className="lg:col-span-8 ww-card border-t-4 border-t-[#0EA5E9] p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-base font-bold text-[#0F214D]">
                    Daily units, last 14 days
                  </h2>
                  <p className="text-xs text-slate-500">
                    {fullDayAvg
                      ? `Dashed line is your old bill average, ${fullDayAvg.toFixed(
                          1
                        )} units per day`
                      : 'Upload an old EB bill to overlay your daily average line'}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <GraphHighlightLegend />
                  <Link to="/live" className="text-xs font-semibold text-[#2558D9] hover:underline">
                    Live hourly →
                  </Link>
                </div>
              </div>

              {chartDays.length === 0 ? (
                <div className="h-64 flex flex-col items-center justify-center rounded-2xl bg-slate-50 border border-dashed border-slate-200 p-6 text-center">
                  <p className="text-sm font-semibold text-slate-700 mb-2">
                    No daily telemetry recorded yet
                  </p>
                  <Link to="/live" className="ww-btn-primary !text-xs">
                    Import Telemetry CSV
                  </Link>
                </div>
              ) : (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartDays}>
                      <defs>
                        <linearGradient id="ovBarEff" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={ct.barEfficientStart} />
                          <stop offset="100%" stopColor={ct.barEfficientEnd} />
                        </linearGradient>
                        <linearGradient id="ovBarNorm" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={ct.barNormalStart} />
                          <stop offset="100%" stopColor={ct.barNormalEnd} />
                        </linearGradient>
                        <linearGradient id="ovBarHigh" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={ct.barHighStart} />
                          <stop offset="100%" stopColor={ct.barHighEnd} />
                        </linearGradient>
                        <linearGradient id="ovBarToday" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={ct.barTodayStart} />
                          <stop offset="100%" stopColor={ct.barTodayEnd} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid
                        strokeDasharray="3 3"
                        vertical={false}
                        stroke={ct.gridStroke}
                      />
                      <XAxis
                        dataKey="label"
                        axisLine={false}
                        tickLine={false}
                        tick={{ fontSize: 11, fill: ct.axisTickColor }}
                      />
                      <YAxis
                        axisLine={false}
                        tickLine={false}
                        tick={{ fontSize: 11, fill: ct.axisTickColor }}
                      />
                      <Tooltip
                        cursor={{ fill: ct.cursorFill }}
                        content={<ChartTooltip unit="units" />}
                      />
                      {fullDayAvg && (
                        <ReferenceLine
                          y={fullDayAvg}
                          stroke={ct.refLineColor}
                          strokeDasharray="5 5"
                          strokeWidth={1.8}
                        />
                      )}
                      <Bar dataKey="units" name="Daily units" radius={[8, 8, 2, 2]} barSize={26}>
                        {chartDays.map((entry, idx) => {
                          let fillUrl = 'url(#ovBarNorm)';
                          if (idx === chartDays.length - 1) {
                            fillUrl = 'url(#ovBarToday)';
                          } else if (fullDayAvg && entry.units > fullDayAvg * 1.2) {
                            fillUrl = 'url(#ovBarHigh)';
                          } else if (fullDayAvg && entry.units <= fullDayAvg) {
                            fillUrl = 'url(#ovBarEff)';
                          }
                          return <Cell key={idx} fill={fillUrl} />;
                        })}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {/* Right 4 cols: Slab meter + Top ways to save */}
            <div className="lg:col-span-4 space-y-5">
              <div className="ww-card border-t-4 border-t-[#F59E0B] p-6 space-y-4">
                <div>
                  <h2 className="text-base font-bold text-[#0F214D]">Slab meter</h2>
                  <p className="text-xs text-slate-500">
                    {nextLimit
                      ? `Compared with the ${nextLimit} unit limit`
                      : 'Configure slab limits in Settings'}
                  </p>
                </div>

                <div>
                  <div className="flex justify-between text-xs font-semibold text-slate-700 mb-1.5">
                    <span>Predicted: {predUnits ? `${Math.round(predUnits)} units` : '—'}</span>
                  </div>
                  <div className="w-full h-3.5 rounded-full bg-[#EAF3FF] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#D9820B]"
                      style={{ width: `${predBarPct}%` }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs font-semibold text-slate-700 mb-1.5">
                    <span>
                      Used in cycle: {usedSoFar.toFixed(1)} units ({dailyHistory.length}d)
                    </span>
                  </div>
                  <div className="w-full h-3.5 rounded-full bg-[#EAF3FF] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#2558D9]"
                      style={{ width: `${usedBarPct}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="ww-card border-t-4 border-t-[#10B981] p-6">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-base font-bold text-[#0F214D]">
                    Top ways to save
                  </h2>
                  <Link
                    to="/predictions"
                    className="text-xs font-semibold text-[#2558D9] hover:underline"
                  >
                    All tips
                  </Link>
                </div>
                {!data?.tips.tips.length ? (
                  <p className="text-xs text-slate-500">{data?.tips.note}</p>
                ) : (
                  <div className="space-y-2.5 text-xs">
                    {data.tips.tips.slice(0, 3).map((t) => (
                      <div
                        key={t.appliance_id}
                        className="flex items-center justify-between gap-2 py-1 border-b border-slate-100 last:border-0"
                      >
                        <span className="text-slate-700">
                          <strong>{t.appliance_name}:</strong> {t.hours_off_per_day}{' '}
                          hrs/day less
                        </span>
                        <span className="font-bold text-[#059669] shrink-0">
                          {t.likely_units_saved} units
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          <AiInsightsPanel />
        </div>
      )}
    </Layout>
  );
};
