import { useState, type FormEvent } from 'react'
import { useAuth } from '../lib/auth'
import { ageFrom } from '../lib/types'
import { callFunction } from '../lib/supabase'
import { Brand, ErrorNote, Field } from '../components/ui'

// Zobrazí sa, keď účet existuje, ale server ešte nepovolil prístup.
export default function Gate() {
  const { profile, signOut, refresh } = useAuth()
  const [g, setG] = useState({ guardian_name: '', guardian_email: '', relationship: '' })
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  if (!profile) {
    return (
      <div className="app-bg flex min-h-full flex-col justify-center px-5 py-10">
        <div className="mx-auto w-full max-w-md space-y-5">
          <Brand small />
          <div className="glass-strong space-y-4 rounded-3xl p-6">
            <h1 className="display text-3xl">Účet nie je dokončený</h1>
            <p className="text-white/80">Si prihlásený/á, ale k účtu chýba profil v databáze (alebo nie sú nasadené migrácie). Požiadaj administrátora, aby ti profil vytvoril, alebo skontroluj nastavenie Supabase.</p>
            <div className="flex gap-3">
              <button className="btn-glass flex-1" onClick={() => void refresh()}>Skontrolovať</button>
              <button className="btn-glass" onClick={() => void signOut()}>Odhlásiť</button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  const minor = ageFrom(profile.birth_date) < 18
  let title = 'Prístup nie je dostupný'
  let text = 'Kontaktuj organizátora.'

  if (profile.status === 'pending') { title = 'Čaká sa na schválenie'; text = 'Tvoju registráciu musí schváliť organizátor. Zobrazí sa ti hneď po schválení.' }
  else if (profile.status === 'rejected') { title = 'Registrácia zamietnutá'; text = 'Tvoja registrácia nebola prijatá.' }
  else if (profile.status === 'disabled') { title = 'Prístup ukončený'; text = 'Festival skončil a tvoj prístup bol ukončený. Ďakujeme za pomoc!' }
  else if (profile.status === 'active' && minor) { title = 'Čaká sa na súhlas zákonného zástupcu'; text = 'Kým nie je súhlas udelený, appku nemôžeš používať.' }

  const needsConsent = profile.status === 'active' && minor

  async function requestConsent(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError(null)
    try { await callFunction('consent', { action: 'request', ...g }); setSent(true) }
    catch (err) { setError((err as Error).message) } finally { setBusy(false) }
  }

  return (
    <div className="app-bg flex min-h-full flex-col justify-center px-5 py-10">
      <div className="mx-auto w-full max-w-md space-y-5">
        <Brand small />
        <div className="glass-strong space-y-4 rounded-3xl p-6">
          <h1 className="display text-3xl">{title}</h1>
          <p className="text-white/80">{text}</p>

          {needsConsent && !sent && (
            <form onSubmit={requestConsent} className="space-y-3">
              <p className="text-sm text-white/60">Ak súhlas ešte nebol vyžiadaný, zadaj údaje zástupcu a pošleme mu odkaz.</p>
              <Field label="Meno a priezvisko zástupcu" value={g.guardian_name} onChange={(e) => setG({ ...g, guardian_name: e.target.value })} required />
              <Field label="E-mail zástupcu" type="email" value={g.guardian_email} onChange={(e) => setG({ ...g, guardian_email: e.target.value })} required />
              <Field label="Vzťah" value={g.relationship} onChange={(e) => setG({ ...g, relationship: e.target.value })} />
              <ErrorNote text={error} />
              <button className="btn-primary w-full" disabled={busy}>Poslať žiadosť o súhlas</button>
            </form>
          )}
          {sent && <p className="rounded-2xl bg-lime/15 p-3 text-sm text-lime">Žiadosť odoslaná. Po udelení súhlasu stlač „Skontrolovať“.</p>}

          <div className="flex gap-3">
            <button className="btn-glass flex-1" onClick={() => void refresh()}>Skontrolovať</button>
            <button className="btn-glass" onClick={() => void signOut()}>Odhlásiť</button>
          </div>
        </div>
      </div>
    </div>
  )
}
