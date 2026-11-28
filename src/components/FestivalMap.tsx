import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { TILE_URL } from '../lib/offlineMap'

export interface MapMarker {
  id: string
  lat: number
  lng: number
  label: string
  kind: 'zone' | 'venue' | 'point' | 'me' | 'volunteer' | 'sos'
  sub?: string
}

const COLORS: Record<MapMarker['kind'], string> = { zone: '#FF5A1F', venue: '#C6F432', point: '#38BDF8', me: '#ffffff', volunteer: '#A78BFA', sos: '#EF4444' }

function icon(kind: MapMarker['kind']) {
  const c = COLORS[kind]
  return L.divIcon({
    className: '',
    html: `<span style="display:block;width:18px;height:18px;border-radius:50%;background:${c};border:3px solid rgba(11,15,26,.9);box-shadow:0 0 0 3px ${c}55,0 4px 10px rgba(0,0,0,.5)"></span>`,
    iconSize: [18, 18], iconAnchor: [9, 9],
  })
}

interface Props {
  center: [number, number]
  zoom?: number
  markers: MapMarker[]
  me?: [number, number] | null
  onPick?: (lat: number, lng: number) => void // admin: klik do mapy vyberie súradnice
  className?: string
}

export default function FestivalMap({ center, zoom = 16, markers, me, onPick, className = 'h-full w-full' }: Props) {
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const layer = useRef<L.LayerGroup | null>(null)
  const pick = useRef(onPick)
  pick.current = onPick

  useEffect(() => {
    if (!el.current || map.current) return
    const m = L.map(el.current, { zoomControl: false, attributionControl: true }).setView(center, zoom)
    L.tileLayer(TILE_URL, { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m)
    L.control.zoom({ position: 'topright' }).addTo(m)
    layer.current = L.layerGroup().addTo(m)
    m.on('click', (e: L.LeafletMouseEvent) => pick.current?.(e.latlng.lat, e.latlng.lng))
    map.current = m
    return () => { m.remove(); map.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const g = layer.current
    if (!g) return
    g.clearLayers()
    markers.forEach((mk) => {
      L.marker([mk.lat, mk.lng], { icon: icon(mk.kind) }).addTo(g)
        .bindPopup(`<b>${escapeHtml(mk.label)}</b>${mk.sub ? `<br>${escapeHtml(mk.sub)}` : ''}`)
    })
    if (me) L.marker(me, { icon: icon('me'), zIndexOffset: 1000 }).addTo(g).bindPopup('Ty')
  }, [markers, me])

  return <div ref={el} className={className} />
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
}
