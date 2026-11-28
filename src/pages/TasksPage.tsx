import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { fmtDay, fmtTime, useData } from '../lib/useData'
import { Card, ErrorNote, Pill } from '../components/ui'

interface Task { id: string; title: string; description: string | null; priority: string; status: string; due_at: string | null; assignee_id: string | null }

const PRIO: Record<string, { l: string; t: 'neutral' | 'warn' | 'bad' }> = {
  low: { l: 'Nízka', t: 'neutral' }, normal: { l: 'Bežná', t: 'neutral' }, high: { l: 'Vysoká', t: 'warn' }, urgent: { l: 'Urgentná', t: 'bad' },
}
const NEXT: Record<string, { to: string; label: string }> = {
  todo: { to: 'in_progress', label: 'Začať' }, in_progress: { to: 'done', label: 'Hotovo' },
}

export default function TasksPage() {
  const { profile } = useAuth()
  const [error, setError] = useState<string | null>(null)
  const [showDone, setShowDone] = useState(false)
  const { data, offline, reload } = useData<Task[]>('tasks', async () => {
    const { data, error } = await supabase.from('tasks').select('id,title,description,priority,status,due_at,assignee_id')
      .neq('status', 'cancelled').order('due_at', { nullsFirst: false })
    if (error) throw error
    return data ?? []
  })

  async function setStatus(id: string, status: string) {
    setError(null)
    const { error: e } = await supabase.rpc('set_task_status', { p_task: id, p_status: status })
    if (e) setError(e.message)
    await reload()
  }

  const list = (data ?? []).filter((t) => (showDone ? t.status === 'done' : t.status !== 'done'))
  return (
    <div className="space-y-4">
      <h1 className="display animate-rise text-5xl">Úlohy</h1>
      {offline && <Pill tone="warn">Offline – zmeny stavu sa uložia až po pripojení</Pill>}
      <div className="glass flex gap-1 rounded-2xl p-1 text-sm font-semibold">
        {[false, true].map((d) => (
          <button key={String(d)} onClick={() => setShowDone(d)} className={`flex-1 rounded-xl py-2 transition ${showDone === d ? 'bg-white/20 text-white' : 'text-white/50'}`}>{d ? 'Hotové' : 'Otvorené'}</button>
        ))}
      </div>
      <ErrorNote text={error} />
      {list.map((t) => (
        <Card key={t.id} className="!p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="font-semibold">{t.title}</div>
            <Pill tone={PRIO[t.priority].t}>{PRIO[t.priority].l}</Pill>
          </div>
          {t.description && <p className="mt-1 text-sm text-white/70">{t.description}</p>}
          <div className="mt-2 flex items-center justify-between text-xs text-white/50">
            <span>{t.due_at ? `Do ${fmtDay(t.due_at)} ${fmtTime(t.due_at)}` : 'Bez termínu'}</span>
            <span>{t.assignee_id === profile?.id ? 'Pridelené mne' : 'Pre tím'}</span>
          </div>
          {NEXT[t.status] && !offline && (
            <button className="btn-lime mt-3 w-full !py-2.5" onClick={() => void setStatus(t.id, NEXT[t.status].to)}>{NEXT[t.status].label}</button>
          )}
        </Card>
      ))}
      {list.length === 0 && <Card>{showDone ? 'Zatiaľ nič hotové.' : 'Žiadne otvorené úlohy.'}</Card>}
    </div>
  )
}
