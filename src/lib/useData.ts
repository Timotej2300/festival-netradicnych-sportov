import { useCallback, useEffect, useState } from 'react'
import { kvGet, kvSet } from './idb'

// Načíta dáta zo servera; pri zlyhaní (offline) použije poslednú uloženú kópiu z IndexedDB.
// Ukladajú sa iba dáta vhodné na offline (program, príručka, mapa, moje zmeny) – nie osobné zoznamy.
export function useData<T>(key: string, fetcher: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(true)
  const [offline, setOffline] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const fresh = await fetcher()
      setData(fresh); setOffline(false); setError(null)
      void kvSet(key, fresh)
    } catch (e) {
      const cached = await kvGet<T>(key)
      if (cached !== undefined) { setData(cached); setOffline(true) }
      else setError((e as Error).message)
    } finally { setLoading(false) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ...deps])

  useEffect(() => { void load() }, [load])
  return { data, loading, offline, error, reload: load }
}

export function fmtTime(iso: string) {
  return new Date(iso).toLocaleTimeString('sk-SK', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Bratislava' })
}
export function fmtDay(iso: string) {
  return new Date(iso).toLocaleDateString('sk-SK', { weekday: 'long', day: 'numeric', month: 'numeric', timeZone: 'Europe/Bratislava' })
}
export function dayKey(iso: string) {
  return new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Bratislava' })
}
