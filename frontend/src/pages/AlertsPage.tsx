import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BellRing, Search, X } from 'lucide-react';
import { Layout } from '../components/Layout';
import { apiFetch } from '../lib/api';
import {
  DEFAULT_HIGH_V,
  DEFAULT_LOW_V,
  DEFAULT_SPIKE_W,
  evaluateTelemetryAlerts,
  getBrowserPushEnabled,
  getNotificationPermission,
  requestNotificationPermission,
  setBrowserPushEnabled,
  type BrowserPermissionState,
} from '../utils/notifications';
import type { AlertItem, SmsStatusInfo, TelemetrySummary } from '../types';

interface AlertsResponse {
  alerts: AlertItem[];
  sms_status?: SmsStatusInfo;
  telemetry: TelemetrySummary;
  appliance_count: number;
}

export const AlertsPage: React.FC = () => {
  const [data, setData] = useState<AlertsResponse | null>(null);
  const [filter, setFilter] = useState<
    'all' | 'voltage_alert' | 'spike' | 'slab_warning' | 'high_usage' | 'data_gap' | 'resolved'
  >('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [browserPushEnabled, setBrowserPushState] = useState<boolean>(() =>
    getBrowserPushEnabled()
  );
  const [browserPerm, setBrowserPerm] = useState<BrowserPermissionState>(() =>
    getNotificationPermission()
  );

  const loadAlerts = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<AlertsResponse>('/api/alerts');
      setData(res);
      evaluateTelemetryAlerts(res.telemetry?.latest, res.sms_status);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAlerts();
  }, []);

  const handleResolve = async (id: number) => {
    await apiFetch(`/api/alerts/${id}/resolve`, { method: 'POST' });
    await loadAlerts();
  };

  const handleToggleBrowserPush = async () => {
    const next = !browserPushEnabled;
    if (next) {
      const perm = await requestNotificationPermission();
      setBrowserPerm(perm);
    } else {
      setBrowserPerm(getNotificationPermission());
    }
    setBrowserPushEnabled(next);
    setBrowserPushState(next);
  };

  const alerts = data?.alerts || [];
  const filtered = alerts.filter((a) => {
    if (filter === 'resolved' && a.is_resolved !== 1) return false;
    if (
      filter !== 'all' &&
      filter !== 'resolved' &&
      (a.category !== filter || a.is_resolved !== 0)
    ) {
      return false;
    }
    if (searchTerm.trim()) {
      const q = searchTerm.trim().toLowerCase();
      return (
        a.title.toLowerCase().includes(q) ||
        a.message.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const activeCount = alerts.filter((a) => a.is_resolved === 0).length;
  const resolvedCount = alerts.filter((a) => a.is_resolved === 1).length;
  const latest = data?.telemetry.latest;
  const smsStatus = data?.sms_status;
  const liveVoltage = latest?.voltage ?? 230.0;
  const highV = smsStatus?.voltage_high_limit ?? DEFAULT_HIGH_V;
  const lowV = smsStatus?.voltage_low_limit ?? DEFAULT_LOW_V;
  const spikeW = smsStatus?.watts_spike_limit ?? DEFAULT_SPIKE_W;
  const voltageAbnormal = liveVoltage > highV || (liveVoltage > 0 && liveVoltage < lowV);

  return (
    <Layout
      title="Alerts"
      subtitle="Voltage anomalies, usage spikes, slab warnings and automatic push alerts"
      activeAlertsCount={activeCount}
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Sidebar: Alert types + Automatic Voltage Monitor + Data sources */}
        <div className="lg:col-span-4 space-y-5">
          <div className="ww-card border-t-4 border-t-[#F59E0B] p-6">
            <h2 className="text-base font-bold text-[#0F214D] mb-4">
              Alert types
            </h2>
            <div className="divide-y divide-slate-100 text-xs">
              {[
                { key: 'all', label: 'All alerts', count: alerts.length },
                {
                  key: 'voltage_alert',
                  label: 'Voltage alerts',
                  count: alerts.filter(
                    (a) => a.category === 'voltage_alert' && !a.is_resolved
                  ).length,
                },
                {
                  key: 'spike',
                  label: 'Load spikes',
                  count: alerts.filter(
                    (a) => a.category === 'spike' && !a.is_resolved
                  ).length,
                },
                {
                  key: 'slab_warning',
                  label: 'Slab warnings',
                  count: alerts.filter(
                    (a) => a.category === 'slab_warning' && !a.is_resolved
                  ).length,
                },
                {
                  key: 'high_usage',
                  label: 'High usage',
                  count: alerts.filter(
                    (a) => a.category === 'high_usage' && !a.is_resolved
                  ).length,
                },
                {
                  key: 'data_gap',
                  label: 'Data gaps',
                  count: alerts.filter(
                    (a) => a.category === 'data_gap' && !a.is_resolved
                  ).length,
                },
                { key: 'resolved', label: 'Resolved', count: resolvedCount },
              ].map((item) => (
                <button
                  key={item.key}
                  onClick={() => setFilter(item.key as typeof filter)}
                  className={`w-full flex items-center justify-between py-2.5 text-left transition ${
                    filter === item.key
                      ? 'font-bold text-[#2558D9]'
                      : 'font-medium text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span>{item.label}</span>
                  <span className="font-bold text-[#0F214D]">{item.count}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="ww-card border-t-4 border-t-[#6366F1] p-6 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#0F214D] flex items-center gap-2">
                <BellRing className="w-4 h-4 text-[#2558D9]" />
                <span>Voltage &amp; Push Monitor</span>
              </h2>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                  voltageAbnormal
                    ? 'bg-rose-50 text-rose-700'
                    : 'bg-emerald-50 text-[#059669]'
                }`}
              >
                {liveVoltage.toFixed(1)} V
              </span>
            </div>

            <div className="space-y-1.5 text-xs text-slate-600">
              <div className="flex items-center justify-between">
                <span>Auto voltage range</span>
                <span className="font-bold text-[#0F214D]">
                  {lowV} V – {highV} V
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Spike limit</span>
                <span className="font-bold text-[#0F214D]">{spikeW} W</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Browser Push</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    browserPerm === 'granted' && browserPushEnabled
                      ? 'bg-emerald-50 text-[#059669]'
                      : browserPerm === 'denied'
                      ? 'bg-rose-50 text-rose-700'
                      : 'bg-amber-50 text-amber-800'
                  }`}
                >
                  {browserPerm === 'granted' && browserPushEnabled
                    ? 'Enabled'
                    : browserPerm === 'denied'
                    ? 'Blocked'
                    : 'Permission Needed'}
                </span>
              </div>
              <label className="flex items-center justify-between pt-2 border-t border-slate-100 cursor-pointer">
                <span className="font-semibold text-slate-700">
                  Enable Browser Push Notifications
                </span>
                <input
                  type="checkbox"
                  checked={browserPushEnabled}
                  onChange={handleToggleBrowserPush}
                  className="w-4 h-4 rounded accent-[#2558D9]"
                />
              </label>
              <p className="text-[11px] text-slate-500 leading-relaxed pt-1">
                Automatic desktop and in-app notifications fire on voltage surges/drops, wattage spikes, and 400/500-unit TNEB slab crossings.
              </p>
            </div>
          </div>

          <div className="ww-card border-t-4 border-t-[#10B981] p-6">
            <h2 className="text-base font-bold text-[#0F214D] mb-4">
              Data sources
            </h2>
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Whole-home sensor</span>
                <span className="rounded-full bg-emerald-50 text-[#059669] px-2.5 py-0.5 font-bold">
                  {latest ? 'Online' : 'Waiting'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Appliance list</span>
                <span className="rounded-full bg-emerald-50 text-[#059669] px-2.5 py-0.5 font-bold">
                  {data?.appliance_count || 0} saved
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Weather forecast</span>
                <span className="rounded-full bg-emerald-50 text-[#059669] px-2.5 py-0.5 font-bold">
                  Today
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Alert Cards matching Image 1 */}
        <div className="lg:col-span-8 space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search alerts..."
              className="ww-input !pl-10 !pr-9 !bg-white"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {loading ? (
            <div className="ww-card p-8 text-center text-sm text-slate-500">
              Loading alerts...
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-[20px] bg-[#059669] text-white p-6 shadow-card">
              <p className="text-base font-bold">
                All caught up — no alerts in this view
              </p>
              <p className="text-xs text-emerald-100 mt-1">
                Slab Guard and ±20% daily monitoring remain active.
              </p>
            </div>
          ) : (
            filtered.map((alert) => {
              if (alert.is_resolved) {
                return (
                  <div
                    key={alert.id}
                    className="rounded-[20px] bg-[#059669] text-white p-5 shadow-card"
                  >
                    <p className="text-sm font-bold">Resolved: {alert.title}</p>
                    <p className="text-xs text-emerald-100 mt-0.5">
                      {alert.message}
                    </p>
                  </div>
                );
              }

              const isVoltage = alert.category === 'voltage_alert';
              const isSpike = alert.category === 'spike';
              const isHigh = alert.category === 'high_usage';
              const isSlab = alert.category === 'slab_warning';
              const borderClass =
                isVoltage || isSpike || isHigh
                  ? 'border-l-4 border-l-rose-500'
                  : isSlab
                  ? 'border-l-4 border-l-[#F59E0B]'
                  : 'border-l-4 border-l-[#2558D9]';
              const pillClass =
                isVoltage || isSpike || isHigh
                  ? 'bg-rose-50 text-rose-700'
                  : isSlab
                  ? 'bg-amber-50 text-amber-800'
                  : 'bg-blue-50 text-[#2558D9]';
              const pillLabel = isVoltage
                ? 'Voltage alert'
                : isSpike
                ? 'Load spike'
                : isHigh
                ? 'High usage'
                : isSlab
                ? 'Slab warning'
                : 'Data gap';

              return (
                <div
                  key={alert.id}
                  className={`ww-card p-6 ${borderClass} ${
                    isVoltage || isSpike || isHigh
                      ? 'bg-gradient-to-r from-rose-50/50 to-white'
                      : isSlab
                      ? 'bg-gradient-to-r from-amber-50/60 to-white'
                      : 'bg-gradient-to-r from-blue-50/50 to-white'
                  }`}
                >
                  <span
                    className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold mb-2 ${pillClass}`}
                  >
                    {pillLabel}
                  </span>
                  <h3 className="text-base font-bold text-[#0F214D]">
                    {alert.title}
                  </h3>
                  <p className="text-xs text-slate-600 mt-1">{alert.message}</p>

                  <div className="mt-4 flex flex-wrap items-center gap-2.5">
                    {isSlab ? (
                      <>
                        <Link
                          to="/predictions"
                          className="ww-btn-primary !py-1.5 !px-3.5 !text-xs"
                        >
                          See tips
                        </Link>
                        <Link
                          to="/billing"
                          className="ww-btn-secondary !py-1.5 !px-3.5 !text-xs"
                        >
                          View slab steps
                        </Link>
                      </>
                    ) : (
                      <>
                        <button
                          onClick={() => handleResolve(alert.id)}
                          className="ww-btn-primary !py-1.5 !px-3.5 !text-xs"
                        >
                          Mark resolved
                        </button>
                        <Link
                          to="/live"
                          className="ww-btn-secondary !py-1.5 !px-3.5 !text-xs"
                        >
                          Review details
                        </Link>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </Layout>
  );
};
