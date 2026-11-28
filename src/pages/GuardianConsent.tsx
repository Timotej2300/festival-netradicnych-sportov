import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { callFunction } from '../lib/supabase'
import { Brand, ErrorNote } from '../components/ui'

// Verejná stránka (bez prihlásenia). Prístup je iba cez jednorazový token z e-mailu.
export default function GuardianConsent() {
  const { token } = useParams()
  const [info, setInfo] = useState<{ volunteer: string; guardian_name: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [agree, setAgree] = useState(false)
  const [result, setResult] = useState<'granted' | 'denied' | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    callFunction<{ volunteer: string; guardian_name: string }>('consent', { action: 'info', token })
      .then(setInfo).catch((e: Error) => setError(e.message))
  }, [token])

  async function decide(accept: boolean) {
    setBusy(true); setError(null)
    try {
      await callFunction('consent', { action: 'decide', token, accept, confirm_name: name })
      setResult(accept ? 'granted' : 'denied')
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <div className="app-bg min-h-full px-5 py-10">
      <div className="mx-auto max-w-md space-y-5">
        <Brand small />
        {result ? (
          <div className="glass-strong rounded-3xl p-6">
            <h1 className="display text-3xl text-lime">{result === 'granted' ? 'Súhlas udelený' : 'Súhlas zamietnutý'}</h1>
            <p className="mt-3 text-white/80">Ďakujeme. Túto stránku môžete zavrieť.</p>
          </div>
        ) : info ? (
          <div className="glass-strong space-y-4 rounded-3xl p-6">
            <h1 className="display text-3xl">Súhlas zákonného zástupcu</h1>
            <p><b>{info.volunteer}</b> sa chce zapojiť ako dobrovoľník/čka Festivalu netradičných športov, ktorý organizuje Expression O.Z.</p>
            <ul className="list-disc space-y-1 pl-5 text-sm text-white/80">
              <li>Súhlasíte s účasťou vášho dieťaťa ako dobrovoľníka počas festivalu.</li>
              <li>Súhlasíte so spracovaním jeho osobných údajov (meno, dátum narodenia, kontakt, dochádzka) na účely organizácie festivalu.</li>
              <li>Údaje sa po skončení ročníka archivujú iba v nevyhnutnom rozsahu.</li>
              <li>Súhlas môžete kedykoľvek odvolať kontaktovaním organizátora.</li>
            </ul>
            <label className="block">
              <span className="label">Pre potvrdenie napíšte svoje meno: {info.guardian_name}</span>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" className="mt-1 h-5 w-5 accent-lime" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
              Som zákonný zástupca uvedenej osoby a udeľujem súhlas.
            </label>
            <ErrorNote text={error} />
            <div className="flex gap-3">
              <button className="btn-primary flex-1" disabled={busy || !agree || !name} onClick={() => decide(true)}>Udeliť súhlas</button>
              <button className="btn-glass" disabled={busy} onClick={() => decide(false)}>Zamietnuť</button>
            </div>
          </div>
        ) : (
          <div className="glass rounded-3xl p-6">{error ?? 'Načítavam…'}</div>
        )}
      </div>
    </div>
  )
}
