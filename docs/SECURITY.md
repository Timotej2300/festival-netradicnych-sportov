# Bezpečnosť – model a kontrolný zoznam

## Princípy
1. **Server rozhoduje.** Vek, platnosť kódu, súhlas zástupcu, čas odhlásenia, pravidlá pre maloletých a oprávnenia vynucuje databáza (RLS + triggery) a Edge Functions. Frontend iba zobrazuje.
2. **Izolácia ročníkov.** Každá tabuľka s údajmi festivalu nesie `edition_id`; politiky vždy porovnávajú s `my_edition()`.
3. **Najmenšie oprávnenia.** Dobrovoľník vidí svoje zmeny, úlohy, dochádzku a výpožičky. Kolegovia: iba meno a rola (funkcia `colleagues()`), nikdy kontakty ani dátum narodenia.
4. **Žiadne tajomstvá v prehliadači.** Vo frontende je iba anon kľúč a verejný VAPID kľúč. Service Role Key, `CODE_PEPPER` a VAPID privátny kľúč sú iba v Edge Functions (Secrets).

## Čo je v appke vynútené (a kde)
| Pravidlo | Kde |
|---|---|
| Min. vek 13 | trigger `enforce_min_age` (profily aj kódy) + Edge Functions |
| Kód min. 9 znakov, jednorazový, hashovaný (HMAC), zneplatniteľný | `create-code`, `login-with-code` (atomické spotrebovanie) |
| Brute-force | `login-with-code`: 5 chýb/IP/15 min + 200 globálne; kódy majú ~59 bitov entropie |
| Súhlas zákonného zástupcu | `guardian_consents`, `has_valid_consent()`, `can_access()`; token v e-maile iba ako hash, jednorazový, s platnosťou |
| Maloletí: nočná práca, max. dĺžka zmeny, zakázané činnosti | trigger `check_shift_rules`, `check_task_rules` |
| Maloletí v chate: bez DM, iba tímové/zónové kanály, bez kontaktov a odkazov | trigger `check_message` |
| Poloha maloletých | nikdy sa nezdieľa priebežne, iba pri SOS (`share_location` ich odmietne) |
| Auto-odhlásenie dobrovoľníkov 2. deň po festivale | `can_access()` (okamžite) + `expire_volunteer_access()` (pg_cron: zruší relácie, push odbery, polohy) |
| Archív iba na čítanie | `block_archived_write` na všetkých tabuľkách ročníka |
| Eskalácia práv | trigger `guard_profile_changes` (nikto si nezmení vlastnú rolu; admin/organizátora mení iba admin) |
| Audit | `audit_log` (kódy, súhlasy, SOS, striedania, ročníky, auto-odhlásenie) |

## Pred ostrým spustením (povinné)
- [ ] `supabase/tests/rls_audit.sql` – všetky kontroly dopadli podľa komentárov.
- [ ] `supabase/tests/rls_tests.sql` na **staging** projekte – „VŠETKY TESTY PREŠLI“.
- [ ] `node scripts/check-secrets.mjs` – bez nálezov.
- [ ] Supabase Auth: potvrdenie e-mailu zapnuté, min. dĺžka hesla ≥ 10, CAPTCHA (Turnstile/hCaptcha) zapnutá pre registráciu.
- [ ] Secrets nastavené: `CODE_PEPPER` (≥ 32 náhodných znakov, **nikdy nemeň po vydaní kódov**), `APP_URL`, `ALLOWED_ORIGIN` (iba doména appky), `VAPID_*`, `RESEND_API_KEY`.
- [ ] `ALLOWED_ORIGIN` nie je `*` v produkcii.
- [ ] pg_cron: `expire-volunteers` (každých 5 min) a `escalate-sos` (každú minútu) bežia (`select * from cron.job;`).
- [ ] Vercel: Production a Preview používajú **iné** Supabase projekty (preview nesmie čítať produkčné dáta).
- [ ] Zapnuté zálohy databázy (Supabase Pro: denné zálohy / PITR) a vyskúšaná obnova na staging.
- [ ] Prvý admin má silné heslo a zapnuté 2FA (Supabase účet aj GitHub aj Vercel).
- [ ] Právne: informácia o spracúvaní osobných údajov (GDPR), text súhlasu zákonného zástupcu schválený právnikom, záznam o spracovateľských činnostiach, sprostredkovateľské zmluvy (Supabase, Vercel, Resend), lehota uchovávania a archivácia/anonymizácia po ročníku. **Túto časť appka nenahrádza, overí ju právnik alebo zodpovedná osoba organizácie.**

## Penetračné testy – čo otestovať (ručne alebo cez OWASP ZAP / Burp)
1. **Horizontálna eskalácia:** s JWT dobrovoľníka A načítať `profiles`, `shifts`, `attendance`, `incidents` iného používateľa/ročníka priamo cez REST (`/rest/v1/...?id=eq.<cudzie>`). Očakávanie: prázdne výsledky.
2. **Vertikálna eskalácia:** `PATCH /rest/v1/profiles?id=eq.<ja>` s `{"role":"admin"}`; `POST access_codes`; `rpc/decide_swap`, `rpc/ack_sos`, `rpc/live_summary` ako dobrovoľník. Očakávanie: zamietnuté.
3. **Kódy:** 6 chybných pokusov z jednej IP → 429; použitie už použitého/zneplatneného/expirovaného kódu → zamietnuté; súbežné použitie jedného kódu → uspeje najviac jedno.
4. **Maloletý bez súhlasu:** po prihlásení nesmie načítať žiadne dáta ročníka (okrem vlastného profilu).
5. **Po festivale:** po `ends_on + 2 dni` (Bratislava) dobrovoľník nič nenačíta a refresh token nefunguje; organizátor ostáva prihlásený.
6. **Chat:** XSS v správach (`<img onerror>`) sa zobrazí ako text; maloletý nemôže poslať číslo/e-mail/odkaz.
7. **Edge Functions:** volanie bez `Authorization`, s cudzím JWT, s cudzím `id` v `notify`/`consent`.
8. **Poloha:** maloletý volá `rpc/share_location` → zamietnuté; po odchode z práce sa poloha vymaže.
9. **Hlavičky:** `X-Frame-Options`, `nosniff`, `Referrer-Policy` (nastavené vo `vercel.json`). Zváž pridať Content-Security-Policy po otestovaní s Leaflet/OSM a Open-Meteo.

## Známe obmedzenia (vedomé rozhodnutia)
- Prístupový kód je „nosný“ – kto ho má, vstúpi. Preto je jednorazový, s expiráciou a zneplatnením. Kód odovzdávaj osobne alebo cez zabezpečený kanál.
- Stratená relácia (vymazané dáta appky) = potrebný nový kód.
- SOS vyžaduje internet. Pri offline stave appka ponúkne volanie 112/organizátora.
- Verejná registrácia je chránená limitmi, nie CAPTCHA – zapni ju v Supabase Auth.
