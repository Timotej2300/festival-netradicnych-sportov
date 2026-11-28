import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { callFunction, supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useRealtime } from '../lib/realtime'
import { ErrorNote } from '../components/ui'

interface Sos { id: string; status: string; created_at: string; acknowledged_at: string | null; ack_name: string | null; escalated: boolean }

const HOLD_MS = 1500

function position(): Promise<GeolocationPosition | null> {
  return new Promise((res) => {
    if (!navigator.geolocation) return res(null)
    navigator.geolocation.getCurrentPosition(res, () => res(null), { enableHighAccuracy: true, timeout: 6000, maximumAge: 15000 })
  })
}

export default function SosPage() {
  const { edition } = useAuth()
  const [sos, setSos] = useState<Sos | null>(null)
  const [progress, setProgress] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [now, setNow] = useState(Date.now())
  const raf = useRef<number>(0)
  const start = useRef(0)

  const load = useCallback(async () => {
    const { data } = await supabase.rpc('my_sos')
    const row = (data as Sos[] | null)?.[0] ?? null
    setSos(row)
  }, [])
  useEffect(() => { void load() }, [load])
  useRealtime('sos_alerts', () => void load())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [])

  async function fire() {
    setBusy(true); setError(null)
    try {
      const p = await position()
      const { data, error: e } = await supabase.rpc('trigger_sos', { p_lat: p?.coords.latitude ?? null, p_lng: p?.coords.longitude ?? null, p_acc: p?.coords.accuracy ?? null })
      if (e) throw e
      navigator.vibrate?.([200, 100, 200])
      void callFunction('notify', { type: 'sos', id: data }).catch(() => {})
      await load()
    } catch (err) {
      setError(navigator.onLine ? (err as Error).message : 'Si offline – SOS sa nedá odoslať. Zavolaj hneď na číslo nižšie.')
    } finally { setBusy(false) }
  }

  function down() {
    if (busy) return
    start.current = performance.now()
    const tick = () => {
      const p = Math.min(1, (performance.now() - start.current) / HOLD_MS)
      setProgress(p)
      if (p >= 1) { setProgress(0); void fire(); return }
      raf.current = requestAnimationFrame(tick)
    }
    raf.current = requestAnimationFrame(tick)
  }
  function up() { cancelAnimationFrame(raf.current); setProgress(0) }

  const phone = edition?.emergency_phone
  const active = sos && (sos.status === 'new' || sos.status === 'acknowledged')
  const waited = sos ? Math.floor((now - new Date(sos.created_at).getTime()) / 1000) : 0
  const late = sos?.status === 'new' && (sos.escalated || waited >= 60)

  return (
    <div className="space-y-5 text-center">
      <Link to="/" className="block text-left text-lime">‹ Späť</Link>
      <h1 className="display text-5xl">SOS</h1>

      {!active ? (
        <>
          <p className="text-white/70">Stlač a drž tlačidlo, aby si privolal/a pomoc. Organizátori uvidia tvoju polohu.</p>
          <div className="relative mx-auto h-64 w-64 select-none">
            <svg className="absolute inset-0 -rotate-90" viewBox="0 0 100 100" aria-hidden>
              <circle cx="50" cy="50" r="46" fill="none" stroke="rgba(255,255,255,.15)" strokeWidth="4" />
              <circle cx="50" cy="50" r="46" fill="none" stroke="#C6F432" strokeWidth="4" strokeLinecap="round" strokeDasharray={289} strokeDashoffset={289 * (1 - progress)} />
            </svg>
            <button onPointerDown={down} onPointerUp={up} onPointerLeave={up} onPointerCancel={up} onContextMenu={(e) => e.preventDefault()} disabled={busy}
              aria-label="SOS – stlač a drž"
              className="absolute inset-4 rounded-full bg-red-600 font-display text-6xl font-extrabold text-white shadow-[0_0_60px_rgba(239,68,68,.6)] transition active:scale-95 disabled:opacity-60">
              {busy ? '…' : 'SOS'}
            </button>
          </div>
          <ErrorNote text={error} />
        </>
      ) : (
        <div className={`glass-strong space-y-3 rounded-3xl p-6 ${sos!.status === 'acknowledged' ? 'border-lime/50' : 'border-red-400/50'}`} role="status" aria-live="assertive">
          {sos!.status === 'acknowledged' ? (
            <>
              <div className="text-5xl">✅</div>
              <h2 className="display text-4xl text-lime">Pomoc je na ceste</h2>
              <p className="text-white/80">Poplach prijal/a {sos!.ack_name ?? 'organizátor'}. Ostaň na mieste, ak je to bezpečné.</p>
            </>
          ) : (
            <>
              <div className="text-5xl">📡</div>
              <h2 className="display text-4xl">Poplach odoslaný</h2>
              <p className="text-white/80">Čakáme na potvrdenie organizátora… {waited} s</p>
              {late && <p className="rounded-2xl bg-red-500/30 p-3 font-semibold">Zatiaľ nikto nepotvrdil. Zavolaj hneď na číslo nižšie.</p>}
            </>
          )}
        </div>
      )}

      {sos && !active && <p className="text-sm text-white/60">Posledný poplach bol vyriešený.</p>}

      <div className="space-y-2">
        {phone && <a href={`tel:${phone.replace(/\s/g, '')}`} className={`btn-glass w-full ${late ? '!bg-red-600 !text-white' : ''}`}>📞 Organizátor: {phone}</a>}
        <a href="tel:112" className="btn-glass w-full">🚑 Tiesňové volanie 112</a>
      </div>
      <p className="text-xs text-white/40">SOS dopĺňa, no nenahrádza tiesňovú linku. Pri ohrození života volaj 112.</p>
    </div>
  )
}
