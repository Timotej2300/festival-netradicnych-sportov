import { useState, type FormEvent } from 'react'
import { callFunction, supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { fmtDay, fmtTime, useData } from '../lib/useData'
import { useRealtime } from '../lib/realtime'
import { Card, ErrorNote, Pill } from '../components/ui'

export const CATEGORIES: Record<string, string> = {
  injury: 'Zranenie', lost_child: 'Stratené dieťa', conflict: 'Konflikt', equipment: 'Vybavenie / porucha', safety: 'Bezpečnosť', weather: 'Počasie', lost_item: 'Stratená vec', other: 'Iné',
}
export const PRIORITIES: Record<string, { l: string; t: 'neutral' | 'warn' | 'bad' }> = {
  low: { l: 'Nízka', t: 'neutral' }, normal: { l: 'Bežná', t: 'neutral' }, high: { l: 'Vysoká', t: 'warn' }, critical: { l: 'Kritická', t: 'bad' },
}
export const INC_STATUS: Record<string, string> = { new: 'Nové', assigned: 'Pridelené', in_progress: 'Rieši sa', resolved: 'Vyriešené', closed: 'Uzavreté' }

interface Inc { id: string; category: string; priority: string; status: string; title: string; description: string | null; created_at: string; resolution: string | null }
interface Ev { id: number; kind: string; body: string | null; created_at: string }

const EV_LABEL: Record<string, string> = { created: 'Nahlásené', status: 'Zmena stavu', note: 'Poznámka', assignee: 'Pridelené', priority: 'Zmena priority' }
const prettify = (s: string) => s.replace(/\b(new|assigned|in_progress|resolved|closed)\b/g, (m) => INC_STATUS[m]).replace(/\b(low|normal|high|critical)\b/g, (m) => PRIORITIES[m].l)

function History({ id }: { id: string }) {
  const [text, setText] = useState('')
  const { data, reload } = useData<Ev[]>(`inc-ev-${id}`, async () => {
    const { data, error } = await supabase.from('incident_events').select('id,kind,body,created_at').eq('incident_id', id).order('id')
    if (error) throw error
    return (data as Ev[]) ?? []
  })
  useRealtime('incident_events', () => void reload())
  async function add(e: FormEvent) {
    e.preventDefault()
    if (!text.trim()) return
    await supabase.rpc('add_incident_note', { p_incident: id, p_body: text }); setText(''); await reload()
  }
  return (
    <div className="mt-3 space-y-2 border-t border-white/10 pt-3">
      {data?.map((e) => <div key={e.id} className="text-sm"><span className="text-white/50">{fmtTime(e.created_at)} · {EV_LABEL[e.kind] ?? e.kind}</span>{e.body && e.kind !== 'assignee' && <div>{prettify(e.body)}</div>}</div>)}
      <form onSubmit={add} className="flex gap-2"><input className="input !py-2 text-sm" placeholder="Doplniť informáciu…" value={text} onChange={(e) => setText(e.target.value)} /><button className="btn-glass !px-4 !py-2 text-sm">Pridať</button></form>
    </div>
  )
}

export default function IncidentsPage() {
  const { profile } = useAuth()
  const [f, setF] = useState({ category: 'injury', priority: 'normal', title: '', description: '' })
  const [loc, setLoc] = useState<[number, number] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [ok, setOk] = useState(false)
  const [open, setOpen] = useState<string | null>(null)

  const { data, reload } = useData<Inc[]>('my-incidents', async () => {
    const { data, error } = await supabase.from('incidents').select('id,category,priority,status,title,description,created_at,resolution').eq('reporter_id', profile!.id).order('created_at', { ascending: false }).limit(30)
    if (error) throw error
    return (data as Inc[]) ?? []
  })
  useRealtime('incidents', () => void reload())

  function locate() {
    navigator.geolocation?.getCurrentPosition((p) => setLoc([p.coords.latitude, p.coords.longitude]), () => setError('Polohu sa nepodarilo zistiť.'), { enableHighAccuracy: true, timeout: 8000 })
  }

  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError(null); setOk(false)
    const { data: id, error: er } = await supabase.rpc('report_incident', {
      p_category: f.category, p_title: f.title, p_description: f.description || null, p_zone: null, p_lat: loc?.[0] ?? null, p_lng: loc?.[1] ?? null, p_priority: f.priority,
    })
    if (er) setError(er.message)
    else { setOk(true); setF({ ...f, title: '', description: '' }); setLoc(null); void callFunction('notify', { type: 'incident', id }).catch(() => {}); await reload() }
    setBusy(false)
  }

  return (
    <div className="space-y-4">
      <h1 className="display animate-rise text-5xl">Problémy</h1>
      <Card className="!p-4"><p className="text-sm text-white/80">Pri ohrození života alebo zdravia najprv použi <b className="text-red-300">SOS</b> alebo volaj 112. Tento formulár je na ostatné hlásenia.</p></Card>

      <form onSubmit={submit} className="glass-strong space-y-3 rounded-3xl p-5">
        <label className="block"><span className="label">Čo sa stalo</span>
          <select className="input appearance-none" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{Object.entries(CATEGORIES).map(([k, v]) => <option key={k} value={k} className="text-black">{v}</option>)}</select></label>
        <label className="block"><span className="label">Naliehavosť</span>
          <select className="input appearance-none" value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })}>{Object.entries(PRIORITIES).map(([k, v]) => <option key={k} value={k} className="text-black">{v.l}</option>)}</select></label>
        <label className="block"><span className="label">Stručný popis</span><input className="input" required minLength={3} maxLength={200} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
        <label className="block"><span className="label">Podrobnosti (nepovinné)</span><textarea className="input min-h-24" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></label>
        <button type="button" className="btn-glass w-full !py-2.5 text-sm" onClick={locate}>{loc ? '📍 Poloha pridaná' : '📍 Pridať moju polohu'}</button>
        <ErrorNote text={error} />
        {ok && <p className="rounded-2xl bg-lime/15 p-3 text-sm text-lime">Hlásenie odoslané. Organizátori ho vidia.</p>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Odosielam…' : 'Odoslať hlásenie'}</button>
      </form>

      <section className="space-y-2">
        <h2 className="label">Moje hlásenia</h2>
        {data?.map((i) => (
          <Card key={i.id} className="!p-4">
            <button className="w-full text-left" onClick={() => setOpen(open === i.id ? null : i.id)}>
              <div className="flex items-start justify-between gap-3"><div className="font-semibold">{i.title}</div><Pill tone={i.status === 'resolved' || i.status === 'closed' ? 'ok' : 'warn'}>{INC_STATUS[i.status]}</Pill></div>
              <div className="text-xs text-white/50 capitalize">{CATEGORIES[i.category]} · {fmtDay(i.created_at)} {fmtTime(i.created_at)}</div>
            </button>
            {i.resolution && <p className="mt-2 text-sm text-lime">Riešenie: {i.resolution}</p>}
            {open === i.id && <History id={i.id} />}
          </Card>
        ))}
        {data?.length === 0 && <p className="text-sm text-white/50">Zatiaľ si nič nehlásil/a.</p>}
      </section>
    </div>
  )
}
