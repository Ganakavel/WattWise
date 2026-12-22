import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Lock,
  Mail,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const TN_CITIES = [
  'Chennai',
  'Coimbatore',
  'Madurai',
  'Tiruchirappalli',
  'Salem',
  'Tirunelveli',
  'Vellore',
  'Erode',
  'Thoothukudi',
  'Thanjavur',
];

export const LoginRegisterPage: React.FC = () => {
  const { user, login, register } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [roleView, setRoleView] = useState<'homeowner' | 'family'>('homeowner');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [homeName, setHomeName] = useState('Sharma Residence');
  const [city, setCity] = useState('Chennai');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user) navigate('/', { replace: true });
  }, [user, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        await register({
          email,
          password,
          full_name: fullName,
          home_name: homeName,
          city,
        });
      }
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 relative overflow-hidden">
      <div className="ww-spectrum-bar fixed top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-[#2558D9] via-[#38BDF8] via-[#10B981] to-[#FFB020] z-50 pointer-events-none" />
      {/* Left Colorful Daylight Sky Showcase Panel */}
      <div className="lg:col-span-6 relative bg-gradient-to-br from-[#D6E6FF] via-[#E8F3FF] to-[#DCFCE7] flex flex-col justify-between p-8 sm:p-12 lg:p-14 overflow-hidden">
        <div className="ww-orb-1 pointer-events-none absolute -top-20 -right-16 w-80 h-80 rounded-full bg-[#38BDF8]/30 blur-3xl" />
        <div className="ww-orb-2 pointer-events-none absolute bottom-[-60px] left-[-40px] w-80 h-80 rounded-full bg-[#FFB020]/25 blur-3xl" />
        <div className="pointer-events-none absolute top-[45%] left-[55%] w-64 h-64 rounded-full bg-[#10B981]/20 blur-3xl" />
        <div className="ww-page-enter relative z-10 max-w-lg mx-auto lg:mx-0 w-full space-y-6">
          <div className="inline-flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-full bg-[#0F214D] border-2 border-[#FFB020] flex items-center justify-center shadow-sm">
              <Zap className="w-4 h-4 text-[#FFB020] fill-[#FFB020]" />
            </div>
            <span className="text-lg font-extrabold tracking-wide text-[#0F214D]">
              WATTWISE
            </span>
            <span className="rounded-full bg-gradient-to-r from-[#FFB020] to-[#F59E0B] px-2.5 py-0.5 text-[10px] font-extrabold text-[#0F214D] shadow-sm">
              PRO
            </span>
          </div>

          <h1 className="text-3xl sm:text-[40px] font-extrabold text-[#0F214D] tracking-tight leading-[1.12]">
            See your electricity bill{' '}
            <span className="bg-gradient-to-r from-[#2558D9] to-[#0EA5E9] bg-clip-text text-transparent">
              before it arrives.
            </span>
          </h1>

          {/* Clean Framed Isometric Smart Home Illustration */}
          <div className="py-1">
            <div className="rounded-3xl bg-white/75 backdrop-blur-md border border-white shadow-lg p-3 inline-block">
              <img
                src="/wattwise-home-clean.png"
                alt="WattWise Tamil Nadu smart home appliance map"
                className="ww-float-soft w-full max-w-[440px] h-auto object-contain rounded-2xl mix-blend-multiply"
              />
            </div>
          </div>

          <div className="space-y-2.5 text-sm font-medium text-slate-700 pt-1">
            <div className="flex items-center gap-2.5">
              <span className="w-6 h-6 rounded-lg bg-emerald-100 text-[#059669] flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-3.5 h-3.5" />
              </span>
              <span>Upload a bill and get your next bill estimate</span>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="w-6 h-6 rounded-lg bg-sky-100 text-[#2558D9] flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-3.5 h-3.5" />
              </span>
              <span>Know which appliances to turn off, and when</span>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="w-6 h-6 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-3.5 h-3.5" />
              </span>
              <span>Slab alerts before your bill jumps</span>
            </div>
          </div>
        </div>
      </div>

      {/* Right Colorful Auth Panel */}
      <div className="lg:col-span-6 bg-gradient-to-br from-[#F4F9FF] via-white to-[#FFF9EE] flex items-center justify-center p-6 sm:p-10">
        <div className="ww-page-enter w-full max-w-md rounded-[24px] border border-blue-200/70 bg-white/95 backdrop-blur-sm shadow-xl overflow-hidden">
          <div className="h-1.5 w-full bg-gradient-to-r from-[#2558D9] via-[#38BDF8] via-[#10B981] to-[#FFB020]" />
          <div className="grid grid-cols-2 border-b border-slate-100">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`py-4 text-sm font-semibold border-b-2 transition ${
                mode === 'login'
                  ? 'border-[#2558D9] text-[#0F214D]'
                  : 'border-transparent text-slate-400 hover:text-slate-700'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`py-4 text-sm font-semibold border-b-2 transition ${
                mode === 'register'
                  ? 'border-[#2558D9] text-[#0F214D]'
                  : 'border-transparent text-slate-400 hover:text-slate-700'
              }`}
            >
              Create account
            </button>
          </div>

          <div className="p-7 sm:p-8">
            <div className="text-center mb-5">
              <h2 className="text-2xl font-extrabold text-[#0F214D]">
                {mode === 'login' ? 'Welcome home' : 'Create your home'}
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                {mode === 'login'
                  ? 'Sign in to see your bill, predictions and savings.'
                  : 'Slab rates start empty — enter official TNEB rates in Settings.'}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#EAF3FF] p-1 mb-5">
              <button
                type="button"
                onClick={() => setRoleView('homeowner')}
                className={`py-2 rounded-lg text-xs font-bold transition ${
                  roleView === 'homeowner'
                    ? 'bg-[#2558D9] text-white shadow-sm'
                    : 'text-[#0F214D]'
                }`}
              >
                Homeowner
              </button>
              <button
                type="button"
                onClick={() => setRoleView('family')}
                className={`py-2 rounded-lg text-xs font-bold transition ${
                  roleView === 'family'
                    ? 'bg-[#2558D9] text-white shadow-sm'
                    : 'text-[#0F214D]'
                }`}
              >
                Family member
              </button>
            </div>

            {error && (
              <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Full Name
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
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Home Name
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
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        TN City
                      </label>
                      <select
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        className="ww-input"
                      >
                        {TN_CITIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Email address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="yourname@example.com"
                    className="ww-input !pl-10"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="ww-input !pl-10"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="ww-btn-primary w-full !py-3 mt-1"
              >
                <span>
                  {submitting
                    ? 'Please wait...'
                    : mode === 'login'
                    ? 'Open my WattWise'
                    : 'Create WattWise Account'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            <div className="mt-5 flex items-center justify-between text-[11px] text-slate-400">
              <span>Mains CT clamp needs a licensed electrician</span>
              <span className="font-semibold text-slate-500">v1.0</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
