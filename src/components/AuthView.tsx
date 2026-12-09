import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import { ArrowRight, CheckCircle2, Lock, Mail, Palette, RefreshCw, Sparkles, User as UserIcon } from 'lucide-react';
import { auth, googleProvider } from '../firebase';
import { ThemePreference } from '../types';

interface AuthViewProps {
  theme: ThemePreference;
  onToggleTheme: (next: ThemePreference) => void;
  unverifiedUser: User | null;
  onRefreshUser: () => Promise<void>;
}

export const AuthView: React.FC<AuthViewProps> = ({
  theme,
  onToggleTheme,
  unverifiedUser,
  onRefreshUser,
}) => {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const handleGoogle = async () => {
    setErrorMsg('');
    setInfoMsg('');
    setBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    if (!email.trim() || password.length < 6) {
      setErrorMsg('Please enter a valid email and a password of at least 6 characters.');
      return;
    }
    setBusy(true);
    try {
      if (mode === 'signup') {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (name.trim()) {
          await updateProfile(cred.user, { displayName: name.trim().slice(0, 80) });
        }
        await sendEmailVerification(cred.user);
        setInfoMsg('Verification email sent. Please check your inbox and verify to unlock cloud sync.');
      } else {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed') {
        setErrorMsg(
          'Email/Password sign-in is not yet enabled in Firebase Console. Enable it under Authentication > Sign-in method > Email/Password, or continue with Google.'
        );
      } else if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
        setErrorMsg('Incorrect email or password.');
      } else if (code === 'auth/email-already-in-use') {
        setErrorMsg('An account with this email already exists. Switch to Sign In.');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Authentication failed.');
      }
    } finally {
      setBusy(false);
    }
  };

  if (unverifiedUser) {
    return (
      <div
        className="min-h-screen flex items-center justify-center p-6"
        style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--ink-primary)' }}
      >
        <div
          className="max-w-md w-full rounded-xl border p-8"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
        >
          <div className="flex items-center justify-between mb-6">
            <span className="font-serif-editorial text-xl font-semibold">Verify your email</span>
            <CheckCircle2 className="w-5 h-5" style={{ color: 'var(--accent)' }} />
          </div>
          <p className="text-sm leading-relaxed mb-6" style={{ color: 'var(--ink-secondary)' }}>
            We sent a verification link to <strong style={{ color: 'var(--ink-primary)' }}>{unverifiedUser.email}</strong>.
            Verify your email address so your workspace syncs securely across devices.
          </p>
          {infoMsg && (
            <p className="text-xs mb-4 p-3 rounded-lg border" style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-hairline)' }}>
              {infoMsg}
            </p>
          )}
          {errorMsg && (
            <p className="text-xs mb-4 p-3 rounded-lg border" style={{ borderColor: 'var(--accent)' }}>
              {errorMsg}
            </p>
          )}
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setErrorMsg('');
                try {
                  await onRefreshUser();
                } catch {
                  setErrorMsg('Could not refresh verification status.');
                } finally {
                  setBusy(false);
                }
              }}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-sm font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }}
            >
              <RefreshCw className="w-4 h-4" />
              I&apos;ve Verified — Continue
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await sendEmailVerification(unverifiedUser);
                  setInfoMsg('Verification email resent.');
                } catch (err) {
                  setErrorMsg(err instanceof Error ? err.message : 'Unable to resend email.');
                } finally {
                  setBusy(false);
                }
              }}
              className="w-full py-2 px-4 rounded-lg text-sm font-medium border cursor-pointer"
              style={{ borderColor: 'var(--border-hairline)', color: 'var(--ink-primary)' }}
            >
              Resend Verification Email
            </button>
            <button
              type="button"
              onClick={() => signOut(auth)}
              className="w-full py-2 text-xs font-medium cursor-pointer"
              style={{ color: 'var(--ink-secondary)' }}
            >
              Sign out and use another account
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="min-h-screen flex flex-col justify-between p-6 md:p-10"
      style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--ink-primary)' }}
    >
      <div className="flex items-center justify-between max-w-5xl w-full mx-auto">
        <span className="font-serif-editorial text-lg font-semibold tracking-tight" style={{ color: 'var(--accent)' }}>
          Mizan
        </span>
        <div
          className="inline-flex items-center gap-1 p-1 rounded-lg border"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
        >
          <Palette className="w-3.5 h-3.5 mx-1.5" style={{ color: 'var(--accent)' }} />
          <button
            type="button"
            onClick={() => onToggleTheme('purple-black')}
            className="px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap"
            style={
              theme === 'purple-black'
                ? { backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }
                : { color: 'var(--ink-secondary)' }
            }
          >
            Pastel Purple
          </button>
          <button
            type="button"
            onClick={() => onToggleTheme('blue-black')}
            className="px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap"
            style={
              theme === 'blue-black'
                ? { backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }
                : { color: 'var(--ink-secondary)' }
            }
          >
            Pastel Blue
          </button>
        </div>
      </div>

      <div className="max-w-4xl w-full mx-auto my-auto py-10 grid md:grid-cols-2 gap-10 items-center">
        <div className="space-y-5">
          <p className="text-xs font-medium tracking-wide" style={{ color: 'var(--accent)' }}>
            Synced Workspace · Tasks · Duties · Study · Life
          </p>
          <h1 className="font-serif-editorial text-3xl md:text-4xl font-semibold leading-tight" style={{ textWrap: 'balance' }}>
            Quiet structure for your mind, studies, and daily prayers.
          </h1>
          <p className="text-sm leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
            Organize tasks across one three-column board, track five daily prayers with Sunnah, Nafl, Quran, and
            fasting, master studies via SM-2 spaced repetition, and log moods gently across every device.
          </p>
        </div>

        <div
          className="rounded-xl border p-6 md:p-7"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
        >
          <div className="flex items-center gap-1 p-1 rounded-lg mb-5" style={{ backgroundColor: 'var(--bg-subtle)' }}>
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setErrorMsg('');
              }}
              className="flex-1 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer"
              style={
                mode === 'signin'
                  ? { backgroundColor: 'var(--bg-tint)', color: 'var(--accent)' }
                  : { color: 'var(--ink-secondary)' }
              }
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setErrorMsg('');
              }}
              className="flex-1 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer"
              style={
                mode === 'signup'
                  ? { backgroundColor: 'var(--bg-tint)', color: 'var(--accent)' }
                  : { color: 'var(--ink-secondary)' }
              }
            >
              Create Account
            </button>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={handleGoogle}
            className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-lg text-sm font-semibold cursor-pointer transition-opacity hover:opacity-90"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--ink-on-accent)' }}
          >
            <Sparkles className="w-4 h-4" />
            Continue with Google
          </button>

          <div className="flex items-center gap-3 my-5">
            <div className="h-px flex-1" style={{ backgroundColor: 'var(--border-hairline)' }} />
            <span className="text-xs" style={{ color: 'var(--ink-muted)' }}>
              or with email
            </span>
            <div className="h-px flex-1" style={{ backgroundColor: 'var(--border-hairline)' }} />
          </div>

          <form onSubmit={handleEmailSubmit} className="space-y-3.5">
            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--ink-secondary)' }}>
                  Name
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 absolute left-3 top-2.5" style={{ color: 'var(--ink-muted)' }} />
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your name"
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border outline-none"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--ink-primary)',
                    }}
                  />
                </div>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--ink-secondary)' }}>
                Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 absolute left-3 top-2.5" style={{ color: 'var(--ink-muted)' }} />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border outline-none"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--ink-primary)',
                  }}
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--ink-secondary)' }}>
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 absolute left-3 top-2.5" style={{ color: 'var(--ink-muted)' }} />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border outline-none"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--ink-primary)',
                  }}
                />
              </div>
            </div>

            {errorMsg && (
              <p className="text-xs p-3 rounded-lg border leading-relaxed" style={{ borderColor: 'var(--accent)' }}>
                {errorMsg}
              </p>
            )}
            {infoMsg && (
              <p
                className="text-xs p-3 rounded-lg border leading-relaxed"
                style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-hairline)' }}
              >
                {infoMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-sm font-medium border cursor-pointer transition-colors"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-strong)',
                color: 'var(--ink-primary)',
              }}
            >
              {mode === 'signin' ? 'Sign In with Email' : 'Create Account'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>

      <div className="text-center text-xs" style={{ color: 'var(--ink-muted)' }}>
        Deep black canvas with Pastel Purple &amp; Pastel Blue accents.
      </div>
    </div>
  );
};
