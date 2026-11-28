import { useState, type FormEvent } from 'react'
import { callFunction, supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { ErrorNote, Field } from '../../components/ui'
import { EDITION_FLOW, EDITION_STATUS_LABEL, type EditionSettings, type EditionStatus } from '../../lib/types'

export default function AdminEdition() {
  const { edition, profile, refresh } = useAuth()
  const [error, setError] = useState<string | null>(null)
  const [s, setS] = useState<EditionSettings | null>(edition?.settings ?? null)
  const [dates, setDates] = useState({ starts_on: edition?.starts_on ?? '', ends_on: edition?.ends_on ?? '' })
  const [nw, setNw] = useState({ year: '', copy: { settings: true, teams: true, zones: true } })
  const [created, setCreated] = useState<string | null>(null)
  if (!edition || !s) return null
  const isAdmin = profile?.role === 'admin'
  const archived = edition.status === 'archived'

  async function save(e: FormEvent) {
    e.preventDefault(); setError(null)
    const { error: er } = await supabase.from('editions').update({
      settings: s, starts_on: dates.starts_on || null, ends_on: dates.ends_on || null,
    }).eq('id', edition!.id)
    if (er) setError(er.message); else await refresh()
  }

  const [mapCfg, setMapCfg] = useState({
    lat: edition?.map_center_lat?.toString() ?? '', lng: edition?.map_center_lng?.toString() ?? '', zoom: String(edition?.map_zoom ?? 16),
    phone: edition?.emergency_phone ?? '',
    south: edition?.map_bounds?.south?.toString() ?? '', west: edition?.map_bounds?.west?.toString() ?? '',
    north: edition?.map_bounds?.north?.toString() ?? '', east: edition?.map_bounds?.east?.toString() ?? '',
  })
  async function saveMap(e: FormEvent) {
    e.preventDefault(); setError(null)
    const hasB = mapCfg.south && mapCfg.west && mapCfg.north && mapCfg.east
    const { error: er } = await supabase.from('editions').update({
      emergency_phone: mapCfg.phone.trim() || null,
      map_center_lat: mapCfg.lat ? Number(mapCfg.lat) : null, map_center_lng: mapCfg.lng ? Number(mapCfg.lng) : null, map_zoom: Number(mapCfg.zoom) || 16,
      map_bounds: hasB ? { south: Number(mapCfg.south), west: Number(mapCfg.west), north: Number(mapCfg.north), east: Number(mapCfg.east) } : null,
    }).eq('id', edition!.id)
    if (er) setError(er.message); else await refresh()
  }

  async function setStatus(status: EditionStatus) {
    if (status === 'archived' && !confirm('Archivovaný ročník bude iba na čítanie. Pokračovať?')) return
    setError(null)
    const { error: er } = await supabase.from('editions').update({ status }).eq('id', edition!.id)
    if (er) setError(er.message); else await refresh()
  }

  async function newEdition(e: FormEvent) {
    e.preventDefault(); setError(null)
    try {
      const r = await callFunction<{ admin_code: string }>('create-edition', {
        year: Number(nw.year), copy: Object.entries(nw.copy).filter(([, v]) => v).map(([k]) => k),
      })
      setCreated(r.admin_code)
    } catch (err) { setError((err as Error).message) }
  }

  const toggle = (k: 'public_registration' | 'auto_accept' | 'require_phone' | 'minor_night_work_allowed') =>
    <label className="flex items-center gap-3 py-2">
      <input type="checkbox" className="h-5 w-5 accent-lime" checked={s[k]} disabled={archived} onChange={(e) => setS({ ...s, [k]: e.target.checked })} />
      {{ public_registration: 'Povoliť verejnú registráciu', auto_accept: 'Prijímať registrácie automaticky', require_phone: 'Vyžadovať telefón', minor_night_work_allowed: 'Povoliť maloletým nočnú prácu' }[k]}
    </label>

  return (
    <div className="space-y-5">
      <h1 className="display text-5xl">Ročník {edition.year}</h1>
      <ErrorNote text={error} />

      <div className="glass space-y-3 rounded-3xl p-5">
        <div className="label">Životný cyklus</div>
        <ol className="flex flex-wrap gap-2">
          {EDITION_FLOW.map((st, i) => (
            <li key={st}>
              <button disabled={!isAdmin || archived || st === edition.status} onClick={() => void setStatus(st)}
                className={`rounded-full px-4 py-2 text-sm font-semibold transition ${st === edition.status ? 'bg-lime text-ink' : 'glass hover:bg-white/20'}`}>
                {i + 1}. {EDITION_STATUS_LABEL[st]}
              </button>
            </li>
          ))}
        </ol>
        {archived && <p className="text-sm text-amber-300">Ročník je archivovaný a je iba na čítanie.</p>}
      </div>

      <form onSubmit={save} className="glass space-y-3 rounded-3xl p-5">
        <div className="label">Nastavenia ročníka</div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Začiatok festivalu" type="date" value={dates.starts_on} disabled={archived} onChange={(e) => setDates({ ...dates, starts_on: e.target.value })} />
          <Field label="Koniec festivalu" type="date" value={dates.ends_on} disabled={archived} onChange={(e) => setDates({ ...dates, ends_on: e.target.value })} />
          <Field label="Max. počet dobrovoľníkov (prázdne = bez limitu)" type="number" min={1} disabled={archived}
            value={s.max_volunteers ?? ''} onChange={(e) => setS({ ...s, max_volunteers: e.target.value ? Number(e.target.value) : null })} />
          <Field label="Max. dĺžka zmeny maloletého (h)" type="number" min={1} max={12} disabled={archived}
            value={s.minor_max_shift_hours} onChange={(e) => setS({ ...s, minor_max_shift_hours: Number(e.target.value) })} />
        </div>
        {toggle('public_registration')}{toggle('auto_accept')}{toggle('require_phone')}{toggle('minor_night_work_allowed')}
        <p className="text-xs text-white/50">Dobrovoľníkom sa prístup automaticky ukončí druhý deň po konci festivalu (podľa času servera, Bratislava). Organizátori ostávajú prihlásení.</p>
        <button className="btn-primary" disabled={archived}>Uložiť nastavenia</button>
      </form>

      <form onSubmit={saveMap} className="glass space-y-3 rounded-3xl p-5">
        <div className="label">Núdzový kontakt (zobrazí sa pri SOS)</div>
        <Field label="Telefón organizátora / krízového štábu" type="tel" disabled={archived} value={mapCfg.phone} onChange={(e) => setMapCfg({ ...mapCfg, phone: e.target.value })} />
        <div className="label">Mapa areálu a počasie</div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Stred – šírka" type="number" step="any" disabled={archived} value={mapCfg.lat} onChange={(e) => setMapCfg({ ...mapCfg, lat: e.target.value })} />
          <Field label="Stred – dĺžka" type="number" step="any" disabled={archived} value={mapCfg.lng} onChange={(e) => setMapCfg({ ...mapCfg, lng: e.target.value })} />
          <Field label="Zoom" type="number" min={10} max={19} disabled={archived} value={mapCfg.zoom} onChange={(e) => setMapCfg({ ...mapCfg, zoom: e.target.value })} />
        </div>
        <div className="label">Oblasť pre offline mapu (okraje areálu)</div>
        <div className="grid gap-3 sm:grid-cols-4">
          {(['south', 'west', 'north', 'east'] as const).map((k) => (
            <Field key={k} label={{ south: 'Juh (lat)', west: 'Západ (lng)', north: 'Sever (lat)', east: 'Východ (lng)' }[k]} type="number" step="any" disabled={archived} value={mapCfg[k]} onChange={(e) => setMapCfg({ ...mapCfg, [k]: e.target.value })} />
          ))}
        </div>
        <button className="btn-primary" disabled={archived}>Uložiť mapu</button>
      </form>

      {isAdmin && (
        <form onSubmit={newEdition} className="glass space-y-3 rounded-3xl p-5">
          <div className="label">Nový ročník</div>
          <Field label="Rok" type="number" value={nw.year} onChange={(e) => setNw({ ...nw, year: e.target.value })} required />
          {(['settings', 'teams', 'zones'] as const).map((k) => (
            <label key={k} className="flex items-center gap-3 py-1">
              <input type="checkbox" className="h-5 w-5 accent-lime" checked={nw.copy[k]} onChange={(e) => setNw({ ...nw, copy: { ...nw.copy, [k]: e.target.checked } })} />
              Skopírovať {{ settings: 'nastavenia', teams: 'tímy', zones: 'zóny' }[k]}
            </label>
          ))}
          <p className="text-xs text-white/50">Dobrovoľníci, dochádzka, incidenty a osobné údaje sa nikdy nekopírujú. Pre nový ročník dostaneš jednorazový admin kód.</p>
          <button className="btn-primary">Vytvoriť ročník</button>
          {created && <div className="rounded-2xl bg-lime/15 p-4"><div className="label">Admin kód pre nový ročník (zobrazí sa raz)</div><div className="select-all font-mono text-3xl tracking-widest text-lime">{created}</div></div>}
        </form>
      )}
    </div>
  )
}
