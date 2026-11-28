import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { Pill, ErrorNote } from '../../components/ui'
import { ROLE_LABEL, ageFrom, type AppRole, type Profile, type ProfileStatus, type Team } from '../../lib/types'

const STATUS_TONE: Record<ProfileStatus, 'ok' | 'warn' | 'bad' | 'neutral'> = { active: 'ok', pending: 'warn', rejected: 'bad', disabled: 'neutral' }
const STATUS_LABEL: Record<ProfileStatus, string> = { active: 'Aktívny', pending: 'Čaká', rejected: 'Zamietnutý', disabled: 'Vypnutý' }

export default function AdminUsers() {
  const { profile: me } = useAuth()
  const [rows, setRows] = useState<Profile[]>([])
  const [teams, setTeams] = useState<Team[]>([])
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<'all' | ProfileStatus>('all')
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const [p, t] = await Promise.all([
      supabase.from('profiles').select('*').order('created_at', { ascending: false }),
      supabase.from('teams').select('*').order('name'),
    ])
    setRows((p.data as Profile[]) ?? []); setTeams((t.data as Team[]) ?? [])
  }, [])
  useEffect(() => { void load() }, [load])

  async function patch(id: string, values: Partial<Pick<Profile, 'status' | 'role' | 'team_id'>>) {
    setError(null)
    const { error: e } = await supabase.from('profiles').update(values).eq('id', id)
    if (e) setError(e.message)
    await load()
  }

  const shown = rows.filter((r) => (filter === 'all' || r.status === filter) &&
    `${r.first_name} ${r.last_name} ${r.email ?? ''}`.toLowerCase().includes(q.toLowerCase()))

  return (
    <div className="space-y-4">
      <h1 className="display text-5xl">Používatelia</h1>
      <div className="flex flex-wrap gap-2">
        <input className="input max-w-xs" placeholder="Hľadať meno alebo e-mail" value={q} onChange={(e) => setQ(e.target.value)} />
        {(['all', 'pending', 'active', 'disabled', 'rejected'] as const).map((s) => (
          <button key={s} onClick={() => setFilter(s)} className={`rounded-full px-4 py-2 text-sm font-semibold ${filter === s ? 'bg-lime text-ink' : 'glass'}`}>
            {s === 'all' ? 'Všetci' : STATUS_LABEL[s]}
          </button>
        ))}
      </div>
      <ErrorNote text={error} />
      <div className="glass overflow-x-auto rounded-3xl">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="text-xs uppercase tracking-wider text-white/50">
            <tr><th className="p-4">Meno</th><th>Vek</th><th>Rola</th><th>Tím</th><th>Stav</th><th className="pr-4 text-right">Akcie</th></tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id} className="border-t border-white/10">
                <td className="p-4"><div className="font-semibold">{r.first_name} {r.last_name}</div><div className="text-xs text-white/50">{r.email ?? '—'}</div></td>
                <td>{ageFrom(r.birth_date)}{ageFrom(r.birth_date) < 18 && <span className="ml-1 text-amber-300">●</span>}</td>
                <td>
                  <select className="rounded-lg bg-white/10 px-2 py-1" value={r.role} disabled={r.id === me?.id || (r.role === 'admin' && me?.role !== 'admin')}
                    onChange={(e) => void patch(r.id, { role: e.target.value as AppRole })}>
                    {(Object.keys(ROLE_LABEL) as AppRole[]).filter((k) => me?.role === 'admin' || k === 'volunteer' || k === 'team_lead' || k === r.role)
                      .map((k) => <option key={k} value={k} className="text-black">{ROLE_LABEL[k]}</option>)}
                  </select>
                </td>
                <td>
                  <select className="rounded-lg bg-white/10 px-2 py-1" value={r.team_id ?? ''} onChange={(e) => void patch(r.id, { team_id: e.target.value || null })}>
                    <option value="" className="text-black">—</option>
                    {teams.map((t) => <option key={t.id} value={t.id} className="text-black">{t.name}</option>)}
                  </select>
                </td>
                <td><Pill tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Pill></td>
                <td className="space-x-2 pr-4 text-right">
                  {r.status === 'pending' && <button className="rounded-lg bg-lime px-3 py-1 font-semibold text-ink" onClick={() => void patch(r.id, { status: 'active' })}>Schváliť</button>}
                  {r.status === 'pending' && <button className="rounded-lg bg-white/10 px-3 py-1" onClick={() => void patch(r.id, { status: 'rejected' })}>Zamietnuť</button>}
                  {r.status === 'active' && r.id !== me?.id && <button className="rounded-lg bg-white/10 px-3 py-1" onClick={() => void patch(r.id, { status: 'disabled' })}>Vypnúť</button>}
                  {r.status === 'disabled' && <button className="rounded-lg bg-white/10 px-3 py-1" onClick={() => void patch(r.id, { status: 'active' })}>Zapnúť</button>}
                </td>
              </tr>
            ))}
            {!shown.length && <tr><td className="p-6 text-white/50" colSpan={6}>Žiadni používatelia.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  )
}
