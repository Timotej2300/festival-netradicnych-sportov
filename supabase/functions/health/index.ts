// Jednoduchý healthcheck pre monitoring (UptimeRobot, Better Stack…): overí, že funkcie a databáza odpovedajú.
import { adminClient, corsHeaders, json } from '../_shared/util.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const t = Date.now()
  const { error } = await adminClient().from('editions').select('id', { head: true, count: 'estimated' }).limit(1)
  return json({ ok: !error, db_ms: Date.now() - t, time: new Date().toISOString() }, error ? 503 : 200)
})
