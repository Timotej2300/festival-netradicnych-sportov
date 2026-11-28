import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { callFunction, supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { ErrorNote, Field, Pill, SelectField } from '../../components/ui'
import { ROLE_LABEL, ageFrom, type AppRole, type Team, type Zone } from '../../lib/types'

interface CodeRow {
  id: string; first_name: string; last_name: string; birth_date: string; role: AppRole
  used_at: string | null; revoked_at: string | null; expires_at: string | null; created_at: string
}

const empty = { first_name: '', last_name: '', birth_date: '', email: '', phone: '', role: 'volunteer' as AppRole, team_id: '', zone_id: '' }

export default function AdminCodes() {
  const { profile } = useAuth()
  const [rows, setRows] = useState<CodeRow[]>([])
  const [teams, setTeams] = useState<Team[]>([])
  const [zones, setZones] = useState<Zone[]>([])
  const [f, setF] = useState(empty)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fresh, setFresh] = useState<{ code: string; name: string } | null>(null)

  const load = useCallback(async () => {
    const [c, t, z] = await Promise.all([
      supabase.from('access_codes').select('id,first_name,last_name,birth_date,role,used_at,revoked_at,expires_at,created_at').order('created_at', { ascending: false }),
      supabase.from('teams').select('*').order('name'),
      supabase.from('zones').select('*').order('name'),
    ])
    setRows((c.data as CodeRow[]) ?? []); setTeams((t.data as Team[]) ?? []); setZones((z.data as Zone[]) ?? [])
  }, [])
  useEffect(() => { void load() }, [load])

  async function create(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError(null)
    try {
      const r = await callFunction<{ code: string }>('create-code', f)
      setFresh({ code: r.code, name: `${f.first_name} ${f.last_name}` })
      setF(empty); await load()
    } catch (err) { setError((err as Error).message) } finally { setBusy(false) }
  }

  async function revoke(id: string) {
    await supabase.from('access_codes').update({ revoked_at: new Date().toISOString() }).eq('id', id)
    await load()
  }

  const state = (r: CodeRow) => r.revoked_at ? <Pill tone="bad">Zneplatnený</Pill>
    : r.used_at ? <Pill tone="neutral">Použitý</Pill>
    : r.expires_at && new Date(r.expires_at) < new Date() ? <Pill tone="warn">Expirovaný</Pill>
    : <Pill tone="ok">Platný</Pill>

  return (
    <div className="space-y-5">
      <h1 className="display text-5xl">Prístupové kódy</h1>

      {fresh && (
        <div className="glass-strong space-y-2 rounded-3xl border-lime/40 p-5">
          <div className="label">Kód pre {fresh.name} – zobrazí sa iba teraz</div>
          <div className="select-all font-mono text-4xl tracking-widest text-lime">{fresh.code}</div>
          <div className="flex gap-2">
            <button className="btn-lime" onClick={() => void navigator.clipboard.writeText(fresh.code)}>Kopírovať</button>
            <button className="btn-glass" onClick={() => setFresh(null)}>Hotovo</button>
          </div>
          <p className="text-xs text-white/60">Kód je jednorazový a uložený iba ako hash. Po zatvorení ho nie je možné znova zobraziť.</p>
        </div>
      )}

      <form onSubmit={create} className="glass space-y-4 rounded-3xl p-5">
        <div className="label">Nový kód – údaje dobrovoľníka vypĺňa organizátor</div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Meno" value={f.first_name} onChange={(e) => setF({ ...f, first_name: e.target.value })} required />
          <Field label="Priezvisko" value={f.last_name} onChange={(e) => setF({ ...f, last_name: e.target.value })} required />
          <Field label="Dátum narodenia" type="date" value={f.birth_date} onChange={(e) => setF({ ...f, birth_date: e.target.value })} required />
          <Field label="E-mail" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
          <Field label="Telefón" type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
          <SelectField label="Rola" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as AppRole })}>
            {(Object.keys(ROLE_LABEL) as AppRole[]).filter((r) => profile?.role === 'admin' || r === 'volunteer' || r === 'team_lead')
              .map((r) => <option key={r} value={r} className="text-black">{ROLE_LABEL[r]}</option>)}
          </SelectField>
          <SelectField label="Tím" value={f.team_id} onChange={(e) => setF({ ...f, team_id: e.target.value })}>
            <option value="" className="text-black">—</option>{teams.map((t) => <option key={t.id} value={t.id} className="text-black">{t.name}</option>)}
          </SelectField>
          <SelectField label="Zóna" value={f.zone_id} onChange={(e) => setF({ ...f, zone_id: e.target.value })}>
            <option value="" className="text-black">—</option>{zones.map((z) => <option key={z.id} value={z.id} className="text-black">{z.name}</option>)}
          </SelectField>
        </div>
        {f.birth_date && ageFrom(f.birth_date) < 18 && <p className="text-sm text-amber-300">Maloletý – po prvom prihlásení bude potrebný súhlas zákonného zástupcu.</p>}
        <ErrorNote text={error} />
        <button className="btn-primary" disabled={busy}>{busy ? 'Generujem…' : 'Vytvoriť kód'}</button>
      </form>

      <div className="glass overflow-x-auto rounded-3xl">
        <table className="w-full min-w-[620px] text-left text-sm">
          <thead className="text-xs uppercase tracking-wider text-white/50"><tr><th className="p-4">Meno</th><th>Rola</th><th>Stav</th><th>Vytvorený</th><th /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-white/10">
                <td className="p-4 font-semibold">{r.first_name} {r.last_name}</td>
                <td>{ROLE_LABEL[r.role]}</td><td>{state(r)}</td>
                <td className="text-white/60">{new Date(r.created_at).toLocaleDateString('sk-SK')}</td>
                <td className="pr-4 text-right">{!r.used_at && !r.revoked_at && <button className="rounded-lg bg-white/10 px-3 py-1" onClick={() => void revoke(r.id)}>Zneplatniť</button>}</td>
              </tr>
            ))}
            {!rows.length && <tr><td className="p-6 text-white/50" colSpan={5}>Zatiaľ žiadne kódy.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  )
}
