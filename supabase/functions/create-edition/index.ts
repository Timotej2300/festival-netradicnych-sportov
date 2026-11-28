// Nový ročník: vytvorí prázdny ročník, voliteľne skopíruje štruktúru (tímy, zóny, nastavenia)
// z predchádzajúceho. Osobné údaje, dobrovoľníkov, dochádzku ani incidenty NEKOPÍRUJE.
// Vráti jednorazový admin kód pre nový účet v novom ročníku (účty sú viazané na ročník).
import { corsHeaders, generateCode, hmac, json, normalizeCode, requireStaff } from '../_shared/util.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  try {
    const { admin, profile } = await requireStaff(req)
    if (profile.role !== 'admin') return json({ error: 'Iba administrátor.' }, 403)
    const b = await req.json()
    const year = Number(b.year)
    if (!Number.isInteger(year) || year < 2020 || year > 2100) return json({ error: 'Neplatný rok.' }, 400)

    const { data: prev } = await admin.from('editions').select('*').eq('id', profile.edition_id).single()
    const copy: string[] = Array.isArray(b.copy) ? b.copy : []

    const { data: ed, error } = await admin.from('editions').insert({
      year, name: b.name || `Festival ${year}`, status: 'preparation',
      starts_on: b.starts_on || null, ends_on: b.ends_on || null,
      settings: copy.includes('settings') && prev ? prev.settings : undefined,
      created_by: profile.id,
    }).select('*').single()
    if (error) return json({ error: error.code === '23505' ? 'Ročník s týmto rokom už existuje.' : error.message }, 400)

    if (copy.includes('teams')) {
      const { data: t } = await admin.from('teams').select('name,color').eq('edition_id', prev.id)
      if (t?.length) await admin.from('teams').insert(t.map((x) => ({ ...x, edition_id: ed.id })))
    }
    if (copy.includes('zones')) {
      const { data: z } = await admin.from('zones').select('name').eq('edition_id', prev.id)
      if (z?.length) await admin.from('zones').insert(z.map((x) => ({ ...x, edition_id: ed.id })))
    }

    const code = generateCode(12)
    await admin.from('access_codes').insert({
      edition_id: ed.id, code_hash: await hmac(normalizeCode(code)),
      first_name: profile.first_name, last_name: profile.last_name, birth_date: profile.birth_date,
      email: profile.email, role: 'admin', created_by: profile.id,
      expires_at: new Date(Date.now() + 30 * 86400_000).toISOString(),
    })
    await admin.from('audit_log').insert({
      edition_id: ed.id, actor_id: profile.id, action: 'edition_created', target_type: 'edition', target_id: ed.id, meta: { copy },
    })
    return json({ edition_id: ed.id, admin_code: code })
  } catch (e) {
    if (e instanceof Response) return e
    return json({ error: 'Chyba servera.' }, 500)
  }
})
