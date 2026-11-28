import { useState } from 'react'
import { useAuth } from '../../lib/auth'
import FestivalMap from '../../components/FestivalMap'

// Klikni do mapy → zobrazia sa súradnice, ktoré skopíruješ do formulára nižšie.
export default function CoordPicker() {
  const { edition } = useAuth()
  const [pt, setPt] = useState<[number, number] | null>(null)
  const center: [number, number] = edition?.map_center_lat != null && edition?.map_center_lng != null ? [edition.map_center_lat, edition.map_center_lng] : [48.7, 19.7]
  const txt = pt ? `${pt[0].toFixed(6)}, ${pt[1].toFixed(6)}` : ''
  return (
    <div className="glass overflow-hidden rounded-3xl">
      <div className="h-72"><FestivalMap center={center} zoom={edition?.map_zoom ?? 16} markers={pt ? [{ id: 'p', lat: pt[0], lng: pt[1], label: 'Vybraté miesto', kind: 'point' }] : []} onPick={(a, b) => setPt([a, b])} /></div>
      <div className="flex flex-wrap items-center gap-3 p-4 text-sm">
        <span className="text-white/60">Klikni do mapy a skopíruj súradnice (šírka, dĺžka):</span>
        <code className="rounded-lg bg-black/30 px-3 py-1">{txt || '—'}</code>
        <button className="btn-glass !px-4 !py-1.5" disabled={!pt} onClick={() => void navigator.clipboard.writeText(txt)}>Kopírovať</button>
      </div>
    </div>
  )
}
