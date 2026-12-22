import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  FileText,
  FileUp,
  Info,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Layout } from '../components/Layout';
import { apiFetch } from '../lib/api';
import type { BillRecord } from '../types';

interface ExtractedFields {
  units: number | null;
  billing_days: number | null;
  amount: number | null;
  start_date: string | null;
  end_date: string | null;
  invoice_id: string | null;
  notes: string;
}

export const UploadBillPage: React.FC = () => {
  const [bills, setBills] = useState<BillRecord[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [extractMsg, setExtractMsg] = useState('');
  const [extractSource, setExtractSource] = useState<'gemini_vision' | 'manual'>('manual');

  // Editable bill form (populated by Gemini Vision or manual entry)
  const [units, setUnits] = useState('');
  const [billingDays, setBillingDays] = useState('60');
  const [amount, setAmount] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [invoiceId, setInvoiceId] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [statusBanner, setStatusBanner] = useState('');
  const [error, setError] = useState('');

  const loadBills = async () => {
    const res = await apiFetch<{ bills: BillRecord[] }>('/api/bills');
    setBills(res.bills);
  };

  useEffect(() => {
    loadBills().catch((e) => setError(e.message));
  }, []);

  const handleExtract = async (selected: File) => {
    setFile(selected);
    setExtracting(true);
    setExtractMsg('');
    setError('');
    try {
      const formData = new FormData();
      formData.append('file', selected);
      const res = await apiFetch<{
        extracted: boolean;
        reason: string;
        fields: ExtractedFields;
      }>('/api/bills/extract', {
        method: 'POST',
        body: formData,
      });

      setExtractMsg(res.reason);
      setExtractSource(res.extracted ? 'gemini_vision' : 'manual');
      if (res.fields.units !== null) setUnits(String(res.fields.units));
      if (res.fields.billing_days !== null)
        setBillingDays(String(res.fields.billing_days));
      if (res.fields.amount !== null) setAmount(String(res.fields.amount));
      if (res.fields.start_date) setStartDate(res.fields.start_date);
      if (res.fields.end_date) setEndDate(res.fields.end_date);
      if (res.fields.invoice_id) setInvoiceId(res.fields.invoice_id);
      if (res.fields.notes) setNotes(res.fields.notes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bill extraction failed');
    } finally {
      setExtracting(false);
    }
  };

  const handleSaveBill = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setStatusBanner('');
    setSaving(true);
    try {
      await apiFetch('/api/bills', {
        method: 'POST',
        body: JSON.stringify({
          units: Number(units),
          billing_days: Number(billingDays),
          amount: Number(amount || 0),
          start_date: startDate,
          end_date: endDate,
          invoice_id: invoiceId,
          notes,
          source: extractSource,
        }),
      });
      setStatusBanner(
        'Bill saved to SQLite! Predictions, Slab Guard, and Appliance calibration updated.'
      );
      setUnits('');
      setAmount('');
      setStartDate('');
      setEndDate('');
      setInvoiceId('');
      setNotes('');
      setFile(null);
      await loadBills();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save bill');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    await apiFetch(`/api/bills/${id}`, { method: 'DELETE' });
    await loadBills();
  };

  const previewDailyAvg =
    Number(units) > 0 && Number(billingDays) > 0
      ? (Number(units) / Number(billingDays)).toFixed(2)
      : null;

  return (
    <Layout
      title="Upload Electricity Bill"
      subtitle="Scan TNEB PDF or photo with Gemini Vision, then review and edit before saving"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Gemini Vision Upload + Editable Form */}
        <div className="lg:col-span-7 space-y-6">
          <div className="ww-card border-t-4 border-t-[#2558D9] p-6">
            <div className="flex items-center gap-2 mb-4">
              <div className="w-8 h-8 rounded-xl bg-blue-100 text-[#2558D9] flex items-center justify-center">
                <Sparkles className="w-4 h-4" />
              </div>
              <h2 className="text-base font-bold text-slate-900">
                1. Scan Bill PDF / Photo (Gemini Vision)
              </h2>
            </div>

            <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-blue-300 bg-gradient-to-br from-sky-50 via-blue-50/70 to-indigo-50/60 hover:from-blue-50 hover:to-indigo-50 p-7 cursor-pointer transition">
              <FileUp className="w-8 h-8 text-[#2558D9] mb-2" />
              <span className="text-sm font-semibold text-slate-800">
                {extracting
                  ? 'Extracting bill fields with Gemini Vision...'
                  : file
                  ? `Selected: ${file.name}`
                  : 'Click to upload TNEB Bill (PDF, JPG, PNG, WEBP)'}
              </span>
              <span className="text-xs text-slate-500 mt-1">
                Extracts units (kWh), billing days, amount (₹), and cycle dates
              </span>
              <input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleExtract(f);
                }}
              />
            </label>

            {extractMsg && (
              <div className="mt-4 flex items-start gap-2.5 rounded-xl bg-blue-50 border border-blue-200 p-3.5 text-xs text-slate-700">
                <Info className="w-4 h-4 text-[#2558D9] shrink-0 mt-0.5" />
                <span>{extractMsg}</span>
              </div>
            )}
          </div>

          <div className="ww-card border-t-4 border-t-[#10B981] p-6">
            <h2 className="text-base font-bold text-slate-900 mb-1">
              2. Review &amp; Edit Before Saving
            </h2>
            <p className="text-xs text-slate-500 mb-4">
              Verify extracted values or enter a historical bill directly (2–3 bills enable
              weighted average; 6+ bills enable RandomForestRegressor).
            </p>

            {error && (
              <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700">
                {error}
              </div>
            )}
            {statusBanner && (
              <div className="mb-4 flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs font-medium text-emerald-800">
                <CheckCircle2 className="w-4 h-4 text-[#10B981]" />
                <span>{statusBanner}</span>
              </div>
            )}

            <form onSubmit={handleSaveBill} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                    Units Consumed (kWh) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    value={units}
                    onChange={(e) => setUnits(e.target.value)}
                    placeholder="e.g. 340"
                    className="ww-input"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                    Billing Days *
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="180"
                    required
                    value={billingDays}
                    onChange={(e) => setBillingDays(e.target.value)}
                    className="ww-input"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                    Bill Amount (₹) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="e.g. 1650"
                    className="ww-input"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                    Start Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="ww-input"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                    End Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="ww-input"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                    Invoice / Receipt ID
                  </label>
                  <input
                    type="text"
                    value={invoiceId}
                    onChange={(e) => setInvoiceId(e.target.value)}
                    placeholder="e.g. #TNEB-2026-08"
                    className="ww-input"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Notes
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional extraction notes or summer/monsoon context"
                  className="ww-input"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <div className="text-xs text-slate-600">
                  {previewDailyAvg ? (
                    <span>
                      Computed <strong>daily_avg</strong>:{' '}
                      <span className="font-bold text-[#2558D9]">
                        {previewDailyAvg} kWh/day
                      </span>
                    </span>
                  ) : (
                    <span>Enter units &amp; days to preview daily average</span>
                  )}
                </div>
                <button type="submit" disabled={saving} className="ww-btn-primary">
                  {saving ? 'Saving...' : 'Save Verified Bill'}
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* Right: Saved Bills List */}
        <div className="lg:col-span-5 ww-card border-t-4 border-t-[#F59E0B] p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Saved Bills ({bills.length})
              </h2>
              <p className="text-xs font-medium text-[#059669] mt-0.5">
                {bills.length >= 6
                  ? 'RandomForestRegressor active (6+ bills)'
                  : bills.length >= 2
                  ? 'Weighted average active (0.5 / 0.3 / 0.2)'
                  : 'Add 2+ bills for weighted avg, 6+ for RandomForest'}
              </p>
            </div>
          </div>

          {bills.length === 0 ? (
            <div className="rounded-2xl bg-slate-50 border border-dashed border-slate-200 p-8 text-center">
              <FileText className="w-8 h-8 text-slate-400 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-700">No bills yet</p>
              <p className="text-xs text-slate-500 mt-1">
                Save your first bill on the left to unlock predictions and appliance
                calibration.
              </p>
            </div>
          ) : (
            <div className="space-y-3 max-h-[600px] overflow-y-auto pr-1">
              {bills.map((b) => (
                <div
                  key={b.id}
                  className="rounded-2xl border border-blue-100 border-l-4 border-l-[#2558D9] bg-gradient-to-r from-[#F4F8FF] to-white p-4 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">
                        {b.units} kWh
                      </span>
                      <span className="text-xs font-semibold text-[#2558D9]">
                        • ₹{b.amount.toLocaleString('en-IN')}
                      </span>
                      <span className="rounded-full bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                        {b.source === 'sample_dataset' ? 'EB Bill' : b.source}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      {b.start_date} → {b.end_date} ({b.billing_days} days •{' '}
                      <strong>{b.daily_avg.toFixed(2)} kWh/day</strong>)
                    </p>
                  </div>
                  <button
                    onClick={() => handleDelete(b.id)}
                    className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                    title="Delete bill"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Layout>
  );
};
