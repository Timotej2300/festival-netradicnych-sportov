# Produkčné nasadenie, monitoring, zálohy, archivácia

## 1. Prostredia
| Prostredie | Vercel | Supabase | Poznámka |
|---|---|---|---|
| Development | lokálne `npm run dev` | projekt `fns-dev` | voľné experimentovanie |
| Preview | každý pull request | projekt `fns-staging` | tu sa spúšťajú testy a skúšobný festival |
| Production | vetva `main` | projekt `fns-prod` | iba overené zmeny |

V *Vercel → Settings → Environment Variables* nastav `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_VAPID_PUBLIC_KEY` osobitne pre každé prostredie.

## 2. Poradie nasadenia (nový Supabase projekt)
1. SQL editor: `0001_core.sql` → `0002_operations.sql` → `0003_live.sql` → `seed.sql` (a doplň prvého admina).
2. Extensions: `pg_cron`, (voliteľne `pg_net`). Naplánuj:
   ```sql
   select cron.schedule('expire-volunteers', '*/5 * * * *', $$select public.expire_volunteer_access()$$);
   select cron.schedule('escalate-sos', '* * * * *', $$select public.escalate_sos()$$);
   ```
3. Database → Replication: over, že `supabase_realtime` obsahuje tabuľky z `0003_live.sql` (messages, announcements, incidents, incident_events, sos_alerts, live_locations, attendance, program_items, shifts).
4. VAPID kľúče: `npx web-push generate-vapid-keys` → verejný do Vercelu (`VITE_VAPID_PUBLIC_KEY`), súkromný + `VAPID_SUBJECT` do Supabase Secrets.
5. Edge Functions: `supabase functions deploy create-code login-with-code register-public consent create-edition notify health`.
6. Secrets: `CODE_PEPPER`, `APP_URL`, `ALLOWED_ORIGIN`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `RESEND_API_KEY`, `MAIL_FROM`.
7. Auth: potvrdenie e-mailu, CAPTCHA, min. heslo 10, redirect URL = doména appky.
8. Vlastná doména vo Vercel + HTTPS (automaticky).
9. Spusti `rls_audit.sql`, `check-secrets.mjs`, skúšobný festival (docs/TESTING.md).

## 3. Monitoring
- **Dostupnosť:** UptimeRobot / Better Stack na `https://<projekt>.supabase.co/functions/v1/health` (každú minútu) a na doménu appky. Upozornenie na SMS/e-mail zodpovednej osobe.
- **Chyby:** Vercel → Logs/Observability (frontend), Supabase → Logs (Edge Functions, Postgres, Auth, Realtime).
- **Výkon:** Supabase → Reports (CPU, pamäť, pripojenia, Realtime). Pred festivalom skontroluj limity plánu (Realtime súbežné pripojenia, Edge Function volania, e-maily).
- **Počas festivalu:** jeden človek má na starosti dashboardy; LIVE centrum otvorené stále; pg_cron job skontroluj `select * from cron.job_run_details order by start_time desc limit 20;`.
- **Bezpečnosť:** denne `select action, count(*) from audit_log where created_at > now() - interval '1 day' group by 1;` – hľadaj nezvyčajné množstvo `public_register_attempt`.

## 4. Zálohy
- Zapni denné zálohy / PITR (Supabase Pro). 
- Manuálne: `DATABASE_URL=… ./scripts/backup.sh` – **pred festivalom, po festivale a pred archiváciou**. Ulož šifrovane mimo repozitára.
- **Test obnovy** na staging je povinná súčasť go/no-go (`pg_restore --clean --if-exists --no-owner …`).

## 5. Archivácia ročníka
1. Stav → *Ukončenie* (dobrovoľníci sa odhlásia automaticky druhý deň po konci).
2. Export dochádzky (CSV), záloha databázy.
3. Stav → *Archivácia*: ročník je iba na čítanie (vynucuje databáza).
4. Osobné údaje uchovaj len po dobu stanovenú v internej smernici; po uplynutí lehoty anonymizuj/zmaž (SQL `delete from profiles where edition_id = …` – kaskádovo odstráni dáta ročníka; urob až po zálohe a potvrdení štatutára).
5. Nový ročník: *Admin → Ročník → Nový ročník* (kopíruje iba štruktúru), nové kódy/registrácie.

## 6. Plán B počas festivalu
- Výpadok internetu v areáli: príručka, program a mapa sú offline; SOS → volanie 112/organizátora; organizátori komunikujú rádiom/telefónom.
- Výpadok Supabase: papierové zoznamy zmien a kontaktov na stanovišti; poznač si hodiny, doplníš dodatočne v *Admin → Dochádzka*.
- Pripraviť vytlačenú „Rýchlu kartu“ (docs/TRAINING.md).
