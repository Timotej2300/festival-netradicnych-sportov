import { useAuth } from '../lib/auth'
import { useData } from '../lib/useData'
import { alertsFor, describe, fetchWeather, type Weather } from '../lib/weather'
import { Card, Pill } from './ui'

const hh = (iso: string) => iso.slice(11, 16)

export default function WeatherCard({ full = false }: { full?: boolean }) {
  const { edition } = useAuth()
  const lat = edition?.map_center_lat, lng = edition?.map_center_lng
  const { data, offline, error } = useData<Weather | null>('weather', async () => (lat != null && lng != null ? fetchWeather(lat, lng) : null), [lat, lng])

  if (lat == null || lng == null) return <Card>Organizátor ešte nenastavil polohu areálu pre počasie.</Card>
  if (!data) return <Card>{error ?? 'Načítavam počasie…'}</Card>

  const d = describe(data.now.code)
  const alerts = alertsFor(data)
  return (
    <div className="space-y-3">
      {alerts.map((a) => (
        <div key={a.title} className={`rounded-3xl border p-4 ${a.level === 'danger' ? 'border-red-400/50 bg-red-500/20' : 'border-amber-300/40 bg-amber-300/15'}`} role="alert">
          <div className="font-display text-2xl font-bold uppercase">{a.level === 'danger' ? '🚨' : '⚠️'} {a.title}</div>
          <p className="text-sm text-white/85">{a.text}</p>
        </div>
      ))}
      <Card strong>
        <div className="flex items-center justify-between">
          <div>
            <div className="display text-6xl">{Math.round(data.now.temp)}°</div>
            <div className="text-white/70">{d.label} · pocitovo {Math.round(data.now.feels)}°</div>
          </div>
          <div className="text-6xl" aria-hidden>{d.icon}</div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2 text-xs"><Pill>Vietor {Math.round(data.now.wind)} km/h</Pill><Pill>Nárazy {Math.round(data.now.gust)} km/h</Pill>{offline && <Pill tone="warn">Offline – staršie údaje</Pill>}</div>
        {full && (
          <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
            {data.hours.map((h) => (
              <div key={h.time} className="glass min-w-16 rounded-2xl px-2 py-2 text-center text-sm">
                <div className="text-white/60">{hh(h.time)}</div><div className="text-xl">{describe(h.code).icon}</div>
                <div className="font-semibold">{Math.round(h.temp)}°</div><div className="text-xs text-sky">{h.pop}%</div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}
