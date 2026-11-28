import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { ErrorNote, Pill } from '../../components/ui'
import { ageFrom } from '../../lib/types'

interface P { id: string; first_name: string; last_name: string; birth_date: string; status: string }
interface Tpl { id: string; name: string; start_time: string; end_time: string; zone_id: string | null; activity: string | null }
interface Zone { id: string; name: string }
interface Shift { id: string; profile_id: string; starts_at: string; ends_at: string; activity: string | null; status: string; profiles: { first_name: string; last_name: string } | null; zones: { name: string } | null }
interface Swap { id: string; note: string | null; shifts: { starts_at: string; ends_at: string } | null; from: { first_name: string; last_name: string } | null; to: { first_name: string; last_name: string } | null }

const fmt = (iso: string) => new Date(iso).toLocaleString('sk-SK', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Bratislava' })

// Bratislavský čas -> ISO (zohľadní letný/zimný čas)
function bratislavaToIso(date: string, time: string) {
  const guess = new Date(`${date}T${time}:00Z`)
  const asBa = new Date(guess.toLocaleString('en-US', { timeZone: 'Europe/Bratislava' }))
  const asUtc = new Date(guess.toLocaleString('en-US', { timeZone: 'UTC' }))
  return new Date(guess.getTime() - (asBa.getTime() - asUtc.getTime())).toISOString()
}

export default function AdminShifts() {
  const { edition } = useAuth()
  const [people, setPeople] = useState<P[]>([])
  const [tpls, setTpls] = useState<Tpl[]>([])
  const [zones, setZones] = useState<Zone[]>([])
  const [shifts, setShifts] = useState<Shift[]>([])
  const [swaps, setSwaps] = useState<Swap[]>([])
  const [sel, setSel] = useState<string[]>([])
  const [f, setF] = useState({ tpl: '', date: '', zone: '', activity: '', start: '', end: '' })
  const [msgs, setMsgs] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const [p, t, z, s, w] = await Promise.all([
      supabase.from('profiles').select('id,first_name,last_name,birth_date,status').eq('status', 'active').in('role', ['volunteer', 'team_lead']).order('last_name'),
      supabase.from('shift_templates').select('*').order('name'),
      supabase.from('zones').select('id,name').order('name'),
      supabase.from('shifts').select('id,profile_id,starts_at,ends_at,activity,status,profiles!shifts_profile_id_fkey(first_name,last_name),zones(name)').neq('status', 'cancelled').order('starts_at'),
      supabase.from('shift_swaps').select('id,note,shifts(starts_at,ends_at),from:profiles!shift_swaps_from_profile_fkey(first_name,last_name),to:profiles!shift_swaps_to_profile_fkey(first_name,last_name)').eq('status', 'accepted'),
    ])
    setPeople((p.data as P[]) ?? []); setTpls((t.data as Tpl[]) ?? []); setZones((z.data as Zone[]) ?? [])
    setShifts((s.data as unknown as Shift[]) ?? []); setSwaps((w.data as unknown as Swap[]) ?? [])
  }, [])
  useEffect(() => { void load() }, [load])

  function pickTpl(id: string) {
    const t = tpls.find((x) => x.id === id)
    setF({ ...f, tpl: id, start: t?.start_time.slice(0, 5) ?? f.start, end: t?.end_time.slice(0, 5) ?? f.end, zone: t?.zone_id ?? f.zone, activity: t?.activity ?? f.activity })
  }

  async function assign(e: FormEvent) {
    e.preventDefault(); setError(null); setMsgs([])
    if (!sel.length) return setError('Vyber aspoň jedného dobrovoľníka.')
    const startIso = bratislavaToIso(f.date, f.start)
    let endIso = bratislavaToIso(f.date, f.end)
    if (new Date(endIso) <= new Date(startIso)) endIso = new Date(new Date(endIso).getTime() + 86400_000).toISOString() // zmena cez polnoc
    const out: string[] = []
    for (const id of sel) {
      const { error: er } = await supabase.from('shifts').insert({
        edition_id: edition!.id, profile_id: id, zone_id: f.zone || null, activity: f.activity || null, starts_at: startIso, ends_at: endIso,
      })
      const p = people.find((x) => x.id === id)!
      out.push(er ? `✗ ${p.last_name} ${p.first_name}: ${er.message.includes('shifts_no_overlap') ? 'prekrýva sa s inou zmenou' : er.message}` : `✓ ${p.last_name} ${p.first_name}`)
    }
    setMsgs(out); setSel([]); await load()
  }

  async function cancel(id: string) {
    await supabase.from('shifts').update({ status: 'cancelled' }).eq('id', id); await load()
  }
  async function decide(id: string, approve: boolean) {
    setError(null)
    const { error: er } = await supabase.rpc('decide_swap', { p_swap: id, p_approve: approve })
    if (er) setError(er.message.includes('shifts_no_overlap') ? 'Nový človek má v tom čase inú zmenu.' : er.message)
    await load()
  }

  return (
    <div className="space-y-5">
      <h1 className="display text-5xl">Zmeny a striedania</h1>
      <ErrorNote text={error} />

      {!!swaps.length && (
        <div className="glass-strong space-y-2 rounded-3xl p-5">
          <div className="label">Striedania na schválenie</div>
          {swaps.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3">
              <div><b>{s.from?.last_name} {s.from?.first_name}</b> → <b>{s.to?.last_name} {s.to?.first_name}</b><div className="text-sm text-white/60">{s.shifts && `${fmt(s.shifts.starts_at)} – ${fmt(s.shifts.ends_at)}`}{s.note && ` · ${s.note}`}</div></div>
              <div className="flex gap-2"><button className="btn-lime !py-2" onClick={() => void decide(s.id, true)}>Schváliť</button><button className="btn-glass !py-2" onClick={() => void decide(s.id, false)}>Zamietnuť</button></div>
            </div>
          ))}
        </div>
      )}

      <form onSubmit={assign} className="glass space-y-4 rounded-3xl p-5">
        <div className="label">Priradiť zmenu</div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label><span className="label">Šablóna</span>
            <select className="input appearance-none" value={f.tpl} onChange={(e) => pickTpl(e.target.value)}><option value="" className="text-black">—</option>{tpls.map((t) => <option key={t.id} value={t.id} className="text-black">{t.name}</option>)}</select></label>
          <label><span className="label">Deň</span><input className="input" type="date" required value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></label>
          <label><span className="label">Od</span><input className="input" type="time" required value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} /></label>
          <label><span className="label">Do</span><input className="input" type="time" required value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} /></label>
          <label><span className="label">Zóna</span>
            <select className="input appearance-none" value={f.zone} onChange={(e) => setF({ ...f, zone: e.target.value })}><option value="" className="text-black">—</option>{zones.map((z) => <option key={z.id} value={z.id} className="text-black">{z.name}</option>)}</select></label>
          <label className="sm:col-span-2"><span className="label">Činnosť</span><input className="input" value={f.activity} onChange={(e) => setF({ ...f, activity: e.target.value })} /></label>
        </div>
        <div>
          <div className="label">Dobrovoľníci ({sel.length})</div>
          <div className="grid max-h-56 gap-1 overflow-y-auto rounded-2xl bg-black/20 p-2 sm:grid-cols-2 lg:grid-cols-3">
            {people.map((p) => (
              <label key={p.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-white/10">
                <input type="checkbox" className="accent-lime" checked={sel.includes(p.id)} onChange={(e) => setSel(e.target.checked ? [...sel, p.id] : sel.filter((x) => x !== p.id))} />
                {p.last_name} {p.first_name}{ageFrom(p.birth_date) < 18 && <span className="text-amber-300">●</span>}
              </label>
            ))}
          </div>
          <p className="mt-1 text-xs text-white/50">● maloletý – server skontroluje nočnú prácu, max. dĺžku zmeny a zakázané činnosti.</p>
        </div>
        <button className="btn-primary">Priradiť</button>
        {!!msgs.length && <ul className="space-y-1 text-sm">{msgs.map((m) => <li key={m} className={m.startsWith('✓') ? 'text-lime' : 'text-red-300'}>{m}</li>)}</ul>}
      </form>

      <div className="glass overflow-x-auto rounded-3xl">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="text-xs uppercase tracking-wider text-white/50"><tr><th className="p-4">Dobrovoľník</th><th>Od</th><th>Do</th><th>Zóna</th><th>Činnosť</th><th /></tr></thead>
          <tbody>
            {shifts.map((s) => (
              <tr key={s.id} className="border-t border-white/10">
                <td className="p-4 font-semibold">{s.profiles?.last_name} {s.profiles?.first_name}</td><td>{fmt(s.starts_at)}</td><td>{fmt(s.ends_at)}</td><td>{s.zones?.name ?? '—'}</td><td>{s.activity ?? '—'}</td>
                <td className="pr-4 text-right"><button className="rounded-lg bg-white/10 px-3 py-1 hover:text-red-300" onClick={() => void cancel(s.id)}>Zrušiť</button></td>
              </tr>
            ))}
            {!shifts.length && <tr><td className="p-6 text-white/50" colSpan={6}>Zatiaľ žiadne zmeny.</td></tr>}
          </tbody>
        </table>
      </div>
      <Pill>Konflikty (prekrývanie zmien) a pravidlá pre maloletých vynucuje databáza.</Pill>
    </div>
  )
}
