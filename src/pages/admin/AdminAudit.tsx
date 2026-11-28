import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'

interface Row { id: number; action: string; target_type: string | null; target_id: string | null; created_at: string }

export default function AdminAudit() {
  const { profile } = useAuth()
  const [rows, setRows] = useState<Row[]>([])
  useEffect(() => {
    supabase.from('audit_log').select('id,action,target_type,target_id,created_at').order('id', { ascending: false }).limit(200)
      .then(({ data }) => setRows((data as Row[]) ?? []))
  }, [])
  if (profile?.role !== 'admin') return <p className="text-white/60">Audit log vidí iba administrátor.</p>
  return (
    <div className="space-y-4">
      <h1 className="display text-5xl">Audit log</h1>
      <div className="glass overflow-x-auto rounded-3xl">
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead className="text-xs uppercase tracking-wider text-white/50"><tr><th className="p-4">Čas</th><th>Akcia</th><th>Cieľ</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-white/10">
                <td className="p-4 text-white/60">{new Date(r.created_at).toLocaleString('sk-SK')}</td>
                <td className="font-mono">{r.action}</td>
                <td className="text-white/60">{r.target_type} {r.target_id?.slice(0, 8)}</td>
              </tr>
            ))}
            {!rows.length && <tr><td className="p-6 text-white/50" colSpan={3}>Žiadne záznamy.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  )
}
