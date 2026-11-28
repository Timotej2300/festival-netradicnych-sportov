import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useRealtime } from '../../lib/realtime'
import { ErrorNote, Pill } from '../../components/ui'
import { CATEGORIES, INC_STATUS, PRIORITIES } from '../IncidentsPage'

interface Inc { id: string; category: string; priority: string; status: string; title: string; description: string | null; created_at: string; resolved_at: string | null; resolution: string | null; assignee_id: string | null; lat: number | null; lng: number | null; reporter: { first_name: string; last_name: string; phone: string | null } | null; zones: { name: string } | null }
interface Ev { id: number; kind: string; body: string | null; created_at: string; actor_id: string | null }
interface P { id: string; first_name: string; last_name: string }

const fmt = (iso: string) => new Date(iso).toLocaleString('sk-SK', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Bratislava' })

export default function AdminIncidents() {
  const [rows, setRows] = useState<Inc[]>([])
  const [people, setPeople] = useState<P[]>([])
  const [filter, setFilter] = useState<'open' | 'all' | 'done'>('open')
  const [sel, setSel] = useState<string | null>(null)
  const [events, setEvents] = useState<Ev[]>([])
  const [note, setNote] = useState('')
  const [resolution, setResolution] = useState('')
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const [i, p] = await Promise.all([
      supabase.from('incidents').select('id,category,priority,status,title,description,created_at,resolved_at,resolution,assignee_id,lat,lng,reporter:profiles!incidents_reporter_id_fkey(first_name,last_name,phone),zones(name)').order('created_at', { ascending: false }).limit(300),
      supabase.from('profiles').select('id,first_name,last_name').eq('status', 'active').order('last_name'),
    ])
    setRows((i.data as unknown as Inc[]) ?? []); setPeople((p.data as P[]) ?? [])
  }, [])
  useEffect(() => { void load() }, [load])
  useRealtime('incidents', () => void load())

  const loadEv = useCallback(async (id: string) => {
    const { data } = await supabase.from('incident_events').select('id,kind,body,created_at,actor_id').eq('incident_id', id).order('id')
    setEvents((data as Ev[]) ?? [])
  }, [])
  useEffect(() => { if (sel) { void loadEv(sel); setResolution(rows.find((r) => r.id === sel)?.resolution ?? '') } }, [sel, loadEv, rows])
  useRealtime('incident_events', () => { if (sel) void loadEv(sel) })

  async function patch(id: string, values: Record<string, unknown>) {
    setError(null)
    const { error: e } = await supabase.from('incidents').update(values).eq('id', id)
    if (e) setError(e.message); await load(); if (sel) await loadEv(sel)
  }
  async function addNote() {
    if (!sel || !note.trim()) return
    const { error: e } = await supabase.rpc('add_incident_note', { p_incident: sel, p_body: note })
    if (e) setError(e.message); else { setNote(''); await loadEv(sel) }
  }

  const shown = rows.filter((r) => filter === 'all' || (filter === 'open' ? !['resolved', 'closed'].includes(r.status) : ['resolved', 'closed'].includes(r.status)))
  const cur = rows.find((r) => r.id === sel)
  const name = (id: string | null) => { const p = people.find((x) => x.id === id); return p ? `${p.last_name} ${p.first_name}` : '—' }
  const evText = (e: Ev) => e.kind === 'assignee' ? `Pridelené: ${name(e.body === 'nikto' ? null : e.body)}` : e.kind === 'status' ? `Stav: ${(e.body ?? '').replace(/\b(new|assigned|in_progress|resolved|closed)\b/g, (m) => INC_STATUS[m])}` : e.kind === 'priority' ? `Priorita: ${(e.body ?? '').replace(/\b(low|normal|high|critical)\b/g, (m) => PRIORITIES[m].l)}` : e.kind === 'created' ? 'Nahlásené' : (e.body ?? '')

  return (
    <div className="space-y-5">
      <h1 className="display text-5xl">Incidenty a problémy</h1>
      <ErrorNote text={error} />
      <div className="flex gap-2">{(['open', 'done', 'all'] as const).map((f) => <button key={f} onClick={() => setFilter(f)} className={`rounded-full px-4 py-2 text-sm font-semibold ${filter === f ? 'bg-lime text-ink' : 'glass'}`}>{f === 'open' ? 'Otvorené' : f === 'done' ? 'Vyriešené' : 'Všetky'}</button>)}</div>

      <div className="grid gap-5 xl:grid-cols-5">
        <div className="glass overflow-x-auto rounded-3xl xl:col-span-3">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="text-xs uppercase tracking-wider text-white/50"><tr><th className="p-4">Incident</th><th>Priorita</th><th>Stav</th><th>Rieši</th><th>Čas</th></tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} onClick={() => setSel(r.id)} className={`cursor-pointer border-t border-white/10 hover:bg-white/5 ${sel === r.id ? 'bg-white/10' : ''}`}>
                  <td className="p-4"><div className="font-semibold">{r.title}</div><div className="text-xs text-white/50">{CATEGORIES[r.category]}{r.zones?.name && ` · ${r.zones.name}`}</div></td>
                  <td><Pill tone={PRIORITIES[r.priority].t}>{PRIORITIES[r.priority].l}</Pill></td><td>{INC_STATUS[r.status]}</td><td>{name(r.assignee_id)}</td><td className="text-white/60">{fmt(r.created_at)}</td>
                </tr>
              ))}
              {!shown.length && <tr><td className="p-6 text-white/50" colSpan={5}>Žiadne incidenty.</td></tr>}
            </tbody>
          </table>
        </div>

        <div className="xl:col-span-2">
          {cur ? (
            <div className="glass-strong space-y-4 rounded-3xl p-5">
              <div><div className="display text-3xl">{cur.title}</div><div className="text-sm text-white/60">{CATEGORIES[cur.category]} · nahlásil/a {cur.reporter?.first_name} {cur.reporter?.last_name}{cur.reporter?.phone && <> · <a className="underline" href={`tel:${cur.reporter.phone}`}>{cur.reporter.phone}</a></>}</div>
                {cur.lat != null && <a className="text-sm text-lime underline" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${cur.lat}&mlon=${cur.lng}#map=19/${cur.lat}/${cur.lng}`}>Zobraziť polohu</a>}</div>
              {cur.description && <p className="whitespace-pre-wrap text-white/85">{cur.description}</p>}
              <div className="grid grid-cols-2 gap-2">
                <label><span className="label">Stav</span><select className="input appearance-none" value={cur.status} onChange={(e) => void patch(cur.id, { status: e.target.value })}>{Object.entries(INC_STATUS).map(([k, v]) => <option key={k} value={k} className="text-black">{v}</option>)}</select></label>
                <label><span className="label">Priorita</span><select className="input appearance-none" value={cur.priority} onChange={(e) => void patch(cur.id, { priority: e.target.value })}>{Object.entries(PRIORITIES).map(([k, v]) => <option key={k} value={k} className="text-black">{v.l}</option>)}</select></label>
                <label className="col-span-2"><span className="label">Rieši</span><select className="input appearance-none" value={cur.assignee_id ?? ''} onChange={(e) => void patch(cur.id, { assignee_id: e.target.value || null })}><option value="" className="text-black">—</option>{people.map((p) => <option key={p.id} value={p.id} className="text-black">{p.last_name} {p.first_name}</option>)}</select></label>
              </div>
              <div className="flex gap-2"><input className="input" placeholder="Riešenie / záver" value={resolution} onChange={(e) => setResolution(e.target.value)} /><button className="btn-lime shrink-0" onClick={() => void patch(cur.id, { resolution, status: 'resolved' })}>Vyriešiť</button></div>
              <div className="space-y-1 border-t border-white/10 pt-3 text-sm">
                {events.map((e) => <div key={e.id}><span className="text-white/50">{fmt(e.created_at)}{e.kind === 'note' && ` · ${name(e.actor_id)}`}</span> {evText(e)}</div>)}
              </div>
              <div className="flex gap-2"><input className="input" placeholder="Poznámka do histórie" value={note} onChange={(e) => setNote(e.target.value)} /><button className="btn-glass shrink-0" onClick={() => void addNote()}>Pridať</button></div>
            </div>
          ) : <div className="glass rounded-3xl p-6 text-white/60">Vyber incident zo zoznamu.</div>}
        </div>
      </div>
    </div>
  )
}
