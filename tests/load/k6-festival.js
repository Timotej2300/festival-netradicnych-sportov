// Záťažový test (k6): simuluje dobrovoľníkov, ktorí otvoria appku, čítajú program, zmeny, oznamy a posielajú správy.
// Spúšťaj IBA proti staging projektu (nie produkcii). Vopred na stagingu vytvor testovacieho používateľa a v Supabase
// dočasne zvýš limity Auth rate limit (Authentication -> Rate Limits), inak narazíš na ochranu prihlásenia.
//
//   k6 run -e SUPABASE_URL=https://xxx.supabase.co -e ANON_KEY=eyJ... -e EMAIL=test@example.com -e PASSWORD=*** \
//          -e CHANNEL_ID=<uuid kanála> tests/load/k6-festival.js
//
// Cieľ: 300 súbežných dobrovoľníkov, p95 < 800 ms, chybovosť < 1 %.
import http from 'k6/http'
import { check, sleep } from 'k6'

export const options = {
  stages: [
    { duration: '1m', target: 100 },
    { duration: '3m', target: 300 },
    { duration: '1m', target: 0 },
  ],
  thresholds: { http_req_failed: ['rate<0.01'], http_req_duration: ['p(95)<800'] },
}

const URL = __ENV.SUPABASE_URL, ANON = __ENV.ANON_KEY

export function setup() {
  const r = http.post(`${URL}/auth/v1/token?grant_type=password`, JSON.stringify({ email: __ENV.EMAIL, password: __ENV.PASSWORD }), {
    headers: { 'Content-Type': 'application/json', apikey: ANON },
  })
  check(r, { 'prihlásenie OK': (x) => x.status === 200 })
  return { token: r.json('access_token') }
}

export default function (data) {
  const h = { apikey: ANON, Authorization: `Bearer ${data.token}`, 'Content-Type': 'application/json' }
  const get = (path) => check(http.get(`${URL}/rest/v1/${path}`, { headers: h }), { [path]: (r) => r.status === 200 })

  get('program_items?select=id,title,starts_at,ends_at,status&order=starts_at')
  get('announcements?select=id,title,body,severity&order=created_at.desc&limit=20')
  get('tasks?select=id,title,status&limit=20')
  http.post(`${URL}/rest/v1/rpc/can_access`, '{}', { headers: h })
  http.post(`${URL}/rest/v1/rpc/channel_messages`, JSON.stringify({ p_channel: __ENV.CHANNEL_ID, p_limit: 50 }), { headers: h })
  sleep(Math.random() * 5 + 2)
}
