import React, { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Bell,
  BellRing,
  CalendarDays,
  Clock,
  FileUp,
  Home,
  LogOut,
  Menu,
  Moon,
  PlugZap,
  ReceiptText,
  Search,
  Settings,
  Sparkles,
  Sun,
  TrendingUp,
  X,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';
import {
  evaluatePredictionAlerts,
  evaluateTelemetryAlerts,
  subscribeInAppToasts,
  type InAppToast,
} from '../utils/notifications';
import type { PredictionData, TelemetrySummary } from '../types';

interface LayoutProps {
  title: string;
  subtitle: string;
  activeAlertsCount?: number;
  isSimulated?: boolean;
  syncStatusText?: string;
  headerRightExtra?: React.ReactNode;
  children: React.ReactNode;
}

interface GlobalSearchResult {
  pages: Array<{ title: string; subtitle: string; route: string }>;
  appliances: Array<{ id: number; name: string; watts: number; is_essential: number }>;
  bills: Array<{
    id: number;
    invoice_id: string;
    units: number;
    amount: number;
    start_date: string;
    end_date: string;
  }>;
  alerts: Array<{ id: number; title: string; category: string; is_resolved: number }>;
}

const NAV_ITEMS = [
  {
    to: '/',
    label: 'Overview',
    icon: Home,
    lightBadge: 'bg-sky-100/90 text-[#2558D9]',
    darkBadge: 'bg-sky-500/20 text-sky-300',
  },
  {
    to: '/upload',
    label: 'Upload bill',
    icon: FileUp,
    lightBadge: 'bg-indigo-100/90 text-indigo-600',
    darkBadge: 'bg-indigo-500/20 text-indigo-300',
  },
  {
    to: '/predictions',
    label: 'Prediction',
    icon: TrendingUp,
    lightBadge: 'bg-emerald-100/90 text-[#059669]',
    darkBadge: 'bg-emerald-500/20 text-emerald-300',
  },
  {
    to: '/live',
    label: 'Live usage',
    icon: Activity,
    lightBadge: 'bg-cyan-100/90 text-cyan-700',
    darkBadge: 'bg-cyan-500/20 text-cyan-300',
  },
  {
    to: '/appliances',
    label: 'Appliances',
    icon: PlugZap,
    lightBadge: 'bg-amber-100/90 text-amber-700',
    darkBadge: 'bg-amber-500/20 text-amber-300',
  },
  {
    to: '/schedule',
    label: 'Schedule',
    icon: CalendarDays,
    lightBadge: 'bg-teal-100/90 text-teal-700',
    darkBadge: 'bg-teal-500/20 text-teal-300',
  },
  {
    to: '/billing',
    label: 'Billing',
    icon: ReceiptText,
    lightBadge: 'bg-blue-100/90 text-[#2558D9]',
    darkBadge: 'bg-blue-500/20 text-blue-300',
  },
  {
    to: '/alerts',
    label: 'Alerts',
    icon: Bell,
    lightBadge: 'bg-rose-100/90 text-rose-600',
    darkBadge: 'bg-rose-500/20 text-rose-300',
  },
  {
    to: '/coach',
    label: 'AI Coach',
    icon: Sparkles,
    lightBadge: 'bg-violet-100/90 text-violet-600',
    darkBadge: 'bg-violet-500/20 text-violet-300',
  },
  {
    to: '/settings',
    label: 'Settings',
    icon: Settings,
    lightBadge: 'bg-slate-200/80 text-slate-700',
    darkBadge: 'bg-slate-500/25 text-slate-300',
  },
];

export const Layout: React.FC<LayoutProps> = ({
  title,
  subtitle,
  activeAlertsCount = 0,
  syncStatusText,
  headerRightExtra,
  children,
}) => {
  const { user, logout, refreshUser } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchResults, setSearchResults] = useState<GlobalSearchResult | null>(null);
  const [nowTime, setNowTime] = useState<Date>(() => new Date());
  const [toasts, setToasts] = useState<InAppToast[]>([]);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const clock = window.setInterval(() => setNowTime(new Date()), 1000);
    return () => window.clearInterval(clock);
  }, []);

  useEffect(() => {
    return subscribeInAppToasts((toast) => {
      setToasts((prev) => [...prev.slice(-3), toast]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== toast.id));
      }, 6000);
    });
  }, []);

  useEffect(() => {
    if (!user) return;
    let active = true;
    Promise.allSettled([
      apiFetch<TelemetrySummary>('/api/telemetry/live'),
      apiFetch<{ prediction: PredictionData }>('/api/predictions'),
    ]).then(([telRes, predRes]) => {
      if (!active) return;
      if (telRes.status === 'fulfilled') {
        evaluateTelemetryAlerts(telRes.value.latest, user);
      }
      if (predRes.status === 'fulfilled') {
        evaluatePredictionAlerts(predRes.value.prediction?.predicted_units);
      }
    });
    return () => {
      active = false;
    };
  }, [user?.id, user?.voltage_low_limit, user?.voltage_high_limit, user?.watts_spike_limit]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        setSearchOpen(true);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
      }
    };
    const onClickOutside = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onClickOutside);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onClickOutside);
    };
  }, []);

  useEffect(() => {
    if (!searchOpen) return;
    const timer = window.setTimeout(() => {
      apiFetch<GlobalSearchResult>(
        `/api/search?q=${encodeURIComponent(searchQuery.trim())}`
      )
        .then(setSearchResults)
        .catch(() => setSearchResults(null));
    }, 150);
    return () => window.clearTimeout(timer);
  }, [searchQuery, searchOpen]);

  const initials = (user?.full_name || 'WW')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const firstName = (user?.full_name || 'Home').split(' ')[0];

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const jumpTo = (route: string) => {
    setSearchOpen(false);
    setSearchQuery('');
    navigate(route);
  };

  const hasAnyResults =
    searchResults &&
    (searchResults.pages.length > 0 ||
      searchResults.appliances.length > 0 ||
      searchResults.bills.length > 0 ||
      searchResults.alerts.length > 0);

  const isDark = Boolean(user?.dark_mode);
  const reduceMotion = Boolean(user?.reduce_animations);
  const currentNav =
    NAV_ITEMS.find((item) =>
      item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to)
    ) || NAV_ITEMS[0];
  const HeaderIcon = currentNav.icon;

  const toggleThemeQuick = async () => {
    try {
      await apiFetch('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({ dark_mode: !isDark }),
      });
      await refreshUser();
    } catch {
      // ignore transient preference errors
    }
  };

  return (
    <div
      className={`min-h-screen flex flex-col lg:flex-row transition-colors duration-300 relative overflow-x-clip ${
        reduceMotion ? 'ww-reduce-motion' : ''
      } ${
        isDark
          ? 'theme-dark bg-gradient-to-br from-[#071127] via-[#0B193D] to-[#0E244D] text-slate-100'
          : 'bg-gradient-to-br from-[#DCEBFF] via-[#EEF5FF] to-[#E6FBF3] text-slate-900'
      }`}
    >
      {/* Ambient Animated Colorful Energy Orbs */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0" aria-hidden="true">
        <div
          className={`ww-orb-1 absolute -top-24 right-[8%] w-80 h-80 rounded-full blur-3xl ${
            isDark ? 'bg-[#38BDF8]/15' : 'bg-[#38BDF8]/25'
          }`}
        />
        <div
          className={`ww-orb-2 absolute bottom-[-90px] left-[16%] w-96 h-96 rounded-full blur-3xl ${
            isDark ? 'bg-[#6366F1]/18' : 'bg-[#FFB020]/20'
          }`}
        />
        <div
          className={`ww-orb-1 absolute top-[40%] right-[35%] w-72 h-72 rounded-full blur-3xl ${
            isDark ? 'bg-[#10B981]/12' : 'bg-[#10B981]/16'
          }`}
        />
      </div>

      {/* Top Animated Vibrant Spectrum Accent Strip */}
      <div className="ww-spectrum-bar fixed top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#2558D9] via-[#38BDF8] via-[#10B981] to-[#FFB020] z-50 pointer-events-none" />
      {/* Left Icon Sidebar fixed in constant place */}
      <aside
        className={`hidden lg:flex lg:fixed lg:top-0 lg:left-0 lg:bottom-0 lg:w-[88px] lg:flex-col lg:items-center lg:justify-between border-r py-3 px-1.5 h-screen z-40 overflow-hidden ${
          isDark
            ? 'bg-[#0F214D] border-slate-800'
            : 'bg-white border-slate-200/70'
        }`}
      >
        <div className="flex flex-col items-center w-full">
          <NavLink to="/" className="flex flex-col items-center gap-0.5 mb-2.5 group shrink-0">
            <div className="w-8 h-8 rounded-full bg-[#0F214D] border-2 border-[#FFB020] flex items-center justify-center shadow-sm group-hover:scale-105 transition">
              <Zap className="w-3.5 h-3.5 text-[#FFB020] fill-[#FFB020]" />
            </div>
            <span
              className={`text-[9.5px] font-extrabold tracking-wide ${
                isDark ? 'text-white' : 'text-[#0F214D]'
              }`}
            >
              WATTWISE
            </span>
          </NavLink>

          <nav className="flex flex-col gap-0.5 w-full">
            {NAV_ITEMS.map(({ to, label, icon: Icon, lightBadge, darkBadge }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                className={({ isActive }) =>
                  `group flex flex-col items-center justify-center rounded-xl px-1 py-1 text-center transition-all ${
                    isActive
                      ? 'bg-gradient-to-br from-[#FFB020] to-[#F59E0B] text-[#0F214D] shadow-amberGlow font-bold'
                      : isDark
                      ? 'text-blue-200/80 hover:bg-white/10 hover:text-white font-medium'
                      : 'text-slate-600 hover:bg-[#EAF3FF]/80 hover:text-[#2558D9] font-medium'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={`w-6 h-6 rounded-lg flex items-center justify-center mb-0.5 transition-transform group-hover:scale-105 ${
                        isActive
                          ? 'bg-[#0F214D]/12 text-[#0F214D]'
                          : isDark
                          ? darkBadge
                          : lightBadge
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" strokeWidth={isActive ? 2.25 : 1.9} />
                    </span>
                    <span className="text-[9.5px] leading-tight">{label}</span>
                  </>
                )}
              </NavLink>
            ))}
          </nav>
        </div>

        <button
          onClick={handleLogout}
          className={`group flex flex-col items-center gap-0.5 pt-2 border-t w-full text-[9.5px] font-medium transition shrink-0 ${
            isDark
              ? 'border-slate-800 text-blue-200/70 hover:text-rose-300'
              : 'border-slate-100 text-slate-500 hover:text-rose-600'
          }`}
        >
          <span
            className={`w-6 h-6 rounded-lg flex items-center justify-center transition ${
              isDark
                ? 'bg-rose-500/15 text-rose-300 group-hover:bg-rose-500/25'
                : 'bg-rose-50 text-rose-600 group-hover:bg-rose-100'
            }`}
          >
            <LogOut className="w-3.5 h-3.5" />
          </span>
          <span>Sign out</span>
        </button>
      </aside>

      {/* Mobile Top Bar */}
      <div className="lg:hidden bg-white border-b border-slate-200/80 px-4 py-3 flex items-center justify-between sticky top-0 z-40">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-full bg-[#0F214D] border-2 border-[#FFB020] flex items-center justify-center">
            <Zap className="w-4 h-4 text-[#FFB020] fill-[#FFB020]" />
          </div>
          <div>
            <p className="text-sm font-extrabold text-[#0F214D] leading-none">WATTWISE</p>
            <p className="text-[11px] text-slate-500">{user?.home_name}</p>
          </div>
        </div>
        <button
          onClick={() => setMobileOpen(!mobileOpen)}
          className="p-2 rounded-xl border border-slate-200 text-slate-700"
          aria-label="Toggle navigation"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile Nav Drawer */}
      {mobileOpen && (
        <div className="lg:hidden bg-white border-b border-slate-200 px-4 py-3 grid grid-cols-2 sm:grid-cols-3 gap-2 z-30">
          {NAV_ITEMS.map(({ to, label, icon: Icon, lightBadge, darkBadge }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold ${
                  isActive
                    ? 'bg-[#FFB020] text-[#0F214D]'
                    : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                      isActive ? 'bg-[#0F214D]/12 text-[#0F214D]' : isDark ? darkBadge : lightBadge
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </span>
                  <span>{label}</span>
                </>
              )}
            </NavLink>
          ))}
          <button
            onClick={handleLogout}
            className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold bg-rose-50 text-rose-700 col-span-2 sm:col-span-1"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign out</span>
          </button>
        </div>
      )}

      {/* Main Content Canvas offset for fixed sidebar */}
      <div className="flex-1 min-w-0 lg:pl-[88px]">
        <main className="relative z-10 min-w-0 px-4 sm:px-6 lg:px-8 py-6 max-w-[1440px] w-full mx-auto">
        <header className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3 mb-6">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span
                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 shadow-sm ${
                  isDark ? currentNav.darkBadge : currentNav.lightBadge
                }`}
              >
                <HeaderIcon className="w-4 h-4" />
              </span>
              <h1
                className={`text-2xl font-extrabold tracking-tight whitespace-nowrap ${
                  isDark ? 'text-white' : 'text-[#0F214D]'
                }`}
              >
                {title}
              </h1>
            </div>
            <p className={`text-xs sm:text-[13px] mt-0.5 truncate ${isDark ? 'text-blue-200' : 'text-slate-500'}`}>
              {subtitle}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap xl:flex-nowrap shrink-0">
            <span
              className="inline-flex items-center gap-1.5 rounded-full bg-white border border-slate-200/90 px-2.5 py-1.5 text-[11px] font-semibold text-[#0F214D] shadow-sm whitespace-nowrap shrink-0"
              title="Current local time"
            >
              <Clock className="w-3.5 h-3.5 text-[#2558D9] shrink-0" />
              <span>
                {nowTime.toLocaleTimeString('en-IN', {
                  timeZone: 'Asia/Kolkata',
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                  hour12: true,
                })}
              </span>
              <span className="text-slate-400">•</span>
              <span className="text-slate-500">
                {nowTime.toLocaleDateString('en-IN', {
                  timeZone: 'Asia/Kolkata',
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })}
              </span>
            </span>

            {/* Global Search Bar */}
            <div ref={searchBoxRef} className="relative w-full sm:w-40 shrink-0">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onFocus={() => setSearchOpen(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchOpen(true);
                }}
                placeholder="Search pages..."
                className="w-full rounded-full border border-slate-200/90 bg-white pl-8 pr-11 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 shadow-sm focus:border-[#2558D9] focus:outline-none focus:ring-2 focus:ring-[#2558D9]/15"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              ) : (
                <span className="hidden sm:inline-block absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-medium text-slate-400">
                  Ctrl+K
                </span>
              )}

              {searchOpen && (
                <div className="absolute left-0 right-0 mt-2 rounded-2xl bg-white border border-slate-200 shadow-xl p-2 z-50 max-h-80 overflow-y-auto text-slate-900">
                  {!hasAnyResults ? (
                    <p className="text-xs text-slate-500 p-3 text-center">
                      No matching pages, appliances, bills, or alerts.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {searchResults?.pages.length ? (
                        <div>
                          <p className="px-2.5 py-1 text-[10px] font-bold uppercase text-slate-400">
                            Pages
                          </p>
                          {searchResults.pages.map((p) => (
                            <button
                              key={p.route}
                              type="button"
                              onClick={() => jumpTo(p.route)}
                              className="w-full text-left rounded-xl px-2.5 py-2 hover:bg-[#EAF3FF] transition"
                            >
                              <p className="text-xs font-bold text-slate-900">{p.title}</p>
                              <p className="text-[11px] text-slate-500">{p.subtitle}</p>
                            </button>
                          ))}
                        </div>
                      ) : null}

                      {searchResults?.appliances.length ? (
                        <div>
                          <p className="px-2.5 py-1 text-[10px] font-bold uppercase text-slate-400">
                            Appliances
                          </p>
                          {searchResults.appliances.map((a) => (
                            <button
                              key={a.id}
                              type="button"
                              onClick={() => jumpTo('/appliances')}
                              className="w-full text-left rounded-xl px-2.5 py-1.5 hover:bg-[#EAF3FF] flex items-center justify-between text-xs"
                            >
                              <span className="font-semibold text-slate-800">{a.name}</span>
                              <span className="text-slate-500">{a.watts} W</span>
                            </button>
                          ))}
                        </div>
                      ) : null}

                      {searchResults?.bills.length ? (
                        <div>
                          <p className="px-2.5 py-1 text-[10px] font-bold uppercase text-slate-400">
                            Bills
                          </p>
                          {searchResults.bills.map((b) => (
                            <button
                              key={b.id}
                              type="button"
                              onClick={() => jumpTo('/billing')}
                              className="w-full text-left rounded-xl px-2.5 py-1.5 hover:bg-[#EAF3FF] flex items-center justify-between text-xs"
                            >
                              <span className="font-semibold text-slate-800">
                                {b.invoice_id} ({b.end_date})
                              </span>
                              <span className="text-[#2558D9] font-semibold">
                                {b.units} kWh
                              </span>
                            </button>
                          ))}
                        </div>
                      ) : null}

                      {searchResults?.alerts.length ? (
                        <div>
                          <p className="px-2.5 py-1 text-[10px] font-bold uppercase text-slate-400">
                            Alerts
                          </p>
                          {searchResults.alerts.map((al) => (
                            <button
                              key={al.id}
                              type="button"
                              onClick={() => jumpTo('/alerts')}
                              className="w-full text-left rounded-xl px-2.5 py-1.5 hover:bg-[#EAF3FF] text-xs font-medium text-slate-800 truncate"
                            >
                              {al.title}
                            </button>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>
              )}
            </div>

            {headerRightExtra && (
              <div className="flex items-center gap-2 shrink-0 whitespace-nowrap">
                {headerRightExtra}
              </div>
            )}

            {syncStatusText && (
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white border border-slate-200/80 px-3 py-1.5 text-[11px] font-medium text-slate-700 shadow-sm whitespace-nowrap shrink-0">
                <span className="w-2 h-2 rounded-full bg-[#10B981]" />
                <span>{syncStatusText}</span>
              </div>
            )}

            {activeAlertsCount > 0 && (
              <NavLink
                to="/alerts"
                className="inline-flex items-center gap-1.5 rounded-full bg-white border border-rose-200 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 shadow-sm hover:bg-rose-50 whitespace-nowrap shrink-0"
              >
                <Bell className="w-3.5 h-3.5" />
                <span>{activeAlertsCount} alert{activeAlertsCount > 1 ? 's' : ''}</span>
              </NavLink>
            )}

            <NavLink
              to="/coach"
              className="ww-btn-primary !py-1.5 !px-3.5 !text-xs !rounded-xl whitespace-nowrap shrink-0"
            >
              <span>Ask AI Coach</span>
            </NavLink>

            <button
              type="button"
              onClick={toggleThemeQuick}
              title={isDark ? 'Switch to Daylight Sky theme' : 'Switch to Night Home dark theme'}
              aria-label="Toggle theme"
              className={`inline-flex items-center justify-center w-8 h-8 rounded-full border shadow-sm transition hover:scale-105 shrink-0 ${
                isDark
                  ? 'bg-[#11224D] border-blue-700/50 text-amber-300 hover:bg-[#19326D]'
                  : 'bg-white border-slate-200/80 text-[#2558D9] hover:bg-[#EAF3FF]'
              }`}
            >
              {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>

            <NavLink
              to="/settings"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-white border border-slate-200/80 pl-1.5 pr-3 py-1 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              {user?.profile_image ? (
                <img
                  src={user.profile_image}
                  alt={firstName}
                  className="w-6 h-6 rounded-full object-cover ring-1 ring-blue-200 shrink-0"
                />
              ) : (
                <span className="w-6 h-6 rounded-full bg-[#2558D9] text-white flex items-center justify-center text-[10px] font-bold">
                  {initials}
                </span>
              )}
              <span>{firstName}</span>
            </NavLink>
          </div>
        </header>

        <div key={location.pathname} className="ww-page-enter">
          {children}
        </div>
        </main>
      </div>

      {/* In-App Toast Fallback Banner (used when Browser Notification permission is not granted) */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 flex flex-col gap-2.5 w-[calc(100vw-2rem)] max-w-sm"
        >
          {toasts.map((toast) => {
            const isCritical = toast.severity === 'critical';
            const isWarn = toast.severity === 'warning';
            return (
              <div
                key={toast.id}
                className={`rounded-2xl border border-l-4 p-3.5 shadow-xl backdrop-blur-md flex items-start gap-3 transition-all ${
                  isDark
                    ? 'bg-[#11224D]/95 border-blue-700/50 text-slate-100'
                    : 'bg-white/95 border-slate-200 text-slate-900'
                } ${
                  isCritical
                    ? 'border-l-rose-500'
                    : isWarn
                    ? 'border-l-[#F59E0B]'
                    : 'border-l-[#2558D9]'
                }`}
              >
                <span
                  className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                    isCritical
                      ? 'bg-rose-50 text-rose-600'
                      : isWarn
                      ? 'bg-amber-50 text-[#D97706]'
                      : 'bg-sky-50 text-[#2558D9]'
                  }`}
                >
                  {isCritical ? (
                    <AlertTriangle className="w-4 h-4" />
                  ) : (
                    <BellRing className="w-4 h-4" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold leading-snug">{toast.title}</p>
                  <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">{toast.body}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
                  className="text-slate-400 hover:text-slate-700 p-0.5 shrink-0"
                  aria-label="Dismiss alert notification"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
