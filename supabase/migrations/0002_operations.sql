-- Festival netradičných športov – Fáza 2: festivalová prevádzka
-- Spusti po 0001_core.sql.

create extension if not exists btree_gist;

-- ---------- Rozšírenie ročníka a zón ----------
alter table public.editions
  add column map_center_lat double precision,
  add column map_center_lng double precision,
  add column map_zoom int not null default 16,
  add column map_bounds jsonb; -- {"south":..,"west":..,"north":..,"east":..} pre offline dlaždice

alter table public.zones
  add column description text,
  add column lat double precision,
  add column lng double precision,
  add column capacity int check (capacity is null or capacity >= 0),
  add column responsible_id uuid references public.profiles(id) on delete set null;

-- ---------- Športoviská ----------
create table public.venues (
  id uuid primary key default gen_random_uuid(),
  edition_id uuid not null references public.editions(id) on delete cascade,
  zone_id uuid references public.zones(id) on delete set null,
  name text not null,
  sport text,
  description text,
  capacity int check (capacity is null or capacity >= 0),
  lat double precision,
  lng double precision,
  responsible_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (edition_id, name)
);

-- ---------- Body záujmu na mape ----------
create table public.map_points (
  id uuid primary key default gen_random_uuid(),
  edition_id uuid not null references public.editions(id) on delete cascade,
  name text not null,
  kind text not null default 'info' check (kind in ('info','wc','food','water','first_aid','entrance','parking','sos','other')),
  description text,
  lat double precision not null,
  lng double precision not null,
  created_at timestamptz not null default now()
);

-- ---------- Program festivalu ----------
create table public.program_items (
  id uuid primary key default gen_random_uuid(),
  edition_id uuid not null references public.editions(id) on delete cascade,
  venue_id uuid references public.venues(id) on delete set null,
  title text not null,
  description text,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index on public.program_items (edition_id, starts_at);

-- ---------- Šablóny zmien ----------
create table public.shift_templates (
  id uuid primary key default gen_random_uuid(),
  edition_id uuid not null references public.editions(id) on delete cascade,
  name text not null,
  start_time time not null,
  end_time time not null,
  zone_id uuid references public.zones(id) on delete set null,
  activity text,
  created_at timestamptz not null default now(),
  unique (edition_id, name)
);

-- ---------- Zmeny ----------
create table public.shifts (
  id uuid primary key default gen_random_uuid(),
  edition_id uuid not null references public.editions(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  zone_id uuid references public.zones(id) on delete set null,
  venue_id uuid references public.venues(id) on delete set null,
  activity text,
  note text,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'planned' check (status in ('planned','cancelled')),
  created_by uuid,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  -- jeden človek nemôže mať dve prekrývajúce sa zmeny
  constraint shifts_no_overlap exclude using gist (
    profile_id with =, tstzrange(starts_at, ends_at) with &&
  ) where (status <> 'cancelled')
);
create index on public.shifts (edition_id, starts_at);
create index on public.shifts (profile_id, starts_at);

-- Pravidlá pre maloletých sa vynucujú na serveri pri každom vytvorení alebo zmene zmeny.
create or replace function public.check_shift_rules() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  p public.profiles; ed public.editions; s jsonb; adult int;
  hrs numeric; ls timestamp; le timestamp; nf time; nt time;
begin
  select * into p from public.profiles where id = new.profile_id;
  if not found or p.edition_id <> new.edition_id then
    raise exception 'Dobrovoľník nepatrí do tohto ročníka.';
  end if;
  if new.status = 'cancelled' then return new; end if;
  select * into ed from public.editions where id = new.edition_id;
  s := ed.settings;
  adult := coalesce((s->>'adult_age')::int, 18);
  if public.age_on(p.birth_date) >= adult then return new; end if;

  hrs := extract(epoch from (new.ends_at - new.starts_at)) / 3600;
  if hrs > coalesce((s->>'minor_max_shift_hours')::numeric, 6) then
    raise exception 'Maloletý môže mať zmenu najviac % h.', coalesce(s->>'minor_max_shift_hours', '6');
  end if;

  if not coalesce((s->>'minor_night_work_allowed')::boolean, false) then
    ls := new.starts_at at time zone 'Europe/Bratislava';
    le := new.ends_at at time zone 'Europe/Bratislava';
    nf := coalesce((s->>'minor_night_from')::time, '20:00');
    nt := coalesce((s->>'minor_night_to')::time, '06:00');
    if ls::time >= nf or ls::time < nt or le::time > nf or le::time <= nt or le::date > ls::date then
      raise exception 'Maloletému nemožno priradiť nočnú zmenu (% – %).', nf, nt;
    end if;
  end if;

  if new.activity is not null and coalesce(s->'minor_blocked_activities', '[]'::jsonb) ? new.activity then
    raise exception 'Činnosť „%“ nie je dostupná maloletým.', new.activity;
  end if;
  return new;
end $$;
create trigger shifts_rules before insert or update on public.shifts
for each row execute function public.check_shift_rules();

-- ---------- Striedanie ----------
create table public.shift_swaps (
  id uuid primary key default gen_random_uuid(),
  edition_id uuid not null references public.editions(id) on delete cascade,
  shift_id uuid not null references public.shifts(id) on delete cascade,
  from_profile uuid not null references public.profiles(id) on delete cascade,
  to_profile uuid references public.profiles(id) on delete set null,
  note text,
  status text not null default 'open' check (status in ('open','accepted','approved','rejected','cancelled')),
  decided_by uuid,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create unique index shift_swaps_one_active on public.shift_swaps (shift_id) where status in ('open','accepted');

-- ---------- Úlohy ----------
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  edition_id uuid not null references public.editions(id) on delete cascade,
  title text not null,
  description text,
  priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  status text not null default 'todo' check (status in ('todo','in_progress','done','cancelled')),
  assignee_id uuid references public.profiles(id) on delete set null,
  team_id uuid references public.teams(id) on delete set null,
  zone_id uuid references public.zones(id) on delete set null,
  min_age int check (min_age is null or min_age >= 0),
  activity text,
  due_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index on public.tasks (edition_id, status);

create or replace function public.check_task_rules() returns trigger
language plpgsql security definer set search_path = public as $$
declare p public.profiles; ed public.editions; adult int;
begin
  if new.assignee_id is null then return new; end if;
  select * into p from public.profiles where id = new.assignee_id;
  if not found or p.edition_id <> new.edition_id then raise exception 'Priradený človek nepatrí do tohto ročníka.'; end if;
  if new.min_age is not null and public.age_on(p.birth_date) < new.min_age then
    raise exception 'Úloha vyžaduje vek aspoň % rokov.', new.min_age;
  end if;
  select * into ed from public.editions where id = new.edition_id;
  adult := coalesce((ed.settings->>'adult_age')::int, 18);
  if public.age_on(p.birth_date) < adult and new.activity is not null
     and coalesce(ed.settings->'minor_blocked_activities', '[]'::jsonb) ? new.activity then
    raise exception 'Činnosť „%“ nie je dostupná maloletým.', new.activity;
  end if;
  return new;
end $$;
create trigger tasks_rules before insert or update of assignee_id, min_age, activity on public.tasks
for each row execute function public.check_task_rules();

-- ---------- Dochádzka ----------
create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  edition_id uuid not null references public.editions(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  shift_id uuid references public.shifts(id) on delete set null,
  check_in timestamptz not null default now(),
  check_out timestamptz,
  confirmed_by uuid,
  note text,
  check (check_out is null or check_out >= check_in)
);
create index on public.attendance (edition_id, profile_id);
create unique index attendance_one_open on public.attendance (profile_id) where check_out is null;

-- ---------- Príručka ----------
create table public.handbook_pages (
  id uuid primary key default gen_random_uuid(),
  edition_id uuid not null references public.editions(id) on delete cascade,
  title text not null,
  category text not null default 'Všeobecné',
  body text not null default '',
  sort int not null default 0,
  updated_at timestamptz not null default now()
);

-- ---------- Inventár ----------
create table public.inventory_items (
  id uuid primary key default gen_random_uuid(),
  edition_id uuid not null references public.editions(id) on delete cascade,
  name text not null,
  category text,
  total_qty int not null default 1 check (total_qty >= 0),
  status text not null default 'ok' check (status in ('ok','damaged','lost','repair')),
  zone_id uuid references public.zones(id) on delete set null,
  responsible_id uuid references public.profiles(id) on delete set null,
  note text,
  created_at timestamptz not null default now(),
  unique (edition_id, name)
);

create table public.inventory_loans (
  id uuid primary key default gen_random_uuid(),
  edition_id uuid not null references public.editions(id) on delete cascade,
  item_id uuid not null references public.inventory_items(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  qty int not null default 1 check (qty > 0),
  issued_at timestamptz not null default now(),
  returned_at timestamptz,
  issued_by uuid,
  note text
);
create index on public.inventory_loans (item_id) where returned_at is null;

-- Nedá sa vydať viac kusov, než je k dispozícii.
create or replace function public.check_loan_stock() returns trigger
language plpgsql security definer set search_path = public as $$
declare total int; out_qty int; st text;
begin
  if new.returned_at is not null then return new; end if;
  select total_qty, status into total, st from public.inventory_items where id = new.item_id;
  if st <> 'ok' then raise exception 'Položka nie je v stave „v poriadku“.'; end if;
  select coalesce(sum(qty), 0) into out_qty from public.inventory_loans
    where item_id = new.item_id and returned_at is null and id <> coalesce(new.id, gen_random_uuid());
  if out_qty + new.qty > total then raise exception 'Nedostatok kusov (k dispozícii %).', total - out_qty; end if;
  return new;
end $$;
create trigger loans_stock before insert or update on public.inventory_loans
for each row execute function public.check_loan_stock();

-- ---------- Archivovaný ročník = iba na čítanie ----------
do $$
declare t text;
begin
  foreach t in array array['venues','map_points','program_items','shift_templates','shifts','shift_swaps','tasks','attendance','handbook_pages','inventory_items','inventory_loans']
  loop
    execute format('create trigger %I before insert or update or delete on public.%I for each row execute function public.block_archived_write()', t || '_archived', t);
  end loop;
end $$;

-- ---------- RLS ----------
do $$
declare t text;
begin
  foreach t in array array['venues','map_points','program_items','shift_templates','shifts','shift_swaps','tasks','attendance','handbook_pages','inventory_items','inventory_loans']
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
  -- Čítanie pre všetkých aktívnych používateľov ročníka + zápis pre staff
  foreach t in array array['venues','map_points','program_items','shift_templates','handbook_pages','inventory_items']
  loop
    execute format('create policy %I on public.%I for select to authenticated using (public.can_access() and edition_id = public.my_edition())', t || '_read', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_staff() and edition_id = public.my_edition()) with check (public.is_staff() and edition_id = public.my_edition())', t || '_write', t);
  end loop;
end $$;

-- Pomocná funkcia: vedúci tímu vidí svoj tím.
create or replace function public.my_team() returns uuid
language sql stable security definer set search_path = public as $$
  select team_id from public.profiles where id = auth.uid()
$$;

create or replace function public.is_lead_of(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.can_access() and public.my_role() = 'team_lead'
    and exists (select 1 from public.profiles x where x.id = p and x.team_id is not null and x.team_id = public.my_team())
$$;

-- Zmeny: vlastné, tímu (vedúci), všetky (staff). Zapisuje iba staff.
create policy shifts_read on public.shifts for select to authenticated using (
  public.can_access() and edition_id = public.my_edition()
  and (profile_id = auth.uid() or public.is_staff() or public.is_lead_of(profile_id))
);
create policy shifts_write on public.shifts for all to authenticated
  using (public.is_staff() and edition_id = public.my_edition())
  with check (public.is_staff() and edition_id = public.my_edition());

-- Striedania: vlastné, otvorené (ponuka pre ostatných), staff.
create policy swaps_read on public.shift_swaps for select to authenticated using (
  public.can_access() and edition_id = public.my_edition()
  and (from_profile = auth.uid() or to_profile = auth.uid() or status = 'open' or public.is_staff())
);
create policy swaps_insert on public.shift_swaps for insert to authenticated with check (
  public.can_access() and edition_id = public.my_edition() and from_profile = auth.uid() and status = 'open'
  and exists (select 1 from public.shifts s where s.id = shift_id and s.profile_id = auth.uid() and s.starts_at > now())
);
create policy swaps_staff on public.shift_swaps for update to authenticated
  using (public.is_staff() and edition_id = public.my_edition())
  with check (public.is_staff() and edition_id = public.my_edition());

-- Úlohy: priradené mne, môjmu tímu, staff. Zápis: staff a vedúci tímu pre svoj tím.
create policy tasks_read on public.tasks for select to authenticated using (
  public.can_access() and edition_id = public.my_edition()
  and (assignee_id = auth.uid() or (team_id is not null and team_id = public.my_team()) or public.is_staff())
);
create policy tasks_staff on public.tasks for all to authenticated
  using (public.is_staff() and edition_id = public.my_edition())
  with check (public.is_staff() and edition_id = public.my_edition());
create policy tasks_lead on public.tasks for all to authenticated
  using (public.can_access() and public.my_role() = 'team_lead' and edition_id = public.my_edition() and team_id = public.my_team())
  with check (public.can_access() and public.my_role() = 'team_lead' and edition_id = public.my_edition() and team_id = public.my_team());

-- Dochádzka: vlastná, tímu, staff. Príchod/odchod robia funkcie nižšie.
create policy attendance_read on public.attendance for select to authenticated using (
  public.can_access() and edition_id = public.my_edition()
  and (profile_id = auth.uid() or public.is_staff() or public.is_lead_of(profile_id))
);
create policy attendance_staff on public.attendance for all to authenticated
  using (public.is_staff() and edition_id = public.my_edition())
  with check (public.is_staff() and edition_id = public.my_edition());

-- Výdaj inventára: vlastné výpožičky a staff.
create policy loans_read on public.inventory_loans for select to authenticated using (
  public.can_access() and edition_id = public.my_edition() and (profile_id = auth.uid() or public.is_staff())
);
create policy loans_staff on public.inventory_loans for all to authenticated
  using (public.is_staff() and edition_id = public.my_edition())
  with check (public.is_staff() and edition_id = public.my_edition());

-- ---------- Serverové akcie (RPC) ----------

-- Príchod: iba na vlastnú zmenu, od 30 min pred začiatkom do konca zmeny.
create or replace function public.check_in(p_shift uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare s public.shifts; new_id uuid;
begin
  if not public.can_access() then raise exception 'Prístup nie je povolený.'; end if;
  if p_shift is not null then
    select * into s from public.shifts where id = p_shift and profile_id = auth.uid() and status = 'planned';
    if not found then raise exception 'Zmena sa nenašla.'; end if;
    if now() < s.starts_at - interval '30 minutes' or now() > s.ends_at then
      raise exception 'Príchod je možný od 30 minút pred začiatkom zmeny do jej konca.';
    end if;
  end if;
  insert into public.attendance (edition_id, profile_id, shift_id)
  values (public.my_edition(), auth.uid(), p_shift) returning id into new_id;
  return new_id;
exception when unique_violation then
  raise exception 'Už si prihlásený/á. Najprv zaznamenaj odchod.';
end $$;

create or replace function public.check_out() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.can_access() then raise exception 'Prístup nie je povolený.'; end if;
  update public.attendance set check_out = now() where profile_id = auth.uid() and check_out is null;
  if not found then raise exception 'Nie si prihlásený/á.'; end if;
end $$;

-- Dobrovoľník mení iba stav vlastnej úlohy.
create or replace function public.set_task_status(p_task uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.can_access() then raise exception 'Prístup nie je povolený.'; end if;
  if p_status not in ('todo','in_progress','done') then raise exception 'Neplatný stav.'; end if;
  update public.tasks set status = p_status, completed_at = case when p_status = 'done' then now() else null end
  where id = p_task and edition_id = public.my_edition()
    and (assignee_id = auth.uid() or public.is_staff() or public.is_lead_of(assignee_id));
  if not found then raise exception 'Úloha sa nenašla.'; end if;
end $$;

-- Prevziať otvorenú ponuku striedania (potom ju schvaľuje organizátor).
create or replace function public.accept_swap(p_swap uuid) returns void
language plpgsql security definer set search_path = public as $$
declare sw public.shift_swaps; sh public.shifts; me public.profiles;
begin
  if not public.can_access() then raise exception 'Prístup nie je povolený.'; end if;
  select * into me from public.profiles where id = auth.uid();
  select * into sw from public.shift_swaps where id = p_swap and edition_id = me.edition_id and status = 'open' for update;
  if not found then raise exception 'Ponuka už nie je dostupná.'; end if;
  if sw.from_profile = me.id then raise exception 'Nemôžeš prevziať vlastnú zmenu.'; end if;
  select * into sh from public.shifts where id = sw.shift_id;
  -- Vopred over konflikt a pravidlá pre maloletých na novej osobe (bez zápisu).
  if exists (select 1 from public.shifts x where x.profile_id = me.id and x.status <> 'cancelled'
             and tstzrange(x.starts_at, x.ends_at) && tstzrange(sh.starts_at, sh.ends_at)) then
    raise exception 'V tom čase už máš inú zmenu.';
  end if;
  update public.shift_swaps set to_profile = me.id, status = 'accepted' where id = p_swap;
end $$;

create or replace function public.cancel_swap(p_swap uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.shift_swaps set status = 'cancelled'
  where id = p_swap and from_profile = auth.uid() and status in ('open','accepted');
  if not found then raise exception 'Žiadosť sa nenašla.'; end if;
end $$;

-- Organizátor rozhoduje o striedaní; schválenie presunie zmenu (trigger znova skontroluje pravidlá a konflikty).
create or replace function public.decide_swap(p_swap uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = public as $$
declare sw public.shift_swaps;
begin
  if not public.is_staff() then raise exception 'Iba organizátor.'; end if;
  select * into sw from public.shift_swaps where id = p_swap and edition_id = public.my_edition() and status = 'accepted' for update;
  if not found then raise exception 'Striedanie čaká na prevzatie alebo už bolo vybavené.'; end if;
  if p_approve then
    update public.shifts set profile_id = sw.to_profile where id = sw.shift_id;
    update public.shift_swaps set status = 'approved', decided_by = auth.uid(), decided_at = now() where id = p_swap;
  else
    update public.shift_swaps set status = 'rejected', decided_by = auth.uid(), decided_at = now() where id = p_swap;
  end if;
  perform public.log_audit(public.my_edition(), case when p_approve then 'swap_approved' else 'swap_rejected' end, 'swap', p_swap::text);
end $$;

grant execute on function public.check_in, public.check_out, public.set_task_status,
  public.accept_swap, public.cancel_swap, public.decide_swap to authenticated;
revoke execute on function public.check_in, public.check_out, public.set_task_status,
  public.accept_swap, public.cancel_swap, public.decide_swap from anon, public;

-- Zoznam kolegov: iba meno, rola a tím (bez osobných údajov). Dobrovoľník vidí iba svoj tím, staff všetkých.
create or replace function public.colleagues()
returns table (id uuid, first_name text, last_name text, role app_role, team_id uuid)
language sql stable security definer set search_path = public as $$
  select p.id, p.first_name, p.last_name, p.role, p.team_id
  from public.profiles p
  where public.can_access() and p.edition_id = public.my_edition() and p.status = 'active'
    and (public.is_staff() or (p.team_id is not null and p.team_id = public.my_team()))
$$;
grant execute on function public.colleagues to authenticated;
revoke execute on function public.colleagues from anon, public;

-- Otvorené ponuky striedania od kolegov (čas, miesto, kto ponúka). Dobrovoľník inak cudzie zmeny nevidí.
create or replace function public.open_swaps()
returns table (swap_id uuid, starts_at timestamptz, ends_at timestamptz, zone_name text, activity text, from_name text, note text)
language sql stable security definer set search_path = public as $$
  select w.id, s.starts_at, s.ends_at, z.name, s.activity, p.first_name || ' ' || left(p.last_name, 1) || '.', w.note
  from public.shift_swaps w
  join public.shifts s on s.id = w.shift_id
  join public.profiles p on p.id = w.from_profile
  left join public.zones z on z.id = s.zone_id
  where public.can_access() and w.edition_id = public.my_edition()
    and w.status = 'open' and w.from_profile <> auth.uid() and s.starts_at > now()
  order by s.starts_at
$$;
grant execute on function public.open_swaps to authenticated;
revoke execute on function public.open_swaps from anon, public;
