export interface UserProfile {
  id: number;
  email: string;
  full_name: string;
  home_name: string;
  electricity_provider: string;
  city: string;
  latitude: number;
  longitude: number;
  cycle_days: number;
  monthly_budget_target: number | null;
  target_units: number | null;
  correction_factor: number;
  meter_api_key: string;
  smart_meter_id: string;
  phone_number?: string;
  sms_alerts_enabled?: boolean;
  voltage_high_limit?: number;
  voltage_low_limit?: number;
  watts_spike_limit?: number;
  show_rupees: boolean;
  reduce_animations: boolean;
  dark_mode: boolean;
  profile_image?: string;
  created_at: string;
}

export interface TariffSlab {
  id?: number;
  from_unit: number;
  to_unit: number | null;
  rate_per_kwh: number;
  fixed_charge: number;
  label: string;
}

export interface SlabBreakdownRow {
  index: number;
  label: string;
  from_unit: number;
  to_unit: number | null;
  rate_per_kwh: number;
  fixed_charge: number;
  capacity_units: number | null;
  units_used: number;
  amount: number;
  pct_filled: number;
}

export interface BillCalculation {
  slabs_configured: boolean;
  total_amount: number | null;
  energy_charges: number | null;
  fixed_charges: number | null;
  marginal_rate: number | null;
  breakdown: SlabBreakdownRow[];
  current_slab: {
    index: number;
    label: string;
    from_unit: number;
    to_unit: number | null;
    rate_per_kwh: number;
  } | null;
  next_slab: {
    index: number;
    label: string;
    from_unit: number;
    to_unit: number | null;
    rate_per_kwh: number;
  } | null;
  units_to_next_slab: number | null;
  slab_crossed: boolean;
  slab_warning: boolean;
  message: string | null;
}

export interface BillRecord {
  id: number;
  invoice_id: string;
  units: number;
  billing_days: number;
  amount: number;
  start_date: string;
  end_date: string;
  source: string;
  notes: string;
  daily_avg: number;
  created_at: string;
}

export interface ApplianceRecord {
  id: number;
  name: string;
  watts: number;
  is_essential: number | boolean;
  created_at: string;
}

export interface CalibratedApplianceItem {
  id: number;
  name: string;
  watts: number;
  is_essential: boolean;
  share_pct: number;
  calibrated_units: number | null;
  calibrated_daily_units: number | null;
  estimated_rupees: number | null;
}

export interface CalibrationSummary {
  calibrated: boolean;
  real_bill_units: number | null;
  real_billing_days: number | null;
  calibration_factor: number | null;
  total_watts: number;
  items: CalibratedApplianceItem[];
}

export interface PredictionData {
  has_prediction: boolean;
  bill_count: number;
  method: string;
  method_label: string;
  daily_avg: number | null;
  days_in_cycle: number;
  predicted_units: number | null;
  bill_calculation: BillCalculation;
}

export interface RuleBasedTip {
  appliance_id: number;
  appliance_name: string;
  watts: number;
  hours_off_per_day: number;
  likely_units_saved: number;
  estimated_rupees_saved: number | null;
  recommendation: string;
}

export interface TipsResponse {
  engine: string;
  predicted_units: number | null;
  target_units: number | null;
  units_to_cut: number;
  total_likely_units_saved: number;
  total_estimated_rupees_saved: number | null;
  tips: RuleBasedTip[];
  note: string;
}

export interface DailyStatus {
  status: 'High' | 'Normal' | 'Low' | 'Unknown';
  pct_diff: number | null;
  today_daily_units: number | null;
  baseline_daily_avg: number | null;
  full_day_baseline?: number | null;
  threshold_pct: number;
}

export interface TelemetryReading {
  id?: number;
  timestamp: string;
  time_label?: string;
  watts: number | null;
  usual_watts?: number | null;
  usual_range?: [number, number] | null;
  voltage: number;
  current?: number;
  pf?: number;
  kwh_total: number;
  is_simulated: boolean;
  source: string;
}

export interface TelemetrySummary {
  latest: TelemetryReading | null;
  midnight_kwh: number | null;
  today_daily_units: number | null;
  daily_status: DailyStatus;
  hourly_mode?: 'measured' | 'estimated_from_daily' | string;
  recent_readings: TelemetryReading[];
  daily_history: Array<{
    day: string;
    daily_units: number;
    avg_watts: number;
    peak_watts: number;
    is_simulated: boolean;
    readings_count: number;
  }>;
  has_simulated: boolean;
}

export interface WeatherRule {
  type: string;
  badge: string;
  detail: string;
  estimated_units_saved?: number;
}

export interface WeatherDay {
  date: string;
  tmax: number;
  tmin: number;
  precipitation_mm: number;
  weather_code: number;
  condition: string;
  estimated_units_saved?: number;
  rules: WeatherRule[];
}

export interface AlertItem {
  id: number;
  category: string;
  severity: string;
  title: string;
  message: string;
  is_resolved: number;
  resolved_at: string | null;
  created_at: string;
}

export interface SmsNotificationItem {
  id: number;
  alert_id: number | null;
  phone_number: string;
  category: string;
  message: string;
  provider: string;
  status: string;
  provider_sid: string;
  error_detail: string;
  created_at: string;
}

export interface SmsStatusInfo {
  configured: boolean;
  provider: string;
  phone_number: string;
  sms_alerts_enabled: boolean;
  voltage_high_limit: number;
  voltage_low_limit: number;
  watts_spike_limit: number;
}

export interface CoachMessage {
  id?: number;
  role: 'user' | 'assistant';
  content: string;
  created_at?: string;
}
