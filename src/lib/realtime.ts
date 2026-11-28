import { useEffect, useRef } from 'react'
import { supabase } from './supabase'

/** Zavolá onChange pri každej zmene v tabuľke (Supabase Realtime rešpektuje RLS – používateľ dostane iba to, čo smie vidieť). */
export function useRealtime(tables: string | string[], onChange: () => void) {
  const cb = useRef(onChange)
  cb.current = onChange
  const key = Array.isArray(tables) ? tables.join(',') : tables
  useEffect(() => {
    const ch = supabase.channel(`rt-${key}-${Math.random().toString(36).slice(2)}`)
    key.split(',').forEach((table) => {
      ch.on('postgres_changes', { event: '*', schema: 'public', table }, () => cb.current())
    })
    ch.subscribe()
    return () => { void supabase.removeChannel(ch) }
  }, [key])
}
