// Prihlásenie bezpečnostným kódom. Kód je jednorazový; po použití sa vytvorí účet v danom ročníku
// a vráti sa relácia. Ochrana proti brute-force: limit pokusov na IP a globálny limit.
import { adminClient, anonClient, corsHeaders, clientIp, hmac, json, normalizeCode } from '../_shared/util.ts'

const MAX_FAILS_PER_IP = 5 // za 15 minút
const MAX_FAILS_GLOBAL = 200 // za 15 minút (ochrana pred distribuovaným hádaním)

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Metóda nie je povolená.' }, 405)

  const admin = adminClient()
  const ipHash = await hmac(clientIp(req), 'CODE_PEPPER')
  const since = new Date(Date.now() - 15 * 60_000).toISOString()

  const [{ count: ipFails }, { count: allFails }] = await Promise.all([
    admin.from('login_attempts').select('*', { count: 'exact', head: true }).eq('ip_hash', ipHash).eq('success', false).gte('created_at', since),
    admin.from('login_attempts').select('*', { count: 'exact', head: true }).eq('success', false).gte('created_at', since),
  ])
  if ((ipFails ?? 0) >= MAX_FAILS_PER_IP || (allFails ?? 0) >= MAX_FAILS_GLOBAL) {
    return json({ error: 'Príliš veľa pokusov. Skús to o 15 minút.' }, 429)
  }

  const fail = async () => {
    await admin.from('login_attempts').insert({ ip_hash: ipHash, success: false })
    return json({ error: 'Neplatný alebo už použitý kód.' }, 401)
  }

  const body = await req.json().catch(() => ({}))
  const normalized = normalizeCode(String(body.code ?? ''))
  if (normalized.length < 9) return fail()

  const hash = await hmac(normalized)
  const { data: code } = await admin.from('access_codes').select('*').eq('code_hash', hash).maybeSingle()
  if (!code || code.used_at || code.revoked_at) return fail()
  if (code.expires_at && new Date(code.expires_at) < new Date()) return fail()

  const { data: ed } = await admin.from('editions').select('id,status').eq('id', code.edition_id).single()
  if (!ed || ['ended', 'archived'].includes(ed.status)) return json({ error: 'Tento ročník už nie je aktívny.' }, 403)

  // Atomické "spotrebovanie" kódu: len jeden súbežný pokus uspeje.
  const { data: claimed } = await admin
    .from('access_codes')
    .update({ used_at: new Date().toISOString() })
    .eq('id', code.id)
    .is('used_at', null)
    .is('revoked_at', null)
    .select('id')
    .maybeSingle()
  if (!claimed) return fail()

  // Účet je vždy nový pre ročník: interný e-mail + náhodné heslo (heslo nikto nepozná, relácia sa vydá hneď).
  const email = `${crypto.randomUUID()}@accounts.fns.invalid`
  const password = crypto.randomUUID() + crypto.randomUUID()
  const { data: created, error: cErr } = await admin.auth.admin.createUser({
    email, password, email_confirm: true,
    app_metadata: { edition_id: code.edition_id },
  })
  if (cErr || !created.user) {
    await admin.from('access_codes').update({ used_at: null }).eq('id', code.id)
    return json({ error: 'Nepodarilo sa vytvoriť účet.' }, 500)
  }

  const { error: pErr } = await admin.from('profiles').insert({
    id: created.user.id,
    edition_id: code.edition_id,
    first_name: code.first_name,
    last_name: code.last_name,
    birth_date: code.birth_date,
    email: code.email,
    phone: code.phone,
    role: code.role,
    team_id: code.team_id,
    zone_id: code.zone_id,
    status: 'active',
    source: 'code',
  })
  if (pErr) {
    await admin.auth.admin.deleteUser(created.user.id)
    await admin.from('access_codes').update({ used_at: null }).eq('id', code.id)
    return json({ error: pErr.message }, 400)
  }

  await admin.from('access_codes').update({ used_by: created.user.id }).eq('id', code.id)
  await admin.from('login_attempts').insert({ ip_hash: ipHash, success: true })
  await admin.from('audit_log').insert({
    edition_id: code.edition_id, actor_id: created.user.id, action: 'login_with_code',
    target_type: 'access_code', target_id: code.id,
  })

  const { data: session, error: sErr } = await anonClient().auth.signInWithPassword({ email, password })
  if (sErr || !session.session) return json({ error: 'Prihlásenie zlyhalo.' }, 500)

  return json({ session: { access_token: session.session.access_token, refresh_token: session.session.refresh_token } })
})
