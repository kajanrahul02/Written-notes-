import { useState, type FormEvent } from 'react';
import { AlertCircle, Eye, EyeOff, Lock, Mail, User as UserIcon } from 'lucide-react';
import { ApiError, loginAccount, registerAccount } from '../api';
import type { AuthView, User } from '../types';

interface AuthScreenProps {
  view: AuthView;
  onChangeView: (view: AuthView) => void;
  onAuthenticated: (user: User, token: string) => void;
}

export function AuthScreen({ view, onChangeView, onAuthenticated }: AuthScreenProps) {
  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const switchView = (nextView: AuthView) => {
    setError(null);
    setPassword('');
    setConfirmPassword('');
    onChangeView(nextView);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    if (view === 'login') {
      if (!identifier.trim() || !password) {
        setError('Enter your username or email and your password.');
        return;
      }
      setSubmitting(true);
      try {
        const res = await loginAccount(identifier.trim(), password);
        onAuthenticated(res.user, res.token);
      } catch (err) {
        setError(
          err instanceof ApiError ? err.message : 'Unable to sign in right now. Please try again.',
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const cleanUsername = username.trim();
    const cleanEmail = email.trim();
    if (!cleanUsername || !cleanEmail || !password) {
      setError('Complete all required fields to create your account.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await registerAccount(cleanUsername, cleanEmail, password);
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to create your account right now. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            Written Note
          </span>

          <nav className="flex items-center gap-6 text-sm font-medium">
            <button
              type="button"
              onClick={() => switchView('login')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                view === 'login'
                  ? 'border-blue-600 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchView('register')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                view === 'register'
                  ? 'border-blue-600 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Register
            </button>
          </nav>

          <button
            type="button"
            onClick={() => switchView(view === 'login' ? 'register' : 'login')}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {view === 'login' ? 'Create Account' : 'Sign In'}
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center">
        <div className="max-w-6xl w-full mx-auto px-6 py-12 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <section className="lg:col-span-6 space-y-6">
            <p className="text-sm font-medium text-blue-600">Personal Note Workspace</p>
            <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-slate-900 text-balance leading-[1.12]">
              Capture quick notes and filter them by tag in seconds.
            </h1>
            <p className="text-base text-slate-600 leading-relaxed max-w-xl">
              Write notes in a distraction-free editor, organize every entry with custom tags, and
              keep your workspace private behind account authentication backed by a Python and
              SQLite database.
            </p>

            <div className="pt-4 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-6">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Instant Save</h2>
                <p className="mt-1 text-sm text-slate-600">
                  Notes persist directly to your personal database on save.
                </p>
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Tag Filtering</h2>
                <p className="mt-1 text-sm text-slate-600">
                  Attach multiple tags and filter your feed with one click.
                </p>
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Private Access</h2>
                <p className="mt-1 text-sm text-slate-600">
                  Every note belongs strictly to your authenticated account.
                </p>
              </div>
            </div>
          </section>

          <section className="lg:col-span-6 lg:pl-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 max-w-md w-full mx-auto">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg mb-6">
                <button
                  type="button"
                  onClick={() => switchView('login')}
                  className={`flex-1 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    view === 'login'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => switchView('register')}
                  className={`flex-1 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    view === 'register'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Create Account
                </button>
              </div>

              <div className="mb-6">
                <h2 className="font-display text-2xl font-bold text-slate-900">
                  {view === 'login' ? 'Sign in to your notes' : 'Create your account'}
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  {view === 'login'
                    ? 'Enter your credentials to access your saved notes.'
                    : 'Register to start writing and organizing tagged notes.'}
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="mb-5 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700"
                >
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                {view === 'login' ? (
                  <div>
                    <label
                      htmlFor="login-identifier"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      Username or email
                    </label>
                    <div className="relative">
                      <UserIcon
                        className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="login-identifier"
                        type="text"
                        autoComplete="username"
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder="you@example.com or username"
                        className="w-full rounded-lg border border-slate-300 bg-white pl-10 pr-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                      />
                    </div>
                  </div>
                ) : (
                  <>
                    <div>
                      <label
                        htmlFor="register-username"
                        className="block text-sm font-medium text-slate-700 mb-1.5"
                      >
                        Username
                      </label>
                      <div className="relative">
                        <UserIcon
                          className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                          aria-hidden="true"
                        />
                        <input
                          id="register-username"
                          type="text"
                          autoComplete="username"
                          value={username}
                          onChange={(e) => setUsername(e.target.value)}
                          placeholder="alex_notes"
                          className="w-full rounded-lg border border-slate-300 bg-white pl-10 pr-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                        />
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        3–32 characters using letters, numbers, hyphens, or underscores.
                      </p>
                    </div>

                    <div>
                      <label
                        htmlFor="register-email"
                        className="block text-sm font-medium text-slate-700 mb-1.5"
                      >
                        Email address
                      </label>
                      <div className="relative">
                        <Mail
                          className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                          aria-hidden="true"
                        />
                        <input
                          id="register-email"
                          type="email"
                          autoComplete="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="you@example.com"
                          className="w-full rounded-lg border border-slate-300 bg-white pl-10 pr-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                        />
                      </div>
                    </div>
                  </>
                )}

                <div>
                  <label
                    htmlFor="auth-password"
                    className="block text-sm font-medium text-slate-700 mb-1.5"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <Lock
                      className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={view === 'login' ? 'current-password' : 'new-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={view === 'login' ? 'Enter your password' : 'At least 8 characters'}
                      className="w-full rounded-lg border border-slate-300 bg-white pl-10 pr-10 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {view === 'register' && (
                  <div>
                    <label
                      htmlFor="register-confirm-password"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      Confirm password
                    </label>
                    <div className="relative">
                      <Lock
                        className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="register-confirm-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter your password"
                        className="w-full rounded-lg border border-slate-300 bg-white pl-10 pr-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                      />
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors cursor-pointer"
                >
                  {submitting
                    ? view === 'login'
                      ? 'Signing in...'
                      : 'Creating account...'
                    : view === 'login'
                      ? 'Sign In'
                      : 'Create Account'}
                </button>
              </form>

              <div className="mt-6 pt-5 border-t border-slate-100 text-center text-sm text-slate-600">
                {view === 'login' ? (
                  <>
                    Need an account?{' '}
                    <button
                      type="button"
                      onClick={() => switchView('register')}
                      className="font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                    >
                      Register here
                    </button>
                  </>
                ) : (
                  <>
                    Already have an account?{' '}
                    <button
                      type="button"
                      onClick={() => switchView('login')}
                      className="font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                    >
                      Sign in
                    </button>
                  </>
                )}
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
