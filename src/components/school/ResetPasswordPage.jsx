import { useState } from 'react';
import { LogoMark } from './Icons.jsx';
import { authApi } from '../../lib/api.js';

// Invite / reset link: /reset-password?email=...&code=...
// Also accepts the values after the hash (#/reset-password?email=...&code=...).
function readLinkValue(keys) {
  const sources = [
    window.location.search,
    window.location.hash.includes('?') ? window.location.hash.slice(window.location.hash.indexOf('?')) : '',
  ];
  for (const key of keys) {
    for (const source of sources) {
      const value = new URLSearchParams(source).get(key);
      if (value) return value;
    }
  }
  return '';
}

const fieldClass = 'h-12 w-full rounded-lg border border-[#D1D5DC] bg-white px-4 text-sm text-[#111827] outline-none focus:border-[#4F46E5] focus:ring-2 focus:ring-[#EEEDFD] disabled:bg-[#F4F4F6] disabled:text-[#6B7280]';

export default function ResetPasswordPage() {
  const linkedEmail = readLinkValue(['email', 'Email']);
  const code = readLinkValue(['code', 'Code', 'token', 'Token']);
  const [email, setEmail] = useState(linkedEmail);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (!email.trim()) return setError('Enter the email address the invite was sent to.');
    if (!code) return setError('This link has no reset code. Open the link from your email again.');
    if (password.length < 8) return setError('Use at least 8 characters.');
    if (password !== confirm) return setError('The two passwords do not match.');
    setBusy(true);
    try {
      await authApi.resetPassword({ email: email.trim(), code, newPassword: password });
      setDone(true);
    } catch (e) {
      setError(e.status === 400 ? 'This link has expired or was already used. Request a new one.' : (e.message || 'Could not update the password.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-[#E9E9EA] p-4">
      <div className="w-full max-w-[440px] rounded-2xl border border-[#DBDBDB] bg-white p-8">
        <div className="flex items-center gap-3">
          <LogoMark className="h-9 w-8" />
          <span className="text-xl font-bold tracking-[-0.3px] text-[#17171B]">Campus Update</span>
        </div>

        {done ? (
          <>
            <h1 className="mt-7 text-2xl font-semibold leading-8 text-[#111827]">Password updated</h1>
            <p className="mt-1.5 text-sm leading-5 text-[#6B7280]">You can now sign in with your new password.</p>
            <a href="/" className="mt-7 flex h-12 items-center justify-center rounded-lg bg-[#4F46E5] text-sm font-semibold leading-5 text-white hover:bg-[#4338CA]">
              Go to sign in
            </a>
          </>
        ) : (
          <>
            <h1 className="mt-7 text-2xl font-semibold leading-8 text-[#111827]">Set a new password</h1>
            <p className="mt-1.5 text-sm leading-5 text-[#6B7280]">Choose a password for your administrator account.</p>
            <form className="mt-7 flex flex-col gap-5" onSubmit={submit} noValidate>
              <div className="flex flex-col gap-2">
                <label className="text-sm font-medium leading-5 text-[#374151]" htmlFor="rp-email">Email</label>
                <input
                  id="rp-email"
                  type="email"
                  value={email}
                  readOnly={!!linkedEmail}
                  onChange={(e) => setEmail(e.target.value)}
                  className={fieldClass}
                  placeholder="you@institution.edu.ng"
                />
              </div>
              <div className="flex flex-col gap-2">
                <label className="text-sm font-medium leading-5 text-[#374151]" htmlFor="rp-pass">New password</label>
                <input
                  id="rp-pass"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={fieldClass}
                  placeholder="At least 8 characters"
                  autoComplete="new-password"
                />
              </div>
              <div className="flex flex-col gap-2">
                <label className="text-sm font-medium leading-5 text-[#374151]" htmlFor="rp-confirm">Confirm new password</label>
                <input
                  id="rp-confirm"
                  type="password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  className={fieldClass}
                  placeholder="Repeat the password"
                  autoComplete="new-password"
                />
              </div>
              {error && <p className="rounded-lg bg-[#FEE4E2] px-4 py-3 text-sm leading-5 text-[#D92D20]" role="alert">{error}</p>}
              <button
                type="submit"
                disabled={busy}
                className="h-12 rounded-lg bg-[#4F46E5] text-sm font-semibold leading-5 text-white hover:bg-[#4338CA] disabled:opacity-60"
              >
                {busy ? 'Updating…' : 'Update password'}
              </button>
            </form>
            <p className="mt-4 text-sm leading-5 text-[#6B7280]">
              <a className="font-medium text-[#4F46E5] hover:underline" href="/">Back to sign in</a>
            </p>
          </>
        )}
      </div>
    </div>
  );
}
