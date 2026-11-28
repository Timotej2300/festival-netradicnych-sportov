import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { callFunction, supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { useRealtime } from '../../lib/realtime'
import FestivalMap, { type MapMarker } from '../../components/FestivalMap'
import { ErrorNote, LiveDot, Pill } from '../../components/ui'
import { CATEGORIES, INC_STATUS, PRIORITIES } from '../IncidentsPage'

interface Summary { on_duty: number; planned_now: number; missing: number; incidents_open: number; incidents_critical: number; sos_active: number; zones: { id: string; name: string; capacity: number | null; on_duty: number }[] }
interface Sos { id: string; status: string; lat: number | null; lng: number | null; created_at: string; escalated_at: string | null; acknowledged_at: string | null; profiles: { first_name: string; last_name: string; phone: string | null } | null }
interface Inc { id: string; category: string; priority: string; status: string; title: string; created_at: string; assignee_id: string | null }
interface Loc { profile_id: string; lat: number; lng: number; updated_at: string; profiles: { first_name: string; last_name: string } | null }
interface Missing { id: string; ends_at: string; starts_at: string; profiles: { first_name: string; last_name: string } | null }
interface Pt { id: string; name: string; lat: number | null; lng: number | null }
interface Prog { id: string; title: string; starts_at: string; status: string }

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString('sk-SK', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Bratislava' })
const ago = (iso: string, now: number) => { const s = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 1000)); return s < 90 ? `${s} s` : `${Math.floor(s / 60)} min` }

export default function AdminLive() {
  const { edition, profile } = useAuth()
  const [sum, setSum] = useState<Summary | null>(null)
  const [sos, setSos] = useState<Sos[]>([])
  const [incs, setIncs] = useState<Inc[]>([])
  const [locs, setLocs] = useState<Loc[]>([])
  const [missing, setMissing] = useState<Missing[]>([])
  const [places, setPlaces] = useState<{ zones: Pt[]; venues: Pt[]; points: Pt[] }>({ zones: [], venues: [], points: [] })
  const [prog, setProg] = useState<Prog[]>([])
  const [now, setNow] = useState(Date.now())
  const [sound, setSound] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const known = useRef<Set<string>>(new Set())
  const audio = useRef<AudioContext | null>(null)

  const load = useCallback(async () => {
    const nowIso = new Date().toISOString()
    const dayStart = new Date(); dayStart.setHours(0, 0, 0, 0)
    const [s, a, i, l, m, z, v, p, pr] = await Promise.all([
      supabase.rpc('live_summary'),
      supabase.from('sos_alerts').select('id,status,lat,lng,created_at,escalated_at,acknowledged_at,profiles!sos_alerts_profile_id_fkey(first_name,last_name,phone)').in('status', ['new', 'acknowledged']).order('created_at'),
      supabase.from('incidents').select('id,category,priority,status,title,created_at,assignee_id').not('status', 'in', '(resolved,closed)').order('created_at', { ascending: false }).limit(20),
      supabase.from('live_locations').select('profile_id,lat,lng,updated_at,profiles(first_name,last_name)'),
      supabase.from('shifts').select('id,starts_at,ends_at,profile_id,profiles!shifts_profile_id_fkey(first_name,last_name)').eq('status', 'planned').lte('starts_at', nowIso).gte('ends_at', nowIso),
      supabase.from('zones').select('id,name,lat,lng'), supabase.from('venues').select('id,name,lat,lng'), supabase.from('map_points').select('id,name,lat,lng'),
      supabase.from('program_items').select('id,title,starts_at,status').gte('starts_at', dayStart.toISOString()).order('starts_at').limit(12),
    ])
    if (s.data) setSum(s.data as Summary)
    setSos((a.data as unknown as Sos[]) ?? []); setIncs((i.data as Inc[]) ?? []); setLocs((l.data as unknown as Loc[]) ?? [])
    setPlaces({ zones: (z.data as Pt[]) ?? [], venues: (v.data as Pt[]) ?? [], points: (p.data as Pt[]) ?? [] })
    setProg((pr.data as Prog[]) ?? [])
    // kto má práve zmenu, ale nie je v práci
    const shifts = (m.data as unknown as (Missing & { profile_id: string })[]) ?? []
    const { data: open } = await supabase.from('attendance').select('profile_id').is('check_out', null)
    const inWork = new Set((open ?? []).map((o) => o.profile_id as string))
    setMissing(shifts.filter((x) => !inWork.has(x.profile_id)))
  }, [])

  useEffect(() => { void load() }, [load])
  useRealtime(['sos_alerts', 'incidents', 'attendance', 'live_locations', 'shifts', 'program_items'], () => void load())
  useEffect(() => { const t = setInterval(() => { setNow(Date.now()); void load() }, 30_000); return () => clearInterval(t) }, [load])
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [])

  function beep() {
    const ctx = audio.current
    if (!ctx) return
    ;[0, 0.35, 0.7].forEach((d) => {
      const o = ctx.createOscillator(), g = ctx.createGain()
      o.type = 'square'; o.frequency.value = 880; g.gain.value = 0.15
      o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + d); o.stop(ctx.currentTime + d + 0.25)
    })
  }
  // nový SOS poplach -> zvuk + vibrácia
  useEffect(() => {
    const fresh = sos.filter((s) => s.status === 'new' && !known.current.has(s.id))
    sos.forEach((s) => known.current.add(s.id))
    if (fresh.length && known.current.size > fresh.length - 1) { if (sound) beep(); navigator.vibrate?.([300, 100, 300]) }
  }, [sos, sound])

  function enableSound() { audio.current ??= new AudioContext(); void audio.current.resume(); setSound(true); beep() }

  async function act(fn: () => PromiseLike<{ error: { message: string } | null }>) {
    setError(null); const { error: e } = await fn(); if (e) setError(e.message); await load()
  }

  const markers = useMemo<MapMarker[]>(() => {
    const ok = (r: Pt): r is Pt & { lat: number; lng: number } => r.lat != null && r.lng != null
    return [
      ...places.zones.filter(ok).map((r) => ({ id: 'z' + r.id, lat: r.lat, lng: r.lng, label: r.name, kind: 'zone' as const, sub: 'Zóna' })),
      ...places.venues.filter(ok).map((r) => ({ id: 'v' + r.id, lat: r.lat, lng: r.lng, label: r.name, kind: 'venue' as const, sub: 'Športovisko' })),
      ...places.points.filter(ok).map((r) => ({ id: 'p' + r.id, lat: r.lat, lng: r.lng, label: r.name, kind: 'point' as const })),
      ...locs.map((l) => ({ id: 'l' + l.profile_id, lat: l.lat, lng: l.lng, label: `${l.profiles?.first_name} ${l.profiles?.last_name}`, sub: `pred ${ago(l.updated_at, now)}`, kind: 'volunteer' as const })),
      ...sos.filter((s) => s.lat != null && s.lng != null).map((s) => ({ id: 's' + s.id, lat: s.lat!, lng: s.lng!, label: `SOS: ${s.profiles?.first_name} ${s.profiles?.last_name}`, sub: `pred ${ago(s.created_at, now)}`, kind: 'sos' as const })),
    ]
  }, [places, locs, sos, now])

  const center: [number, number] = edition?.map_center_lat != null && edition?.map_center_lng != null ? [edition.map_center_lat, edition.map_center_lng] : [48.7, 19.7]

  // ---- Hromadný oznam ----
  const [bc, setBc] = useState({ title: '', body: '', severity: 'info', audience: 'all', target: '' })
  const [targets, setTargets] = useState<{ teams: { id: string; name: string }[]; zones: { id: string; name: string }[] }>({ teams: [], zones: [] })
  useEffect(() => {
    void Promise.all([supabase.from('teams').select('id,name').order('name'), supabase.from('zones').select('id,name').order('name')]).then(([t, z]) => setTargets({ teams: t.data ?? [], zones: z.data ?? [] }))
  }, [])
  const [sentMsg, setSentMsg] = useState<string | null>(null)
  async function broadcast(e: FormEvent) {
    e.preventDefault(); setError(null); setSentMsg(null)
    const { data, error: er } = await supabase.from('announcements').insert({
      edition_id: profile!.edition_id, title: bc.title, body: bc.body, severity: bc.severity, audience: bc.audience, created_by: profile!.id,
      team_id: bc.audience === 'team' ? bc.target : null, zone_id: bc.audience === 'zone' ? bc.target : null,
    }).select('id').single()
    if (er) return setError(er.message)
    try { const r = await callFunction<{ sent: number }>('notify', { type: 'announcement', id: data.id }); setSentMsg(`Oznam zverejnený, push odoslaný na ${r.sent} zariadení.`) }
    catch { setSentMsg('Oznam je zverejnený v appke (push sa nepodarilo odoslať).') }
    setBc({ ...bc, title: '', body: '' })
  }

  const setProgStatus = (id: string, status: string) => act(() => supabase.from('program_items').update({ status, status_note: status === 'cancelled' ? 'Zrušené organizátormi' : status === 'delayed' ? 'Posunuté organizátormi' : null }).eq('id', id))

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3"><h1 className="display text-5xl">LIVE centrum</h1><LiveDot /></div>
        <button className={sound ? 'btn-glass' : 'btn-lime'} onClick={enableSound}>{sound ? '🔔 Zvuk zapnutý' : '🔕 Zapnúť zvuk SOS'}</button>
      </div>
      <ErrorNote text={error} />

      {/* SOS panel */}
      {sos.length > 0 && (
        <div className="space-y-2">
          {sos.map((s) => {
            const late = s.status === 'new' && (s.escalated_at || now - new Date(s.created_at).getTime() > 60_000)
            return (
              <div key={s.id} className={`rounded-3xl border-2 p-4 backdrop-blur-glass ${s.status === 'new' ? `border-red-500 bg-red-600/30 ${late ? 'animate-pulse' : ''}` : 'border-amber-300/60 bg-amber-300/15'}`} role="alert">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div><div className="font-display text-3xl font-extrabold uppercase">🆘 {s.profiles?.first_name} {s.profiles?.last_name}</div>
                    <div className="text-sm text-white/80">pred {ago(s.created_at, now)} · {s.status === 'new' ? (late ? 'NEPOTVRDENÉ' : 'nové') : 'prijaté'}{s.profiles?.phone && <> · <a className="underline" href={`tel:${s.profiles.phone}`}>{s.profiles.phone}</a></>}{s.lat != null && <> · <a className="underline" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${s.lat}&mlon=${s.lng}#map=19/${s.lat}/${s.lng}`}>poloha</a></>}</div></div>
                  <div className="flex gap-2">
                    {s.status === 'new' && <button className="btn-lime !py-2" onClick={() => void act(() => supabase.rpc('ack_sos', { p_id: s.id }))}>Prijať</button>}
                    <button className="btn-glass !py-2" onClick={() => void act(() => supabase.rpc('resolve_sos', { p_id: s.id, p_false_alarm: false }))}>Vyriešené</button>
                    <button className="btn-glass !py-2" onClick={() => void act(() => supabase.rpc('resolve_sos', { p_id: s.id, p_false_alarm: true }))}>Falošný poplach</button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Čísla */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {[
          { n: sum?.on_duty ?? '—', l: 'V práci' }, { n: sum?.planned_now ?? '—', l: 'Zmeny teraz' },
          { n: sum?.missing ?? '—', l: 'Chýbajú', bad: (sum?.missing ?? 0) > 0 }, { n: sum?.incidents_open ?? '—', l: 'Otvorené incidenty', bad: (sum?.incidents_critical ?? 0) > 0 },
          { n: sum?.sos_active ?? '—', l: 'Aktívne SOS', bad: (sum?.sos_active ?? 0) > 0 },
        ].map((t) => <div key={t.l} className={`glass-strong rounded-3xl p-4 ${t.bad ? '!border-red-400/60' : ''}`}><div className={`display text-6xl ${t.bad ? 'text-red-300' : 'text-lime'}`}>{t.n}</div><div className="label mt-1">{t.l}</div></div>)}
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <div className="glass-strong overflow-hidden rounded-3xl xl:col-span-2">
          <div className="h-[460px]"><FestivalMap center={center} zoom={edition?.map_zoom ?? 16} markers={markers} /></div>
          <div className="flex flex-wrap gap-3 p-3 text-xs text-white/60"><span>🟠 zóna</span><span>🟢 športovisko</span><span>🔵 bod</span><span>🟣 dobrovoľník (zdieľa polohu)</span><span>🔴 SOS</span></div>
        </div>

        <div className="space-y-5">
          <div className="glass rounded-3xl p-4">
            <div className="label">Obsadenosť zón</div>
            <ul className="space-y-3">
              {sum?.zones.map((z) => { const pct = z.capacity ? Math.min(100, (z.on_duty / z.capacity) * 100) : 0; return (
                <li key={z.id}><div className="flex justify-between text-sm"><span>{z.name}</span><b>{z.on_duty}{z.capacity ? ` / ${z.capacity}` : ''}</b></div>
                  {z.capacity ? <div className="mt-1 h-2 overflow-hidden rounded-full bg-white/10"><div className={`h-full rounded-full ${pct >= 100 ? 'bg-lime' : 'bg-flame'}`} style={{ width: `${pct}%` }} /></div> : null}</li>
              ) })}
              {!sum?.zones.length && <li className="text-sm text-white/50">Žiadne zóny.</li>}
            </ul>
          </div>
          <div className="glass rounded-3xl p-4">
            <div className="label">Chýbajú na zmene ({missing.length})</div>
            <ul className="space-y-1 text-sm">{missing.map((m) => <li key={m.id} className="flex justify-between"><span>{m.profiles?.last_name} {m.profiles?.first_name}</span><span className="text-white/50">od {hhmm(m.starts_at)}</span></li>)}{!missing.length && <li className="text-white/50">Všetci sú na pozíciách.</li>}</ul>
          </div>
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        {/* Incidenty */}
        <div className="glass rounded-3xl p-4">
          <div className="mb-2 flex items-center justify-between"><div className="label !mb-0">Otvorené incidenty</div><a className="text-sm text-lime" href="/admin/incidenty">Všetky ›</a></div>
          <ul className="divide-y divide-white/10">
            {incs.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div><div className="font-semibold">{i.title}</div><div className="text-xs text-white/50">{CATEGORIES[i.category]} · {INC_STATUS[i.status]} · pred {ago(i.created_at, now)}</div></div>
                <div className="flex items-center gap-2"><Pill tone={PRIORITIES[i.priority].t}>{PRIORITIES[i.priority].l}</Pill>
                  {!i.assignee_id && <button className="rounded-lg bg-lime px-3 py-1 text-sm font-semibold text-ink" onClick={() => void act(() => supabase.from('incidents').update({ assignee_id: profile!.id }).eq('id', i.id))}>Beriem</button>}</div>
              </li>
            ))}
            {!incs.length && <li className="py-3 text-white/50">Žiadne otvorené incidenty.</li>}
          </ul>
        </div>

        {/* Hromadný oznam */}
        <form onSubmit={broadcast} className="glass space-y-3 rounded-3xl p-4">
          <div className="label">Hromadný oznam</div>
          <input className="input" placeholder="Nadpis" required value={bc.title} onChange={(e) => setBc({ ...bc, title: e.target.value })} />
          <textarea className="input min-h-20" placeholder="Text (nepovinné)" value={bc.body} onChange={(e) => setBc({ ...bc, body: e.target.value })} />
          <div className="grid grid-cols-2 gap-2">
            <select className="input appearance-none" value={bc.severity} onChange={(e) => setBc({ ...bc, severity: e.target.value })}><option value="info" className="text-black">Informácia</option><option value="important" className="text-black">Dôležité</option><option value="urgent" className="text-black">Urgentné</option></select>
            <select className="input appearance-none" value={bc.audience} onChange={(e) => setBc({ ...bc, audience: e.target.value, target: '' })}><option value="all" className="text-black">Všetci</option><option value="volunteers" className="text-black">Dobrovoľníci</option><option value="team" className="text-black">Tím</option><option value="zone" className="text-black">Zóna</option></select>
          </div>
          {(bc.audience === 'team' || bc.audience === 'zone') && (
            <select className="input appearance-none" required value={bc.target} onChange={(e) => setBc({ ...bc, target: e.target.value })}><option value="" className="text-black">Vyber…</option>{(bc.audience === 'team' ? targets.teams : targets.zones).map((t) => <option key={t.id} value={t.id} className="text-black">{t.name}</option>)}</select>
          )}
          <button className="btn-primary w-full">Odoslať oznam</button>
          {sentMsg && <p className="text-sm text-lime">{sentMsg}</p>}
        </form>
      </div>

      {/* Program – rýchle zásahy (počasie) */}
      <div className="glass rounded-3xl p-4">
        <div className="label">Program dnes – rýchle zásahy</div>
        <ul className="divide-y divide-white/10">
          {prog.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <span><b className="font-display text-xl text-lime">{hhmm(p.starts_at)}</b> {p.title} {p.status !== 'scheduled' && <Pill tone="warn">{p.status === 'cancelled' ? 'Zrušené' : p.status === 'delayed' ? 'Posunuté' : 'Presunuté'}</Pill>}</span>
              <span className="flex gap-2 text-sm">
                <button className="rounded-lg bg-white/10 px-3 py-1" onClick={() => void setProgStatus(p.id, 'delayed')}>Posunúť</button>
                <button className="rounded-lg bg-white/10 px-3 py-1" onClick={() => void setProgStatus(p.id, 'cancelled')}>Zrušiť</button>
                {p.status !== 'scheduled' && <button className="rounded-lg bg-lime px-3 py-1 font-semibold text-ink" onClick={() => void setProgStatus(p.id, 'scheduled')}>Obnoviť</button>}
              </span>
            </li>
          ))}
          {!prog.length && <li className="py-3 text-white/50">Dnes nie je v programe nič ďalšie.</li>}
        </ul>
      </div>
    </div>
  )
}
