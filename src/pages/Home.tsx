import { Link } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { fmtDay, fmtTime, useData } from '../lib/useData'
import { Card, LiveDot, Pill } from '../components/ui'
import { EDITION_STATUS_LABEL, ROLE_LABEL } from '../lib/types'
import WeatherCard from '../components/WeatherCard'
import { useRealtime } from '../lib/realtime'

interface Ann { id: string; title: string; body: string; severity: string; created_at: string }

interface Shift { id: string; starts_at: string; ends_at: string; activity: string | null; zones: { name: string } | null }
interface Prog { id: string; title: string; starts_at: string; ends_at: string; venues: { name: string } | null }
interface Open { id: string; title: string; priority: string; due_at: string | null }

export default function Home() {
  const { profile, edition } = useAuth()
  const now = new Date().toISOString()

  const shifts = useData<Shift[]>('my-shifts', async () => {
    const { data, error } = await supabase.from('shifts').select('id,starts_at,ends_at,activity,zones(name)')
      .eq('profile_id', profile!.id).neq('status', 'cancelled').gte('ends_at', now).order('starts_at').limit(5)
    if (error) throw error
    return (data as unknown as Shift[]) ?? []
  })
  const program = useData<Prog[]>('program-next', async () => {
    const { data, error } = await supabase.from('program_items').select('id,title,starts_at,ends_at,venues(name)')
      .gte('ends_at', now).order('starts_at').limit(4)
    if (error) throw error
    return (data as unknown as Prog[]) ?? []
  })
  const tasks = useData<Open[]>('my-open-tasks', async () => {
    const { data, error } = await supabase.from('tasks').select('id,title,priority,due_at')
      .eq('assignee_id', profile!.id).in('status', ['todo', 'in_progress']).order('due_at', { nullsFirst: false }).limit(3)
    if (error) throw error
    return data ?? []
  })

  const urgent = useData<Ann[]>('home-urgent', async () => {
    const since = new Date(Date.now() - 12 * 3600_000).toISOString()
    const { data, error } = await supabase.from('announcements').select('id,title,body,severity,created_at').in('severity', ['important', 'urgent']).gte('created_at', since).order('created_at', { ascending: false }).limit(2)
    if (error) throw error
    return (data as Ann[]) ?? []
  })
  useRealtime(['announcements', 'shifts', 'program_items'], () => { void urgent.reload(); void shifts.reload(); void program.reload() })

  if (!profile || !edition) return null
  const live = edition.status === 'active'
  const cur = shifts.data?.find((s) => new Date(s.starts_at) <= new Date() && new Date(s.ends_at) >= new Date())
  const next = cur ?? shifts.data?.[0]

  return (
    <div className="space-y-4">
      <header className="animate-rise">
        <div className="mb-2 flex items-center gap-2">
          {live ? <LiveDot /> : <Pill>{EDITION_STATUS_LABEL[edition.status]}</Pill>}
          {shifts.offline && <Pill tone="warn">Offline</Pill>}
        </div>
        <h1 className="display text-6xl text-white">Ahoj,<br /><span className="text-lime">{profile.first_name}</span></h1>
        <p className="mt-3 text-white/70">{edition.name} · {ROLE_LABEL[profile.role]}</p>
      </header>

      {urgent.data?.map((a) => (
        <Link to="/chat" key={a.id} className={`block rounded-3xl border p-4 backdrop-blur-glass ${a.severity === 'urgent' ? 'border-red-400/50 bg-red-500/20' : 'border-amber-300/40 bg-amber-300/15'}`} role="alert">
          <div className="font-display text-2xl font-bold uppercase">{a.severity === 'urgent' ? '🚨' : '⚠️'} {a.title}</div>
          {a.body && <p className="line-clamp-2 text-sm text-white/85">{a.body}</p>}
        </Link>
      ))}

      <Card strong>
        <div className="label">{cur ? 'Práve máš zmenu' : 'Najbližšia zmena'}</div>
        {next ? (
          <>
            <div className="display text-5xl">{fmtTime(next.starts_at)} – {fmtTime(next.ends_at)}</div>
            <p className="mt-2 text-white/80">{fmtDay(next.starts_at)}{next.zones?.name && ` · ${next.zones.name}`}{next.activity && ` · ${next.activity}`}</p>
            <div className="mt-4 flex gap-2">
              <Link to="/dochadzka" className="btn-primary flex-1">{cur ? 'Dochádzka' : 'Detail'}</Link>
              <Link to="/mapa" className="btn-glass flex-1">Na mape</Link>
            </div>
          </>
        ) : <p className="text-white/70">Zatiaľ nemáš pridelenú žiadnu zmenu.</p>}
      </Card>

      <WeatherCard />

      <Card>
        <div className="mb-2 flex items-center justify-between"><div className="label !mb-0">Čo sa deje</div><Link to="/program" className="text-sm text-lime">Celý program ›</Link></div>
        <ul className="divide-y divide-white/10">
          {program.data?.map((p) => (
            <li key={p.id} className="flex items-baseline justify-between gap-3 py-2.5">
              <div><div className="font-semibold">{p.title}</div><div className="text-xs text-white/50">{p.venues?.name ?? '—'}</div></div>
              <div className="shrink-0 font-display text-xl text-lime">{fmtTime(p.starts_at)}</div>
            </li>
          ))}
          {program.data?.length === 0 && <li className="py-2 text-white/60">Program ešte nie je zverejnený.</li>}
        </ul>
      </Card>

      {!!tasks.data?.length && (
        <Card>
          <div className="mb-2 flex items-center justify-between"><div className="label !mb-0">Moje úlohy</div><Link to="/ulohy" className="text-sm text-lime">Všetky ›</Link></div>
          <ul className="space-y-2">
            {tasks.data.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3">
                <span>{t.title}</span>{(t.priority === 'urgent' || t.priority === 'high') && <Pill tone="bad">Vysoká</Pill>}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  )
}
