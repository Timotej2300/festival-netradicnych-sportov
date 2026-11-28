import { Link } from 'react-router-dom'
import { useAuth } from '../lib/auth'

const items = [
  { to: '/ulohy', title: 'Úlohy', sub: 'Tvoje a tímové zadania' },
  { to: '/problemy', title: 'Nahlásiť problém', sub: 'Incidenty a hlásenia' },
  { to: '/pocasie', title: 'Počasie', sub: 'Predpoveď a upozornenia' },
  { to: '/dochadzka', title: 'Dochádzka', sub: 'Príchod, odchod, hodiny' },
  { to: '/prirucka', title: 'Príručka', sub: 'Postupy a kontakty, aj offline' },
  { to: '/inventar', title: 'Inventár', sub: 'Vybavenie a výdaj' },
  { to: '/tim', title: 'Môj tím', sub: 'Kolegovia a vedúci' },
  { to: '/profil', title: 'Profil', sub: 'Tvoje údaje a odhlásenie' },
]

export default function More() {
  const { isStaff } = useAuth()
  const all = isStaff ? [...items, { to: '/admin', title: 'Administrácia', sub: 'Riadenie festivalu (najlepšie na počítači)' }] : items
  return (
    <div className="space-y-3">
      <h1 className="display animate-rise text-5xl">Viac</h1>
      {all.map((i) => (
        <Link key={i.to} to={i.to} className="glass flex items-center justify-between rounded-3xl p-5 transition active:scale-[.98] animate-rise">
          <div><div className="display text-3xl">{i.title}</div><div className="text-sm text-white/60">{i.sub}</div></div>
          <span className="text-2xl text-lime">›</span>
        </Link>
      ))}
    </div>
  )
}
