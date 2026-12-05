import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function AuthPage() {
  const { login, register } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState('login');
  const [role, setRole] = useState('student');
  const [requiresInviteCode, setRequiresInviteCode] = useState(false);

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [showForgotNote, setShowForgotNote] = useState(false);

  const [name, setName] = useState('');
  const [registerEmail, setRegisterEmail] = useState('');
  const [registerPassword, setRegisterPassword] = useState('');
  const [showRegisterPassword, setShowRegisterPassword] = useState(false);
  const [inviteCode, setInviteCode] = useState('');

  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    apiFetch('/auth/options')
      .then((data) => {
        if (active) {
          setRequiresInviteCode(Boolean(data?.requiresTeacherInviteCode));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setError('');
    setShowForgotNote(false);
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const signedInUser = await login({
        email: loginEmail,
        password: loginPassword,
      });
      navigate(signedInUser.role === 'teacher' ? '/teacher' : '/student', { replace: true });
    } catch (err) {
      setError(err.message || 'Unable to log in');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (registerPassword.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }

    setSubmitting(true);
    try {
      const createdUser = await register({
        name,
        email: registerEmail,
        password: registerPassword,
        role,
        inviteCode: role === 'teacher' ? inviteCode : undefined,
      });
      navigate(createdUser.role === 'teacher' ? '/teacher' : '/student', { replace: true });
    } catch (err) {
      setError(err.message || 'Unable to create account');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh flex flex-col justify-center px-page-margin py-8 pt-safe pb-safe bg-light-background animate-enter">
      <main className="w-full max-w-md mx-auto flex flex-col gap-6">
        <header className="flex flex-col items-center text-center gap-2">
          <div className="w-12 h-12 rounded-md bg-light-primary text-light-on-primary flex items-center justify-center">
            <span className="material-symbols-outlined text-headline-lg-mobile" aria-hidden="true">
              fact_check
            </span>
          </div>
          <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface">
            ClassTest
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Online MCQ assessments for school classrooms
          </p>
        </header>

        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-5 sm:p-6 flex flex-col gap-5">
          <div className="w-full">
            <div
              role="tablist"
              aria-label="Authentication mode"
              className="grid grid-cols-2 p-1 rounded-md bg-light-surface-container border border-light-outline-variant gap-1"
            >
              <button
                role="tab"
                id="tab-login"
                type="button"
                aria-selected={mode === 'login'}
                aria-controls="panel-login"
                onClick={() => switchMode('login')}
                className={
                  mode === 'login'
                    ? 'min-h-[40px] px-4 py-2 rounded bg-light-surface-container-lowest text-light-primary border border-light-outline-variant transition-colors duration-state-change ease-state-change'
                    : 'min-h-[40px] px-4 py-2 rounded text-light-on-surface-variant hover:text-light-on-surface transition-colors duration-state-change ease-state-change'
                }
              >
                <span className="font-label text-label-lg">Log in</span>
              </button>
              <button
                role="tab"
                id="tab-register"
                type="button"
                aria-selected={mode === 'register'}
                aria-controls="panel-register"
                onClick={() => switchMode('register')}
                className={
                  mode === 'register'
                    ? 'min-h-[40px] px-4 py-2 rounded bg-light-surface-container-lowest text-light-primary border border-light-outline-variant transition-colors duration-state-change ease-state-change'
                    : 'min-h-[40px] px-4 py-2 rounded text-light-on-surface-variant hover:text-light-on-surface transition-colors duration-state-change ease-state-change'
                }
              >
                <span className="font-label text-label-lg">Register</span>
              </button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3 rounded bg-light-error-container text-light-on-error-container border border-light-error/30 font-body text-body-sm flex items-start gap-2"
            >
              <span className="material-symbols-outlined text-title-md shrink-0 mt-0.5" aria-hidden="true">
                error
              </span>
              <span>{error}</span>
            </div>
          )}

          {mode === 'login' ? (
            <form
              id="panel-login"
              role="tabpanel"
              aria-labelledby="tab-login"
              className="flex flex-col gap-4"
              onSubmit={handleLoginSubmit}
            >
              <label className="flex flex-col gap-1.5 w-full">
                <span className="font-label text-label-md text-light-on-surface">
                  Email address
                </span>
                <div className="relative flex items-center">
                  <span
                    className="material-symbols-outlined absolute left-3 text-light-on-surface-variant text-title-md pointer-events-none"
                    aria-hidden="true"
                  >
                    mail
                  </span>
                  <input
                    type="email"
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="you@oakridgeschool.edu"
                    inputMode="email"
                    autoComplete="email"
                    required
                    className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface placeholder:text-light-on-surface-variant font-body text-body-md focus:outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary-tint"
                  />
                </div>
              </label>

              <label className="flex flex-col gap-1.5 w-full">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-label-md text-light-on-surface">Password</span>
                  <button
                    type="button"
                    onClick={() => setShowForgotNote((prev) => !prev)}
                    className="font-label text-label-md text-light-primary hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative flex items-center">
                  <span
                    className="material-symbols-outlined absolute left-3 text-light-on-surface-variant text-title-md pointer-events-none"
                    aria-hidden="true"
                  >
                    lock
                  </span>
                  <input
                    id="login-password"
                    type={showLoginPassword ? 'text' : 'password'}
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Enter your password"
                    autoComplete="current-password"
                    required
                    className="w-full min-h-[44px] pl-10 pr-11 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface placeholder:text-light-on-surface-variant font-body text-body-md focus:outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary-tint"
                  />
                  <button
                    type="button"
                    aria-label="Toggle password visibility"
                    onClick={() => setShowLoginPassword((prev) => !prev)}
                    className="absolute right-1.5 w-9 h-9 inline-flex items-center justify-center rounded text-light-on-surface-variant hover:text-light-on-surface"
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      {showLoginPassword ? 'visibility_off' : 'visibility'}
                    </span>
                  </button>
                </div>
              </label>

              {showForgotNote && (
                <div className="p-3 rounded bg-light-surface-container-low border border-light-outline-variant flex items-start gap-2.5">
                  <span
                    className="material-symbols-outlined text-light-primary text-title-md shrink-0 mt-0.5"
                    aria-hidden="true"
                  >
                    info
                  </span>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Please contact your school administrator to reset a forgotten password.
                  </p>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center min-h-[44px] px-5 py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2 transition-colors duration-state-change ease-state-change mt-1"
              >
                <span className="font-label text-label-lg">
                  {submitting ? 'Logging in...' : 'Log in to ClassTest'}
                </span>
              </button>
            </form>
          ) : (
            <form
              id="panel-register"
              role="tabpanel"
              aria-labelledby="tab-register"
              className="flex flex-col gap-4"
              onSubmit={handleRegisterSubmit}
            >
              <div className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface">I am a</span>
                <div role="radiogroup" aria-label="Account role" className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={role === 'student'}
                    onClick={() => setRole('student')}
                    className={
                      role === 'student'
                        ? 'min-h-[44px] px-3 py-2 rounded border border-light-primary bg-light-primary-tint text-light-on-primary-tint inline-flex items-center justify-center gap-2 transition-colors duration-state-change ease-state-change'
                        : 'min-h-[44px] px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant inline-flex items-center justify-center gap-2 hover:border-light-primary transition-colors duration-state-change ease-state-change'
                    }
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      school
                    </span>
                    <span className="font-label text-label-lg">Student</span>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={role === 'teacher'}
                    onClick={() => setRole('teacher')}
                    className={
                      role === 'teacher'
                        ? 'min-h-[44px] px-3 py-2 rounded border border-light-primary bg-light-primary-tint text-light-on-primary-tint inline-flex items-center justify-center gap-2 transition-colors duration-state-change ease-state-change'
                        : 'min-h-[44px] px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant inline-flex items-center justify-center gap-2 hover:border-light-primary transition-colors duration-state-change ease-state-change'
                    }
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      co_present
                    </span>
                    <span className="font-label text-label-lg">Teacher</span>
                  </button>
                </div>
              </div>

              <label className="flex flex-col gap-1.5 w-full">
                <span className="font-label text-label-md text-light-on-surface">Full name</span>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Ananya Verma"
                  autoComplete="name"
                  minLength={2}
                  maxLength={80}
                  required
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface placeholder:text-light-on-surface-variant font-body text-body-md focus:outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary-tint"
                />
              </label>

              <label className="flex flex-col gap-1.5 w-full">
                <span className="font-label text-label-md text-light-on-surface">
                  Email address
                </span>
                <div className="relative flex items-center">
                  <span
                    className="material-symbols-outlined absolute left-3 text-light-on-surface-variant text-title-md pointer-events-none"
                    aria-hidden="true"
                  >
                    mail
                  </span>
                  <input
                    type="email"
                    value={registerEmail}
                    onChange={(e) => setRegisterEmail(e.target.value)}
                    placeholder="you@oakridgeschool.edu"
                    inputMode="email"
                    autoComplete="email"
                    required
                    className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface placeholder:text-light-on-surface-variant font-body text-body-md focus:outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary-tint"
                  />
                </div>
              </label>

              <label className="flex flex-col gap-1.5 w-full">
                <span className="font-label text-label-md text-light-on-surface">
                  Create password
                </span>
                <div className="relative flex items-center">
                  <span
                    className="material-symbols-outlined absolute left-3 text-light-on-surface-variant text-title-md pointer-events-none"
                    aria-hidden="true"
                  >
                    lock
                  </span>
                  <input
                    id="register-password"
                    type={showRegisterPassword ? 'text' : 'password'}
                    value={registerPassword}
                    onChange={(e) => setRegisterPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    autoComplete="new-password"
                    minLength={8}
                    required
                    className="w-full min-h-[44px] pl-10 pr-11 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface placeholder:text-light-on-surface-variant font-body text-body-md focus:outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary-tint"
                  />
                  <button
                    type="button"
                    aria-label="Toggle password visibility"
                    onClick={() => setShowRegisterPassword((prev) => !prev)}
                    className="absolute right-1.5 w-9 h-9 inline-flex items-center justify-center rounded text-light-on-surface-variant hover:text-light-on-surface"
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      {showRegisterPassword ? 'visibility_off' : 'visibility'}
                    </span>
                  </button>
                </div>
              </label>

              {role === 'teacher' && (
                <>
                  {requiresInviteCode && (
                    <label className="flex flex-col gap-1.5 w-full">
                      <span className="font-label text-label-md text-light-on-surface">
                        Teacher invite code
                      </span>
                      <input
                        type="text"
                        value={inviteCode}
                        onChange={(e) => setInviteCode(e.target.value)}
                        placeholder="Enter school pilot invite code"
                        required
                        className="w-full min-h-[44px] px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface placeholder:text-light-on-surface-variant font-mono text-mono-md focus:outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary-tint"
                      />
                    </label>
                  )}
                  <div className="p-3 rounded bg-light-surface-container-low border border-light-outline-variant flex items-start gap-2.5">
                    <span
                      className="material-symbols-outlined text-light-primary text-title-md shrink-0 mt-0.5"
                      aria-hidden="true"
                    >
                      info
                    </span>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Teacher accounts require a verified school email or pilot invite code.
                    </p>
                  </div>
                </>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center min-h-[44px] px-5 py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2 transition-colors duration-state-change ease-state-change mt-1"
              >
                <span className="font-label text-label-lg">
                  {submitting ? 'Creating account...' : 'Create account'}
                </span>
              </button>
            </form>
          )}
        </section>

        <footer className="text-center">
          <p className="font-body text-body-sm text-light-on-surface-variant">
            ClassTest · Classes 6–12
          </p>
        </footer>
      </main>
    </div>
  );
}
