import React, { useEffect, useState } from 'react';
import { CheckCircle2, Search, Trash2, X } from 'lucide-react';
import { Layout } from '../components/Layout';
import { apiFetch } from '../lib/api';
import type { ApplianceRecord, CalibrationSummary } from '../types';

function getRoomCategory(name: string): 'Bedroom' | 'Living room' | 'Kitchen' | 'Utility room' {
  const n = name.toLowerCase();
  if (n.includes('fridge') || n.includes('refrigerator') || n.includes('mixer') || n.includes('kitchen') || n.includes('microwave')) {
    return 'Kitchen';
  }
  if (n.includes('geyser') || n.includes('iron') || n.includes('washing') || n.includes('ev') || n.includes('pump')) {
    return 'Utility room';
  }
  if (n.includes('bed') || n.includes('led') || n.includes('light')) {
    return 'Bedroom';
  }
  return 'Living room';
}

function getRoomTipLabel(name: string, essential: boolean): string {
  if (essential) return 'Keep on';
  const n = name.toLowerCase();
  if (n.includes('ac') || n.includes('air conditioner')) return 'Run 1 hr less';
  if (n.includes('geyser')) return 'Off 20 min earlier';
  if (n.includes('iron')) return 'One batch';
  if (n.includes('washing')) return 'Weekend load';
  return 'Can be suggested';
}

export const AppliancesPage: React.FC = () => {
  const [appliances, setAppliances] = useState<ApplianceRecord[]>([]);
  const [calibration, setCalibration] = useState<CalibrationSummary | null>(null);
  const [viewMode, setViewMode] = useState<'list' | 'rooms'>('list');
  const [name, setName] = useState('');
  const [watts, setWatts] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [mergeNotice, setMergeNotice] = useState('');
  const [error, setError] = useState('');

  const loadAppliances = async () => {
    const res = await apiFetch<{
      appliances: ApplianceRecord[];
      calibration: CalibrationSummary;
    }>('/api/appliances');
    setAppliances(res.appliances);
    setCalibration(res.calibration);
  };

  useEffect(() => {
    loadAppliances().catch((e) => setError(e.message));
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMergeNotice('');
    const addedW = Number(watts);
    try {
      const res = await apiFetch<{
        appliance: ApplianceRecord;
        merged?: boolean;
        previous_watts?: number | null;
      }>('/api/appliances', {
        method: 'POST',
        body: JSON.stringify({
          name,
          watts: addedW,
          is_essential: false,
        }),
      });
      if (res.merged) {
        setMergeNotice(
          `Merged into "${res.appliance.name}" — total watts now ${res.appliance.watts} W (${res.previous_watts ?? 0} W + ${addedW} W).`
        );
      }
      setName('');
      setWatts('');
      await loadAppliances();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add appliance');
    }
  };

  const toggleEssential = async (a: ApplianceRecord) => {
    await apiFetch(`/api/appliances/${a.id}`, {
      method: 'PUT',
      body: JSON.stringify({ is_essential: !Boolean(a.is_essential) }),
    });
    await loadAppliances();
  };

  const handleDelete = async (id: number) => {
    await apiFetch(`/api/appliances/${id}`, { method: 'DELETE' });
    await loadAppliances();
  };

  const sorted = [...appliances].sort((a, b) => b.watts - a.watts);
  const totalWatts = Math.round(sorted.reduce((s, a) => s + a.watts, 0));
  const maxWatts = Math.max(1, ...sorted.map((a) => a.watts));
  const filtered = sorted.filter((a) => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    return a.name.toLowerCase().includes(q) || String(a.watts).includes(q);
  });

  const calMap = new Map(
    (calibration?.items || []).map((item) => [item.id, item])
  );

  return (
    <Layout
      title={viewMode === 'rooms' ? 'Rooms and appliances' : 'Appliances'}
      subtitle="Name and watts. We work out what to turn off."
      headerRightExtra={
        <div className="flex items-center gap-2 whitespace-nowrap">
          <div className="inline-flex rounded-full bg-white border border-slate-200 p-0.5 shadow-sm">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`px-2.5 py-1 rounded-full text-xs font-semibold transition ${
                viewMode === 'list' ? 'bg-[#2558D9] text-white shadow-sm' : 'text-slate-600'
              }`}
            >
              List
            </button>
            <button
              type="button"
              onClick={() => setViewMode('rooms')}
              className={`px-2.5 py-1 rounded-full text-xs font-semibold transition ${
                viewMode === 'rooms' ? 'bg-[#2558D9] text-white shadow-sm' : 'text-slate-600'
              }`}
            >
              Rooms
            </button>
          </div>
          <span className="rounded-full bg-white border border-slate-200 px-3 py-1.5 text-[11px] font-semibold text-slate-700 shadow-sm whitespace-nowrap">
            {appliances.length} appliances • {totalWatts.toLocaleString()} W total
          </span>
        </div>
      }
    >
      <div className="space-y-6">
        {/* Top Card: Add an appliance (matches Image 5) */}
        <div className="ww-card border-t-4 border-t-[#2558D9] p-6">
          <h2 className="text-base font-bold text-[#0F214D]">Add an appliance</h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">
            Name and watts only. Adding an existing appliance name merges automatically and totals its watts.
          </p>

          {error && (
            <div className="mb-3 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700">
              {error}
            </div>
          )}
          {mergeNotice && (
            <div className="mb-3 flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs font-semibold text-emerald-800">
              <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0" />
              <span>{mergeNotice}</span>
            </div>
          )}

          <form
            onSubmit={handleAdd}
            className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
          >
            <div className="sm:col-span-7">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Appliance name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="For example, Mixer grinder"
                className="ww-input"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Watts
              </label>
              <input
                type="number"
                min="1"
                max="50000"
                step="1"
                required
                value={watts}
                onChange={(e) => setWatts(e.target.value)}
                placeholder="750"
                className="ww-input"
              />
            </div>
            <div className="sm:col-span-2">
              <button type="submit" className="ww-btn-primary w-full">
                Add appliance
              </button>
            </div>
          </form>
        </div>

        {/* Bottom Card: Your appliances sorted by watts (matches Image 5) */}
        <div className="ww-card border-t-4 border-t-[#FFB020] p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
            <div>
              <h2 className="text-base font-bold text-[#0F214D]">Your appliances</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Longer bar means more watts. Switch on Essential for anything that must
                stay on.
                {calibration?.calibrated
                  ? ` Calibrated to ${calibration.real_bill_units} units real bill.`
                  : ''}
              </p>
            </div>
            <div className="relative w-full sm:w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search appliances..."
                className="ww-input !pl-8 !pr-8 !py-1.5 !text-xs"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {viewMode === 'rooms' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {(
                [
                  { room: 'Bedroom', border: 'border-t-4 border-t-[#10B981]', badge: 'bg-emerald-50 text-emerald-700', tag: 'Normal' },
                  { room: 'Living room', border: 'border-t-4 border-t-rose-500', badge: 'bg-rose-50 text-rose-700', tag: 'High use' },
                  { room: 'Kitchen', border: 'border-t-4 border-t-[#10B981]', badge: 'bg-emerald-50 text-emerald-700', tag: 'Essential only' },
                  { room: 'Utility room', border: 'border-t-4 border-t-[#F59E0B]', badge: 'bg-amber-50 text-amber-800', tag: 'Heavy loads' },
                ] as const
              ).map(({ room, border, badge, tag }) => {
                const roomItems = filtered.filter((a) => getRoomCategory(a.name) === room);
                const roomWatts = roomItems.reduce((s, a) => s + a.watts, 0);
                return (
                  <div key={room} className={`ww-card p-5 ${border}`}>
                    <div className="flex items-center justify-between mb-2">
                      <h3 className="text-base font-bold text-[#0F214D]">{room}</h3>
                      <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${badge}`}>
                        {tag}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">Rated load from your list</p>
                    <p className="text-2xl font-extrabold text-[#0F214D] mt-0.5 mb-3">
                      {roomWatts.toLocaleString()} W
                    </p>
                    {roomItems.length === 0 ? (
                      <p className="text-xs text-slate-400">No appliances in this room.</p>
                    ) : (
                      <div className="divide-y divide-slate-100 text-xs">
                        {roomItems.map((item) => (
                          <div key={item.id} className="py-2 flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-800">
                              {item.name} • {item.watts.toLocaleString()} W
                            </span>
                            <span className="text-slate-500 font-medium">
                              {getRoomTipLabel(item.name, Boolean(item.is_essential))}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              No appliances match. Add one above to get started.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filtered.map((a) => {
                const essential = Boolean(a.is_essential);
                const pct = Math.max(2, Math.round((a.watts / maxWatts) * 100));
                const calItem = calMap.get(a.id);

                return (
                  <div
                    key={a.id}
                    className="py-3.5 flex flex-col md:flex-row md:items-center gap-3 md:gap-5"
                  >
                    <div className="md:w-52 shrink-0">
                      <p className="text-sm font-bold text-slate-900">{a.name}</p>
                      {calItem?.calibrated_units !== null &&
                        calItem?.calibrated_units !== undefined && (
                          <p className="text-[11px] text-slate-400">
                            ~{calItem.calibrated_units} units/bill ({calItem.share_pct}%)
                          </p>
                        )}
                    </div>

                    <div className="md:w-20 text-right shrink-0 text-xs font-semibold text-slate-600">
                      {a.watts} W
                    </div>

                    {/* Longest-bar-first visual bar with color tiers */}
                    <div className="flex-1 h-2.5 rounded-full bg-[#EAF3FF] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          essential
                            ? 'bg-gradient-to-r from-[#34D399] to-[#10B981]'
                            : a.watts >= 1500
                            ? 'bg-gradient-to-r from-[#FB7185] to-[#F43F5E]'
                            : a.watts >= 500
                            ? 'bg-gradient-to-r from-[#FBBF24] to-[#F59E0B]'
                            : 'bg-gradient-to-r from-[#60A5FA] to-[#2558D9]'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>

                    {/* Essential toggle + delete */}
                    <div className="flex items-center justify-between md:justify-end gap-3 md:w-64 shrink-0">
                      <span
                        className={`text-xs font-medium ${
                          essential ? 'text-slate-700' : 'text-slate-500'
                        }`}
                      >
                        {essential ? 'Essential, never suggested' : 'Can be suggested'}
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={essential}
                        onClick={() => toggleEssential(a)}
                        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                          essential ? 'bg-[#10B981]' : 'bg-slate-300'
                        }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                            essential ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(a.id)}
                        title="Remove appliance"
                        className="p-1.5 rounded-lg text-slate-300 hover:text-rose-600 hover:bg-rose-50 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </Layout>
  );
};
