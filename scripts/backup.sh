#!/usr/bin/env bash
# Záloha databázy (formát pg_dump custom). Spúšťaj pred každou zmenou stavu ročníka, pred archiváciou a pred festivalom.
# Použitie:  DATABASE_URL="postgresql://postgres:HESLO@db.xxx.supabase.co:5432/postgres" ./scripts/backup.sh
# Obnova:    pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL_STAGING" zaloha-YYYYMMDD-HHMM.dump
set -euo pipefail
: "${DATABASE_URL:?Nastav DATABASE_URL}"
out="zaloha-$(date +%Y%m%d-%H%M).dump"
pg_dump --format=custom --no-owner --schema=public --schema=auth "$DATABASE_URL" --file "$out"
echo "Záloha uložená: $out ($(du -h "$out" | cut -f1))"
echo "Uchovaj ju mimo repozitára (šifrované úložisko). Obsahuje osobné údaje dobrovoľníkov."
