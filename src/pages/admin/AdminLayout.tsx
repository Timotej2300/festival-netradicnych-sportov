import { NavLink, Navigate, Outlet, Link } from 'react-router-dom'
import { useAuth } from '../../lib/auth'
import { Brand, LiveDot } from '../../components/ui'
import { EDITION_STATUS_LABEL } from '../../lib/types'

const links = [
  { to: '/admin', label: 'Prehľad', end: true },
  { to: '/admin/live', label: '🔴 LIVE centrum' },
  { to: '/admin/incidenty', label: 'Incidenty' },
  { to: '/admin/moderacia', label: 'Moderácia chatu' },
  { to: '/admin/pouzivatelia', label: 'Používatelia' },
  { to: '/admin/kody', label: 'Kódy' },
  { to: '/admin/timy', label: 'Tímy' },
  { to: '/admin/zony', label: 'Zóny' },
  { to: '/admin/sportoviska', label: 'Športoviská' },
  { to: '/admin/body', label: 'Body na mape' },
  { to: '/admin/program', label: 'Program' },
  { to: '/admin/sablony', label: 'Šablóny zmien' },
  { to: '/admin/zmeny', label: 'Zmeny a striedania' },
  { to: '/admin/ulohy', label: 'Úlohy' },
  { to: '/admin/dochadzka', label: 'Dochádzka' },
  { to: '/admin/prirucka', label: 'Príručka' },
  { to: '/admin/inventar', label: 'Inventár' },
  { to: '/admin/rocnik', label: 'Ročník' },
  { to: '/admin/audit', label: 'Audit log' },
]

// Desktopová administrácia: ľavý panel + pracovná plocha.
export default function AdminLayout() {
  const { isStaff, edition, profile, signOut } = useAuth()
  if (!isStaff) return <Navigate to="/" replace />
  return (
    <div className="app-bg min-h-full md:flex">
      <aside className="glass m-3 flex flex-col gap-1 rounded-3xl p-4 md:sticky md:top-3 md:h-[calc(100vh-24px)] md:w-64 md:shrink-0">
        <Brand small />
        <div className="mt-3 flex items-center gap-2 text-xs text-white/60">
          {edition?.status === 'active' ? <LiveDot /> : <span>{edition && EDITION_STATUS_LABEL[edition.status]}</span>}
          <span>{edition?.name}</span>
        </div>
        <nav className="mt-4 flex gap-1 overflow-x-auto md:flex-col" aria-label="Administrácia">
          {links.map((l) => (
            <NavLink key={l.to} to={l.to} end={l.end}
              className={({ isActive }) => `whitespace-nowrap rounded-xl px-3 py-2.5 text-sm font-semibold transition ${isActive ? 'bg-white/20 text-lime' : 'text-white/70 hover:bg-white/10'}`}>
              {l.label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto hidden space-y-2 pt-4 text-xs text-white/60 md:block">
          <div>{profile?.first_name} {profile?.last_name}</div>
          <Link to="/" className="block text-white/80 hover:text-white">← Späť do appky</Link>
          <button onClick={() => void signOut()} className="text-white/60 hover:text-white">Odhlásiť sa</button>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-3 pb-32 md:p-6"><Outlet /></main>
    </div>
  )
}
