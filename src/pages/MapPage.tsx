import { useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useData } from '../lib/useData'
import { downloadOfflineMap } from '../lib/offlineMap'
import FestivalMap, { type MapMarker } from '../components/FestivalMap'
import { LiveDot } from '../components/ui'

interface Row { id: string; name: string; lat: number | null; lng: number | null; description?: string | null; sport?: string | null; kind?: string }
interface MapData { zones: Row[]; venues: Row[]; points: Row[] }

const KIND_LABEL: Record<string, string> = { info: 'Informácie', wc: 'WC', food: 'Občerstvenie', water: 'Voda', first_aid: 'Prvá pomoc', entrance: 'Vstup', parking: 'Parkovisko', sos: 'SOS', other: 'Iné' }

export default function MapPage() {
  const { edition } = useAuth()
  const [me, setMe] = useState<[number, number] | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const { data, offline } = useData<MapData>('map', async () => {
    const [z, v, p] = await Promise.all([
      supabase.from('zones').select('id,name,lat,lng,description'),
      supabase.from('venues').select('id,name,lat,lng,sport,description'),
      supabase.from('map_points').select('id,name,lat,lng,kind,description'),
    ])
    if (z.error) throw z.error
    return { zones: z.data ?? [], venues: v.data ?? [], points: p.data ?? [] }
  })

  const markers = useMemo<MapMarker[]>(() => {
    if (!data) return []
    const ok = (r: Row): r is Row & { lat: number; lng: number } => r.lat != null && r.lng != null
    return [
      ...data.zones.filter(ok).map((r) => ({ id: r.id, lat: r.lat, lng: r.lng, label: r.name, sub: r.description ?? 'Zóna', kind: 'zone' as const })),
      ...data.venues.filter(ok).map((r) => ({ id: r.id, lat: r.lat, lng: r.lng, label: r.name, sub: r.sport ?? 'Športovisko', kind: 'venue' as const })),
      ...data.points.filter(ok).map((r) => ({ id: r.id, lat: r.lat, lng: r.lng, label: r.name, sub: KIND_LABEL[r.kind ?? 'other'], kind: 'point' as const })),
    ]
  }, [data])

  const center: [number, number] = edition?.map_center_lat != null && edition?.map_center_lng != null
    ? [edition.map_center_lat, edition.map_center_lng] : markers[0] ? [markers[0].lat, markers[0].lng] : [48.7, 19.7]

  function locate() {
    if (!navigator.geolocation) return setMsg('Poloha nie je v tomto zariadení dostupná.')
    navigator.geolocation.getCurrentPosition(
      (p) => { setMe([p.coords.latitude, p.coords.longitude]); setMsg(null) },
      () => setMsg('Polohu sa nepodarilo zistiť. Povoľ ju v nastaveniach prehliadača.'),
      { enableHighAccuracy: true, timeout: 10000 },
    )
  }

  async function saveOffline() {
    const b = edition?.map_bounds
    if (!b) return setMsg('Organizátor ešte nenastavil oblasť mapy pre offline.')
    try {
      const n = await downloadOfflineMap(b, (d, t) => setMsg(`Sťahujem mapu… ${d}/${t}`))
      setMsg(`Mapa je uložená pre offline (${n} dlaždíc).`)
    } catch (e) { setMsg((e as Error).message) }
  }

  return (
    <div className="-mx-4 -mt-5 flex h-[calc(100dvh-110px)] flex-col">
      <div className="flex items-center justify-between px-4 pb-3 pt-5">
        <h1 className="display text-5xl">Mapa</h1>
        <div className="flex items-center gap-2">{offline && <span className="rounded-full bg-amber-400/20 px-2.5 py-1 text-[11px] font-bold text-amber-300">OFFLINE</span>}<LiveDot /></div>
      </div>
      <div className="glass-strong relative mx-3 min-h-0 flex-1 overflow-hidden rounded-[28px]">
        <FestivalMap center={center} zoom={edition?.map_zoom ?? 16} markers={markers} me={me} />
        <div className="absolute bottom-3 left-3 right-3 z-[500] flex gap-2">
          <button className="btn-glass flex-1 !py-2.5 text-sm" onClick={locate}>Moja poloha</button>
          <button className="btn-glass flex-1 !py-2.5 text-sm" onClick={() => void saveOffline()}>Uložiť offline</button>
        </div>
      </div>
      {msg && <p className="px-5 pt-2 text-sm text-white/70">{msg}</p>}
    </div>
  )
}
