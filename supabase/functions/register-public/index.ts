// Verejná registrácia: osobné údaje vypĺňa dobrovoľník sám. Vek sa overuje na serveri.
import { adminClient, ageOn, corsHeaders, hmac, json, clientIp } from '../_shared/util.ts'
import { sendMail } from '../_shared/mail.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Metóda nie je povolená.' }, 405)

  const admin = adminClient()
  const b = await req.json().catch(() => ({}))

  // Jednoduchý limit na IP (spam ochrana)
  const ipHash = await hmac(clientIp(req), 'CODE_PEPPER')
  const since = new Date(Date.now() - 60 * 60_000).toISOString()
  const { count } = await admin.from('audit_log').select('*', { count: 'exact', head: true })
    .eq('action', 'public_register_attempt').eq('target_id', ipHash).gte('created_at', since)
  if ((count ?? 0) >= 10) return json({ error: 'Príliš veľa pokusov. Skús neskôr.' }, 429)
  await admin.from('audit_log').insert({ action: 'public_register_attempt', target_type: 'ip', target_id: ipHash })

  const first = String(b.first_name ?? '').trim()
  const last = String(b.last_name ?? '').trim()
  const email = String(b.email ?? '').trim().toLowerCase()
  const password = String(b.password ?? '')
  if (!first || !last || !b.birth_date || !/^\S+@\S+\.\S+$/.test(email)) return json({ error: 'Vyplň všetky povinné údaje.' }, 400)
  if (password.length < 10) return json({ error: 'Heslo musí mať aspoň 10 znakov.' }, 400)

  const { data: ed } = await admin.from('editions').select('*').eq('status', 'registration').order('year', { ascending: false }).limit(1).maybeSingle()
  if (!ed || !ed.settings?.public_registration) return json({ error: 'Registrácia nie je otvorená.' }, 403)

  const s = ed.settings
  if (s.require_phone && !b.phone) return json({ error: 'Telefónne číslo je povinné.' }, 400)

  const age = ageOn(b.birth_date)
  if (Number.isNaN(age) || age < (s.min_age ?? 13)) return json({ error: `Dobrovoľníkom môže byť iba osoba od ${s.min_age ?? 13} rokov.` }, 400)

  const isMinor = age < (s.adult_age ?? 18)
  if (isMinor && (!b.guardian_name || !/^\S+@\S+\.\S+$/.test(String(b.guardian_email ?? '')))) {
    return json({ error: 'Pre osobu mladšiu ako 18 rokov je potrebné meno a e-mail zákonného zástupcu.' }, 400)
  }

  if (s.max_volunteers) {
    const { count: n } = await admin.from('profiles').select('*', { count: 'exact', head: true })
      .eq('edition_id', ed.id).in('status', ['pending', 'active']).in('role', ['volunteer', 'team_lead'])
    if ((n ?? 0) >= s.max_volunteers) return json({ error: 'Kapacita dobrovoľníkov je naplnená.' }, 409)
  }

  const { data: created, error: cErr } = await admin.auth.admin.createUser({
    email, password, email_confirm: false, app_metadata: { edition_id: ed.id },
  })
  if (cErr || !created.user) return json({ error: 'Účet s týmto e-mailom sa nepodarilo vytvoriť.' }, 400)

  const { error: pErr } = await admin.from('profiles').insert({
    id: created.user.id, edition_id: ed.id, first_name: first, last_name: last,
    birth_date: b.birth_date, email, phone: b.phone || null,
    role: s.default_role ?? 'volunteer',
    status: s.auto_accept ? 'active' : 'pending', source: 'public',
  })
  if (pErr) {
    await admin.auth.admin.deleteUser(created.user.id)
    return json({ error: pErr.message }, 400)
  }

  await admin.from('audit_log').insert({
    edition_id: ed.id, actor_id: created.user.id, action: 'public_register',
    target_type: 'profile', target_id: created.user.id, meta: { minor: isMinor },
  })

  if (isMinor) {
    // Súhlas sa vyžiada hneď; dobrovoľník ostane bez prístupu, kým súhlas nie je udelený.
    const token = crypto.randomUUID() + crypto.randomUUID()
    const days = s.consent_valid_days ?? 400
    await admin.from('guardian_consents').insert({
      edition_id: ed.id, profile_id: created.user.id, guardian_name: b.guardian_name,
      guardian_email: b.guardian_email, guardian_phone: b.guardian_phone || null,
      relationship: b.relationship || null, token_hash: await hmac(token),
      expires_at: new Date(Date.now() + days * 86400_000).toISOString(),
    })
    const url = `${Deno.env.get('APP_URL')}/suhlas/${token}`
    await sendMail(b.guardian_email, 'Súhlas zákonného zástupcu – Festival netradičných športov',
      `<p>Dobrý deň, ${first} ${last} sa chce stať dobrovoľníkom Festivalu netradičných športov. Na potvrdenie je potrebný váš súhlas.</p><p><a href="${url}">Otvoriť formulár súhlasu</a></p>`)
  }

  return json({ ok: true, minor: isMinor, pending: !s.auto_accept })
})
