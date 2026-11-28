import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import type { Opt } from './AdminCrud'

export const PRIORITY_OPTS: Opt[] = [
  { value: 'low', label: 'Nízka' }, { value: 'normal', label: 'Bežná' }, { value: 'high', label: 'Vysoká' }, { value: 'urgent', label: 'Urgentná' },
]
export const TASK_STATUS_OPTS: Opt[] = [
  { value: 'todo', label: 'Na urobenie' }, { value: 'in_progress', label: 'Prebieha' }, { value: 'done', label: 'Hotové' }, { value: 'cancelled', label: 'Zrušené' },
]

/** Načíta možnosti pre výberové polia: tabuľka + stĺpec(e) pre názov. */
export function useOptions(table: string, label: (r: Record<string, string>) => string, cols = 'id,name', filter?: { col: string; values: string[] }) {
  const [opts, setOpts] = useState<Opt[]>([])
  useEffect(() => {
    let q = supabase.from(table).select(cols)
    if (filter) q = q.in(filter.col, filter.values)
    q.then(({ data }) => setOpts(((data as unknown as Record<string, string>[]) ?? []).map((r) => ({ value: r.id, label: label(r) })).sort((a, b) => a.label.localeCompare(b.label, 'sk'))))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table, cols])
  return opts
}

export const personLabel = (r: Record<string, string>) => `${r.last_name} ${r.first_name}`
