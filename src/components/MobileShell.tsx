import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'

const Icon = {
  home: <path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
  map: <g><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></g>,
  cal: <g><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M8 3v4M16 3v4M3 10h18" /></g>,
  chat: <path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-9l-5 4v-4H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" />,
  more: <g><circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" /></g>,
}

function Item({ to, label, icon, end }: { to: string; label: string; icon: keyof typeof Icon; end?: boolean }) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        `flex flex-1 flex-col items-center gap-1 rounded-2xl py-2 text-[11px] font-semibold transition ${isActive ? 'bg-white/20 text-lime' : 'text-white/60'}`
      }
    >
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {Icon[icon]}
      </svg>
      {label}
    </NavLink>
  )
}

// Plávajúci spodný panel (iOS štýl) + vždy dostupné SOS tlačidlo.
export default function MobileShell() {
  const { pathname } = useLocation()
  return (
    <div className="app-bg min-h-full">
      {pathname !== '/sos' && (
        <Link to="/sos" aria-label="SOS – privolať pomoc"
          className="fixed right-4 z-[1001] flex h-12 w-12 items-center justify-center rounded-full bg-red-600 font-display text-lg font-extrabold text-white shadow-[0_0_24px_rgba(239,68,68,.65)] transition active:scale-90"
          style={{ top: 'calc(var(--safe-t) + 12px)' }}>SOS</Link>
      )}
      <main className="mx-auto max-w-xl px-4 pb-32" style={{ paddingTop: 'calc(var(--safe-t) + 20px)' }}>
        <div key={pathname} className="animate-rise"><Outlet /></div>
      </main>
      <nav
        className="glass-strong fixed left-1/2 z-[1000] flex w-[calc(100%-32px)] max-w-md -translate-x-1/2 gap-1 rounded-[28px] p-1.5"
        style={{ bottom: 'calc(var(--safe-b) + 14px)' }}
        aria-label="Hlavná navigácia"
      >
        <Item to="/" label="Domov" icon="home" end />
        <Item to="/mapa" label="Mapa" icon="map" />
        <Item to="/program" label="Program" icon="cal" />
        <Item to="/chat" label="Chat" icon="chat" />
        <Item to="/viac" label="Viac" icon="more" />
      </nav>
    </div>
  )
}
