// Push notifikácie (Web Push / VAPID).
//  type=announcement : organizátor rozošle oznam podľa publika (all | volunteers | team | zone)
//  type=sos          : vlastný SOS poplach -> push všetkým organizátorom
//  type=incident     : vlastný incident s vysokou/kritickou prioritou -> push organizátorom
// Secrets: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (napr. mailto:admin@tvoja-domena.sk)
import webpush from 'npm:web-push@3.6.7'
import { adminClient, corsHeaders, json, requireStaff } from '../_shared/util.ts'

interface Sub { id: string; endpoint: string; p256dh: string; auth: string }
interface Payload { title: string; body: string; url: string; tag: string; urgent?: boolean }

async function send(admin: ReturnType<typeof adminClient>, subs: Sub[], payload: Payload) {
  let sent = 0
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify(payload),
        { TTL: 3600, urgency: payload.urgent ? 'high' : 'normal' },
      )
      sent++
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode
      if (code === 404 || code === 410) await admin.from('push_subscriptions').delete().eq('id', s.id)
    }
  }))
  return sent
}

async function subsForProfiles(admin: ReturnType<typeof adminClient>, ids: string[]): Promise<Sub[]> {
  if (!ids.length) return []
  const { data } = await admin.from('push_subscriptions').select('id,endpoint,p256dh,auth').in('profile_id', ids)
  return (data as Sub[]) ?? []
}

async function staffIds(admin: ReturnType<typeof adminClient>, editionId: string) {
  const { data } = await admin.from('profiles').select('id').eq('edition_id', editionId).eq('status', 'active').in('role', ['admin', 'organizer'])
  return (data ?? []).map((r) => r.id as string)
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  try {
    const pub = Deno.env.get('VAPID_PUBLIC_KEY'), priv = Deno.env.get('VAPID_PRIVATE_KEY')
    if (!pub || !priv) return json({ error: 'Push nie je nakonfigurovaný (VAPID).' }, 501)
    webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT') ?? 'mailto:admin@example.com', pub, priv)

    const b = await req.json().catch(() => ({}))
    const admin = adminClient()

    if (b.type === 'announcement') {
      const { profile } = await requireStaff(req)
      const { data: a } = await admin.from('announcements').select('*').eq('id', b.id).eq('edition_id', profile.edition_id).maybeSingle()
      if (!a) return json({ error: 'Oznam sa nenašiel.' }, 404)

      let q = admin.from('profiles').select('id').eq('edition_id', a.edition_id).eq('status', 'active')
      if (a.audience === 'volunteers') q = q.in('role', ['volunteer', 'team_lead'])
      if (a.audience === 'team') q = q.eq('team_id', a.team_id)
      if (a.audience === 'zone') q = q.eq('zone_id', a.zone_id)
      const { data: ps } = await q
      const subs = await subsForProfiles(admin, (ps ?? []).map((p) => p.id as string))
      const sent = await send(admin, subs, {
        title: (a.severity === 'urgent' ? '🚨 ' : a.severity === 'important' ? '⚠️ ' : '') + a.title,
        body: String(a.body ?? '').slice(0, 160), url: '/chat', tag: `ann-${a.id}`, urgent: a.severity === 'urgent',
      })
      return json({ ok: true, sent })
    }

    // ostatné typy: volá prihlásený používateľ pre vlastný záznam
    const token = req.headers.get('Authorization')?.replace('Bearer ', '') ?? ''
    const { data: u } = await admin.auth.getUser(token)
    if (!u?.user) return json({ error: 'Neprihlásený.' }, 401)

    if (b.type === 'sos') {
      const { data: s } = await admin.from('sos_alerts').select('id,edition_id,created_at,profiles!sos_alerts_profile_id_fkey(first_name,last_name,zone_id)').eq('id', b.id).eq('profile_id', u.user.id).maybeSingle()
      if (!s) return json({ error: 'Poplach sa nenašiel.' }, 404)
      const who = s.profiles as unknown as { first_name: string; last_name: string }
      const sent = await send(admin, await subsForProfiles(admin, await staffIds(admin, s.edition_id)), {
        title: '🆘 SOS', body: `${who.first_name} ${who.last_name} potrebuje pomoc`, url: '/admin/live', tag: `sos-${s.id}`, urgent: true,
      })
      return json({ ok: true, sent })
    }

    if (b.type === 'incident') {
      const { data: i } = await admin.from('incidents').select('id,edition_id,title,priority').eq('id', b.id).eq('reporter_id', u.user.id).maybeSingle()
      if (!i) return json({ error: 'Incident sa nenašiel.' }, 404)
      if (!['high', 'critical'].includes(i.priority)) return json({ ok: true, sent: 0 })
      const sent = await send(admin, await subsForProfiles(admin, await staffIds(admin, i.edition_id)), {
        title: i.priority === 'critical' ? '🚨 Kritický incident' : '⚠️ Incident', body: i.title, url: '/admin/incidenty', tag: `inc-${i.id}`, urgent: i.priority === 'critical',
      })
      return json({ ok: true, sent })
    }

    return json({ error: 'Neznámy typ.' }, 400)
  } catch (e) {
    if (e instanceof Response) return e
    return json({ error: 'Chyba servera.' }, 500)
  }
})
