import { useEffect, useState } from 'react'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { Card, ErrorNote, Pill } from '../components/ui'
import { ROLE_LABEL, ageFrom } from '../lib/types'
import { disablePush, enablePush, pushConfigured, pushEnabled, pushSupported } from '../lib/push'

interface InstallEvent extends Event { prompt: () => Promise<void> }

export default function Profile() {
  const { profile, signOut } = useAuth()
  const [push, setPush] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [share, setShare] = useState(false)
  const [install, setInstall] = useState<InstallEvent | null>(null)

  useEffect(() => {
    void pushEnabled().then(setPush)
    const h = (e: Event) => { e.preventDefault(); setInstall(e as InstallEvent) }
    window.addEventListener('beforeinstallprompt', h)
    return () => window.removeEventListener('beforeinstallprompt', h)
  }, [])

  // Zdieľanie polohy: iba dospelí, iba počas zmeny, iba kým je zapnuté na tejto obrazovke / v appke.
  useEffect(() => {
    if (!share) return
    const id = navigator.geolocation.watchPosition(
      (p) => { void supabase.rpc('share_location', { p_lat: p.coords.latitude, p_lng: p.coords.longitude, p_acc: p.coords.accuracy }).then(({ error: e }) => { if (e) { setError(e.message); setShare(false) } }) },
      () => { setError('Polohu sa nepodarilo zistiť.'); setShare(false) }, { enableHighAccuracy: true, maximumAge: 10000 })
    return () => { navigator.geolocation.clearWatch(id); void supabase.rpc('stop_sharing_location') }
  }, [share])

  if (!profile) return null
  const age = ageFrom(profile.birth_date)
  const adult = age >= 18
  const isIos = /iphone|ipad/i.test(navigator.userAgent)
  const standalone = window.matchMedia('(display-mode: standalone)').matches

  async function togglePush() {
    setError(null)
    try { if (push) { await disablePush(); setPush(false) } else { await enablePush(profile!.edition_id); setPush(true) } }
    catch (e) { setError((e as Error).message) }
  }

  return (
    <div className="space-y-4">
      <h1 className="display text-5xl">Profil</h1>
      <Card strong>
        <div className="display text-4xl">{profile.first_name} {profile.last_name}</div>
        <div className="mt-2 flex gap-2"><Pill tone="ok">{ROLE_LABEL[profile.role]}</Pill>{age < 18 && <Pill tone="warn">Maloletý/á</Pill>}</div>
      </Card>
      <Card>
        <dl className="space-y-3 text-sm">
          <div><dt className="label">Vek</dt><dd>{age} rokov</dd></div>
          <div><dt className="label">E-mail</dt><dd>{profile.email ?? '—'}</dd></div>
          <div><dt className="label">Telefón</dt><dd>{profile.phone ?? '—'}</dd></div>
        </dl>
      </Card>

      <Card className="space-y-3">
        <div className="label">Upozornenia a poloha</div>
        {pushSupported() && pushConfigured() ? (
          <label className="flex items-center justify-between gap-3"><span>Push upozornenia (oznamy, SOS, incidenty)</span><input type="checkbox" className="h-6 w-6 accent-lime" checked={push} onChange={() => void togglePush()} /></label>
        ) : <p className="text-sm text-white/60">{isIos && !standalone ? 'Na iPhone najprv pridaj appku na plochu (Zdieľať → Pridať na plochu), potom zapni upozornenia.' : 'Upozornenia nie sú v tomto zariadení dostupné.'}</p>}
        {adult
          ? <label className="flex items-center justify-between gap-3"><span>Zdieľať polohu s organizátormi počas zmeny</span><input type="checkbox" className="h-6 w-6 accent-lime" checked={share} onChange={(e) => setShare(e.target.checked)} /></label>
          : <p className="text-sm text-white/60">Poloha sa u maloletých odosiela iba pri stlačení SOS.</p>}
        {share && <p className="text-xs text-white/50">Poloha sa odosiela, kým je appka otvorená a máš príchod. Po odchode sa vymaže.</p>}
        <ErrorNote text={error} />
      </Card>

      {!standalone && (install
        ? <button className="btn-lime w-full" onClick={() => void install.prompt()}>Nainštalovať appku</button>
        : isIos && <p className="text-sm text-white/60">Tip: Zdieľať → Pridať na plochu, appka sa potom otvorí na celú obrazovku.</p>)}

      <button className="btn-glass w-full" onClick={() => void signOut()}>Odhlásiť sa</button>
    </div>
  )
}
