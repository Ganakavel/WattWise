export type BrowserPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';
export type AlertSeverity = 'info' | 'warning' | 'critical';

export interface InAppToast {
  id: string;
  title: string;
  body: string;
  severity: AlertSeverity;
  createdAt: number;
}

export const BROWSER_PUSH_STORAGE_KEY = 'wattwise_browser_push_enabled';
export const DEFAULT_LOW_V = 185;
export const DEFAULT_HIGH_V = 255;
export const DEFAULT_SPIKE_W = 3000;
const ALERT_COOLDOWN_MS = 30_000;

const lastFiredByKey = new Map<string, number>();
const toastListeners = new Set<(toast: InAppToast) => void>();

export function subscribeInAppToasts(listener: (toast: InAppToast) => void): () => void {
  toastListeners.add(listener);
  return () => {
    toastListeners.delete(listener);
  };
}

export function emitInAppToast(
  title: string,
  body: string,
  severity: AlertSeverity = 'info'
): InAppToast {
  const toast: InAppToast = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title,
    body,
    severity,
    createdAt: Date.now(),
  };
  toastListeners.forEach((fn) => fn(toast));
  return toast;
}

export function getNotificationPermission(): BrowserPermissionState {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return window.Notification.permission;
}

export function getBrowserPushEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(BROWSER_PUSH_STORAGE_KEY);
    if (raw === null) {
      return true;
    }
    return raw === 'true';
  } catch {
    return true;
  }
}

export function setBrowserPushEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BROWSER_PUSH_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage restriction
  }
}

export async function requestNotificationPermission(): Promise<BrowserPermissionState> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (window.Notification.permission === 'granted') {
    return 'granted';
  }
  try {
    const result = await window.Notification.requestPermission();
    return result;
  } catch {
    return window.Notification.permission || 'denied';
  }
}

export function sendBrowserAlert(
  title: string,
  body: string,
  options?: {
    alertKey?: string;
    severity?: AlertSeverity;
    force?: boolean;
  }
): 'native' | 'toast' | 'throttled' | 'disabled' {
  const enabled = getBrowserPushEnabled();
  const force = Boolean(options?.force);
  if (!enabled && !force) {
    return 'disabled';
  }

  const key = options?.alertKey || title;
  const now = Date.now();
  if (!force) {
    const prev = lastFiredByKey.get(key) || 0;
    if (now - prev < ALERT_COOLDOWN_MS) {
      return 'throttled';
    }
  }
  lastFiredByKey.set(key, now);

  const severity = options?.severity || 'warning';
  const perm = getNotificationPermission();

  if (perm === 'granted') {
    try {
      new window.Notification(title, {
        body,
        icon: '/wattwise-home-clean.png',
        tag: key,
      });
      return 'native';
    } catch {
      // Fallback cleanly to in-app toast if native constructor is restricted
    }
  }

  emitInAppToast(title, body, severity);
  return 'toast';
}

export function evaluateTelemetryAlerts(
  reading: { voltage?: number | null; watts?: number | null } | null | undefined,
  limits?: {
    voltage_low_limit?: number | null;
    voltage_high_limit?: number | null;
    watts_spike_limit?: number | null;
  }
): void {
  if (!reading) return;
  const lowV = limits?.voltage_low_limit ?? DEFAULT_LOW_V;
  const highV = limits?.voltage_high_limit ?? DEFAULT_HIGH_V;
  const spikeW = limits?.watts_spike_limit ?? DEFAULT_SPIKE_W;

  const v = typeof reading.voltage === 'number' ? reading.voltage : null;
  const w = typeof reading.watts === 'number' ? reading.watts : null;

  if (v !== null && v > 0 && v < lowV) {
    sendBrowserAlert(
      'WattWise Low Voltage Alert',
      `Live grid voltage dropped to ${v.toFixed(1)} V (below ${lowV} V limit). Protect refrigerator/AC motors.`,
      { alertKey: 'voltage_low', severity: 'warning' }
    );
  } else if (v !== null && v > highV) {
    sendBrowserAlert(
      'WattWise High Voltage Surge',
      `Live voltage reached ${v.toFixed(1)} V (above ${highV} V limit). Check heavy appliances.`,
      { alertKey: 'voltage_high', severity: 'critical' }
    );
  }

  if (w !== null && w > spikeW) {
    sendBrowserAlert(
      'WattWise Appliance Wattage Spike',
      `Live home draw reached ${Math.round(w)} W (above ${spikeW} W spike limit).`,
      { alertKey: 'watts_spike', severity: 'critical' }
    );
  }
}

export function evaluatePredictionAlerts(predictedUnits: number | null | undefined): void {
  if (typeof predictedUnits !== 'number' || Number.isNaN(predictedUnits)) return;
  if (predictedUnits > 500) {
    sendBrowserAlert(
      'TNEB 500-Unit Free-Unit Cliff Alert',
      `Predicted bi-monthly usage (${Math.round(predictedUnits)} units) crosses 500 units: free units drop from 200 free units to 100 free units.`,
      { alertKey: 'prediction_cliff_500', severity: 'critical' }
    );
  } else if (predictedUnits > 400) {
    sendBrowserAlert(
      'WattWise 400-Unit Slab Warning',
      `Predicted bi-monthly usage (${Math.round(predictedUnits)} units) crossed 400 units. Trim non-essential AC/geyser runtime.`,
      { alertKey: 'prediction_warn_400', severity: 'warning' }
    );
  }
}
