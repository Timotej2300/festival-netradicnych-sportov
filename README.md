# Festival netradičných športov – appka

React + TypeScript + Tailwind PWA, Supabase (Postgres, Auth, Edge Functions), nasadenie cez GitHub → Vercel.

## 1. Supabase
1. Vytvor projekt. V **SQL editore** spusti `supabase/migrations/0001_core.sql`, potom `0002_operations.sql`, `0003_live.sql`, potom `supabase/seed.sql` (a doplň prvého admina podľa komentára).
2. Zapni rozšírenie **pg_cron** a spusti:
   `select cron.schedule('expire-volunteers', '*/5 * * * *', $$select public.expire_volunteer_access()$$);`
3. **Edge Functions** (`supabase functions deploy <meno>`): `create-code`, `login-with-code`, `register-public`, `consent`, `create-edition`, `notify`, `health`.
4. **Secrets** (Edge Functions → Secrets): `CODE_PEPPER` (dlhý náhodný reťazec), `APP_URL` (napr. https://tvoja-appka.vercel.app), `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (push), voliteľne `RESEND_API_KEY`, `MAIL_FROM`, `ALLOWED_ORIGIN`.
5. Auth → Providers → Email: pre verejnú registráciu nechaj zapnuté potvrdenie e-mailu.

## 2. GitHub + Vercel
```
git init
git add .
git commit -m "Fáza 1: základ appky"
git branch -M main
git remote add origin https://github.com/<ty>/festival-netradicnych-sportov.git
git push -u origin main
```
Vo Vercel importuj repozitár (Framework: Vite). Nastav premenné `VITE_SUPABASE_URL` a `VITE_SUPABASE_ANON_KEY` zvlášť pre Production, Preview a Development (odporúčané: samostatný Supabase projekt pre produkciu a pre preview/dev).

## 3. Bezpečnosť
- Vo frontende je iba anon kľúč. Service Role Key je výhradne v Edge Functions (Supabase ho tam dodá sám).
- Vek (min. 13), platnosť kódu, limity pokusov, súhlas zástupcu a čas odhlásenia riešia databáza a Edge Functions, nie prehliadač.
- Prístupový kód je jednorazový. Ak dobrovoľník stratí reláciu (vymaže dáta appky), organizátor mu vytvorí nový kód.

## 4. Lokálne
```
cp .env.example .env   # doplň hodnoty
npm install
npm run dev
```

## Fáza 2
Mapa areálu a oblasť pre offline dlaždice nastav v Admin → Ročník. Pre ostrý festival zváž vlastného poskytovateľa dlaždíc (OSM tile policy obmedzuje hromadné sťahovanie): zmena v `src/lib/offlineMap.ts` (`TILE_URL`) a v `public/sw.js`.

## Fáza 3
Komunikácia (oznamy, chat s moderáciou), incidenty, SOS, počasie, LIVE centrum organizátora, push notifikácie.
Pri spustení nezabudni na pg_cron `escalate-sos`, VAPID kľúče a `VITE_VAPID_PUBLIC_KEY` vo Vercele.

## Dokumentácia
- `docs/SECURITY.md` – bezpečnostný model, kontrolný zoznam, penetračné testy
- `docs/TESTING.md` – testovací plán, offline test, 20 scenárov skúšobného festivalu, go/no-go
- `docs/TRAINING.md` – školenie organizátorov a rýchla karta
- `docs/LAUNCH.md` – nasadenie, monitoring, zálohy, archivácia, plán B
- `supabase/tests/` – `rls_audit.sql`, `rls_tests.sql`; `tests/load/k6-festival.js`; `scripts/`
