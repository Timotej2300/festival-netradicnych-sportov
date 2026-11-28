import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { dayKey, fmtDay, fmtTime, useData } from '../lib/useData'
import { Card, ErrorNote, Pill } from '../components/ui'
import { useRealtime } from '../lib/realtime'

interface Prog { id: string; title: string; description: string | null; starts_at: string; ends_at: string; status: string; status_note: string | null; venues: { name: string } | null }
const PST: Record<string, { l: string; t: 'warn' | 'bad' | 'neutral' }> = { delayed: { l: 'Posunuté', t: 'warn' }, moved: { l: 'Presunuté', t: 'warn' }, cancelled: { l: 'Zrušené', t: 'bad' }, scheduled: { l: '', t: 'neutral' } }
interface Shift { id: string; starts_at: string; ends_at: string; activity: string | null; note: string | null; zones: { name: string } | null }
interface Swap { id: string; shift_id: string; status: string; to_profile: string | null }
interface OpenSwap { swap_id: string; starts_at: string; ends_at: string; zone_name: string | null; activity: string | null; from_name: string; note: string | null }

function ProgramTab() {
  const { data, loading, offline, reload } = useData<Prog[]>('program', async () => {
    const { data, error } = await supabase.from('program_items').select('id,title,description,starts_at,ends_at,status,status_note,venues(name)').order('starts_at')
    if (error) throw error
    return (data as unknown as Prog[]) ?? []
  })
  useRealtime('program_items', () => void reload())
  if (loading && !data) return <p className="text-white/60">Načítavam…</p>
  const days = new Map<string, Prog[]>()
  data?.forEach((p) => { const k = dayKey(p.starts_at); days.set(k, [...(days.get(k) ?? []), p]) })
  return (
    <div className="space-y-5">
      {offline && <Pill tone="warn">Offline – posledná uložená verzia</Pill>}
      {[...days.entries()].map(([k, items]) => (
        <section key={k}>
          <h2 className="display mb-2 text-3xl capitalize text-lime">{fmtDay(items[0].starts_at)}</h2>
          <div className="space-y-2">
            {items.map((p) => (
              <Card key={p.id} className={`!p-4 ${p.status === 'cancelled' ? 'opacity-60' : ''}`}>
                <div className="flex items-baseline justify-between gap-3">
                  <div className={`font-semibold ${p.status === 'cancelled' ? 'line-through' : ''}`}>{p.title}{p.status !== 'scheduled' && <span className="ml-2"><Pill tone={PST[p.status].t}>{PST[p.status].l}</Pill></span>}</div>
                  <div className="shrink-0 font-display text-xl">{fmtTime(p.starts_at)}–{fmtTime(p.ends_at)}</div>
                </div>
                <div className="text-sm text-white/60">{p.venues?.name ?? '—'}</div>
                {p.status_note && <p className="mt-1 text-sm text-amber-200">{p.status_note}</p>}
                {p.description && <p className="mt-1 text-sm text-white/80">{p.description}</p>}
              </Card>
            ))}
          </div>
        </section>
      ))}
      {days.size === 0 && <Card>Program ešte nie je zverejnený.</Card>}
    </div>
  )
}

function ShiftsTab() {
  const { profile } = useAuth()
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<Record<string, string>>({})

  const shifts = useData<Shift[]>('my-shifts-all', async () => {
    const { data, error } = await supabase.from('shifts').select('id,starts_at,ends_at,activity,note,zones(name)')
      .eq('profile_id', profile!.id).neq('status', 'cancelled').order('starts_at')
    if (error) throw error
    return (data as unknown as Shift[]) ?? []
  })
  const swaps = useData<Swap[]>('my-swaps', async () => {
    const { data, error } = await supabase.from('shift_swaps').select('id,shift_id,status,to_profile').eq('from_profile', profile!.id).in('status', ['open', 'accepted'])
    if (error) throw error
    return data ?? []
  })
  const open = useData<OpenSwap[]>('open-swaps', async () => {
    const { data, error } = await supabase.rpc('open_swaps')
    if (error) throw error
    return (data as OpenSwap[]) ?? []
  })

  async function run(fn: () => PromiseLike<{ error: { message: string } | null }>) {
    setError(null)
    const { error: e } = await fn()
    if (e) setError(e.message)
    await Promise.all([shifts.reload(), swaps.reload(), open.reload()])
  }

  const swapOf = (id: string) => swaps.data?.find((s) => s.shift_id === id)
  const now = Date.now()

  return (
    <div className="space-y-5">
      <ErrorNote text={error} />
      <section className="space-y-2">
        <h2 className="label">Moje zmeny</h2>
        {shifts.data?.map((s) => {
          const sw = swapOf(s.id)
          const future = new Date(s.starts_at).getTime() > now
          return (
            <Card key={s.id} className="!p-4">
              <div className="flex items-baseline justify-between"><div className="display text-3xl">{fmtTime(s.starts_at)}–{fmtTime(s.ends_at)}</div><div className="text-sm capitalize text-white/60">{fmtDay(s.starts_at)}</div></div>
              <div className="text-sm text-white/70">{s.zones?.name ?? '—'}{s.activity && ` · ${s.activity}`}</div>
              {s.note && <p className="mt-1 text-sm text-white/60">{s.note}</p>}
              {future && !sw && (
                <div className="mt-3 flex gap-2">
                  <input className="input !py-2 text-sm" placeholder="Dôvod (nepovinné)" value={note[s.id] ?? ''} onChange={(e) => setNote({ ...note, [s.id]: e.target.value })} />
                  <button className="btn-glass shrink-0 !px-4 !py-2 text-sm" onClick={() => void run(() => supabase.from('shift_swaps').insert({ edition_id: profile!.edition_id, shift_id: s.id, from_profile: profile!.id, note: note[s.id] || null }))}>Ponúknuť</button>
                </div>
              )}
              {sw && (
                <div className="mt-3 flex items-center justify-between">
                  <Pill tone={sw.status === 'accepted' ? 'ok' : 'warn'}>{sw.status === 'accepted' ? 'Kolega prevzal – čaká na schválenie' : 'Ponúknuté kolegom'}</Pill>
                  <button className="text-sm text-white/60" onClick={() => void run(() => supabase.rpc('cancel_swap', { p_swap: sw.id }))}>Zrušiť</button>
                </div>
              )}
            </Card>
          )
        })}
        {shifts.data?.length === 0 && <Card>Zatiaľ nemáš pridelené žiadne zmeny.</Card>}
      </section>

      <section className="space-y-2">
        <h2 className="label">Ponuky od kolegov</h2>
        {open.data?.map((o) => (
          <Card key={o.swap_id} className="!p-4">
            <div className="flex items-baseline justify-between"><div className="display text-3xl">{fmtTime(o.starts_at)}–{fmtTime(o.ends_at)}</div><div className="text-sm capitalize text-white/60">{fmtDay(o.starts_at)}</div></div>
            <div className="text-sm text-white/70">{o.zone_name ?? '—'}{o.activity && ` · ${o.activity}`} · ponúka {o.from_name}</div>
            {o.note && <p className="mt-1 text-sm text-white/60">{o.note}</p>}
            <button className="btn-lime mt-3 w-full !py-2.5" onClick={() => void run(() => supabase.rpc('accept_swap', { p_swap: o.swap_id }))}>Prevziať zmenu</button>
          </Card>
        ))}
        {open.data?.length === 0 && <p className="text-sm text-white/50">Momentálne nikto nič neponúka.</p>}
        <p className="text-xs text-white/40">Každé striedanie schvaľuje organizátor. Zmenu ti môže zamietnuť aj kvôli pravidlám pre maloletých alebo prekrytiu zmien.</p>
      </section>
    </div>
  )
}

export default function ProgramPage() {
  const [tab, setTab] = useState<'program' | 'shifts'>('program')
  return (
    <div className="space-y-4">
      <h1 className="display animate-rise text-5xl">{tab === 'program' ? 'Program' : 'Zmeny'}</h1>
      <div className="glass flex gap-1 rounded-2xl p-1 text-sm font-semibold">
        {(['program', 'shifts'] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`flex-1 rounded-xl py-2 transition ${tab === t ? 'bg-white/20 text-white' : 'text-white/50'}`}>{t === 'program' ? 'Program' : 'Moje zmeny'}</button>
        ))}
      </div>
      {tab === 'program' ? <ProgramTab /> : <ShiftsTab />}
    </div>
  )
}
