import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { fmtDay, fmtTime, useData } from '../lib/useData'
import { Card, ErrorNote, LiveDot } from '../components/ui'

interface Rec { id: string; check_in: string; check_out: string | null; shift_id: string | null }
interface Shift { id: string; starts_at: string; ends_at: string; zones: { name: string } | null }

function hours(a: string, b: string | null) {
  const ms = (b ? new Date(b).getTime() : Date.now()) - new Date(a).getTime()
  return Math.max(0, ms / 3_600_000)
}
const fmtH = (h: number) => `${Math.floor(h)} h ${String(Math.round((h % 1) * 60)).padStart(2, '0')} min`

export default function AttendancePage() {
  const { profile } = useAuth()
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const recs = useData<Rec[]>('attendance', async () => {
    const { data, error } = await supabase.from('attendance').select('id,check_in,check_out,shift_id').eq('profile_id', profile!.id).order('check_in', { ascending: false })
    if (error) throw error
    return data ?? []
  })
  const shifts = useData<Shift[]>('att-shifts', async () => {
    const from = new Date(Date.now() - 12 * 3600_000).toISOString()
    const { data, error } = await supabase.from('shifts').select('id,starts_at,ends_at,zones(name)').eq('profile_id', profile!.id).neq('status', 'cancelled').gte('ends_at', from).order('starts_at').limit(5)
    if (error) throw error
    return (data as unknown as Shift[]) ?? []
  })

  const open = recs.data?.find((r) => !r.check_out)
  const total = (recs.data ?? []).filter((r) => r.check_out).reduce((s, r) => s + hours(r.check_in, r.check_out), 0)

  async function act(fn: () => PromiseLike<{ error: { message: string } | null }>) {
    setBusy(true); setError(null)
    const { error: e } = await fn()
    if (e) setError(e.message)
    await recs.reload(); setBusy(false)
  }

  const now = Date.now()
  const candidate = shifts.data?.find((s) => now >= new Date(s.starts_at).getTime() - 30 * 60_000 && now <= new Date(s.ends_at).getTime())

  return (
    <div className="space-y-4">
      <h1 className="display animate-rise text-5xl">Dochádzka</h1>
      <Card strong>
        {open ? (
          <>
            <LiveDot label="V PRÁCI" />
            <div className="display mt-2 text-6xl text-lime">{fmtH(hours(open.check_in, null))}</div>
            <p className="text-white/70">Príchod o {fmtTime(open.check_in)}</p>
            <button className="btn-primary mt-4 w-full" disabled={busy} onClick={() => void act(() => supabase.rpc('check_out'))}>Odchod</button>
          </>
        ) : (
          <>
            <div className="label">Stav</div>
            <div className="display text-4xl">Nie si v práci</div>
            {candidate
              ? <button className="btn-lime mt-4 w-full" disabled={busy} onClick={() => void act(() => supabase.rpc('check_in', { p_shift: candidate.id }))}>Príchod – zmena {fmtTime(candidate.starts_at)}–{fmtTime(candidate.ends_at)}</button>
              : <p className="mt-3 text-sm text-white/60">Príchod je možný od 30 minút pred začiatkom tvojej zmeny.</p>}
          </>
        )}
      </Card>
      <ErrorNote text={error} />
      <Card><div className="label">Odpracované spolu</div><div className="display text-4xl">{fmtH(total)}</div></Card>
      <section className="space-y-2">
        <h2 className="label">História</h2>
        {recs.data?.filter((r) => r.check_out).map((r) => (
          <Card key={r.id} className="!p-4">
            <div className="flex justify-between"><span className="capitalize">{fmtDay(r.check_in)}</span><b>{fmtH(hours(r.check_in, r.check_out))}</b></div>
            <div className="text-sm text-white/60">{fmtTime(r.check_in)} – {fmtTime(r.check_out!)}</div>
          </Card>
        ))}
        {!recs.data?.some((r) => r.check_out) && <p className="text-sm text-white/50">Zatiaľ žiadne záznamy.</p>}
      </section>
    </div>
  )
}
