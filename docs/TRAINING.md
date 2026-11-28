# Školenie organizátorov (cca 90 minút)

## Blok 1 – Pred festivalom (20 min)
- **Ročník a životný cyklus:** Príprava → Konfigurácia → Registrácia → Aktívny festival → Ukončenie → Archivácia. Stav mení administrátor v *Admin → Ročník*. Pred každou zmenou stavu urob zálohu (`scripts/backup.sh`).
- **Nastav:** dátumy festivalu (od nich závisí auto-odhlásenie), mapu areálu + oblasť pre offline, **núdzové telefónne číslo**, pravidlá pre maloletých (nočná práca, max. hodiny).
- **Štruktúra:** tímy, zóny (s kapacitou a súradnicami), športoviská, body na mape, program, šablóny zmien, príručka, inventár.
- **Nový ročník:** *Admin → Ročník → Nový ročník* skopíruje iba štruktúru. Ľudia, dochádzka a incidenty sa nikdy nekopírujú.

## Blok 2 – Ľudia a maloletí (20 min)
- **Kód:** *Admin → Kódy*. Zadáš údaje dobrovoľníka, appka vygeneruje kód **a zobrazí ho iba raz**. Odovzdaj ho osobne alebo zabezpečeným kanálom. Stratený/odcudzený kód → *Zneplatniť* a vytvor nový.
- **Verejná registrácia:** zapína sa v nastaveniach ročníka; schvaľovanie v *Používatelia*.
- **Maloletí (13–17):** po prvom vstupe nemajú prístup, kým zástupca neudelí súhlas cez e-mailový odkaz. Súhlas môžeš odvolať. Server nedovolí maloletému nočnú zmenu, príliš dlhú zmenu, zakázané činnosti ani kontakty v chate. Poloha sa u maloletých odosiela iba pri SOS.
- **Dochádzka:** dobrovoľník sa prihlási na zmenu (30 min pred začiatkom). Ty potvrdzuješ odpracované hodiny a exportuješ CSV pre potvrdenia.

## Blok 3 – Počas festivalu: LIVE centrum (30 min)
Otvor *Admin → LIVE centrum* a **klikni „Zapnúť zvuk SOS“** (prehliadač zvuk bez kliknutia nepustí). Nechaj okno otvorené na hlavnom monitore.

| Situácia | Postup |
|---|---|
| **SOS poplach** (červený rám, zvuk) | 1) Hneď **Prijať** (dobrovoľník uvidí „Pomoc je na ceste“). 2) Zavolaj mu (číslo je v karte) a pošli najbližšieho človeka podľa polohy na mape. 3) Pri ohrození života volaj **112**. 4) Po zásahu **Vyriešené** alebo **Falošný poplach**. Neprijatý poplach nad 60 s pulzuje – nikdy ho neignoruj. |
| **Incident** | *Beriem* alebo prideľ kolegovi → stav „Rieši sa“ → po vyriešení napíš riešenie. História sa zapisuje automaticky. Kritické hlásenia ti prídu ako push. |
| **Počasie** | Pri upozornení (búrka, vietor) pošli **urgentný oznam** a v paneli „Program dnes“ použi *Posunúť/Zrušiť* – zmena sa hneď zobrazí všetkým. |
| **Chýbajúci** | Panel „Chýbajú na zmene“ → zavolaj, prípadne pridaj náhradu v *Zmeny a striedania*. |
| **Striedania** | *Zmeny a striedania* → schváliť/zamietnuť. Server skontroluje prekrývanie a pravidlá pre maloletých. |
| **Chat** | *Moderácia chatu*: nahlásené správy hore. Skryť správu, umlčať na 24 h. Súkromné správy neexistujú. |

**Zlaté pravidlá:** SOS má vždy prednosť. Nikdy nezdieľaj prístupové kódy v otvorených skupinách. Osobné údaje (telefóny, dátumy narodenia) nikomu nediktuj ani nefotografuj.

## Blok 4 – Po festivale (10 min)
1. Skontroluj a potvrď dochádzku, exportuj CSV.
2. Stav ročníka → **Ukončenie**. Dobrovoľníkom sa prístup automaticky ukončí druhý deň po konci festivalu (podľa dátumu v nastaveniach); organizátori ostávajú prihlásení.
3. Záloha → **Archivácia** (ročník je odvtedy iba na čítanie).
4. Dodrž lehoty uchovávania osobných údajov podľa interných pravidiel organizácie.

## Rýchla karta (vytlač)
- SOS → **Prijať** → zavolať → pomoc na miesto → **Vyriešené**. Život ohrozený → **112**.
- Búrka/vietor → urgentný oznam + posun programu.
- Podozrivé správy v chate → skryť + umlčať + incident.
- Strata kódu → zneplatniť + nový kód.
