import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  BellRing,
  Calculator,
  Camera,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  MapPin,
  MessageSquare,
  Phone,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { Layout } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';
import {
  DEFAULT_HIGH_V,
  DEFAULT_LOW_V,
  DEFAULT_SPIKE_W,
  getBrowserPushEnabled,
  getNotificationPermission,
  requestNotificationPermission,
  setBrowserPushEnabled,
  type BrowserPermissionState,
} from '../utils/notifications';
import type { TariffSlab, UserProfile } from '../types';

const TN_CITIES: Array<{ name: string; lat: number; lon: number }> = [
  { name: 'Chennai', lat: 13.0827, lon: 80.2707 },
  { name: 'Coimbatore', lat: 11.0168, lon: 76.9558 },
  { name: 'Madurai', lat: 9.9252, lon: 78.1198 },
  { name: 'Tiruchirappalli', lat: 10.7905, lon: 78.7047 },
  { name: 'Salem', lat: 11.6643, lon: 78.146 },
  { name: 'Tirunelveli', lat: 8.7139, lon: 77.7567 },
  { name: 'Vellore', lat: 12.9165, lon: 79.1325 },
  { name: 'Erode', lat: 11.341, lon: 77.7172 },
  { name: 'Thoothukudi', lat: 8.7642, lon: 78.1348 },
  { name: 'Thanjavur', lat: 10.787, lon: 79.1378 },
];

const PROVIDERS = [
  'TNEB / TANGEDCO (LT-IA Domestic)',
  'TNEB / TANGEDCO (Bimonthly Smart Meter)',
  'TNEB / TANGEDCO (Commercial LT-V)',
  'Custom Utility Provider',
];

function previewSlabCalculation(units: number, slabs: TariffSlab[]) {
  const ordered = [...slabs].sort((a, b) => a.from_unit - b.from_unit);
  let totalEnergy = 0;
  const steps: Array<{ label: string; units: number; rate: number; amount: number }> = [];

  for (const s of ordered) {
    if (units <= 0) break;
    const upper = s.to_unit ?? Number.POSITIVE_INFINITY;
    const lowerBound = s.from_unit <= 1 ? 0 : s.from_unit - 1;
    if (units <= lowerBound) continue;
    const span = Math.max(0, Math.min(units, upper) - lowerBound);
    if (span <= 0) continue;
    const amt = Number((span * s.rate_per_kwh).toFixed(2));
    totalEnergy += amt;
    steps.push({
      label: s.label || `${s.from_unit}–${s.to_unit ?? '∞'}`,
      units: Number(span.toFixed(1)),
      rate: s.rate_per_kwh,
      amount: amt,
    });
  }

  return {
    steps,
    total: Number(totalEnergy.toFixed(2)),
  };
}

interface SlabDraft {
  label: string;
  from_unit: string;
  to_unit: string;
  rate_per_kwh: string;
}

function toNumericSlabs(drafts: SlabDraft[]): TariffSlab[] {
  return drafts.map((d, idx) => ({
    label: d.label.trim() || `Slab ${idx + 1}`,
    from_unit: d.from_unit.trim() === '' ? 0 : Math.max(0, Math.round(Number(d.from_unit) || 0)),
    to_unit: d.to_unit.trim() === '' ? null : Math.max(1, Math.round(Number(d.to_unit) || 1)),
    rate_per_kwh: d.rate_per_kwh.trim() === '' ? 0 : Math.max(0, Number(d.rate_per_kwh) || 0),
    fixed_charge: 0,
  }));
}

function resizeAvatarToDataUrl(file: File, size = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      if (!src) {
        reject(new Error('Invalid image data.'));
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
      img.onload = () => {
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(src);
          return;
        }
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.86));
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

export const SettingsPage: React.FC = () => {
  const { refreshUser } = useAuth();
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [slabDrafts, setSlabDrafts] = useState<SlabDraft[]>([]);
  const [geminiConfigured, setGeminiConfigured] = useState(false);

  // Expanded Profile fields
  const [fullName, setFullName] = useState('');
  const [homeName, setHomeName] = useState('');
  const [electricityProvider, setElectricityProvider] = useState(PROVIDERS[0]);
  const [smartMeterId, setSmartMeterId] = useState('ESP32-PZEM-001');
  const [city, setCity] = useState('Chennai');
  const [latitude, setLatitude] = useState('13.0827');
  const [longitude, setLongitude] = useState('80.2707');
  const [cycleDays, setCycleDays] = useState('60');
  const [budgetTarget, setBudgetTarget] = useState('');
  const [targetUnits, setTargetUnits] = useState('');
  const [correctionFactor, setCorrectionFactor] = useState('1.0');
  const [showRupees, setShowRupees] = useState(true);
  const [reduceAnimations, setReduceAnimations] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [profileImage, setProfileImage] = useState('');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [phoneNumber, setPhoneNumber] = useState('');
  const [smsAlertsEnabled, setSmsAlertsEnabled] = useState(true);
  const [voltageLowLimit, setVoltageLowLimit] = useState(String(DEFAULT_LOW_V));
  const [voltageHighLimit, setVoltageHighLimit] = useState(String(DEFAULT_HIGH_V));
  const [wattsSpikeLimit, setWattsSpikeLimit] = useState(String(DEFAULT_SPIKE_W));
  const [browserPushEnabled, setBrowserPushState] = useState<boolean>(() =>
    getBrowserPushEnabled()
  );
  const [browserPerm, setBrowserPerm] = useState<BrowserPermissionState>(() =>
    getNotificationPermission()
  );

  // Slab live test units + UI feedback
  const [previewUnits, setPreviewUnits] = useState('380');
  const [copiedKey, setCopiedKey] = useState(false);
  const [saveMsg, setSaveMsg] = useState('');
  const [error, setError] = useState('');

  const loadSettings = async () => {
    const res = await apiFetch<{
      user: UserProfile;
      slabs: TariffSlab[];
      gemini_configured: boolean;
    }>('/api/settings');
    setProfile(res.user);
    setSlabDrafts(
      res.slabs.map((s) => ({
        label: s.label || '',
        from_unit: String(s.from_unit),
        to_unit: s.to_unit !== null && s.to_unit !== undefined ? String(s.to_unit) : '',
        rate_per_kwh: String(s.rate_per_kwh),
      }))
    );
    setGeminiConfigured(res.gemini_configured);

    setFullName(res.user.full_name);
    setHomeName(res.user.home_name);
    setElectricityProvider(res.user.electricity_provider || PROVIDERS[0]);
    setSmartMeterId(res.user.smart_meter_id || 'ESP32-PZEM-001');
    setCity(res.user.city);
    setLatitude(String(res.user.latitude ?? 13.0827));
    setLongitude(String(res.user.longitude ?? 80.2707));
    setCycleDays(String(res.user.cycle_days));
    setBudgetTarget(
      res.user.monthly_budget_target !== null
        ? String(res.user.monthly_budget_target)
        : ''
    );
    setTargetUnits(
      res.user.target_units !== null ? String(res.user.target_units) : ''
    );
    setCorrectionFactor(String(res.user.correction_factor));
    setShowRupees(res.user.show_rupees);
    setReduceAnimations(res.user.reduce_animations);
    setDarkMode(res.user.dark_mode);
    setProfileImage(res.user.profile_image || '');
    setPhoneNumber(res.user.phone_number || '');
    setSmsAlertsEnabled(res.user.sms_alerts_enabled ?? true);
    setVoltageLowLimit(String(res.user.voltage_low_limit ?? DEFAULT_LOW_V));
    setVoltageHighLimit(String(res.user.voltage_high_limit ?? DEFAULT_HIGH_V));
    setWattsSpikeLimit(String(res.user.watts_spike_limit ?? DEFAULT_SPIKE_W));
  };

  useEffect(() => {
    loadSettings().catch((e) => setError(e.message));
  }, []);

  const handleCitySelect = (selectedCity: string) => {
    setCity(selectedCity);
    const match = TN_CITIES.find((c) => c.name === selectedCity);
    if (match) {
      setLatitude(String(match.lat));
      setLongitude(String(match.lon));
    }
  };

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveMsg('');
    setError('');
    try {
      await apiFetch('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          full_name: fullName.trim() || undefined,
          home_name: homeName.trim(),
          electricity_provider: electricityProvider,
          smart_meter_id: smartMeterId.trim() || 'ESP32-PZEM-001',
          city,
          latitude: Number(latitude) || 13.0827,
          longitude: Number(longitude) || 80.2707,
          cycle_days: Number(cycleDays),
          monthly_budget_target: budgetTarget ? Number(budgetTarget) : null,
          target_units: targetUnits ? Number(targetUnits) : null,
          correction_factor: Number(correctionFactor || 1.0),
          phone_number: phoneNumber.trim(),
          sms_alerts_enabled: smsAlertsEnabled,
          voltage_low_limit: Number(voltageLowLimit || DEFAULT_LOW_V),
          voltage_high_limit: Number(voltageHighLimit || DEFAULT_HIGH_V),
          watts_spike_limit: Number(wattsSpikeLimit || DEFAULT_SPIKE_W),
          show_rupees: showRupees,
          reduce_animations: reduceAnimations,
          dark_mode: darkMode,
          profile_image: profileImage,
        }),
      });
      const parsedSlabs = toNumericSlabs(slabDrafts);
      await apiFetch('/api/slabs', {
        method: 'PUT',
        body: JSON.stringify({ slabs: parsedSlabs }),
      });
      await refreshUser();
      await loadSettings();
      setSaveMsg('Profile, SMS & browser alert limits, meter options, and slab brackets saved!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save changes');
    }
  };

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please select a valid image file (PNG, JPG, WebP).');
      return;
    }
    setError('');
    setSaveMsg('');
    setUploadingAvatar(true);
    try {
      const dataUrl = await resizeAvatarToDataUrl(file);
      await apiFetch('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({ profile_image: dataUrl }),
      });
      setProfileImage(dataUrl);
      await refreshUser();
      setSaveMsg('Profile image updated!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile image');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setError('');
    setSaveMsg('');
    setUploadingAvatar(true);
    try {
      await apiFetch('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({ profile_image: '' }),
      });
      setProfileImage('');
      await refreshUser();
      setSaveMsg('Profile image removed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove profile image');
    } finally {
      setUploadingAvatar(false);
    }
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

  const updatePreference = async (
    patch: Partial<{
      show_rupees: boolean;
      reduce_animations: boolean;
      dark_mode: boolean;
    }>
  ) => {
    await apiFetch('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
    await refreshUser();
  };

  const addEmptySlabRow = () => {
    setSlabDrafts((prev) => {
      const prevEnd = prev.length > 0 ? prev[prev.length - 1].to_unit.trim() : '';
      const suggestedFrom =
        prev.length === 0 ? '' : prevEnd ? String((Number(prevEnd) || 0) + 1) : '';
      return [
        ...prev,
        {
          from_unit: suggestedFrom,
          to_unit: '',
          rate_per_kwh: '',
          label: `Slab ${prev.length + 1}`,
        },
      ];
    });
  };

  const addEmptyRangeTemplate = () => {
    // Structure-only unit bracket ranges with empty rate slots — never hardcodes prices
    setSlabDrafts([
      { from_unit: '0', to_unit: '100', rate_per_kwh: '', label: 'Step 1 (0–100)' },
      { from_unit: '101', to_unit: '200', rate_per_kwh: '', label: 'Step 2 (101–200)' },
      { from_unit: '201', to_unit: '400', rate_per_kwh: '', label: 'Step 3 (201–400)' },
      { from_unit: '401', to_unit: '500', rate_per_kwh: '', label: 'Step 4 (401–500)' },
      { from_unit: '501', to_unit: '', rate_per_kwh: '', label: 'Step 5 (501+)' },
    ]);
  };

  const sortSlabsAsc = () => {
    setSlabDrafts((prev) =>
      [...prev].sort((a, b) => (Number(a.from_unit) || 0) - (Number(b.from_unit) || 0))
    );
  };

  const clearAllSlabs = () => {
    setSlabDrafts([]);
  };

  const updateSlabRow = (
    idx: number,
    field: keyof SlabDraft,
    value: string
  ) => {
    let cleanValue = value;
    if (field === 'from_unit' || field === 'to_unit') {
      cleanValue = value.replace(/[^0-9]/g, '');
    } else if (field === 'rate_per_kwh') {
      cleanValue = value.replace(/[^0-9.]/g, '');
      const parts = cleanValue.split('.');
      if (parts.length > 2) {
        cleanValue = parts[0] + '.' + parts.slice(1).join('');
      }
    }
    setSlabDrafts((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: cleanValue } : row))
    );
  };

  const removeSlabRow = (idx: number) => {
    setSlabDrafts((prev) => prev.filter((_, i) => i !== idx));
  };

  const regenerateKey = async () => {
    const res = await apiFetch<{ meter_api_key: string }>(
      '/api/settings/regenerate-meter-key',
      { method: 'POST' }
    );
    setProfile((p) => (p ? { ...p, meter_api_key: res.meter_api_key } : p));
  };

  const handleCopyApiKey = () => {
    if (!profile?.meter_api_key) return;
    navigator.clipboard.writeText(profile.meter_api_key).catch(() => {});
    setCopiedKey(true);
    window.setTimeout(() => setCopiedKey(false), 1800);
  };

  const handleExportProfileJson = () => {
    const payload = {
      exported_at: new Date().toISOString(),
      profile: {
        full_name: fullName,
        email: profile?.email,
        home_name: homeName,
        electricity_provider: electricityProvider,
        smart_meter_id: smartMeterId,
        city,
        latitude: Number(latitude),
        longitude: Number(longitude),
        cycle_days: Number(cycleDays),
        target_units: targetUnits ? Number(targetUnits) : null,
        monthly_budget_target: budgetTarget ? Number(budgetTarget) : null,
        correction_factor: Number(correctionFactor),
      },
      tariff_slabs: toNumericSlabs(slabDrafts),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `wattwise-settings-${city.toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const slabs = useMemo(() => toNumericSlabs(slabDrafts), [slabDrafts]);
  const previewCalc = useMemo(
    () => previewSlabCalculation(Number(previewUnits || 0), slabs),
    [previewUnits, slabs]
  );

  const initials = (fullName || profile?.full_name || 'WW')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <Layout
      title="Settings & home profile"
      subtitle="Manage your profile, smart meter, coordinates, and editable TNEB slab brackets"
      headerRightExtra={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportProfileJson}
            className="ww-btn-secondary !py-1.5 !px-3 !text-xs !rounded-full"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export JSON</span>
          </button>
          <span className="rounded-full bg-white border border-slate-200 px-3.5 py-1.5 text-xs font-semibold text-slate-600 shadow-sm">
            {darkMode ? 'Night Home' : 'Daylight Sky'}
          </span>
        </div>
      }
    >
      {error && (
        <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Home & Profile + Editable Slabs */}
        <form onSubmit={handleSaveAll} className="lg:col-span-8 ww-card border-t-4 border-t-[#2558D9] p-6 space-y-6">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <h2 className="text-base font-bold text-[#0F214D]">
                Household, profile &amp; smart meter
              </h2>
              <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                Smart meter ready ({smartMeterId})
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
              <div className="flex items-center gap-3.5">
                <button
                  type="button"
                  disabled={uploadingAvatar}
                  onClick={() => avatarInputRef.current?.click()}
                  title="Change profile photo"
                  className="relative group w-14 h-14 rounded-full shrink-0 overflow-hidden bg-gradient-to-br from-[#2558D9] to-[#1D4ED8] text-white flex items-center justify-center text-base font-bold shadow-sm ring-2 ring-blue-200/80 hover:ring-[#2558D9] transition focus:outline-none"
                >
                  {profileImage ? (
                    <img
                      src={profileImage}
                      alt={fullName || profile?.full_name || 'Profile'}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span>{initials}</span>
                  )}
                  <span className="absolute inset-0 bg-[#0F214D]/60 opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                    <Camera className="w-4 h-4 text-white" />
                  </span>
                </button>
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarFileChange}
                  className="hidden"
                />
                <div>
                  <p className="text-sm font-bold text-[#0F214D]">
                    {fullName || profile?.full_name}
                  </p>
                  <p className="text-xs text-slate-500">
                    Homeowner • {profile?.email}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={uploadingAvatar}
                  onClick={() => avatarInputRef.current?.click()}
                  className="ww-btn-secondary !py-1.5 !px-3 !text-xs"
                >
                  <Camera className="w-3.5 h-3.5 text-[#2558D9]" />
                  <span>
                    {uploadingAvatar
                      ? 'Saving...'
                      : profileImage
                      ? 'Change photo'
                      : 'Upload photo'}
                  </span>
                </button>
                {profileImage && (
                  <button
                    type="button"
                    disabled={uploadingAvatar}
                    onClick={handleRemoveAvatar}
                    className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition disabled:opacity-50"
                    title="Remove profile photo"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Remove</span>
                  </button>
                )}
              </div>
            </div>

            {saveMsg && (
              <div className="mb-4 flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs font-medium text-emerald-800">
                <CheckCircle2 className="w-4 h-4 text-[#10B981]" />
                <span>{saveMsg}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Full name
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Priya Sharma"
                  className="ww-input"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Home name
                </label>
                <input
                  type="text"
                  required
                  value={homeName}
                  onChange={(e) => setHomeName(e.target.value)}
                  className="ww-input"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Electricity board / provider
                </label>
                <select
                  value={PROVIDERS.includes(electricityProvider) ? electricityProvider : 'Custom Utility Provider'}
                  onChange={(e) => setElectricityProvider(e.target.value)}
                  className="ww-input"
                >
                  {PROVIDERS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Smart meter ID &amp; calibration factor
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={smartMeterId}
                    onChange={(e) => setSmartMeterId(e.target.value)}
                    placeholder="ESP32-PZEM-001"
                    className="ww-input col-span-2"
                  />
                  <input
                    type="number"
                    step="0.01"
                    min="0.1"
                    max="5"
                    value={correctionFactor}
                    onChange={(e) => setCorrectionFactor(e.target.value)}
                    title="CT Clamp Correction Factor (default 1.0)"
                    placeholder="1.0"
                    className="ww-input"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Tamil Nadu city (for weather schedule)
                </label>
                <select
                  value={city}
                  onChange={(e) => handleCitySelect(e.target.value)}
                  className="ww-input"
                >
                  {TN_CITIES.map((c) => (
                    <option key={c.name} value={c.name}>
                      Tamil Nadu — {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="flex items-center gap-1 text-xs font-semibold text-slate-700 mb-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#2558D9]" />
                  <span>Open-Meteo coordinates (Lat / Lon)</span>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    step="0.0001"
                    value={latitude}
                    onChange={(e) => setLatitude(e.target.value)}
                    placeholder="13.0827"
                    className="ww-input"
                  />
                  <input
                    type="number"
                    step="0.0001"
                    value={longitude}
                    onChange={(e) => setLongitude(e.target.value)}
                    placeholder="80.2707"
                    className="ww-input"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-700">
                    Billing cycle (days) &amp; Target units
                  </label>
                  <div className="inline-flex gap-1">
                    {[30, 60].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setCycleDays(String(d))}
                        className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold transition ${
                          Number(cycleDays) === d
                            ? 'bg-[#2558D9] text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {d}d
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min="1"
                    max="120"
                    value={cycleDays}
                    onChange={(e) => setCycleDays(e.target.value)}
                    placeholder="60"
                    className="ww-input"
                  />
                  <input
                    type="number"
                    min="0"
                    value={targetUnits}
                    onChange={(e) => setTargetUnits(e.target.value)}
                    placeholder="Target kWh"
                    className="ww-input"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Monthly budget target (₹)
                </label>
                <input
                  type="number"
                  min="0"
                  value={budgetTarget}
                  onChange={(e) => setBudgetTarget(e.target.value)}
                  placeholder="₹2,500"
                  className="ww-input"
                />
              </div>
            </div>
          </div>

          {/* Voltage & Appliance Usage SMS + Browser Push Alerts */}
          <div className="pt-5 border-t border-slate-100 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#0F214D] flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-[#2558D9]" />
                  <span>Voltage &amp; Appliance Usage SMS Alerts</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Trigger instant Browser Push Notifications on localhost and optional Twilio SMS alerts on voltage or usage spikes.
                </p>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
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

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
              <div className="md:col-span-5">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Mobile number for SMS alerts
                </label>
                <div className="relative">
                  <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="ww-input !pl-9"
                  />
                </div>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Low V limit
                </label>
                <input
                  type="number"
                  min="100"
                  max="230"
                  value={voltageLowLimit}
                  onChange={(e) => setVoltageLowLimit(e.target.value)}
                  placeholder="185"
                  className="ww-input"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  High V limit
                </label>
                <input
                  type="number"
                  min="210"
                  max="300"
                  value={voltageHighLimit}
                  onChange={(e) => setVoltageHighLimit(e.target.value)}
                  placeholder="255"
                  className="ww-input"
                />
              </div>

              <div className="md:col-span-3">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Spike limit (W)
                </label>
                <div className="relative">
                  <Zap className="w-3.5 h-3.5 text-amber-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="number"
                    min="500"
                    max="20000"
                    value={wattsSpikeLimit}
                    onChange={(e) => setWattsSpikeLimit(e.target.value)}
                    placeholder="3000"
                    className="ww-input !pl-9"
                  />
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-slate-50/70 border border-slate-200/70 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2.5 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={browserPushEnabled}
                  onChange={handleToggleBrowserPush}
                  className="w-4 h-4 rounded accent-[#2558D9]"
                />
                <BellRing className="w-3.5 h-3.5 text-[#2558D9]" />
                <span>Enable Browser Push Notifications</span>
              </label>
              <label className="inline-flex items-center gap-2.5 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={smsAlertsEnabled}
                  onChange={(e) => setSmsAlertsEnabled(e.target.checked)}
                  className="w-4 h-4 rounded accent-[#2558D9]"
                />
                <span>Enable Twilio SMS alerts</span>
              </label>
            </div>
          </div>

          {/* Expanded Editable Slab Rates Section */}
          <div className="pt-5 border-t border-slate-100 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#0F214D]">
                  Progressive slab rates (Editable)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Check official TNEB rates (
                  <a
                    href="https://www.tangedco.gov.in"
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#2558D9] underline inline-flex items-center gap-0.5"
                  >
                    tangedco.org <ExternalLink className="w-3 h-3" />
                  </a>
                  ) before entering. WattWise never hardcodes or assumes any rates.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={addEmptySlabRow}
                className="ww-btn-secondary !py-1.5 !px-3 !text-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add slab row</span>
              </button>
              <button
                type="button"
                onClick={addEmptyRangeTemplate}
                className="ww-btn-secondary !py-1.5 !px-3 !text-xs"
                title="Creates 5 standard unit ranges with empty rate inputs for you to fill"
              >
                <span>Add blank unit steps (empty)</span>
              </button>
              {slabDrafts.length > 1 && (
                <button
                  type="button"
                  onClick={sortSlabsAsc}
                  className="ww-btn-secondary !py-1.5 !px-3 !text-xs"
                >
                  <ArrowUpDown className="w-3.5 h-3.5" />
                  <span>Sort steps</span>
                </button>
              )}
              {slabDrafts.length > 0 && (
                <button
                  type="button"
                  onClick={clearAllSlabs}
                  className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear all</span>
                </button>
              )}
            </div>

            {slabDrafts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-xs text-slate-500 text-center">
                All slab inputs are empty. Click <strong>Add slab row</strong> or{' '}
                <strong>Add blank unit steps (empty)</strong> to enter your official TNEB brackets.
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="hidden sm:grid grid-cols-12 gap-2 px-2.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <div className="col-span-4">Label</div>
                  <div className="col-span-2">From unit</div>
                  <div className="col-span-3">To unit (∞)</div>
                  <div className="col-span-2">₹ / kWh</div>
                  <div className="col-span-1 text-right">Del</div>
                </div>
                {slabDrafts.map((row, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-12 gap-2 items-center rounded-xl bg-slate-50/70 p-2.5 border border-slate-200/70"
                  >
                    <div className="col-span-12 sm:col-span-4">
                      <input
                        type="text"
                        value={row.label}
                        onChange={(e) => updateSlabRow(idx, 'label', e.target.value)}
                        placeholder={`Slab ${idx + 1}`}
                        className="ww-input !py-1.5 !px-2.5 !text-xs font-semibold"
                      />
                    </div>
                    <div className="col-span-4 sm:col-span-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        value={row.from_unit}
                        onChange={(e) => updateSlabRow(idx, 'from_unit', e.target.value)}
                        placeholder="From unit"
                        className="ww-input !py-1.5 !px-2 !text-xs"
                      />
                    </div>
                    <div className="col-span-4 sm:col-span-3">
                      <input
                        type="text"
                        inputMode="numeric"
                        value={row.to_unit}
                        onChange={(e) => updateSlabRow(idx, 'to_unit', e.target.value)}
                        placeholder="To unit (∞)"
                        className="ww-input !py-1.5 !px-2 !text-xs"
                      />
                    </div>
                    <div className="col-span-3 sm:col-span-2">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={row.rate_per_kwh}
                        onChange={(e) => updateSlabRow(idx, 'rate_per_kwh', e.target.value)}
                        placeholder="₹/kWh"
                        className="ww-input !py-1.5 !px-2 !text-xs"
                      />
                    </div>
                    <div className="col-span-1 flex justify-end">
                      <button
                        type="button"
                        onClick={() => removeSlabRow(idx)}
                        className="p-1.5 text-slate-400 hover:text-rose-600"
                        title="Remove slab"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Live Slab Calculator Preview */}
            {slabDrafts.length > 0 && (
              <div className="rounded-2xl bg-[#F4F8FF] border border-blue-200/80 p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#0F214D]">
                    <Calculator className="w-4 h-4 text-[#2558D9]" />
                    <span>Live slab preview calculator</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-slate-500">Test units:</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={previewUnits}
                      onChange={(e) => setPreviewUnits(e.target.value.replace(/[^0-9]/g, ''))}
                      placeholder="Units"
                      className="ww-input !w-24 !py-1 !px-2 !text-xs"
                    />
                  </div>
                </div>
                {previewCalc.steps.length > 0 && (
                  <div className="flex flex-wrap gap-2 text-[11px] text-slate-600">
                    {previewCalc.steps.map((st, idx) => (
                      <span
                        key={idx}
                        className="rounded-lg bg-white border border-slate-200 px-2.5 py-1"
                      >
                        <strong>{st.label}:</strong> {st.units}u × ₹{st.rate} ={' '}
                        <strong className="text-[#0F214D]">₹{st.amount}</strong>
                      </span>
                    ))}
                  </div>
                )}
                <div className="text-xs font-bold text-[#0F214D] flex flex-wrap gap-4 pt-1">
                  <span className="text-[#2558D9]">
                    Estimated total: ₹{previewCalc.total.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>
            )}
          </div>

          <button type="submit" className="ww-btn-primary px-6">
            Save all changes
          </button>
        </form>

        {/* Right: Appearance + Preferences + Meter Key & Safety */}
        <div className="lg:col-span-4 space-y-5">
          <div className="ww-card border-t-4 border-t-[#F59E0B] p-6">
            <h2 className="text-base font-bold text-[#0F214D]">Appearance</h2>
            <p className="text-xs text-slate-500 mt-0.5 mb-4">
              Choose how your Living Home looks
            </p>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setDarkMode(false);
                  updatePreference({ dark_mode: false });
                }}
                className={`relative rounded-2xl p-2.5 border-2 text-center transition ${
                  !darkMode
                    ? 'border-[#F59E0B] bg-amber-50/40 shadow-sm'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                {!darkMode && (
                  <CheckCircle2 className="w-4 h-4 text-[#F59E0B] fill-[#FEF3C7] absolute top-2 right-2 z-10" />
                )}
                <div className="h-20 rounded-xl bg-[#EAF3FF] border border-blue-100 mb-2 overflow-hidden flex items-center justify-center p-1.5">
                  <img
                    src="/wattwise-home-clean.png"
                    alt="Daylight Sky preview"
                    className="h-full w-auto object-contain"
                  />
                </div>
                <span className="text-xs font-bold text-slate-800 block">
                  {!darkMode ? 'Daylight Sky (Active)' : 'Daylight Sky'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setDarkMode(true);
                  updatePreference({ dark_mode: true });
                }}
                className={`relative rounded-2xl p-2.5 border-2 text-center transition ${
                  darkMode
                    ? 'border-[#F59E0B] bg-amber-50/20 shadow-sm'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                {darkMode && (
                  <CheckCircle2 className="w-4 h-4 text-[#F59E0B] fill-[#0F214D] absolute top-2 right-2 z-10" />
                )}
                <div className="h-20 rounded-xl bg-[#0F1D42] border border-blue-900/60 mb-2 overflow-hidden flex items-center justify-center p-1.5">
                  <img
                    src="/wattwise-home-dark.png"
                    alt="Night Home preview"
                    className="h-full w-auto object-contain"
                  />
                </div>
                <span className="text-xs font-bold text-slate-800 block">
                  {darkMode ? 'Night Home (Active)' : 'Night Home'}
                </span>
              </button>
            </div>
          </div>

          <div className="ww-card border-t-4 border-t-[#10B981] p-6 space-y-4">
            <h2 className="text-base font-bold text-[#0F214D]">
              Motion &amp; accessibility
            </h2>

            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-slate-800">Reduce animations</p>
                <p className="text-[11px] text-slate-500">
                  Calmer charts and live flows
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={reduceAnimations}
                onClick={() => {
                  const next = !reduceAnimations;
                  setReduceAnimations(next);
                  updatePreference({ reduce_animations: next });
                }}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                  reduceAnimations ? 'bg-[#10B981]' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                    reduceAnimations ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-slate-800">
                  Show rupees next to kWh
                </p>
                <p className="text-[11px] text-slate-500">
                  Always display estimated cost when slabs are set
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={showRupees}
                onClick={() => {
                  const next = !showRupees;
                  setShowRupees(next);
                  updatePreference({ show_rupees: next });
                }}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                  showRupees ? 'bg-[#10B981]' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                    showRupees ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>

          <div className="ww-card border-t-4 border-t-[#6366F1] p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#0F214D]">
              ESP32 API Key &amp; Gemini
            </h3>
            <div className="rounded-xl bg-slate-900 text-amber-300 font-mono text-[11px] p-2.5 break-all">
              {profile?.meter_api_key || 'Loading...'}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleCopyApiKey}
                  className="ww-btn-secondary !py-1.5 !px-3 !text-xs"
                >
                  <Copy className="w-3 h-3" />
                  <span>{copiedKey ? 'Copied!' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={regenerateKey}
                  className="ww-btn-secondary !py-1.5 !px-3 !text-xs"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Regenerate</span>
                </button>
              </div>
              <span className="text-[11px] text-slate-500">
                Gemini: {geminiConfigured ? 'Configured' : 'Key in .env'}
              </span>
            </div>
          </div>

          <div className="rounded-[20px] bg-rose-50 border border-rose-200 p-4 flex items-start gap-2.5 text-xs text-rose-900">
            <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>
              <strong>Safety:</strong> A licensed electrician must do mains CT
              installation. Never tamper with the TNEB / EB meter.
            </span>
          </div>
        </div>
      </div>
    </Layout>
  );
};
