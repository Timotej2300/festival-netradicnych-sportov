import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { fmtDay, fmtTime, useData } from '../lib/useData'
import { useRealtime } from '../lib/realtime'
import { Card, ErrorNote, Pill } from '../components/ui'
import { ageFrom } from '../lib/types'

interface Ann { id: string; title: string; body: string; severity: 'info' | 'important' | 'urgent'; created_at: string }
interface Chan { id: string; name: string; kind: 'general' | 'team' | 'zone' }
interface Msg { id: string; sender_id: string; sender_name: string; sender_role: string; body: string; created_at: string; hidden: boolean }

const SEV = { info: { tone: 'neutral' as const, cls: 'glass' }, important: { tone: 'warn' as const, cls: 'border border-amber-300/40 bg-amber-300/15' }, urgent: { tone: 'bad' as const, cls: 'border border-red-400/50 bg-red-500/20' } }

function Announcements() {
  const { data, offline, reload } = useData<Ann[]>('announcements', async () => {
    const { data, error } = await supabase.from('announcements').select('id,title,body,severity,created_at').order('created_at', { ascending: false }).limit(50)
    if (error) throw error
    return (data as Ann[]) ?? []
  })
  useRealtime('announcements', () => void reload())
  return (
    <div className="space-y-3">
      {offline && <Pill tone="warn">Offline – uložené oznamy</Pill>}
      {data?.map((a) => (
        <div key={a.id} className={`rounded-3xl p-4 backdrop-blur-glass animate-rise ${SEV[a.severity].cls}`}>
          <div className="flex items-start justify-between gap-3"><div className="font-display text-2xl font-bold uppercase leading-tight">{a.title}</div>{a.severity !== 'info' && <Pill tone={SEV[a.severity].tone}>{a.severity === 'urgent' ? 'Urgentné' : 'Dôležité'}</Pill>}</div>
          {a.body && <p className="mt-1 whitespace-pre-wrap text-white/85">{a.body}</p>}
          <div className="mt-2 text-xs text-white/50 capitalize">{fmtDay(a.created_at)} · {fmtTime(a.created_at)}</div>
        </div>
      ))}
      {data?.length === 0 && <Card>Zatiaľ žiadne oznamy.</Card>}
    </div>
  )
}

function Thread({ chan, onBack }: { chan: Chan; onBack: () => void }) {
  const { profile, isStaff } = useAuth()
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [reported, setReported] = useState<string[]>([])
  const end = useRef<HTMLDivElement>(null)

  const load = useCallback(async () => {
    const { data, error: e } = await supabase.rpc('channel_messages', { p_channel: chan.id, p_limit: 100 })
    if (e) setError(e.message); else setMsgs(((data as Msg[]) ?? []).slice().reverse())
  }, [chan.id])
  useEffect(() => { void load() }, [load])
  useRealtime('messages', () => void load())
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth' }) }, [msgs.length])

  const minor = profile ? ageFrom(profile.birth_date) < 18 : false
  const blocked = !isStaff && minor && chan.kind === 'general'

  async function send(e: FormEvent) {
    e.preventDefault()
    if (!text.trim() || !profile) return
    setBusy(true); setError(null)
    const { error: er } = await supabase.from('messages').insert({ edition_id: profile.edition_id, channel_id: chan.id, sender_id: profile.id, body: text })
    if (er) setError(er.message.includes('row-level security') ? 'Nemôžeš písať (možno máš dočasne zablokovaný chat).' : er.message)
    else setText('')
    setBusy(false)
  }

  async function report(id: string) {
    const { error: er } = await supabase.from('message_reports').insert({ edition_id: profile!.edition_id, message_id: id, reporter_id: profile!.id })
    if (!er || er.code === '23505') setReported([...reported, id])
  }

  return (
    <div className="flex h-[calc(100dvh-170px)] flex-col">
      <div className="mb-3 flex items-center gap-3"><button className="text-lime" onClick={onBack}>‹ Späť</button><h2 className="display text-3xl">{chan.name}</h2></div>
      <div className="glass min-h-0 flex-1 space-y-2 overflow-y-auto rounded-3xl p-3">
        {msgs.map((m) => {
          const mine = m.sender_id === profile?.id
          return (
            <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[85%] rounded-2xl px-3 py-2 ${mine ? 'bg-flame/90' : 'bg-white/15'}`}>
                {!mine && <div className="text-xs font-semibold text-lime">{m.sender_name}{(m.sender_role === 'admin' || m.sender_role === 'organizer') && ' · organizátor'}{m.sender_role === 'team_lead' && ' · vedúci'}</div>}
                <div className="whitespace-pre-wrap break-words">{m.hidden && !isStaff ? <i className="text-white/60">Správa bola skrytá moderátorom.</i> : m.body}</div>
                <div className="mt-0.5 flex items-center justify-between gap-3 text-[10px] text-white/50"><span>{fmtTime(m.created_at)}</span>{!mine && !reported.includes(m.id) && <button onClick={() => void report(m.id)} aria-label="Nahlásiť správu">Nahlásiť</button>}{reported.includes(m.id) && <span>Nahlásené</span>}</div>
              </div>
            </div>
          )
        })}
        {!msgs.length && <p className="p-4 text-center text-white/50">Zatiaľ žiadne správy.</p>}
        <div ref={end} />
      </div>
      <ErrorNote text={error} />
      {blocked ? <p className="mt-2 text-sm text-amber-300">Do všeobecného kanála môžeš iba čítať. Píš do tímového kanála.</p> : (
        <form onSubmit={send} className="mt-3 flex gap-2">
          <input className="input" maxLength={1000} placeholder="Napíš správu…" value={text} onChange={(e) => setText(e.target.value)} />
          <button className="btn-primary shrink-0" disabled={busy || !text.trim()}>Poslať</button>
        </form>
      )}
      {minor && !isStaff && <p className="mt-2 text-[11px] text-white/40">Z bezpečnostných dôvodov nemožno posielať telefónne čísla, e-maily ani odkazy. Chat moderujú organizátori.</p>}
    </div>
  )
}

export default function ChatPage() {
  const [tab, setTab] = useState<'ann' | 'chat'>('ann')
  const [open, setOpen] = useState<Chan | null>(null)
  const { data: chans } = useData<Chan[]>('channels', async () => {
    const { data, error } = await supabase.from('channels').select('id,name,kind').order('kind').order('name')
    if (error) throw error
    return (data as Chan[]) ?? []
  })

  if (open) return <Thread chan={open} onBack={() => setOpen(null)} />
  return (
    <div className="space-y-4">
      <h1 className="display animate-rise text-5xl">{tab === 'ann' ? 'Oznamy' : 'Chat'}</h1>
      <div className="glass flex gap-1 rounded-2xl p-1 text-sm font-semibold">
        {(['ann', 'chat'] as const).map((t) => <button key={t} onClick={() => setTab(t)} className={`flex-1 rounded-xl py-2 transition ${tab === t ? 'bg-white/20 text-white' : 'text-white/50'}`}>{t === 'ann' ? 'Oznamy' : 'Kanály'}</button>)}
      </div>
      {tab === 'ann' ? <Announcements /> : (
        <div className="space-y-2">
          {chans?.map((c) => (
            <button key={c.id} onClick={() => setOpen(c)} className="glass flex w-full items-center justify-between rounded-2xl p-4 text-left transition active:scale-[.98]">
              <span className="font-semibold">{c.name}</span><span className="text-lime">›</span>
            </button>
          ))}
          {chans?.length === 0 && <Card>Zatiaľ žiadne kanály.</Card>}
          <p className="text-xs text-white/40">Súkromné správy nie sú k dispozícii. Všetky kanály môžu moderovať organizátori.</p>
        </div>
      )}
    </div>
  )
}
