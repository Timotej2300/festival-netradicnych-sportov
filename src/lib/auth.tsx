import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase, callFunction, isConfigured } from './supabase'
import { clearAllLocal } from './idb'
import { disablePush } from './push'
import type { Edition, Profile } from './types'

interface AuthState {
  loading: boolean
  session: Session | null
  profile: Profile | null
  edition: Edition | null
  /** Server potvrdil, že účet môže práve teraz používať appku (stav, vek+súhlas, čas po festivale). */
  canAccess: boolean
  isStaff: boolean
  loginWithCode: (code: string) => Promise<void>
  loginWithPassword: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  refresh: () => Promise<void>
}

const Ctx = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true)
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [edition, setEdition] = useState<Edition | null>(null)
  const [canAccess, setCanAccess] = useState(false)

  const load = useCallback(async (s: Session | null) => {
    if (!s) {
      setProfile(null); setEdition(null); setCanAccess(false)
      return
    }
    const { data: p } = await supabase.from('profiles').select('*').eq('id', s.user.id).maybeSingle()
    setProfile((p as Profile) ?? null)
    // RLS: ročník aj tabuľky vrátia dáta iba ak can_access() = true (rozhoduje server).
    const { data: ok } = await supabase.rpc('can_access')
    setCanAccess(ok === true)
    if (ok === true) {
      const { data: e } = await supabase.from('editions').select('*').limit(1).maybeSingle()
      setEdition((e as Edition) ?? null)
    } else {
      setEdition(null)
      // Server už ukončil prístup (napr. po festivale) → lokálne dáta preč.
      if (p && p.status === 'disabled') await clearAllLocal()
    }
  }, [])

  useEffect(() => {
    if (!isConfigured) { setLoading(false); return }
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session)
      await load(data.session)
      setLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s)
      void load(s)
    })
    return () => sub.subscription.unsubscribe()
  }, [load])

  // Pravidelne znova over prístup, aby server vedel vyhodiť používateľa aj počas behu appky.
  useEffect(() => {
    if (!session) return
    const t = setInterval(() => void load(session), 60_000)
    return () => clearInterval(t)
  }, [session, load])

  const value = useMemo<AuthState>(() => ({
    loading, session, profile, edition, canAccess,
    isStaff: canAccess && (profile?.role === 'admin' || profile?.role === 'organizer'),
    async loginWithCode(code) {
      const res = await callFunction<{ session: { access_token: string; refresh_token: string } }>('login-with-code', { code })
      const { error } = await supabase.auth.setSession(res.session)
      if (error) throw error
    },
    async loginWithPassword(email, password) {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) throw new Error('Nesprávny e-mail alebo heslo.')
    },
    async signOut() {
      await disablePush()
      await supabase.auth.signOut()
      await clearAllLocal()
    },
    refresh: () => load(session),
  }), [loading, session, profile, edition, canAccess, load])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth mimo AuthProvider')
  return v
}
