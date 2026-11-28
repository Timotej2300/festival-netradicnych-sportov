export type AppRole = 'admin' | 'organizer' | 'team_lead' | 'volunteer'
export type ProfileStatus = 'pending' | 'active' | 'rejected' | 'disabled'
export type EditionStatus = 'preparation' | 'configuration' | 'registration' | 'active' | 'ended' | 'archived'

export interface Profile {
  id: string
  edition_id: string
  first_name: string
  last_name: string
  birth_date: string
  email: string | null
  phone: string | null
  role: AppRole
  team_id: string | null
  zone_id: string | null
  status: ProfileStatus
  source: 'code' | 'public' | 'admin'
  created_at: string
}

export interface EditionSettings {
  public_registration: boolean
  auto_accept: boolean
  max_volunteers: number | null
  min_age: number
  adult_age: number
  require_phone: boolean
  default_role: AppRole
  minor_night_work_allowed: boolean
  minor_night_from: string
  minor_night_to: string
  minor_max_shift_hours: number
  minor_blocked_activities: string[]
  consent_valid_days: number
}

export interface Edition {
  id: string
  year: number
  name: string
  status: EditionStatus
  starts_on: string | null
  ends_on: string | null
  settings: EditionSettings
  map_center_lat: number | null
  map_center_lng: number | null
  emergency_phone: string | null
  map_zoom: number
  map_bounds: { south: number; west: number; north: number; east: number } | null
}

export interface Team { id: string; edition_id: string; name: string; color: string | null }
export interface Zone { id: string; edition_id: string; name: string }

export const ROLE_LABEL: Record<AppRole, string> = {
  admin: 'Administrátor',
  organizer: 'Organizátor',
  team_lead: 'Vedúci tímu',
  volunteer: 'Dobrovoľník',
}

export const EDITION_STATUS_LABEL: Record<EditionStatus, string> = {
  preparation: 'Príprava',
  configuration: 'Konfigurácia',
  registration: 'Registrácia',
  active: 'Aktívny festival',
  ended: 'Ukončený',
  archived: 'Archivovaný',
}

export const EDITION_FLOW: EditionStatus[] = ['preparation', 'configuration', 'registration', 'active', 'ended', 'archived']

export function ageFrom(birth: string, today = new Date()): number {
  const b = new Date(birth)
  let age = today.getFullYear() - b.getFullYear()
  const m = today.getMonth() - b.getMonth()
  if (m < 0 || (m === 0 && today.getDate() < b.getDate())) age--
  return age
}
