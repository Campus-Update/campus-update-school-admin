import { useState } from 'react'
import { LogoMark } from './Icons.jsx'
import { authApi, setNeedsPasswordChange } from '../../lib/api.js'

const inputClass = 'h-12 w-full rounded-lg border border-[#D1D5DC] bg-white px-4 text-sm text-[#111827] outline-none focus:border-[#4F46E5] focus:ring-2 focus:ring-[#EEEDFD]'

// Shown right after sign-in when the account is still using a temporary password.
export default function ChoosePasswordPage({ onDone, onLogout }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    if (!current) return setError('Enter the temporary password you were given.')
    if (next.length < 8 || !/[A-Z]/.test(next) || !/\d/.test(next) || !/[^A-Za-z0-9]/.test(next)) {
      return setError('Use at least 8 characters, including one uppercase letter, one number and one special character.')
    }
    if (next !== again) return setError('The two new passwords don’t match.')
    if (next === current) return setError('Choose a password that is different from the temporary one.')
    setError('')
    setBusy(true)
    try {
      await authApi.changePassword({ currentPassword: current, newPassword: next })
      setNeedsPasswordChange(false)
      onDone()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-[#E9E9EA] p-4">
      <div className="w-full max-w-[440px] rounded-2xl border border-[#DBDBDB] bg-white p-8">
        <div className="flex items-center gap-3">
          <LogoMark className="h-9 w-8" />
          <span className="text-xl font-bold tracking-[-0.3px] text-[#17171B]">Campus Update</span>
        </div>
        <h1 className="mt-7 text-2xl font-semibold leading-8 text-[#111827]">Choose your own password</h1>
        <p className="mt-1.5 text-sm leading-5 text-[#6B7280]">You signed in with a temporary password. Set a new one that only you know to continue.</p>
        <form className="mt-7 flex flex-col gap-4" onSubmit={submit} noValidate>
          <input className={inputClass} type="password" placeholder="Temporary password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
          <input className={inputClass} type="password" placeholder="New password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
          <input className={inputClass} type="password" placeholder="Confirm new password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
          {error && <p className="rounded-lg bg-[#FEE4E2] px-4 py-3 text-sm leading-5 text-[#D92D20]">{error}</p>}
          <button type="submit" disabled={busy} className="h-12 rounded-lg bg-[#4F46E5] text-sm font-semibold text-white hover:bg-[#4338CA] disabled:opacity-60">{busy ? 'Saving…' : 'Save and continue'}</button>
          <button type="button" className="text-sm text-[#4F46E5]" onClick={onLogout}>Sign out</button>
        </form>
      </div>
    </div>
  )
}
