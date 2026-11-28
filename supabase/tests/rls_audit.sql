-- RLS / oprávnenia – bezpečnostný audit databázy. Spusti v SQL editore Supabase (staging aj production).
-- Každý dotaz má v komentári, čo je v poriadku.

-- 1) Tabuľky v schéme public BEZ zapnutého RLS. OČAKÁVANÉ: žiadny riadok.
select tablename as "TABUĽKA BEZ RLS" from pg_tables where schemaname = 'public' and not rowsecurity;

-- 2) Tabuľky s RLS, ale bez politiky = nikto z klienta nemá prístup. OČAKÁVANÉ: iba login_attempts.
select c.relname as "RLS BEZ POLITIKY (prístup iba service role)"
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
  and not exists (select 1 from pg_policy p where p.polrelid = c.oid);

-- 3) SECURITY DEFINER funkcie bez pevného search_path (riziko podvrhnutia objektov). OČAKÁVANÉ: žiadny riadok.
select p.proname as "DEFINER BEZ search_path"
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prosecdef
  and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%');

-- 4) Funkcie, ktoré smie volať neprihlásený (anon). OČAKÁVANÉ: pomocné funkcie bez efektu
--    (can_access, my_*, is_*, age_on…) a verejné public_edition_info. Citlivé RPC (trigger_sos, decide_swap, live_summary…) tu byť nesmú.
select p.proname as "ANON MÔŽE VOLAŤ"
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute') and p.prokind = 'f'
order by 1;

-- 5) Citlivé funkcie, ktoré anon volať NESMIE. OČAKÁVANÉ: všade false.
select f, has_function_privilege('anon', ('public.' || f)::regprocedure, 'execute') as anon_moze
from unnest(array[
  'expire_volunteer_access()', 'escalate_sos()', 'live_summary()', 'my_sos()', 'ack_sos(uuid)', 'resolve_sos(uuid,boolean)',
  'check_out()', 'stop_sharing_location()', 'colleagues()', 'open_swaps()'
]) as f;

-- 6) Prehľad politík (skontroluj, že každá tabuľka s edition_id obsahuje obmedzenie na edition_id = my_edition()).
select tablename, policyname, cmd, qual, with_check from pg_policies where schemaname = 'public' order by tablename, cmd, policyname;

-- 7) Tabuľky s edition_id, ktorých politiky nespomínajú my_edition() ani auth.uid(). OČAKÁVANÉ: žiadny riadok.
select distinct c.table_name as "ROČNÍK NIE JE V POLITIKÁCH"
from information_schema.columns c
where c.table_schema = 'public' and c.column_name = 'edition_id'
  and c.table_name not in ('editions')
  and not exists (
    select 1 from pg_policies p
    where p.schemaname = 'public' and p.tablename = c.table_name
      and (coalesce(p.qual, '') || coalesce(p.with_check, '')) ~ '(my_edition|auth\.uid|channel_access)'
  );
