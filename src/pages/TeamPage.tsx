import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useData } from '../lib/useData'
import { Card, Pill } from '../components/ui'
import { ROLE_LABEL, type AppRole } from '../lib/types'

interface Col { id: string; first_name: string; last_name: string; role: AppRole; team_id: string | null }

// Zoznam kolegov obsahuje iba meno a rolu – žiadne kontakty ani dátum narodenia.
export default function TeamPage() {
  const { profile } = useAuth()
  const team = useData<{ name: string } | null>('my-team', async () => {
    if (!profile?.team_id) return null
    const { data } = await supabase.from('teams').select('name').eq('id', profile.team_id).maybeSingle()
    return data
  })
  const cols = useData<Col[]>('colleagues', async () => {
    const { data, error } = await supabase.rpc('colleagues')
    if (error) throw error
    return (data as Col[]) ?? []
  })

  if (!profile?.team_id) return <div className="space-y-4"><h1 className="display text-5xl">Môj tím</h1><Card>Zatiaľ nie si zaradený/á do tímu.</Card></div>

  const members = (cols.data ?? []).filter((c) => c.team_id === profile.team_id)
  members.sort((a, b) => (a.role === 'team_lead' ? -1 : 0) - (b.role === 'team_lead' ? -1 : 0) || a.last_name.localeCompare(b.last_name, 'sk'))
  return (
    <div className="space-y-4">
      <h1 className="display animate-rise text-5xl">{team.data?.name ?? 'Môj tím'}</h1>
      {members.map((m) => (
        <Card key={m.id} className="!p-4">
          <div className="flex items-center justify-between"><span className="font-semibold">{m.first_name} {m.last_name}</span>{m.role === 'team_lead' ? <Pill tone="ok">{ROLE_LABEL[m.role]}</Pill> : m.id === profile.id && <Pill>Ty</Pill>}</div>
        </Card>
      ))}
    </div>
  )
}
