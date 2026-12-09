import { useState } from 'react';
import { Menu, Activity, Database, Shield, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';

export default function Header({ title, onOpenMenu, apiStatus, storageMode }) {
  const auth = useAuth();
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState(null);
  const [busy, setBusy] = useState(false);

  const isHealthy = apiStatus === 'ok';
  const isLiveDb = storageMode === 'firestore';
  const user = auth?.user;

  const handleLogin = async (e) => {
    e.preventDefault();
    setBusy(true);
    setAuthError(null);
    try {
      await auth.login(email, password);
      setEmail('');
      setPassword('');
      setShowAuthModal(false);
    } catch (err) {
      setAuthError(err.message || 'Sign in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDemoSwitch = async (role) => {
    setBusy(true);
    setAuthError(null);
    try {
      await auth.switchDemoRole(role);
      setShowAuthModal(false);
    } catch (err) {
      setAuthError(err.message || 'Unable to switch demo session.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur-xs sm:px-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onOpenMenu}
            className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
            aria-label="Open navigation menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div>
            <h1 className="text-base font-semibold text-slate-900 sm:text-lg">{title}</h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAuthModal(true)}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            <Shield className="h-3.5 w-3.5 text-slate-600" />
            <span>{user ? `${user.role}` : 'Sign In'}</span>
          </button>

          <div
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${
              isLiveDb
                ? 'bg-sky-50 text-sky-700 ring-1 ring-sky-200'
                : 'bg-violet-50 text-violet-700 ring-1 ring-violet-200'
            }`}
          >
            <Database className="h-3.5 w-3.5" />
            <span>{isLiveDb ? 'Firestore Live' : 'Simulation Mode'}</span>
          </div>

          <div
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${
              isHealthy
                ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                : 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'
            }`}
          >
            <Activity className="h-3.5 w-3.5" />
            <span>{isHealthy ? 'API Online' : 'API Standby'}</span>
          </div>
        </div>
      </header>

      {showAuthModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-lg">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Command Access &amp; Role</h2>
              <button
                type="button"
                onClick={() => setShowAuthModal(false)}
                className="rounded-md p-1 text-slate-400 hover:text-slate-700"
                aria-label="Close sign-in dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {user && (
              <div className="mt-3 flex items-center justify-between rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
                <span>
                  Signed in as <strong>{user.email}</strong> (Role: <strong>{user.role}</strong>)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    auth.logout();
                    setShowAuthModal(false);
                  }}
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                >
                  Sign Out
                </button>
              </div>
            )}

            {authError && (
              <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
                {authError}
              </div>
            )}

            <form onSubmit={handleLogin} className="mt-4 space-y-3">
              <div>
                <label htmlFor="auth-email" className="block text-xs font-medium text-slate-700">
                  Email
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700">
                  Password
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                Sign In with Credentials
              </button>
            </form>

            {!isLiveDb && (
              <div className="mt-4 border-t border-slate-200 pt-4">
                <p className="text-[11px] font-medium text-slate-500">
                  Simulation Mode Demo Sessions (Admin requires server-configured credentials):
                </p>
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDemoSwitch('VIEWER')}
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Viewer (Read-Only)
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDemoSwitch('OPERATOR')}
                    className="flex-1 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
                  >
                    Demo Operator
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
