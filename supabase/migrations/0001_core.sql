-- Festival netradičných športov – Fáza 1: jadro databázy
-- Každý ročník je samostatný: všetky tabuľky nesú edition_id a RLS ho vynucuje.

create extension if not exists pgcrypto;

-- ---------- Typy ----------
create type edition_status as enum ('preparation','configuration','registration','active','ended','archived');
create type app_role as enum ('admin','organizer','team_lead','volunteer');
create type profile_status as enum ('pending','active','rejected','disabled');
create type consent_status as enum ('pending','granted','denied','revoked','expired');

-- ---------- Ročníky ----------
create table public.editions (
  id uuid primary key default gen_random_uuid(),
  year int not null unique check (year between 2020 and 2100),
  name text not null,
  status edition_status not null default 'preparation',
  starts_on date,
  ends_on date,
  settings jsonb not null default jsonb_build_object(
    'public_registration', false,
    'auto_accept', false,
    'max_volunteers', null,
    'min_age', 13,
    'adult_age', 18,
    'require_phone', false,
    'default_role', 'volunteer',
    'minor_night_work_allowed', false,
    'minor_night_from', '20:00',
    'minor_night_to', '06:00',
    'minor_max_shift_hours', 6,
    'minor_blocked_activities', '[]'::jsonb,
    'consent_valid_days', 400
  ),
  created_by uuid,
  created_at timestamptz not null default now(),
  check (ends_on is null or starts_on is null or ends_on >= starts_on)
);

-- ---------- Tímy a zóny (základ; rozšíri sa vo Fáze 2) ----------
create table public.teams (
  id uuid primary key default gen_random_uuid(),
  edition_id uuid not null references public.editions(id) on delete cascade,
  name text not null,
  color text,
  created_at timestamptz not null default now(),
  unique (edition_id, name)
);

create table public.zones (
  id uuid primary key default gen_random_uuid(),
  edition_id uuid not null references public.editions(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  unique (edition_id, name)
);

-- ---------- Profily (účet = jeden ročník) ----------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  edition_id uuid not null references public.editions(id) on delete cascade,
  first_name text not null,
  last_name text not null,
  birth_date date not null,
  email text,
  phone text,
  role app_role not null default 'volunteer',
  team_id uuid references public.teams(id) on delete set null,
  zone_id uuid references public.zones(id) on delete set null,
  status profile_status not null default 'pending',
  source text not null default 'code' check (source in ('code','public','admin')),
  created_at timestamptz not null default now()
);
create index on public.profiles (edition_id, role);
create index on public.profiles (edition_id, status);

-- ---------- Prístupové kódy ----------
-- Kód sa generuje na serveri (edge function), ukladá sa iba HMAC hash.
create table public.access_codes (
  id uuid primary key default gen_random_uuid(),
  edition_id uuid not null references public.editions(id) on delete cascade,
  code_hash text not null unique,
  first_name text not null,
  last_name text not null,
  birth_date date not null,
  email text,
  phone text,
  role app_role not null default 'volunteer',
  team_id uuid references public.teams(id) on delete set null,
  zone_id uuid references public.zones(id) on delete set null,
  extra jsonb not null default '{}'::jsonb,
  expires_at timestamptz,
  used_at timestamptz,
  used_by uuid references public.profiles(id) on delete set null,
  revoked_at timestamptz,
  created_by uuid not null,
  created_at timestamptz not null default now()
);
create index on public.access_codes (edition_id);

-- ---------- Ochrana proti brute-force ----------
create table public.login_attempts (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  success boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.login_attempts (ip_hash, created_at desc);

-- ---------- Súhlas zákonného zástupcu ----------
create table public.guardian_consents (
  id uuid primary key default gen_random_uuid(),
  edition_id uuid not null references public.editions(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  guardian_name text not null,
  guardian_email text not null,
  guardian_phone text,
  relationship text,
  token_hash text not null unique,
  status consent_status not null default 'pending',
  consent_text_version text not null default 'v1',
  requested_at timestamptz not null default now(),
  decided_at timestamptz,
  expires_at timestamptz not null,
  decision_ip_hash text,
  decision_user_agent text,
  revoked_at timestamptz,
  revoked_reason text
);
create index on public.guardian_consents (profile_id, status);

-- ---------- Audit log ----------
create table public.audit_log (
  id bigint generated always as identity primary key,
  edition_id uuid references public.editions(id) on delete set null,
  actor_id uuid,
  action text not null,
  target_type text,
  target_id text,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index on public.audit_log (edition_id, created_at desc);

-- ---------- Pomocné funkcie ----------
create or replace function public.age_on(birth date, on_day date default current_date)
returns int language sql immutable as $$
  select extract(year from age(on_day, birth))::int
$$;

create or replace function public.my_profile()
returns public.profiles language sql stable security definer set search_path = public as $$
  select * from public.profiles where id = auth.uid()
$$;

create or replace function public.my_edition() returns uuid
language sql stable security definer set search_path = public as $$
  select edition_id from public.profiles where id = auth.uid()
$$;

create or replace function public.my_role() returns app_role
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid()
$$;

-- Kedy sa dobrovoľníkovi automaticky ukončí prístup: druhý deň po skončení festivalu (čas Bratislava).
create or replace function public.volunteer_cutoff(ed public.editions)
returns timestamptz language sql immutable as $$
  select case when ed.ends_on is null then null
  else ((ed.ends_on + 2)::timestamp at time zone 'Europe/Bratislava') end
$$;
-- ends_on + 2 dni o 00:00 = začiatok druhého dňa po skončení.

-- Súhlas zákonného zástupcu platný?
create or replace function public.has_valid_consent(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.guardian_consents c
    where c.profile_id = p and c.status = 'granted' and c.expires_at > now()
  )
$$;

-- Môže používateľ práve teraz používať appku? (server rozhoduje o čase aj veku)
create or replace function public.can_access() returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  p public.profiles;
  ed public.editions;
  cut timestamptz;
  adult int;
begin
  select * into p from public.profiles where id = auth.uid();
  if not found or p.status <> 'active' then return false; end if;
  select * into ed from public.editions where id = p.edition_id;
  if not found then return false; end if;
  if p.role = 'volunteer' or p.role = 'team_lead' then
    cut := public.volunteer_cutoff(ed);
    if cut is not null and now() >= cut then return false; end if;
    adult := coalesce((ed.settings->>'adult_age')::int, 18);
    if public.age_on(p.birth_date) < adult and not public.has_valid_consent(p.id) then
      return false;
    end if;
  end if;
  return true;
end $$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select public.can_access() and public.my_role() in ('admin','organizer')
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select public.can_access() and public.my_role() = 'admin'
$$;

create or replace function public.log_audit(ed uuid, act text, ttype text, tid text, m jsonb default '{}')
returns void language sql security definer set search_path = public as $$
  insert into public.audit_log(edition_id, actor_id, action, target_type, target_id, meta)
  values (ed, auth.uid(), act, ttype, tid, m)
$$;
revoke all on function public.log_audit from public, anon, authenticated;

-- ---------- Serverové pravidlá: vek min. 13 ----------
create or replace function public.enforce_min_age() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  min_age int;
begin
  select coalesce((settings->>'min_age')::int, 13) into min_age from public.editions where id = new.edition_id;
  if public.age_on(new.birth_date) < min_age then
    raise exception 'Dobrovoľník musí mať minimálne % rokov.', min_age using errcode = 'P0001';
  end if;
  if new.birth_date > current_date then
    raise exception 'Neplatný dátum narodenia.' using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger profiles_min_age before insert or update of birth_date on public.profiles
for each row execute function public.enforce_min_age();

create trigger access_codes_min_age before insert or update of birth_date on public.access_codes
for each row execute function public.enforce_min_age();

-- Zmena ročníka profilu je zakázaná (účty sú viazané na ročník).
create or replace function public.lock_profile_edition() returns trigger
language plpgsql as $$
begin
  if new.edition_id <> old.edition_id then
    raise exception 'Účet nemožno presunúť do iného ročníka.';
  end if;
  return new;
end $$;
create trigger profiles_lock_edition before update on public.profiles
for each row execute function public.lock_profile_edition();

-- Ochrana pred eskaláciou práv: nikto nemení vlastnú rolu/stav; rolu admin/organizer prideľuje iba admin;
-- organizátor nemôže meniť ani vypínať administrátorov. (Edge funkcie bežia bez auth.uid(), preto prechádzajú.)
create or replace function public.guard_profile_changes() returns trigger
language plpgsql security definer set search_path = public as $$
declare actor public.profiles;
begin
  if auth.uid() is null then return new; end if;
  select * into actor from public.profiles where id = auth.uid();
  if new.id = auth.uid() and (new.role <> old.role or new.status <> old.status) then
    raise exception 'Vlastnú rolu ani stav nemožno meniť.';
  end if;
  if (new.role in ('admin','organizer') or old.role in ('admin','organizer')) and new.role <> old.role
     and actor.role <> 'admin' then
    raise exception 'Rolu admin/organizátor môže meniť iba administrátor.';
  end if;
  if old.role = 'admin' and actor.role <> 'admin' then
    raise exception 'Administrátora môže upravovať iba administrátor.';
  end if;
  return new;
end $$;
create trigger profiles_guard before update on public.profiles
for each row execute function public.guard_profile_changes();

-- Archivovaný ročník je iba na čítanie: blokuje zápis do tímov, zón a profilov.
create or replace function public.block_archived_write() returns trigger
language plpgsql security definer set search_path = public as $$
declare ed uuid; st edition_status;
begin
  ed := coalesce(new.edition_id, old.edition_id);
  select status into st from public.editions where id = ed;
  if st = 'archived' then
    raise exception 'Ročník je archivovaný a je iba na čítanie.';
  end if;
  return coalesce(new, old);
end $$;
create trigger teams_archived before insert or update or delete on public.teams
for each row execute function public.block_archived_write();
create trigger zones_archived before insert or update or delete on public.zones
for each row execute function public.block_archived_write();
create trigger codes_archived before insert or update or delete on public.access_codes
for each row execute function public.block_archived_write();

-- Archivovaný ročník sa nedá meniť okrem návratu stavu adminom.
create or replace function public.editions_guard() returns trigger
language plpgsql as $$
begin
  if old.status = 'archived' and new.status = 'archived' then
    raise exception 'Archivovaný ročník je iba na čítanie.';
  end if;
  return new;
end $$;
create trigger editions_guard_trg before update on public.editions
for each row execute function public.editions_guard();

-- ---------- Automatické ukončenie prístupu dobrovoľníkov ----------
-- Beží cez pg_cron každých 5 minút. Ruší relácie a deaktivuje účty po cutoff čase.
create or replace function public.expire_volunteer_access() returns int
language plpgsql security definer set search_path = public, auth as $$
declare n int := 0; r record;
begin
  for r in
    select p.id, p.edition_id from public.profiles p
    join public.editions e on e.id = p.edition_id
    where p.role in ('volunteer','team_lead')
      and p.status = 'active'
      and e.ends_on is not null
      and now() >= public.volunteer_cutoff(e)
  loop
    delete from auth.sessions where user_id = r.id;
    delete from auth.refresh_tokens where user_id = r.id::text;
    update public.profiles set status = 'disabled' where id = r.id;
    insert into public.audit_log(edition_id, actor_id, action, target_type, target_id, meta)
      values (r.edition_id, null, 'auto_logout', 'profile', r.id::text, '{"reason":"festival_ended"}');
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.expire_volunteer_access from public, anon, authenticated;

-- Zapni pg_cron v Supabase (Database -> Extensions) a potom spusti:
-- select cron.schedule('expire-volunteers', '*/5 * * * *', $$select public.expire_volunteer_access()$$);

-- ---------- RLS ----------
alter table public.editions enable row level security;
alter table public.teams enable row level security;
alter table public.zones enable row level security;
alter table public.profiles enable row level security;
alter table public.access_codes enable row level security;
alter table public.login_attempts enable row level security;
alter table public.guardian_consents enable row level security;
alter table public.audit_log enable row level security;

-- Ročníky: používateľ vidí iba svoj ročník; zapisuje iba admin.
create policy editions_read on public.editions for select to authenticated
  using (public.can_access() and id = public.my_edition());
create policy editions_write on public.editions for update to authenticated
  using (public.is_admin() and id = public.my_edition())
  with check (public.is_admin() and id = public.my_edition());

-- Tímy a zóny: čítať môže každý aktívny používateľ ročníka; meniť staff.
create policy teams_read on public.teams for select to authenticated
  using (public.can_access() and edition_id = public.my_edition());
create policy teams_write on public.teams for all to authenticated
  using (public.is_staff() and edition_id = public.my_edition())
  with check (public.is_staff() and edition_id = public.my_edition());

create policy zones_read on public.zones for select to authenticated
  using (public.can_access() and edition_id = public.my_edition());
create policy zones_write on public.zones for all to authenticated
  using (public.is_staff() and edition_id = public.my_edition())
  with check (public.is_staff() and edition_id = public.my_edition());

-- Profily: vlastný profil vždy (aby appka vedela zobraziť stav čakania/súhlasu),
-- ostatných iba staff; vedúci tímu vidí svoj tím.
create policy profiles_self on public.profiles for select to authenticated
  using (id = auth.uid());
create policy profiles_staff_read on public.profiles for select to authenticated
  using (public.is_staff() and edition_id = public.my_edition());
create policy profiles_lead_read on public.profiles for select to authenticated
  using (
    public.can_access() and public.my_role() = 'team_lead'
    and edition_id = public.my_edition()
    and team_id is not null and team_id = (select team_id from public.my_profile())
  );
create policy profiles_staff_write on public.profiles for update to authenticated
  using (public.is_staff() and edition_id = public.my_edition())
  with check (public.is_staff() and edition_id = public.my_edition());
-- Vkladanie profilov robia výhradne edge funkcie (service role). Dobrovoľník si nemôže meniť rolu ani vek.

-- Kódy: iba staff (hash je aj tak neprevoditeľný na kód).
create policy codes_staff on public.access_codes for all to authenticated
  using (public.is_staff() and edition_id = public.my_edition())
  with check (public.is_staff() and edition_id = public.my_edition());

-- login_attempts: žiadny prístup z klienta (iba service role).

-- Súhlasy: vlastný súhlas vidí dobrovoľník; staff vidí všetky v ročníku. Zápis iba cez edge funkcie.
create policy consents_self on public.guardian_consents for select to authenticated
  using (profile_id = auth.uid());
create policy consents_staff on public.guardian_consents for select to authenticated
  using (public.is_staff() and edition_id = public.my_edition());

-- Audit: iba admin číta; zapisujú funkcie.
create policy audit_admin on public.audit_log for select to authenticated
  using (public.is_admin() and edition_id = public.my_edition());

-- Verejné údaje pre registračnú stránku (bez prístupu k tabuľke editions).
create or replace function public.public_edition_info()
returns table (edition_id uuid, name text, year int, registration_open boolean, requires_phone boolean, min_age int)
language sql stable security definer set search_path = public as $$
  select e.id, e.name, e.year,
    (e.status = 'registration' and coalesce((e.settings->>'public_registration')::boolean, false)),
    coalesce((e.settings->>'require_phone')::boolean, false),
    coalesce((e.settings->>'min_age')::int, 13)
  from public.editions e
  where e.status in ('registration','active')
  order by e.year desc limit 1
$$;
grant execute on function public.public_edition_info to anon, authenticated;

-- Tvrdé obmedzenie priamych práv: klient nikdy nemení kritické stĺpce profilu.
revoke update on public.profiles from authenticated;
grant update (first_name, last_name, phone, team_id, zone_id, status, role) on public.profiles to authenticated;
-- (RLS povolí tento update iba staffu; dobrovoľník nemá update politiku.)
