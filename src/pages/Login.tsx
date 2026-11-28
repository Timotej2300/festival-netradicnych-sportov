import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { Brand, ErrorNote } from '../components/ui'

export default function Login() {
  const { session, loginWithCode, loginWithPassword } = useAuth()
  const [mode, setMode] = useState<'code' | 'email'>('code')
  const [code, setCode] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [regOpen, setRegOpen] = useState(false)

  useEffect(() => {
    supabase.rpc('public_edition_info').then(({ data }) => {
      const row = Array.isArray(data) ? data[0] : data
      setRegOpen(Boolean(row?.registration_open))
    })
  }, [])

  if (session) return <Navigate to="/" replace />

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    try {
      if (mode === 'code') await loginWithCode(code)
      else await loginWithPassword(email, password)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="app-bg flex min-h-full flex-col justify-between px-5 py-10" style={{ paddingTop: 'calc(var(--safe-t) + 40px)' }}>
      <div className="mx-auto w-full max-w-sm animate-rise">
        <Brand />
        <p className="mt-4 text-white/70">Appka pre dobrovoľníkov a organizátorov.</p>
      </div>

      <form onSubmit={submit} className="glass-strong mx-auto w-full max-w-sm space-y-4 rounded-[32px] p-6 animate-rise">
        <div className="flex gap-1 rounded-2xl bg-black/20 p-1 text-sm font-semibold">
          {(['code', 'email'] as const).map((m) => (
            <button type="button" key={m} onClick={() => { setMode(m); setError(null) }}
              className={`flex-1 rounded-xl py-2 transition ${mode === m ? 'bg-white/20 text-white' : 'text-white/50'}`}>
              {m === 'code' ? 'Mám kód' : 'E-mail a heslo'}
            </button>
          ))}
        </div>

        {mode === 'code' ? (
          <label className="block">
            <span className="label">Bezpečnostný kód</span>
            <input className="input text-center font-mono text-xl tracking-[.25em]" value={code} autoCapitalize="characters"
              autoComplete="off" spellCheck={false} placeholder="XXXX-XXXX-XXXX" onChange={(e) => setCode(e.target.value)} />
          </label>
        ) : (
          <>
            <label className="block"><span className="label">E-mail</span>
              <input className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
            <label className="block"><span className="label">Heslo</span>
              <input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          </>
        )}

        <ErrorNote text={error} />
        <button className="btn-primary w-full" disabled={busy || (mode === 'code' ? code.replace(/[^a-z0-9]/gi, '').length < 9 : !email || !password)}>
          {busy ? 'Overujem…' : 'Vstúpiť'}
        </button>
        {regOpen && (
          <Link to="/registracia" className="btn-glass w-full">Zaregistrovať sa ako dobrovoľník</Link>
        )}
      </form>
      <p className="mx-auto mt-6 max-w-sm text-center text-xs text-white/40">Expression O.Z. · Festival netradičných športov</p>
    </div>
  )
}
