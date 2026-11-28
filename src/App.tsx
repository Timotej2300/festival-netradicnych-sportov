import { lazy, Suspense, type ReactNode } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './lib/auth'
import { isConfigured } from './lib/supabase'
import MobileShell from './components/MobileShell'
import Login from './pages/Login'
import Register from './pages/Register'
import GuardianConsent from './pages/GuardianConsent'
import Gate from './pages/Gate'
import Home from './pages/Home'
import Profile from './pages/Profile'
import More from './pages/More'
import SosPage from './pages/SosPage'

// Ťažšie časti sa načítavajú až keď sú potrebné (rýchlejší štart na mobile).
const MapPage = lazy(() => import('./pages/MapPage'))
const ProgramPage = lazy(() => import('./pages/ProgramPage'))
const TasksPage = lazy(() => import('./pages/TasksPage'))
const AttendancePage = lazy(() => import('./pages/AttendancePage'))
const HandbookPage = lazy(() => import('./pages/HandbookPage'))
const InventoryPage = lazy(() => import('./pages/InventoryPage'))
const TeamPage = lazy(() => import('./pages/TeamPage'))
const ChatPage = lazy(() => import('./pages/ChatPage'))
const IncidentsPage = lazy(() => import('./pages/IncidentsPage'))
const WeatherPage = lazy(() => import('./pages/WeatherPage'))

const AdminLayout = lazy(() => import('./pages/admin/AdminLayout'))
const AdminOverview = lazy(() => import('./pages/admin/AdminOverview'))
const AdminUsers = lazy(() => import('./pages/admin/AdminUsers'))
const AdminCodes = lazy(() => import('./pages/admin/AdminCodes'))
const AdminTeams = lazy(() => import('./pages/admin/AdminTeams'))
const AdminEdition = lazy(() => import('./pages/admin/AdminEdition'))
const AdminAudit = lazy(() => import('./pages/admin/AdminAudit'))
const AdminShifts = lazy(() => import('./pages/admin/AdminShifts'))
const AdminAttendance = lazy(() => import('./pages/admin/AdminAttendance'))
const AdminInventory = lazy(() => import('./pages/admin/AdminInventory'))
const AdminLive = lazy(() => import('./pages/admin/AdminLive'))
const AdminIncidents = lazy(() => import('./pages/admin/AdminIncidents'))
const AdminModeration = lazy(() => import('./pages/admin/AdminModeration'))
const AdminZones = lazy(() => import('./pages/admin/AdminPlaces').then((m) => ({ default: m.AdminZones })))
const AdminVenues = lazy(() => import('./pages/admin/AdminPlaces').then((m) => ({ default: m.AdminVenues })))
const AdminPoints = lazy(() => import('./pages/admin/AdminPlaces').then((m) => ({ default: m.AdminPoints })))
const AdminProgram = lazy(() => import('./pages/admin/AdminMisc').then((m) => ({ default: m.AdminProgram })))
const AdminTemplates = lazy(() => import('./pages/admin/AdminMisc').then((m) => ({ default: m.AdminTemplates })))
const AdminTasks = lazy(() => import('./pages/admin/AdminMisc').then((m) => ({ default: m.AdminTasks })))
const AdminHandbook = lazy(() => import('./pages/admin/AdminMisc').then((m) => ({ default: m.AdminHandbook })))

function Splash({ text }: { text?: string }) {
  return <div className="app-bg flex min-h-full items-center justify-center p-6 text-center text-white/70">{text ?? 'Načítavam…'}</div>
}
const S = ({ children }: { children: ReactNode }) => <Suspense fallback={<p className="p-6 text-white/50">Načítavam…</p>}>{children}</Suspense>

export default function App() {
  const { loading, session, profile, canAccess } = useAuth()

  if (!isConfigured) {
    return <Splash text="Chýbajú VITE_SUPABASE_URL a VITE_SUPABASE_ANON_KEY. Nastav ich v .env alebo vo Vercel Environment Variables." />
  }
  if (loading) return <Splash />

  return (
    <Routes>
      {/* Verejné stránky */}
      <Route path="/suhlas/:token" element={<GuardianConsent />} />
      <Route path="/registracia" element={session ? <Navigate to="/" replace /> : <Register />} />

      {!session && <Route path="*" element={<Login />} />}

      {session && !canAccess && <Route path="*" element={profile ? <Gate /> : <Splash />} />}

      {session && canAccess && (
        <>
          <Route element={<MobileShell />}>
            <Route path="/" element={<Home />} />
            <Route path="/profil" element={<Profile />} />
            <Route path="/viac" element={<More />} />
            <Route path="/sos" element={<SosPage />} />
            <Route path="/mapa" element={<S><MapPage /></S>} />
            <Route path="/program" element={<S><ProgramPage /></S>} />
            <Route path="/ulohy" element={<S><TasksPage /></S>} />
            <Route path="/chat" element={<S><ChatPage /></S>} />
            <Route path="/problemy" element={<S><IncidentsPage /></S>} />
            <Route path="/pocasie" element={<S><WeatherPage /></S>} />
            <Route path="/dochadzka" element={<S><AttendancePage /></S>} />
            <Route path="/prirucka" element={<S><HandbookPage /></S>} />
            <Route path="/inventar" element={<S><InventoryPage /></S>} />
            <Route path="/tim" element={<S><TeamPage /></S>} />
          </Route>
          <Route path="/admin" element={<S><AdminLayout /></S>}>
            <Route index element={<S><AdminOverview /></S>} />
            <Route path="live" element={<S><AdminLive /></S>} />
            <Route path="incidenty" element={<S><AdminIncidents /></S>} />
            <Route path="moderacia" element={<S><AdminModeration /></S>} />
            <Route path="pouzivatelia" element={<S><AdminUsers /></S>} />
            <Route path="kody" element={<S><AdminCodes /></S>} />
            <Route path="timy" element={<S><AdminTeams /></S>} />
            <Route path="zony" element={<S><AdminZones /></S>} />
            <Route path="sportoviska" element={<S><AdminVenues /></S>} />
            <Route path="body" element={<S><AdminPoints /></S>} />
            <Route path="program" element={<S><AdminProgram /></S>} />
            <Route path="sablony" element={<S><AdminTemplates /></S>} />
            <Route path="zmeny" element={<S><AdminShifts /></S>} />
            <Route path="ulohy" element={<S><AdminTasks /></S>} />
            <Route path="dochadzka" element={<S><AdminAttendance /></S>} />
            <Route path="prirucka" element={<S><AdminHandbook /></S>} />
            <Route path="inventar" element={<S><AdminInventory /></S>} />
            <Route path="rocnik" element={<S><AdminEdition /></S>} />
            <Route path="audit" element={<S><AdminAudit /></S>} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </>
      )}
    </Routes>
  )
}
