-- Automatické testy izolácie ročníkov, rolí a pravidiel pre maloletých.
-- SPUSTI LEN NA STAGING / TESTOVACOM PROJEKTE. Všetko beží v transakcii a na konci sa vráti späť (ROLLBACK).
-- Predpoklad: migrácie 0001–0003 sú nasadené. Každý test pri zlyhaní vyhodí výnimku s názvom testu.

begin;

-- ---------- Testovacie dáta (ako postgres) ----------
insert into public.editions (id, year, name, status) values
  ('00000000-0000-0000-0000-0000000000e1', 2098, 'TEST A', 'active'),
  ('00000000-0000-0000-0000-0000000000e2', 2099, 'TEST B', 'active');

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000a001', 'admin-a@test.invalid'),
  ('00000000-0000-0000-0000-00000000a002', 'vol-a@test.invalid'),
  ('00000000-0000-0000-0000-00000000a003', 'minor-a@test.invalid'),
  ('00000000-0000-0000-0000-00000000b001', 'vol-b@test.invalid');

insert into public.teams (id, edition_id, name) values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000e1', 'Tím A1');

insert into public.profiles (id, edition_id, first_name, last_name, birth_date, role, status, team_id) values
  ('00000000-0000-0000-0000-00000000a001', '00000000-0000-0000-0000-0000000000e1', 'Admin', 'A', '1990-01-01', 'admin', 'active', null),
  ('00000000-0000-0000-0000-00000000a002', '00000000-0000-0000-0000-0000000000e1', 'Vol', 'A', '1995-05-05', 'volunteer', 'active', '00000000-0000-0000-0000-0000000000f1'),
  ('00000000-0000-0000-0000-00000000a003', '00000000-0000-0000-0000-0000000000e1', 'Minor', 'A', (current_date - interval '15 years')::date, 'volunteer', 'active', '00000000-0000-0000-0000-0000000000f1'),
  ('00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-0000000000e2', 'Vol', 'B', '1995-05-05', 'volunteer', 'active', null);

-- Pomocná funkcia: spusti dotaz ako daný používateľ (rola authenticated + JWT sub).
create function pg_temp.as_user(uid uuid, q text) returns bigint language plpgsql as $$
declare n bigint;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  execute q into n;
  perform set_config('role', 'postgres', true);
  return n;
end $$;

-- Pomocná funkcia: očakáva sa chyba (RLS / trigger). Vráti text chyby.
create function pg_temp.expect_error(uid uuid, q text) returns text language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  begin
    execute q;
  exception when others then
    perform set_config('role', 'postgres', true);
    return sqlerrm;
  end;
  perform set_config('role', 'postgres', true);
  return null;
end $$;

-- ---------- Izolácia ročníkov a rolí ----------
do $$
declare n bigint;
begin
  -- bežný dobrovoľník vidí iba vlastný profil (nie kolegov z tímu)
  n := pg_temp.as_user('00000000-0000-0000-0000-00000000a002', 'select count(*) from public.profiles');
  if n <> 1 then raise exception 'TEST 1 zlyhal: dobrovoľník A vidí % profilov (očakávaný 1)', n; end if;
end $$;

do $$
declare n bigint;
begin
  n := pg_temp.as_user('00000000-0000-0000-0000-00000000b001', 'select count(*) from public.profiles where edition_id = ''00000000-0000-0000-0000-0000000000e1''');
  if n <> 0 then raise exception 'TEST 2 zlyhal: dobrovoľník ročníka B vidí % profilov ročníka A', n; end if;

  n := pg_temp.as_user('00000000-0000-0000-0000-00000000a002', 'select count(*) from public.editions');
  if n <> 1 then raise exception 'TEST 3 zlyhal: dobrovoľník vidí % ročníkov (očakávané 1)', n; end if;

  n := pg_temp.as_user('00000000-0000-0000-0000-00000000a001', 'select count(*) from public.profiles');
  if n <> 3 then raise exception 'TEST 4 zlyhal: admin A vidí % profilov (očakávané 3, iba jeho ročník)', n; end if;

  -- dobrovoľník nesmie povýšiť sám seba (UPDATE nemá politiku -> 0 riadkov)
  n := pg_temp.as_user('00000000-0000-0000-0000-00000000a002', 'with u as (update public.profiles set role = ''admin'' where id = auth.uid() returning 1) select count(*) from u');
  if n <> 0 then raise exception 'TEST 5 zlyhal: dobrovoľník zmenil vlastnú rolu'; end if;

  -- dobrovoľník nesmie vytvárať kódy
  if pg_temp.expect_error('00000000-0000-0000-0000-00000000a002', 'insert into public.access_codes (edition_id, code_hash, first_name, last_name, birth_date, created_by) values (''00000000-0000-0000-0000-0000000000e1'', ''x'', ''a'', ''b'', ''1990-01-01'', auth.uid())') is null
  then raise exception 'TEST 6 zlyhal: dobrovoľník vložil prístupový kód'; end if;

  -- maloletý bez súhlasu nemá prístup (can_access = false -> nevidí tímy)
  n := pg_temp.as_user('00000000-0000-0000-0000-00000000a003', 'select count(*) from public.teams');
  if n <> 0 then raise exception 'TEST 7 zlyhal: maloletý bez súhlasu vidí % tímov', n; end if;
end $$;

-- ---------- Pravidlá pre maloletých a obmedzenia ----------
do $$
declare err text;
begin
  -- vek pod 13 rokov
  begin
    insert into public.access_codes (edition_id, code_hash, first_name, last_name, birth_date, created_by)
    values ('00000000-0000-0000-0000-0000000000e1', 'age12', 'Mladý', 'Test', (current_date - interval '12 years')::date, '00000000-0000-0000-0000-00000000a001');
    raise exception 'TEST 8 zlyhal: kód pre 12-ročného bol vytvorený';
  exception when sqlstate 'P0001' then null; end;

  -- nočná zmena maloletého (22:00–23:00 Bratislava)
  begin
    insert into public.shifts (edition_id, profile_id, starts_at, ends_at)
    values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-00000000a003',
            (date '2098-07-10' + time '22:00') at time zone 'Europe/Bratislava', (date '2098-07-10' + time '23:00') at time zone 'Europe/Bratislava');
    raise exception 'TEST 9 zlyhal: nočná zmena maloletého bola povolená';
  exception when others then if sqlerrm like 'TEST 9%' then raise; end if; end;

  -- príliš dlhá zmena maloletého (10 h cez deň)
  begin
    insert into public.shifts (edition_id, profile_id, starts_at, ends_at)
    values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-00000000a003',
            (date '2098-07-10' + time '08:00') at time zone 'Europe/Bratislava', (date '2098-07-10' + time '18:00') at time zone 'Europe/Bratislava');
    raise exception 'TEST 10 zlyhal: 10-hodinová zmena maloletého bola povolená';
  exception when others then if sqlerrm like 'TEST 10%' then raise; end if; end;

  -- prekrývanie zmien dospelého
  insert into public.shifts (edition_id, profile_id, starts_at, ends_at)
  values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-00000000a002',
          (date '2098-07-10' + time '09:00') at time zone 'Europe/Bratislava', (date '2098-07-10' + time '13:00') at time zone 'Europe/Bratislava');
  begin
    insert into public.shifts (edition_id, profile_id, starts_at, ends_at)
    values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-00000000a002',
            (date '2098-07-10' + time '12:00') at time zone 'Europe/Bratislava', (date '2098-07-10' + time '15:00') at time zone 'Europe/Bratislava');
    raise exception 'TEST 11 zlyhal: prekrývajúce sa zmeny boli povolené';
  exception when exclusion_violation then null; end;

  -- chat: maloletý do všeobecného kanála
  begin
    insert into public.messages (edition_id, channel_id, sender_id, body)
    select edition_id, id, '00000000-0000-0000-0000-00000000a003', 'ahoj' from public.channels where edition_id = '00000000-0000-0000-0000-0000000000e1' and kind = 'general';
    raise exception 'TEST 12 zlyhal: maloletý napísal do všeobecného kanála';
  exception when others then if sqlerrm like 'TEST 12%' then raise; end if; end;

  -- chat: maloletý posiela telefónne číslo / odkaz do tímového kanála
  begin
    insert into public.messages (edition_id, channel_id, sender_id, body)
    select edition_id, id, '00000000-0000-0000-0000-00000000a003', 'zavolaj mi 0905 123 456' from public.channels where team_id = '00000000-0000-0000-0000-0000000000f1';
    raise exception 'TEST 13 zlyhal: maloletý poslal telefónne číslo';
  exception when others then if sqlerrm like 'TEST 13%' then raise; end if; end;
  begin
    insert into public.messages (edition_id, channel_id, sender_id, body)
    select edition_id, id, '00000000-0000-0000-0000-00000000a003', 'pozri https://example.com' from public.channels where team_id = '00000000-0000-0000-0000-0000000000f1';
    raise exception 'TEST 14 zlyhal: maloletý poslal odkaz';
  exception when others then if sqlerrm like 'TEST 14%' then raise; end if; end;

  -- chat: bežná správa maloletého v tímovom kanáli prejde
  insert into public.messages (edition_id, channel_id, sender_id, body)
  select edition_id, id, '00000000-0000-0000-0000-00000000a003', 'som na mieste' from public.channels where team_id = '00000000-0000-0000-0000-0000000000f1';

  -- inventár: nedá sa vydať viac kusov, než je na sklade
  insert into public.inventory_items (id, edition_id, name, total_qty) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000e1', 'Test lopta', 2);
  begin
    insert into public.inventory_loans (edition_id, item_id, profile_id, qty) values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000a002', 3);
    raise exception 'TEST 15 zlyhal: vydaných viac kusov než na sklade';
  exception when others then if sqlerrm like 'TEST 15%' then raise; end if; end;

  -- archivovaný ročník je iba na čítanie
  update public.editions set status = 'archived' where id = '00000000-0000-0000-0000-0000000000e2';
  begin
    insert into public.teams (edition_id, name) values ('00000000-0000-0000-0000-0000000000e2', 'Nový tím');
    raise exception 'TEST 16 zlyhal: zápis do archivovaného ročníka prešiel';
  exception when others then if sqlerrm like 'TEST 16%' then raise; end if; end;

  raise notice 'VŠETKY TESTY PREŠLI (1–16)';
end $$;

rollback;
