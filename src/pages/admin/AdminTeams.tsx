import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { ErrorNote } from '../../components/ui'

type Kind = 'teams' | 'zones'

function Block({ kind, title }: { kind: Kind; title: string }) {
  const { edition } = useAuth()
  const [rows, setRows] = useState<{ id: string; name: string }[]>([])
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const { data } = await supabase.from(kind).select('id,name').order('name')
    setRows(data ?? [])
  }, [kind])
  useEffect(() => { void load() }, [load])

  async function add(e: FormEvent) {
    e.preventDefault(); setError(null)
    if (!edition) return
    const { error: er } = await supabase.from(kind).insert({ name: name.trim(), edition_id: edition.id })
    if (er) setError(er.code === '23505' ? 'Taký názov už existuje.' : er.message)
    else { setName(''); await load() }
  }
  async function remove(id: string) {
    const { error: er } = await supabase.from(kind).delete().eq('id', id)
    if (er) setError(er.message); else await load()
  }

  return (
    <div className="glass space-y-3 rounded-3xl p-5">
      <h2 className="display text-3xl">{title}</h2>
      <form onSubmit={add} className="flex gap-2">
        <input className="input" placeholder="Nový názov" value={name} onChange={(e) => setName(e.target.value)} required />
        <button className="btn-primary">Pridať</button>
      </form>
      <ErrorNote text={error} />
      <ul className="divide-y divide-white/10">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center justify-between py-2.5">
            <span>{r.name}</span>
            <button className="text-sm text-white/50 hover:text-red-300" onClick={() => void remove(r.id)}>Odstrániť</button>
          </li>
        ))}
        {!rows.length && <li className="py-3 text-white/50">Zatiaľ nič.</li>}
      </ul>
    </div>
  )
}

export default function AdminTeams() {
  return (
    <div className="space-y-5">
      <h1 className="display text-5xl">Tímy a zóny</h1>
      <div className="grid gap-4 lg:grid-cols-2"><Block kind="teams" title="Tímy" /><Block kind="zones" title="Zóny" /></div>
    </div>
  )
}
