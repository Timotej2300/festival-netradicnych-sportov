import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { Pill } from '../../components/ui'

interface Rec { id: string; check_in: string; check_out: string | null; confirmed_by: string | null; profiles: { first_name: string; last_name: string } | null }

const fmt = (iso: string) => new Date(iso).toLocaleString('sk-SK', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Bratislava' })
const hrs = (a: string, b: string | null) => (b ? (new Date(b).getTime() - new Date(a).getTime()) / 3_600_000 : 0)

export default function AdminAttendance() {
  const [rows, setRows] = useState<Rec[]>([])
  const load = useCallback(async () => {
    const { data } = await supabase.from('attendance').select('id,check_in,check_out,confirmed_by,profiles(first_name,last_name)').order('check_in', { ascending: false })
    setRows((data as unknown as Rec[]) ?? [])
  }, [])
  useEffect(() => { void load() }, [load])

  async function confirm(id: string) {
    const { data: u } = await supabase.auth.getUser()
    await supabase.from('attendance').update({ confirmed_by: u.user?.id }).eq('id', id); await load()
  }
  async function closeOpen(id: string) {
    await supabase.from('attendance').update({ check_out: new Date().toISOString() }).eq('id', id); await load()
  }

  function exportCsv() {
    const sums = new Map<string, number>()
    rows.forEach((r) => { const n = `${r.profiles?.last_name} ${r.profiles?.first_name}`; sums.set(n, (sums.get(n) ?? 0) + hrs(r.check_in, r.check_out)) })
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`
    const lines = ['Meno;Príchod;Odchod;Hodiny;Potvrdené',
      ...rows.map((r) => [esc(`${r.profiles?.last_name} ${r.profiles?.first_name}`), fmt(r.check_in), r.check_out ? fmt(r.check_out) : '', hrs(r.check_in, r.check_out).toFixed(2).replace('.', ','), r.confirmed_by ? 'áno' : 'nie'].join(';')),
      '', 'Súhrn;;;Hodiny', ...[...sums.entries()].map(([n, h]) => `${esc(n)};;;${h.toFixed(2).replace('.', ',')}`)]
    const blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'dochadzka.csv'; a.click(); URL.revokeObjectURL(a.href)
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between"><h1 className="display text-5xl">Dochádzka</h1><button className="btn-lime" onClick={exportCsv}>Export CSV</button></div>
      <div className="glass overflow-x-auto rounded-3xl">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="text-xs uppercase tracking-wider text-white/50"><tr><th className="p-4">Dobrovoľník</th><th>Príchod</th><th>Odchod</th><th>Hodiny</th><th>Stav</th><th /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-white/10">
                <td className="p-4 font-semibold">{r.profiles?.last_name} {r.profiles?.first_name}</td><td>{fmt(r.check_in)}</td><td>{r.check_out ? fmt(r.check_out) : <Pill tone="warn">V práci</Pill>}</td>
                <td>{r.check_out ? hrs(r.check_in, r.check_out).toFixed(2) : '—'}</td><td>{r.confirmed_by ? <Pill tone="ok">Potvrdené</Pill> : <Pill>Nepotvrdené</Pill>}</td>
                <td className="space-x-2 pr-4 text-right">
                  {!r.check_out && <button className="rounded-lg bg-white/10 px-3 py-1" onClick={() => void closeOpen(r.id)}>Ukončiť</button>}
                  {r.check_out && !r.confirmed_by && <button className="rounded-lg bg-lime px-3 py-1 font-semibold text-ink" onClick={() => void confirm(r.id)}>Potvrdiť</button>}
                </td>
              </tr>
            ))}
            {!rows.length && <tr><td className="p-6 text-white/50" colSpan={6}>Zatiaľ žiadna dochádzka.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  )
}
