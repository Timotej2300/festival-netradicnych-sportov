import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { useRealtime } from '../../lib/realtime'
import { ErrorNote, Pill } from '../../components/ui'

interface Msg { id: string; body: string; created_at: string; hidden_at: string | null; sender_id: string; channels: { name: string } | null; sender: { first_name: string; last_name: string } | null }
interface Rep { id: string; message_id: string; reason: string | null; created_at: string; messages: { body: string; sender_id: string } | null; reporter: { first_name: string; last_name: string } | null }
interface Mute { id: string; profile_id: string; until: string | null; reason: string | null; profiles: { first_name: string; last_name: string } | null }

const fmt = (iso: string) => new Date(iso).toLocaleString('sk-SK', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Bratislava' })

export default function AdminModeration() {
  const { profile } = useAuth()
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [reps, setReps] = useState<Rep[]>([])
  const [mutes, setMutes] = useState<Mute[]>([])
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const [m, r, u] = await Promise.all([
      supabase.from('messages').select('id,body,created_at,hidden_at,sender_id,channels(name),sender:profiles!messages_sender_id_fkey(first_name,last_name)').order('created_at', { ascending: false }).limit(100),
      supabase.from('message_reports').select('id,message_id,reason,created_at,messages(body,sender_id),reporter:profiles!message_reports_reporter_id_fkey(first_name,last_name)').is('resolved_at', null).order('created_at', { ascending: false }),
      supabase.from('chat_mutes').select('id,profile_id,until,reason,profiles!chat_mutes_profile_id_fkey(first_name,last_name)').order('created_at', { ascending: false }),
    ])
    setMsgs((m.data as unknown as Msg[]) ?? []); setReps((r.data as unknown as Rep[]) ?? []); setMutes((u.data as unknown as Mute[]) ?? [])
  }, [])
  useEffect(() => { void load() }, [load])
  useRealtime(['messages', 'message_reports'], () => void load())

  async function run(fn: () => PromiseLike<{ error: { message: string } | null }>) { setError(null); const { error: e } = await fn(); if (e) setError(e.message); await load() }
  const hide = (id: string, hidden: boolean) => run(() => supabase.from('messages').update({ hidden_at: hidden ? new Date().toISOString() : null, hidden_by: hidden ? profile!.id : null }).eq('id', id))
  const mute = (pid: string, hours: number | null) => run(() => supabase.from('chat_mutes').insert({ edition_id: profile!.edition_id, profile_id: pid, until: hours ? new Date(Date.now() + hours * 3600_000).toISOString() : null, created_by: profile!.id }))
  const resolveReport = (id: string) => run(() => supabase.from('message_reports').update({ resolved_at: new Date().toISOString() }).eq('id', id))

  const active = mutes.filter((m) => !m.until || new Date(m.until) > new Date())

  return (
    <div className="space-y-5">
      <h1 className="display text-5xl">Moderácia chatu</h1>
      <ErrorNote text={error} />

      {!!reps.length && (
        <div className="glass-strong space-y-3 rounded-3xl p-5">
          <div className="label">Nahlásené správy ({reps.length})</div>
          {reps.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3">
              <div><div className="whitespace-pre-wrap">{r.messages?.body}</div><div className="text-xs text-white/50">nahlásil/a {r.reporter?.first_name} {r.reporter?.last_name} · {fmt(r.created_at)}</div></div>
              <div className="flex gap-2 text-sm">
                <button className="rounded-lg bg-lime px-3 py-1 font-semibold text-ink" onClick={() => { void hide(r.message_id, true); void resolveReport(r.id) }}>Skryť správu</button>
                {r.messages && <button className="rounded-lg bg-white/10 px-3 py-1" onClick={() => void mute(r.messages!.sender_id, 24)}>Umlčať 24 h</button>}
                <button className="rounded-lg bg-white/10 px-3 py-1" onClick={() => void resolveReport(r.id)}>Ponechať</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {!!active.length && (
        <div className="glass space-y-2 rounded-3xl p-5">
          <div className="label">Umlčaní</div>
          {active.map((m) => <div key={m.id} className="flex items-center justify-between"><span>{m.profiles?.last_name} {m.profiles?.first_name} <span className="text-xs text-white/50">{m.until ? `do ${fmt(m.until)}` : 'natrvalo'}</span></span><button className="rounded-lg bg-white/10 px-3 py-1 text-sm" onClick={() => void run(() => supabase.from('chat_mutes').delete().eq('id', m.id))}>Zrušiť</button></div>)}
        </div>
      )}

      <div className="glass overflow-x-auto rounded-3xl">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="text-xs uppercase tracking-wider text-white/50"><tr><th className="p-4">Správa</th><th>Kanál</th><th>Od</th><th>Čas</th><th /></tr></thead>
          <tbody>
            {msgs.map((m) => (
              <tr key={m.id} className="border-t border-white/10 align-top">
                <td className="max-w-md p-4"><span className={m.hidden_at ? 'text-white/40 line-through' : ''}>{m.body}</span> {m.hidden_at && <Pill tone="warn">Skrytá</Pill>}</td>
                <td className="text-white/70">{m.channels?.name}</td><td>{m.sender?.first_name} {m.sender?.last_name}</td><td className="text-white/60">{fmt(m.created_at)}</td>
                <td className="space-x-2 whitespace-nowrap pr-4 text-right"><button className="rounded-lg bg-white/10 px-3 py-1" onClick={() => void hide(m.id, !m.hidden_at)}>{m.hidden_at ? 'Zobraziť' : 'Skryť'}</button><button className="rounded-lg bg-white/10 px-3 py-1" onClick={() => void mute(m.sender_id, 24)}>Umlčať</button></td>
              </tr>
            ))}
            {!msgs.length && <tr><td className="p-6 text-white/50" colSpan={5}>Zatiaľ žiadne správy.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  )
}
