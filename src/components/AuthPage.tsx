import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Mail,
  ShieldCheck,
  UserCheck,
  Users,
  Wrench,
  Zap,
  AlertCircle,
} from 'lucide-react';
import { useAuth, UserRole } from '../firebase/authContext';
import { navigateTo } from '../utils/router';

interface AuthPageProps {
  mode: 'login' | 'signup';
  nextPath?: string | null;
}

const SANDBOX_ENABLED =
  import.meta.env.DEV || import.meta.env.VITE_ENABLE_SANDBOX === 'true';

export const AuthPage: React.FC<AuthPageProps> = ({ mode: initialMode, nextPath }) => {
  const {
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    signInWithDemoUser,
    sendPasswordReset,
    authError,
    clearAuthError,
    loading,
  } = useAuth();

  const [mode, setMode] = useState<'login' | 'signup' | 'reset'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [location, setLocation] = useState('Bengaluru');
  const [selectedRole, setSelectedRole] = useState<UserRole>('customer');
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const safeRedirect = () => {
    const target = nextPath && nextPath.startsWith('/') ? nextPath : '/dashboard';
    navigateTo(target, undefined, true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAuthError();
    setInfoMsg(null);

    if (mode === 'reset') {
      const res = await sendPasswordReset(email);
      if (res.ok) {
        setInfoMsg('Password reset link sent to your email address.');
      } else {
        setInfoMsg(res.error || 'Could not send reset email.');
      }
      return;
    }

    if (mode === 'login') {
      const ok = await signInWithEmail(email, password);
      if (ok) safeRedirect();
      return;
    }

    const ok = await signUpWithEmail({
      email,
      password,
      displayName,
      role: selectedRole,
      phone,
      location,
    });
    if (ok) {
      if (selectedRole !== 'customer') {
        navigateTo('/volunteers', undefined, true);
      } else {
        safeRedirect();
      }
    }
  };

  const handleGoogle = async () => {
    clearAuthError();
    const ok = await signInWithGoogle();
    if (ok) safeRedirect();
  };

  const handleDemo = async (role: UserRole) => {
    await signInWithDemoUser(role);
    if (nextPath && nextPath.startsWith('/')) {
      navigateTo(nextPath, undefined, true);
    } else if (role === 'admin') {
      navigateTo('/admin', undefined, true);
    } else if (role === 'volunteer' || role === 'independent_pro') {
      navigateTo('/radar', undefined, true);
    } else {
      navigateTo('/dashboard', undefined, true);
    }
  };

  return (
    <section className="min-h-[82vh] bg-nb-yellow-dots py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Primary Email / Google Form */}
        <div className={`${SANDBOX_ENABLED ? 'lg:col-span-7' : 'lg:col-span-8 lg:col-start-3'} bg-white border-2 border-black rounded-2xl nb-shadow-xl overflow-hidden`}>
          <div className="bg-[#171e19] text-white px-6 py-5 border-b-2 border-black flex items-center justify-between">
            <div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-[#ffe17c] text-black text-[10px] font-mono font-extrabold rounded-md uppercase mb-2">
                <Zap className="w-3 h-3 fill-black" /> Revive Account Access
              </span>
              <h1 className="font-display font-extrabold text-2xl sm:text-3xl tracking-tight">
                {mode === 'login'
                  ? 'Sign In to Revive Network'
                  : mode === 'signup'
                  ? 'Join Revive Network'
                  : 'Reset Password'}
              </h1>
            </div>
            {nextPath && (
              <span className="hidden sm:inline-block text-[11px] font-mono bg-[#272727] text-[#b7c6c2] px-2.5 py-1 rounded-lg border border-[#b7c6c2]/30">
                Next: {nextPath}
              </span>
            )}
          </div>

          <div className="p-6 space-y-5">
            {authError && (
              <div className="p-3.5 bg-red-50 border-2 border-red-600 rounded-xl flex items-start gap-2.5 text-xs font-bold text-red-900">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                <span>{authError}</span>
              </div>
            )}

            {infoMsg && (
              <div className="p-3.5 bg-[#b7c6c2] border-2 border-black rounded-xl flex items-start gap-2.5 text-xs font-bold text-black">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{infoMsg}</span>
              </div>
            )}

            {/* Mode Switch Tabs */}
            <div className="grid grid-cols-2 gap-2 p-1 bg-[#f4f4f5] border-2 border-black rounded-xl">
              <button
                type="button"
                onClick={() => {
                  clearAuthError();
                  setMode('login');
                }}
                className={`py-2 text-xs font-extrabold rounded-lg transition-colors ${
                  mode === 'login' ? 'bg-black text-[#ffe17c]' : 'text-black hover:bg-white'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  clearAuthError();
                  setMode('signup');
                }}
                className={`py-2 text-xs font-extrabold rounded-lg transition-colors ${
                  mode === 'signup' ? 'bg-black text-[#ffe17c]' : 'text-black hover:bg-white'
                }`}
              >
                Create Account
              </button>
            </div>

            {mode !== 'reset' && (
              <button
                type="button"
                onClick={handleGoogle}
                disabled={loading}
                className="w-full h-12 bg-[#ffe17c] text-black font-extrabold text-xs sm:text-sm rounded-xl nb-btn flex items-center justify-center gap-2.5"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                </svg>
                <span>Continue with Google</span>
              </button>
            )}

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t-2 border-black/20" />
              <span className="px-3 text-[11px] font-mono uppercase font-extrabold text-neutral-600">
                Or with email
              </span>
              <div className="flex-grow border-t-2 border-black/20" />
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'signup' && (
                <>
                  <div>
                    <label className="block text-xs font-extrabold uppercase tracking-wider text-black mb-1">
                      Full Name / Organisation Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="e.g. Kavya Nair"
                      className="w-full h-11 px-3.5 bg-white border-2 border-black rounded-xl text-sm font-medium focus:outline-none focus:bg-[#ffe17c]/20"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-extrabold uppercase tracking-wider text-black mb-1.5">
                      Primary Account Role *
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { id: 'customer', label: 'Household / Customer', sub: 'Book repairs & logbook' },
                          { id: 'volunteer', label: 'Community Volunteer', sub: 'Free / barter repairs' },
                          { id: 'independent_pro', label: 'Local Fixer / Pro', sub: 'Certified paid service' },
                          { id: 'organisation', label: 'Repair Cafe / NGO', sub: 'Sessions & bulk stock' },
                        ] as const
                      ).map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => setSelectedRole(r.id)}
                          className={`p-2.5 text-left border-2 border-black rounded-xl text-xs transition-all ${
                            selectedRole === r.id
                              ? 'bg-[#b7c6c2] font-extrabold nb-shadow-sm'
                              : 'bg-white hover:bg-[#f4f4f5]'
                          }`}
                        >
                          <div className="font-extrabold text-black">{r.label}</div>
                          <div className="text-[10px] text-neutral-700">{r.sub}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-extrabold uppercase tracking-wider text-black mb-1">
                  Email Address *
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-neutral-600 absolute left-3.5 top-3.5" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full h-11 pl-10 pr-3.5 bg-white border-2 border-black rounded-xl text-sm font-medium focus:outline-none focus:bg-[#ffe17c]/20"
                  />
                </div>
              </div>

              {mode !== 'reset' && (
                <div>
                  <label className="block text-xs font-extrabold uppercase tracking-wider text-black mb-1">
                    Password *
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-neutral-600 absolute left-3.5 top-3.5" />
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="w-full h-11 pl-10 pr-3.5 bg-white border-2 border-black rounded-xl text-sm font-medium focus:outline-none focus:bg-[#ffe17c]/20"
                    />
                  </div>
                </div>
              )}

              {mode === 'signup' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-extrabold uppercase tracking-wider text-black mb-1">
                      Neighborhood / City
                    </label>
                    <input
                      type="text"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      placeholder="e.g. Indiranagar, Bengaluru"
                      className="w-full h-11 px-3.5 bg-white border-2 border-black rounded-xl text-sm font-medium"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold uppercase tracking-wider text-black mb-1">
                      Phone (Optional, Masked)
                    </label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98..."
                      className="w-full h-11 px-3.5 bg-white border-2 border-black rounded-xl text-sm font-medium"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full h-12 bg-black text-[#ffe17c] hover:bg-[#171e19] font-display font-extrabold text-sm rounded-xl nb-btn flex items-center justify-center gap-2"
              >
                <span>
                  {mode === 'login'
                    ? 'Sign In'
                    : mode === 'signup'
                    ? 'Create Revive Account'
                    : 'Send Password Reset Link'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <div className="flex items-center justify-between text-xs pt-1">
                {mode === 'login' ? (
                  <button
                    type="button"
                    onClick={() => setMode('reset')}
                    className="underline font-bold text-neutral-700 hover:text-black"
                  >
                    Forgot password?
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setMode('login')}
                    className="underline font-bold text-neutral-700 hover:text-black"
                  >
                    Back to Sign In
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>

        {/* Right: Quick Test Personas (DEV / VITE_ENABLE_SANDBOX=true only) */}
        {SANDBOX_ENABLED && (
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-white border-2 border-black rounded-2xl p-6 nb-shadow-lg">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-display font-extrabold text-lg text-black">
                Quick Test Personas
              </h2>
              <span className="px-2 py-0.5 bg-[#ffe17c] border border-black rounded-md font-mono text-[10px] font-extrabold">
                SANDBOX
              </span>
            </div>
            <p className="text-xs text-neutral-700 font-medium mb-4">
              Switch immediately into any verified role to evaluate triage, provider matching, offers, parts exchange, or admin queues.
            </p>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => handleDemo('customer')}
                className="w-full p-3 text-left bg-[#ffe17c] hover:bg-white border-2 border-black rounded-xl text-xs flex items-center justify-between nb-btn"
              >
                <div>
                  <div className="font-extrabold text-black flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5" /> Priya Sundaram (Customer)
                  </div>
                  <div className="text-[11px] text-black/80">Submit repairs, compare offers, confirm passports</div>
                </div>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => handleDemo('volunteer')}
                className="w-full p-3 text-left bg-[#b7c6c2] hover:bg-white border-2 border-black rounded-xl text-xs flex items-center justify-between nb-btn"
              >
                <div>
                  <div className="font-extrabold text-black flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5" /> Ananya Deshmukh (Volunteer)
                  </div>
                  <div className="text-[11px] text-black/80">Free &amp; barter low-voltage community repairs</div>
                </div>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => handleDemo('independent_pro')}
                className="w-full p-3 text-left bg-white hover:bg-[#ffe17c] border-2 border-black rounded-xl text-xs flex items-center justify-between nb-btn"
              >
                <div>
                  <div className="font-extrabold text-black flex items-center gap-1.5">
                    <Wrench className="w-3.5 h-3.5" /> Ramesh Sharma (Independent Pro)
                  </div>
                  <div className="text-[11px] text-neutral-700">Electrically qualified · quotes, HV repairs, parts</div>
                </div>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => handleDemo('organisation')}
                className="w-full p-3 text-left bg-white hover:bg-[#b7c6c2] border-2 border-black rounded-xl text-xs flex items-center justify-between nb-btn"
              >
                <div>
                  <div className="font-extrabold text-black flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5" /> GreenEarth Cafe (Organisation)
                  </div>
                  <div className="text-[11px] text-neutral-700">Post repair sessions, manage volunteers &amp; stock</div>
                </div>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => handleDemo('admin')}
                className="w-full p-3 text-left bg-[#171e19] text-white hover:bg-black border-2 border-black rounded-xl text-xs flex items-center justify-between nb-btn"
              >
                <div>
                  <div className="font-extrabold flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#ffe17c]" /> Navneeth (Platform Admin)
                  </div>
                  <div className="text-[11px] text-[#b7c6c2]">Approve providers, moderate reports, edit policy config</div>
                </div>
                <ArrowRight className="w-4 h-4 text-[#ffe17c] shrink-0" />
              </button>
            </div>
          </div>
        </div>
        )}
      </div>
    </section>
  );
};
