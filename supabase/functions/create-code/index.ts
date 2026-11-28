// Organizátor vytvorí jednorazový kód a predvyplní osobné údaje dobrovoľníka.
// Kód sa vráti iba raz, v DB ostáva len HMAC hash.
import { ageOn, corsHeaders, generateCode, hmac, json, normalizeCode, requireStaff } from '../_shared/util.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  try {
    const { admin, profile } = await requireStaff(req)
    const b = await req.json()

    const first = String(b.first_name ?? '').trim()
    const last = String(b.last_name ?? '').trim()
    if (!first || !last || !b.birth_date) return json({ error: 'Meno, priezvisko a dátum narodenia sú povinné.' }, 400)

    const { data: ed } = await admin.from('editions').select('*').eq('id', profile.edition_id).single()
    if (!ed || ed.status === 'archived') return json({ error: 'Ročník je archivovaný.' }, 400)

    const minAge = ed.settings?.min_age ?? 13
    if (ageOn(b.birth_date) < minAge) return json({ error: `Minimálny vek je ${minAge} rokov.` }, 400)

    // Iba admin môže vytvárať kódy pre admin/organizer role.
    const role = ['volunteer', 'team_lead', 'organizer', 'admin'].includes(b.role) ? b.role : 'volunteer'
    if (['admin', 'organizer'].includes(role) && profile.role !== 'admin') {
      return json({ error: 'Kód pre organizátora môže vytvoriť iba administrátor.' }, 403)
    }

    // Jedinečnosť zaručuje unique(code_hash); pri zriedkavej kolízii skús znova.
    for (let i = 0; i < 5; i++) {
      const code = generateCode(12)
      const hash = await hmac(normalizeCode(code))
      const days = Number(b.valid_days ?? 30)
      const { data, error } = await admin
        .from('access_codes')
        .insert({
          edition_id: profile.edition_id,
          code_hash: hash,
          first_name: first,
          last_name: last,
          birth_date: b.birth_date,
          email: b.email || null,
          phone: b.phone || null,
          role,
          team_id: b.team_id || null,
          zone_id: b.zone_id || null,
          extra: b.extra ?? {},
          expires_at: new Date(Date.now() + days * 86400_000).toISOString(),
          created_by: profile.id,
        })
        .select('id')
        .single()
      if (error?.code === '23505') continue
      if (error) return json({ error: error.message }, 400)
      await admin.from('audit_log').insert({
        edition_id: profile.edition_id, actor_id: profile.id, action: 'code_created',
        target_type: 'access_code', target_id: data.id, meta: { role },
      })
      return json({ id: data.id, code })
    }
    return json({ error: 'Nepodarilo sa vygenerovať kód.' }, 500)
  } catch (e) {
    if (e instanceof Response) return e
    return json({ error: 'Chyba servera.' }, 500)
  }
})
