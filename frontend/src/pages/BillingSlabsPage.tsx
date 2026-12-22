import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, X } from 'lucide-react';
import { Layout } from '../components/Layout';
import { apiFetch } from '../lib/api';
import type { BillRecord, PredictionData, UserProfile } from '../types';

interface OverviewSlice {
  user: UserProfile;
  prediction: PredictionData;
}

export const BillingSlabsPage: React.FC = () => {
  const [data, setData] = useState<OverviewSlice | null>(null);
  const [allBills, setAllBills] = useState<BillRecord[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      apiFetch<OverviewSlice>('/api/overview'),
      apiFetch<{ bills: BillRecord[] }>('/api/bills'),
    ])
      .then(([ov, bRes]) => {
        setData(ov);
        setAllBills(bRes.bills);
      })
      .finally(() => setLoading(false));
  }, []);

  const pred = data?.prediction;
  const bc = pred?.bill_calculation;
  const budget = data?.user.monthly_budget_target;
  const estAmount = bc?.total_amount;
  const budgetPct =
    budget && budget > 0 && estAmount !== null && estAmount !== undefined
      ? Math.min(100, Math.round((estAmount / budget) * 100))
      : 0;

  const filteredBills = allBills.filter((b) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      b.invoice_id.toLowerCase().includes(q) ||
      b.start_date.toLowerCase().includes(q) ||
      b.end_date.toLowerCase().includes(q) ||
      String(b.units).includes(q) ||
      String(b.amount).includes(q) ||
      (b.notes || '').toLowerCase().includes(q)
    );
  });

  const exportCsv = () => {
    const header = 'invoice_id,start_date,end_date,billing_days,units,daily_avg,amount\n';
    const rows = filteredBills
      .map(
        (b) =>
          `${b.invoice_id},${b.start_date},${b.end_date},${b.billing_days},${b.units},${b.daily_avg},${b.amount}`
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'wattwise_bills.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Layout
      title="Billing and slabs"
      subtitle="Your estimate, budget and slab steps"
      headerRightExtra={
        <span className="rounded-full bg-white border border-slate-200 px-3.5 py-1.5 text-xs font-semibold text-slate-700 shadow-sm">
          {data?.user.cycle_days || 60}-day cycle
        </span>
      }
    >
      {loading ? (
        <div className="ww-card p-10 text-center text-slate-500">
          Loading billing &amp; slab steps...
        </div>
      ) : (
        <div className="space-y-6">
          {/* Top 3 Cards matching Reference Image 1 */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Navy Estimated Bill Card */}
            <div className="lg:col-span-4 rounded-[22px] bg-gradient-to-br from-[#0F214D] via-[#17306B] to-[#1E40AF] text-white p-6 shadow-card flex flex-col justify-between">
              <div>
                <p className="text-xs font-medium text-blue-200">
                  Estimated bill ({data?.user.cycle_days || 60}-day cycle)
                </p>
                <div className="text-4xl font-extrabold tracking-tight mt-2">
                  {bc?.slabs_configured && estAmount !== null && estAmount !== undefined
                    ? `₹${estAmount.toLocaleString('en-IN')}`
                    : pred?.has_prediction
                    ? `${pred.predicted_units} units`
                    : '—'}
                </div>
                <p className="text-xs text-blue-200 mt-1.5">
                  {pred?.has_prediction
                    ? `${pred.predicted_units} predicted units • ${pred.daily_avg} per day`
                    : 'Upload a bill to calculate'}
                </p>
              </div>
              <Link
                to={bc?.slabs_configured ? '/predictions' : '/settings'}
                className="mt-5 inline-flex items-center justify-center rounded-xl bg-[#F59E0B] hover:bg-amber-400 px-4 py-2.5 text-xs font-bold text-[#0F214D] w-fit transition"
              >
                {bc?.slabs_configured ? 'View saving tips' : 'Set TNEB slab rates'}
              </Link>
            </div>

            {/* Monthly Budget Card */}
            <div className="lg:col-span-4 ww-card border-t-4 border-t-[#2558D9] p-6 flex flex-col justify-between">
              <div>
                <h2 className="text-base font-bold text-[#0F214D]">Monthly budget</h2>
                {budget ? (
                  <>
                    <div className="text-4xl font-extrabold text-[#0F214D] mt-2">
                      {budgetPct}%
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      {estAmount !== null && estAmount !== undefined
                        ? `₹${estAmount.toLocaleString('en-IN')}`
                        : '—'}{' '}
                      of ₹{budget.toLocaleString('en-IN')} target
                    </p>
                    <div className="w-full h-2.5 rounded-full bg-[#EAF3FF] mt-4 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          budgetPct > 100 ? 'bg-rose-500' : 'bg-[#2558D9]'
                        }`}
                        style={{ width: `${budgetPct}%` }}
                      />
                    </div>
                    {estAmount !== null && estAmount !== undefined && (
                      <span
                        className={`mt-4 inline-block rounded-full px-3 py-1 text-[11px] font-bold ${
                          estAmount <= budget
                            ? 'bg-emerald-50 text-[#059669]'
                            : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {estAmount <= budget
                          ? `₹${Math.round(budget - estAmount)} under budget`
                          : `₹${Math.round(estAmount - budget)} over budget`}
                      </span>
                    )}
                  </>
                ) : (
                  <div className="mt-4 text-xs text-slate-500">
                    No budget target set.{' '}
                    <Link to="/settings" className="text-[#2558D9] font-semibold underline">
                      Configure in Settings
                    </Link>
                  </div>
                )}
              </div>
            </div>

            {/* Slab Steps Card */}
            <div className="lg:col-span-4 ww-card border-t-4 border-t-[#10B981] p-6">
              <div className="flex items-center justify-between mb-1">
                <h2 className="text-base font-bold text-[#0F214D]">Slab steps</h2>
                <Link
                  to="/settings"
                  className="text-xs font-semibold text-[#2558D9] hover:underline"
                >
                  Edit
                </Link>
              </div>
              <p className="text-xs text-slate-500 mb-4">
                Set your own rates in Settings
              </p>

              {!bc?.slabs_configured ? (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-900">
                  No slab rates entered yet. Check official TNEB rates and add them in{' '}
                  <Link to="/settings" className="font-bold underline">
                    Settings
                  </Link>
                  .
                </div>
              ) : (
                <div className="space-y-3">
                  {bc.breakdown.map((row) => (
                    <div key={row.index} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-800">
                          Step {row.index}
                        </span>
                        <span className="text-slate-500">
                          {row.from_unit} to {row.to_unit ?? '∞'} units • {row.units_used}{' '}
                          used
                        </span>
                      </div>
                      <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            row.pct_filled >= 100
                              ? 'bg-[#10B981]'
                              : row.units_used > 0
                              ? 'bg-[#F59E0B]'
                              : 'bg-slate-200'
                          }`}
                          style={{ width: `${Math.max(row.units_used > 0 ? 6 : 0, row.pct_filled)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Bottom Card: Past Bills Table (matches Image 1) */}
          <div className="ww-card border-t-4 border-t-[#F59E0B] p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="text-base font-bold text-[#0F214D]">Past bills</h2>
                <p className="text-xs text-slate-500">
                  Used to calculate your usual day
                </p>
              </div>
              <div className="flex items-center gap-2.5">
                <div className="relative w-52">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search bills..."
                    className="ww-input !pl-8 !pr-8 !py-1.5 !text-xs"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <button
                  onClick={exportCsv}
                  className="ww-btn-secondary !py-1.5 !px-3.5 !text-xs"
                >
                  Export CSV
                </button>
              </div>
            </div>

            {filteredBills.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                No past bills match.{' '}
                <Link to="/upload" className="text-[#2558D9] font-semibold underline">
                  Upload a bill
                </Link>
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredBills.map((b) => (
                  <div
                    key={b.id}
                    className="py-3.5 grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs items-center"
                  >
                    <span className="font-semibold text-slate-800">
                      {b.start_date} to {b.end_date}
                    </span>
                    <span className="text-slate-600">{b.units} units</span>
                    <span className="text-slate-500">{b.billing_days} days</span>
                    <span className="text-slate-600">
                      {b.daily_avg.toFixed(1)} per day
                    </span>
                    <span className="text-right font-bold text-[#0F214D]">
                      ₹{b.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </Layout>
  );
};
