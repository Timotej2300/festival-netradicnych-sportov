import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { Card } from '../../components/ui'
import type { Profile } from '../../lib/types'

export default function AdminOverview() {
  const { edition } = useAuth()
  const [rows, setRows] = useState<Profile[]>([])
  const [codes, setCodes] = useState({ open: 0, used: 0 })

  useEffect(() => {
    supabase.from('profiles').select('*').then(({ data }) => setRows((data as Profile[]) ?? []))
    supabase.from('access_codes').select('used_at,revoked_at').then(({ data }) => {
      const d = data ?? []
      setCodes({ open: d.filter((c) => !c.used_at && !c.revoked_at).length, used: d.filter((c) => c.used_at).length })
    })
  }, [])

  const vol = rows.filter((r) => r.role === 'volunteer' || r.role === 'team_lead')
  const stats = [
    { n: vol.filter((r) => r.status === 'active').length, l: 'Aktívni dobrovoľníci' },
    { n: rows.filter((r) => r.status === 'pending').length, l: 'Čakajú na schválenie' },
    { n: codes.open, l: 'Nepoužité kódy' },
    { n: codes.used, l: 'Použité kódy' },
  ]
  return (
    <div className="space-y-5">
      <h1 className="display text-5xl">{edition?.name}</h1>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.l} strong><div className="display text-6xl text-lime">{s.n}</div><div className="label mt-2">{s.l}</div></Card>
        ))}
      </div>
    </div>
  )
}
