import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0'

export const corsHeaders = {
  'Access-Control-Allow-Origin': Deno.env.get('ALLOWED_ORIGIN') ?? '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

// Service role klient – existuje iba na serveri, nikdy vo frontende.
export function adminClient(): SupabaseClient {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

export function anonClient(): SupabaseClient {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

// HMAC-SHA256 s tajným "pepper" (CODE_PEPPER v Supabase Secrets). Kód v DB nikdy nie je v čitateľnej podobe.
export async function hmac(value: string, secretName = 'CODE_PEPPER'): Promise<string> {
  const secret = Deno.env.get(secretName)
  if (!secret) throw new Error(`Chýba secret ${secretName}`)
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value))
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export function clientIp(req: Request): string {
  return req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown'
}

// Bez zameniteľných znakov (0/O, 1/I/L). 31 znakov, 12 znakov = ~59 bitov entropie.
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'
export function generateCode(len = 12): string {
  const bytes = crypto.getRandomValues(new Uint8Array(len))
  const raw = [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join('')
  return raw.match(/.{1,4}/g)!.join('-')
}

export function normalizeCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

// Overenie používateľa z JWT + že ide o admina/organizátora jeho ročníka.
export async function requireStaff(req: Request) {
  const auth = req.headers.get('Authorization')
  if (!auth) throw new Response('Unauthorized', { status: 401, headers: corsHeaders })
  const admin = adminClient()
  const { data: u, error } = await admin.auth.getUser(auth.replace('Bearer ', ''))
  if (error || !u.user) throw new Response('Unauthorized', { status: 401, headers: corsHeaders })
  const { data: p } = await admin.from('profiles').select('*').eq('id', u.user.id).single()
  if (!p || p.status !== 'active' || !['admin', 'organizer'].includes(p.role)) {
    throw new Response('Forbidden', { status: 403, headers: corsHeaders })
  }
  return { admin, profile: p }
}

export function ageOn(birth: string, today = new Date()): number {
  const b = new Date(birth)
  let age = today.getUTCFullYear() - b.getUTCFullYear()
  const m = today.getUTCMonth() - b.getUTCMonth()
  if (m < 0 || (m === 0 && today.getUTCDate() < b.getUTCDate())) age--
  return age
}
