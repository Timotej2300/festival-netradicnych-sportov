import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { callFunction, supabase } from '../lib/supabase'
import { ageFrom } from '../lib/types'
import { Brand, ErrorNote, Field } from '../components/ui'

interface EdInfo { name: string; registration_open: boolean; requires_phone: boolean; min_age: number }

export default function Register() {
  const [info, setInfo] = useState<EdInfo | null | undefined>(undefined)
  const [f, setF] = useState({ first_name: '', last_name: '', birth_date: '', email: '', phone: '', password: '',
    guardian_name: '', guardian_email: '', guardian_phone: '', relationship: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<{ minor: boolean; pending: boolean } | null>(null)

  useEffect(() => {
    supabase.rpc('public_edition_info').then(({ data }) => setInfo((Array.isArray(data) ? data[0] : data) ?? null))
  }, [])

  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }))
  const age = f.birth_date ? ageFrom(f.birth_date) : null
  const tooYoung = age !== null && info != null && age < info.min_age
  const minor = age !== null && age >= (info?.min_age ?? 13) && age < 18

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    try {
      setDone(await callFunction('register-public', f))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="app-bg min-h-full px-5 py-10" style={{ paddingTop: 'calc(var(--safe-t) + 32px)' }}>
      <div className="mx-auto max-w-md space-y-6">
        <Brand small />
        {info === undefined && <p className="text-white/60">Načítavam…</p>}
        {info && !info.registration_open && <div className="glass rounded-3xl p-5">Registrácia momentálne nie je otvorená.</div>}
        {info === null && <div className="glass rounded-3xl p-5">Žiadny ročník nie je otvorený.</div>}

        {done ? (
          <div className="glass-strong space-y-3 rounded-3xl p-6">
            <h1 className="display text-3xl text-lime">Registrácia odoslaná</h1>
            {done.minor && <p>Keďže si mladší/á ako 18 rokov, poslali sme e-mail tvojmu zákonnému zástupcovi. Prístup sa aktivuje až po jeho súhlase.</p>}
            {done.pending && <p>Tvoju registráciu musí schváliť organizátor.</p>}
            <p className="text-white/70">Potvrdzovací e-mail nájdeš vo svojej schránke.</p>
            <Link to="/" className="btn-primary w-full">Späť na prihlásenie</Link>
          </div>
        ) : info?.registration_open && (
          <form onSubmit={submit} className="glass-strong space-y-4 rounded-3xl p-6">
            <h1 className="display text-3xl">Registrácia dobrovoľníka</h1>
            <p className="text-sm text-white/60">{info.name} · minimálny vek {info.min_age} rokov</p>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Meno" value={f.first_name} onChange={set('first_name')} required />
              <Field label="Priezvisko" value={f.last_name} onChange={set('last_name')} required />
            </div>
            <Field label="Dátum narodenia" type="date" value={f.birth_date} onChange={set('birth_date')} required />
            {tooYoung && <ErrorNote text={`Dobrovoľníkom môže byť iba osoba od ${info.min_age} rokov.`} />}
            <Field label="E-mail" type="email" value={f.email} onChange={set('email')} required />
            <Field label={`Telefón${info.requires_phone ? '' : ' (nepovinné)'}`} type="tel" value={f.phone} onChange={set('phone')} required={info.requires_phone} />
            <Field label="Heslo (min. 10 znakov)" type="password" minLength={10} value={f.password} onChange={set('password')} required />

            {minor && (
              <fieldset className="space-y-3 rounded-2xl border border-amber-300/30 bg-amber-300/10 p-4">
                <legend className="px-2 text-sm font-semibold text-amber-200">Zákonný zástupca</legend>
                <p className="text-xs text-amber-100/80">Pre osobu mladšiu ako 18 rokov je potrebný súhlas zákonného zástupcu. Pošleme mu e-mail s odkazom.</p>
                <Field label="Meno a priezvisko zástupcu" value={f.guardian_name} onChange={set('guardian_name')} required />
                <Field label="E-mail zástupcu" type="email" value={f.guardian_email} onChange={set('guardian_email')} required />
                <Field label="Telefón zástupcu (nepovinné)" type="tel" value={f.guardian_phone} onChange={set('guardian_phone')} />
                <Field label="Vzťah (napr. matka, otec)" value={f.relationship} onChange={set('relationship')} />
              </fieldset>
            )}

            <ErrorNote text={error} />
            <button className="btn-primary w-full" disabled={busy || tooYoung}>{busy ? 'Odosielam…' : 'Odoslať registráciu'}</button>
            <Link to="/" className="block text-center text-sm text-white/60">Už mám kód alebo účet</Link>
          </form>
        )}
      </div>
    </div>
  )
}
