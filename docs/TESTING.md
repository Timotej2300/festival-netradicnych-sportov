# Testovací plán a skúšobný festival

## 1. Automatické kontroly
| Čo | Ako | Kedy |
|---|---|---|
| Typy + build | `npm run build` | každý commit (Vercel to robí pri deployi) |
| Tajomstvá vo frontende | `node scripts/check-secrets.mjs` | pred každým nasadením |
| RLS audit | `supabase/tests/rls_audit.sql` | po každej migrácii |
| Izolácia, roly, pravidlá maloletých | `supabase/tests/rls_tests.sql` (staging, končí ROLLBACK) | po každej migrácii |
| Záťaž | `k6 run … tests/load/k6-festival.js` (staging) | 2 týždne pred festivalom |

**Záťažový cieľ:** 300 súbežných dobrovoľníkov, p95 < 800 ms, chyby < 1 %. Realtime (chat, SOS, LIVE centrum): over na staging s 100+ otvorenými klientmi (limit súbežných pripojení závisí od plánu Supabase – skontroluj pred festivalom a prípadne zvýš).

## 2. Offline test (reálne telefóny, iOS Safari + Android Chrome)
1. Otvor appku online, prejdi: Domov, Mapa, Program, Príručka, Oznamy → dáta sa uložia.
2. Mapa → „Uložiť offline“ (na Wi-Fi).
3. Zapni režim v lietadle a **úplne zavri a znova otvor appku**.
4. Očakávanie: appka sa otvorí, zobrazí sa „Offline“, program/príručka/oznamy/mapa areálu fungujú, SOS ukáže núdzové čísla a hlási, že sa nedá odoslať.
5. Vypni režim v lietadle: dáta sa obnovia, značka „Offline“ zmizne.
6. Poznámka: dlaždice mimo stiahnutej oblasti a nové dáta offline nebudú.

## 3. Skúšobný festival (1 deň, 15–25 ľudí, reálne telefóny, aspoň 2 maloletí s reálnym súhlasom zástupcu)
**Príprava (týždeň pred):** staging projekt s kópiou štruktúry (tímy, zóny, program, šablóny), nastavená mapa a núdzový telefón, vytvorené kódy pre testerov, jeden tester je „maloletý“ (dátum narodenia 15 rokov).

| # | Scenár | Očakávaný výsledok | ✓ |
|---|---|---|---|
| 1 | Dobrovoľník zadá kód | Vstúpi, kód už nefunguje druhýkrát | |
| 2 | Maloletý zadá kód | Vidí obrazovku „Čaká sa na súhlas“; zástupca dostane e-mail, udelí súhlas → prístup sa po „Skontrolovať“ otvorí | |
| 3 | Verejná registrácia dospelého s ručným schválením | Čaká; po schválení organizátorom vstúpi | |
| 4 | Registrácia 12-ročného | Zamietnutá s vysvetlením | |
| 5 | Organizátor priradí maloletému nočnú zmenu | Server odmietne s dôvodom | |
| 6 | Príchod/odchod na zmenu | Hodiny sa počítajú, v admin dochádzke sa dajú potvrdiť, export CSV sedí | |
| 7 | Striedanie: A ponúkne, B prevezme, organizátor schváli | Zmena prejde na B; pri prekrytí B sa schválenie odmietne | |
| 8 | Úloha s min. vekom 16 priradená maloletému | Odmietnutá | |
| 9 | Hromadný urgentný oznam | Push dorazí do ≤ 10 s na zariadenia so zapnutými upozorneniami; zobrazí sa banner na Domov | |
| 10 | Tímový chat: maloletý pošle číslo / odkaz | Zablokované s vysvetlením; bežná správa prejde | |
| 11 | Nahlásenie správy → organizátor skryje + umlčí | Správa sa skryje, používateľ nemôže písať | |
| 12 | Incident (kritický) | Push organizátorom, objaví sa v LIVE centre, história sa zapisuje, hlásiteľ vidí zmeny stavu | |
| 13 | **SOS** (podržanie 1,5 s) | LIVE centrum: alarm + zvuk do ≤ 5 s, poloha na mape; „Prijať“ → dobrovoľník vidí „Pomoc je na ceste“. Neprijatý > 60 s → zvýraznenie a núdzové čísla | |
| 14 | SOS bez signálu | Jasná hláška + tlačidlá na volanie | |
| 15 | Zdieľanie polohy dospelého počas zmeny | Bod na LIVE mape; po odchode zmizne. Maloletý možnosť nemá | |
| 16 | Počasie: simulovaná búrka (zníž prahy / testovací oznam) → organizátor posunie program | Zmena sa okamžite zobrazí všetkým (realtime) | |
| 17 | Chýbajúci na zmene | Objaví sa v „Chýbajú na zmene“ | |
| 18 | Auto-odhlásenie: nastav `ends_on` tak, aby cutoff nastal teraz | Dobrovoľník stratí prístup, organizátor ostane | |
| 19 | Inventár: výdaj viac kusov než je | Odmietnuté | |
| 20 | Ukončenie → archivácia ročníka | Všetko iba na čítanie; nový ročník skopíruje len štruktúru | |

**Vyhodnotenie:** zaznamenaj čas doručenia push a SOS, počet chýb, čo zmiatlo testerov. Opravy → opakuj scenáre 9, 12, 13.

## 4. Kritériá „go / no-go“ pre ostrý festival
- Scenáre 1–20 prešli, bez otvorených kritických chýb.
- SOS: doručenie a potvrdenie pod 10 s na 3 rôznych zariadeniach (iOS, Android, desktop).
- RLS audit a testy čisté, záloha a obnova vyskúšané.
- Aspoň 2 organizátori absolvovali školenie (docs/TRAINING.md) a vedia postup pri SOS.
