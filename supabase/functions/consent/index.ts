// Súhlas zákonného zástupcu.
//  action=request : prihlásený maloletý alebo staff pošle zástupcovi odkaz (pre účty vytvorené kódom)
//  action=info    : verejne (cez token) zobrazí kto žiada o súhlas
//  action=decide  : zástupca súhlas udelí/zamietne
//  action=revoke  : staff súhlas odvolá
// Odkaz je jednorazový token s hashom v DB. Registrácia sama o sebe NIE je súhlas.
import { adminClient, corsHeaders, clientIp, hmac, json, requireStaff } from '../_shared/util.ts'
import { sendMail } from '../_shared/mail.ts'

const CONSENT_TEXT_VERSION = 'v1'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  try {
    const b = await req.json().catch(() => ({}))
    const admin = adminClient()

    if (b.action === 'info' || b.action === 'decide') {
      const hash = await hmac(String(b.token ?? ''))
      const { data: c } = await admin.from('guardian_consents').select('*, profiles(first_name,last_name,birth_date)').eq('token_hash', hash).maybeSingle()
      if (!c || c.status !== 'pending' || new Date(c.expires_at) < new Date()) {
        return json({ error: 'Odkaz je neplatný alebo už bol použitý.' }, 404)
      }
      if (b.action === 'info') {
        return json({
          volunteer: `${c.profiles.first_name} ${c.profiles.last_name}`,
          guardian_name: c.guardian_name,
          text_version: CONSENT_TEXT_VERSION,
        })
      }
      // decide
      if (b.accept !== true && b.accept !== false) return json({ error: 'Chýba rozhodnutie.' }, 400)
      if (b.accept && (!b.confirm_name || String(b.confirm_name).trim().toLowerCase() !== c.guardian_name.trim().toLowerCase())) {
        return json({ error: 'Pre potvrdenie napíš svoje celé meno presne tak, ako je uvedené v žiadosti.' }, 400)
      }
      await admin.from('guardian_consents').update({
        status: b.accept ? 'granted' : 'denied',
        decided_at: new Date().toISOString(),
        decision_ip_hash: await hmac(clientIp(req)),
        decision_user_agent: (req.headers.get('user-agent') ?? '').slice(0, 300),
        consent_text_version: CONSENT_TEXT_VERSION,
      }).eq('id', c.id).eq('status', 'pending')
      await admin.from('audit_log').insert({
        edition_id: c.edition_id, action: b.accept ? 'consent_granted' : 'consent_denied',
        target_type: 'profile', target_id: c.profile_id,
      })
      return json({ ok: true })
    }

    if (b.action === 'request') {
      const auth = req.headers.get('Authorization')?.replace('Bearer ', '')
      const { data: u } = await admin.auth.getUser(auth ?? '')
      if (!u?.user) return json({ error: 'Neprihlásený.' }, 401)
      const { data: me } = await admin.from('profiles').select('*').eq('id', u.user.id).single()
      const targetId = b.profile_id ?? me.id
      if (targetId !== me.id) await requireStaff(req) // cudzí profil môže riešiť iba staff
      const { data: target } = await admin.from('profiles').select('*').eq('id', targetId).single()
      if (!target || target.edition_id !== me.edition_id) return json({ error: 'Profil sa nenašiel.' }, 404)
      if (!b.guardian_name || !/^\S+@\S+\.\S+$/.test(String(b.guardian_email ?? ''))) return json({ error: 'Chýba meno alebo e-mail zástupcu.' }, 400)

      const { data: ed } = await admin.from('editions').select('settings').eq('id', target.edition_id).single()
      const token = crypto.randomUUID() + crypto.randomUUID()
      await admin.from('guardian_consents').insert({
        edition_id: target.edition_id, profile_id: target.id, guardian_name: b.guardian_name,
        guardian_email: b.guardian_email, guardian_phone: b.guardian_phone || null,
        relationship: b.relationship || null, token_hash: await hmac(token),
        expires_at: new Date(Date.now() + (ed?.settings?.consent_valid_days ?? 400) * 86400_000).toISOString(),
      })
      await sendMail(b.guardian_email, 'Súhlas zákonného zástupcu – Festival netradičných športov',
        `<p>${target.first_name} ${target.last_name} sa zapája ako dobrovoľník. Potvrďte prosím súhlas: <a href="${Deno.env.get('APP_URL')}/suhlas/${token}">otvoriť formulár</a></p>`)
      return json({ ok: true })
    }

    if (b.action === 'revoke') {
      const { admin: a, profile } = await requireStaff(req)
      await a.from('guardian_consents').update({ status: 'revoked', revoked_at: new Date().toISOString(), revoked_reason: b.reason ?? null })
        .eq('id', b.consent_id).eq('edition_id', profile.edition_id)
      await a.from('audit_log').insert({ edition_id: profile.edition_id, actor_id: profile.id, action: 'consent_revoked', target_type: 'consent', target_id: b.consent_id })
      return json({ ok: true })
    }

    return json({ error: 'Neznáma akcia.' }, 400)
  } catch (e) {
    if (e instanceof Response) return e
    return json({ error: 'Chyba servera.' }, 500)
  }
})
