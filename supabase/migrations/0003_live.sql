-- Festival netradičných športov – Fáza 3: komunikácia, incidenty, SOS, LIVE riadenie
-- Spusti po 0001_core.sql a 0002_operations.sql.

-- ---------- Doplnky k existujúcim tabuľkám ----------
alter table public.editions add column emergency_phone text;

alter table public.program_items
  add column status text not null default 'scheduled' check (status in ('scheduled','delayed','cancelled','moved')),
  add column status_note text;

create or replace function public.my_zone() returns uuid
language sql stable security definer set search_path = public as $$
  select zone_id from public.profiles where id = auth.uid()
$$;

-- ---------- Kanály a správy ----------
-- Žiadne súkromné správy (DM): komunikácia prebieha iba v kanáloch, ktoré moderátori vidia.
create table public.channels (
  id uuid primary key default gen_random_uuid(),
  edition_id uuid not null references public.editions(id) on delete cascade,
  name text not null,
  kind text not null check (kind in ('general','team','zone')),
  team_id uuid references public.teams(id) on delete cascade,
  zone_id uuid references public.zones(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (edition_id, name),
  check ((kind = 'team' and team_id is not null) or (kind = 'zone' and zone_id is not null) or kind = 'general')
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  edition_id uuid not null references public.editions(id) on delete cascade,
  channel_id uuid not null references public.channels(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now(),
  hidden_at timestamptz,
  hidden_by uuid,
  hidden_reason text
);
create index on public.messages (channel_id, created_at desc);
create index on public.messages (sender_id, created_at desc);

create table public.message_reports (
  id uuid primary key default gen_random_uuid(),
  edition_id uuid not null references public.editions(id) on delete cascade,
  message_id uuid not null references public.messages(id) on delete cascade,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reason text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  unique (message_id, reporter_id)
);

create table public.chat_mutes (
  id uuid primary key default gen_random_uuid(),
  edition_id uuid not null references public.editions(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  until timestamptz,
  reason text,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index on public.chat_mutes (profile_id);

create or replace function public.channel_access(ch uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.can_access() and exists (
    select 1 from public.channels c join public.profiles p on p.id = auth.uid() and p.edition_id = c.edition_id
    where c.id = ch and (
      p.role in ('admin','organizer') or c.kind = 'general'
      or (c.kind = 'team' and c.team_id = p.team_id)
      or (c.kind = 'zone' and c.zone_id = p.zone_id)
    )
  )
$$;

create or replace function public.is_muted() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.chat_mutes m where m.profile_id = auth.uid() and (m.until is null or m.until > now()))
$$;

-- Serverové pravidlá správ: rýchlosť, maloletí iba v tímových/zónových kanáloch, bez kontaktov a odkazov.
create or replace function public.check_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare p public.profiles; c public.channels; adult int; n int;
begin
  select * into p from public.profiles where id = new.sender_id;
  select * into c from public.channels where id = new.channel_id;
  if not found or c.edition_id <> new.edition_id or p.edition_id <> new.edition_id then
    raise exception 'Neplatný kanál.';
  end if;
  new.body := btrim(new.body);
  if char_length(new.body) = 0 then raise exception 'Prázdna správa.'; end if;

  select count(*) into n from public.messages where sender_id = new.sender_id and created_at > now() - interval '1 minute';
  if n >= 20 then raise exception 'Píšeš príliš rýchlo. Skús o chvíľu.'; end if;

  select coalesce((settings->>'adult_age')::int, 18) into adult from public.editions where id = new.edition_id;
  if public.age_on(p.birth_date) < adult and p.role not in ('admin','organizer') then
    if c.kind = 'general' then
      raise exception 'Maloletí môžu písať iba do tímového alebo zónového kanála.';
    end if;
    if new.body ~* '(https?://|www\.|[[:alnum:]._%+-]+@[[:alnum:].-]+\.[a-z]{2,}|(\+?[0-9][ -]?){9,})' then
      raise exception 'Z bezpečnostných dôvodov nemôžeš posielať kontakty ani odkazy.';
    end if;
  end if;
  return new;
end $$;
create trigger messages_rules before insert on public.messages
for each row execute function public.check_message();

create or replace function public.channel_messages(p_channel uuid, p_limit int default 100)
returns table (id uuid, sender_id uuid, sender_name text, sender_role app_role, body text, created_at timestamptz, hidden boolean)
language sql stable security definer set search_path = public as $$
  select m.id, m.sender_id, p.first_name || ' ' || left(p.last_name, 1) || '.', p.role,
         case when m.hidden_at is not null and not public.is_staff() then '' else m.body end,
         m.created_at, m.hidden_at is not null
  from public.messages m join public.profiles p on p.id = m.sender_id
  where public.channel_access(p_channel) and m.channel_id = p_channel
    and (m.hidden_at is null or public.is_staff() or m.sender_id = auth.uid())
  order by m.created_at desc
  limit least(greatest(p_limit, 1), 200)
$$;
grant execute on function public.channel_messages to authenticated;
revoke execute on function public.channel_messages from anon, public;

-- Predvolené kanály: všeobecný pre ročník, jeden pre každý tím a zónu.
create or replace function public.create_default_channels() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.channels (edition_id, name, kind) values (new.id, 'Všeobecný', 'general') on conflict do nothing;
  return new;
end $$;
create trigger editions_channels after insert on public.editions for each row execute function public.create_default_channels();

create or replace function public.create_team_channel() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.channels (edition_id, name, kind, team_id) values (new.edition_id, 'Tím: ' || new.name, 'team', new.id) on conflict do nothing;
  return new;
end $$;
create trigger teams_channel after insert on public.teams for each row execute function public.create_team_channel();

create or replace function public.create_zone_channel() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.channels (edition_id, name, kind, zone_id) values (new.edition_id, 'Zóna: ' || new.name, 'zone', new.id) on conflict do nothing;
  return new;
end $$;
create trigger zones_channel after insert on public.zones for each row execute function public.create_zone_channel();

-- doplnenie pre už existujúce ročníky, tímy a zóny
insert into public.channels (edition_id, name, kind) select id, 'Všeobecný', 'general' from public.editions on conflict do nothing;
insert into public.channels (edition_id, name, kind, team_id) select edition_id, 'Tím: ' || name, 'team', id from public.teams on conflict do nothing;
insert into public.channels (edition_id, name, kind, zone_id) select edition_id, 'Zóna: ' || name, 'zone', id from public.zones on conflict do nothing;

-- ---------- Oznamy ----------
create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  edition_id uuid not null references public.editions(id) on delete cascade,
  title text not null,
  body text not null default '',
  severity text not null default 'info' check (severity in ('info','important','urgent')),
  audience text not null default 'all' check (audience in ('all','volunteers','team','zone')),
  team_id uuid references public.teams(id) on delete cascade,
  zone_id uuid references public.zones(id) on delete cascade,
  created_by uuid,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  check ((audience = 'team' and team_id is not null) or (audience = 'zone' and zone_id is not null) or audience in ('all','volunteers'))
);
create index on public.announcements (edition_id, created_at desc);

-- ---------- Push odbery ----------
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  edition_id uuid not null references public.editions(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index on public.push_subscriptions (profile_id);

-- ---------- Incidenty ----------
create table public.incidents (
  id uuid primary key default gen_random_uuid(),
  edition_id uuid not null references public.editions(id) on delete cascade,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  category text not null check (category in ('injury','lost_child','conflict','equipment','weather','safety','lost_item','other')),
  priority text not null default 'normal' check (priority in ('low','normal','high','critical')),
  status text not null default 'new' check (status in ('new','assigned','in_progress','resolved','closed')),
  title text not null check (char_length(title) between 3 and 200),
  description text,
  zone_id uuid references public.zones(id) on delete set null,
  lat double precision,
  lng double precision,
  assignee_id uuid references public.profiles(id) on delete set null,
  resolution text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index on public.incidents (edition_id, status, created_at desc);

create table public.incident_events (
  id bigint generated always as identity primary key,
  edition_id uuid not null references public.editions(id) on delete cascade,
  incident_id uuid not null references public.incidents(id) on delete cascade,
  actor_id uuid,
  kind text not null,
  body text,
  created_at timestamptz not null default now()
);
create index on public.incident_events (incident_id, id);

create or replace function public.incidents_before() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  if new.status in ('resolved','closed') and old.status not in ('resolved','closed') then new.resolved_at := now(); end if;
  if new.status not in ('resolved','closed') then new.resolved_at := null; end if;
  if new.assignee_id is not null and old.assignee_id is null and new.status = 'new' then new.status := 'assigned'; end if;
  return new;
end $$;
create trigger incidents_before_trg before update on public.incidents for each row execute function public.incidents_before();

create or replace function public.incidents_log() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status <> old.status then
    insert into public.incident_events (edition_id, incident_id, actor_id, kind, body) values (new.edition_id, new.id, auth.uid(), 'status', old.status || ' → ' || new.status);
  end if;
  if new.assignee_id is distinct from old.assignee_id then
    insert into public.incident_events (edition_id, incident_id, actor_id, kind, body) values (new.edition_id, new.id, auth.uid(), 'assignee', coalesce(new.assignee_id::text, 'nikto'));
  end if;
  if new.priority <> old.priority then
    insert into public.incident_events (edition_id, incident_id, actor_id, kind, body) values (new.edition_id, new.id, auth.uid(), 'priority', old.priority || ' → ' || new.priority);
  end if;
  return new;
end $$;
create trigger incidents_log_trg after update on public.incidents for each row execute function public.incidents_log();

create or replace function public.report_incident(
  p_category text, p_title text, p_description text default null, p_zone uuid default null,
  p_lat double precision default null, p_lng double precision default null, p_priority text default 'normal'
) returns uuid language plpgsql security definer set search_path = public as $$
declare me public.profiles; new_id uuid; n int;
begin
  if not public.can_access() then raise exception 'Prístup nie je povolený.'; end if;
  select * into me from public.profiles where id = auth.uid();
  select count(*) into n from public.incidents where reporter_id = me.id and created_at > now() - interval '1 hour';
  if n >= 15 then raise exception 'Príliš veľa hlásení za hodinu. Zavolaj organizátora.'; end if;
  insert into public.incidents (edition_id, reporter_id, category, priority, title, description, zone_id, lat, lng)
  values (me.edition_id, me.id, p_category, case when p_priority in ('low','normal','high','critical') then p_priority else 'normal' end,
          btrim(p_title), p_description, coalesce(p_zone, me.zone_id), p_lat, p_lng)
  returning id into new_id;
  insert into public.incident_events (edition_id, incident_id, actor_id, kind, body) values (me.edition_id, new_id, me.id, 'created', null);
  return new_id;
end $$;

create or replace function public.add_incident_note(p_incident uuid, p_body text) returns void
language plpgsql security definer set search_path = public as $$
declare i public.incidents;
begin
  if not public.can_access() then raise exception 'Prístup nie je povolený.'; end if;
  select * into i from public.incidents where id = p_incident and edition_id = public.my_edition();
  if not found or not (i.reporter_id = auth.uid() or i.assignee_id = auth.uid() or public.is_staff()) then
    raise exception 'Incident sa nenašiel.';
  end if;
  if char_length(btrim(p_body)) = 0 or char_length(p_body) > 1000 then raise exception 'Neplatná poznámka.'; end if;
  insert into public.incident_events (edition_id, incident_id, actor_id, kind, body) values (i.edition_id, i.id, auth.uid(), 'note', btrim(p_body));
end $$;

-- ---------- SOS ----------
create table public.sos_alerts (
  id uuid primary key default gen_random_uuid(),
  edition_id uuid not null references public.editions(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  lat double precision,
  lng double precision,
  accuracy double precision,
  message text,
  status text not null default 'new' check (status in ('new','acknowledged','resolved','false_alarm')),
  created_at timestamptz not null default now(),
  acknowledged_by uuid references public.profiles(id) on delete set null,
  acknowledged_at timestamptz,
  resolved_by uuid references public.profiles(id) on delete set null,
  resolved_at timestamptz,
  escalated_at timestamptz
);
create index on public.sos_alerts (edition_id, status, created_at desc);

create or replace function public.trigger_sos(
  p_lat double precision default null, p_lng double precision default null, p_acc double precision default null, p_msg text default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare a uuid; me public.profiles;
begin
  if not public.can_access() then raise exception 'Prístup nie je povolený.'; end if;
  select * into me from public.profiles where id = auth.uid();
  -- opakované stlačenie len aktualizuje aktívny poplach (žiadny spam, žiadne duplicity)
  select id into a from public.sos_alerts
   where profile_id = me.id and status in ('new','acknowledged') and created_at > now() - interval '30 minutes'
   order by created_at desc limit 1;
  if a is not null then
    update public.sos_alerts set lat = coalesce(p_lat, lat), lng = coalesce(p_lng, lng), accuracy = coalesce(p_acc, accuracy) where id = a;
    return a;
  end if;
  insert into public.sos_alerts (edition_id, profile_id, lat, lng, accuracy, message)
  values (me.edition_id, me.id, p_lat, p_lng, p_acc, left(p_msg, 300)) returning id into a;
  perform public.log_audit(me.edition_id, 'sos_triggered', 'sos', a::text);
  return a;
end $$;

create or replace function public.my_sos()
returns table (id uuid, status text, created_at timestamptz, acknowledged_at timestamptz, ack_name text, escalated boolean)
language sql stable security definer set search_path = public as $$
  select s.id, s.status, s.created_at, s.acknowledged_at, a.first_name, s.escalated_at is not null
  from public.sos_alerts s left join public.profiles a on a.id = s.acknowledged_by
  where public.can_access() and s.profile_id = auth.uid() and s.created_at > now() - interval '6 hours'
  order by s.created_at desc limit 1
$$;

create or replace function public.ack_sos(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'Iba organizátor.'; end if;
  update public.sos_alerts set status = 'acknowledged', acknowledged_by = auth.uid(), acknowledged_at = now()
   where id = p_id and edition_id = public.my_edition() and status = 'new';
  perform public.log_audit(public.my_edition(), 'sos_acknowledged', 'sos', p_id::text);
end $$;

create or replace function public.resolve_sos(p_id uuid, p_false_alarm boolean default false) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'Iba organizátor.'; end if;
  update public.sos_alerts
     set status = case when p_false_alarm then 'false_alarm' else 'resolved' end, resolved_by = auth.uid(), resolved_at = now(),
         acknowledged_by = coalesce(acknowledged_by, auth.uid()), acknowledged_at = coalesce(acknowledged_at, now())
   where id = p_id and edition_id = public.my_edition() and status in ('new','acknowledged');
  perform public.log_audit(public.my_edition(), 'sos_resolved', 'sos', p_id::text);
end $$;

-- Eskalácia: nepotvrdený poplach starší ako 60 s dostane značku (LIVE centrum ho zvýrazní, dobrovoľníkovi sa ukážu núdzové čísla).
create or replace function public.escalate_sos() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update public.sos_alerts set escalated_at = now() where status = 'new' and escalated_at is null and created_at < now() - interval '60 seconds';
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.escalate_sos from public, anon, authenticated;
-- pg_cron: select cron.schedule('escalate-sos', '* * * * *', $$select public.escalate_sos()$$);

-- ---------- LIVE polohy (iba dospelí, iba počas dochádzky, iba na vlastný súhlas v appke) ----------
create table public.live_locations (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  edition_id uuid not null references public.editions(id) on delete cascade,
  lat double precision not null,
  lng double precision not null,
  accuracy double precision,
  updated_at timestamptz not null default now()
);

create or replace function public.share_location(p_lat double precision, p_lng double precision, p_acc double precision default null)
returns void language plpgsql security definer set search_path = public as $$
declare me public.profiles; adult int;
begin
  if not public.can_access() then raise exception 'Prístup nie je povolený.'; end if;
  select * into me from public.profiles where id = auth.uid();
  select coalesce((settings->>'adult_age')::int, 18) into adult from public.editions where id = me.edition_id;
  if public.age_on(me.birth_date) < adult then raise exception 'Zdieľanie polohy nie je pre maloletých dostupné (poloha sa odošle iba pri SOS).'; end if;
  if not exists (select 1 from public.attendance where profile_id = me.id and check_out is null) then
    raise exception 'Polohu možno zdieľať iba počas zmeny (po príchode).';
  end if;
  insert into public.live_locations (profile_id, edition_id, lat, lng, accuracy, updated_at)
  values (me.id, me.edition_id, p_lat, p_lng, p_acc, now())
  on conflict (profile_id) do update set lat = excluded.lat, lng = excluded.lng, accuracy = excluded.accuracy, updated_at = now();
end $$;

create or replace function public.stop_sharing_location() returns void
language sql security definer set search_path = public as $$
  delete from public.live_locations where profile_id = auth.uid()
$$;

create or replace function public.clear_location_on_checkout() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.check_out is not null then delete from public.live_locations where profile_id = new.profile_id; end if;
  return new;
end $$;
create trigger attendance_clear_location after update of check_out on public.attendance
for each row execute function public.clear_location_on_checkout();

-- ---------- LIVE súhrn pre organizátorov ----------
create or replace function public.live_summary() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare ed uuid := public.my_edition(); res jsonb;
begin
  if not public.is_staff() then raise exception 'Iba organizátor.'; end if;
  select jsonb_build_object(
    'on_duty', (select count(*) from public.attendance where edition_id = ed and check_out is null),
    'planned_now', (select count(*) from public.shifts where edition_id = ed and status = 'planned' and now() between starts_at and ends_at),
    'missing', (select count(*) from public.shifts s where s.edition_id = ed and s.status = 'planned' and now() between s.starts_at and s.ends_at
                  and not exists (select 1 from public.attendance a where a.profile_id = s.profile_id and a.check_out is null)),
    'incidents_open', (select count(*) from public.incidents where edition_id = ed and status not in ('resolved','closed')),
    'incidents_critical', (select count(*) from public.incidents where edition_id = ed and status not in ('resolved','closed') and priority in ('high','critical')),
    'sos_active', (select count(*) from public.sos_alerts where edition_id = ed and status in ('new','acknowledged')),
    'zones', coalesce((
      select jsonb_agg(jsonb_build_object('id', z.id, 'name', z.name, 'capacity', z.capacity, 'on_duty', (
        select count(*) from public.attendance a
          left join public.shifts s on s.id = a.shift_id
          join public.profiles p on p.id = a.profile_id
         where a.edition_id = ed and a.check_out is null and coalesce(s.zone_id, p.zone_id) = z.id)) order by z.name)
      from public.zones z where z.edition_id = ed), '[]'::jsonb)
  ) into res;
  return res;
end $$;

-- ---------- Archivovaný ročník = iba na čítanie ----------
do $$
declare t text;
begin
  foreach t in array array['channels','messages','announcements','incidents','sos_alerts'] loop
    execute format('create trigger %I before insert or update or delete on public.%I for each row execute function public.block_archived_write()', t || '_archived', t);
  end loop;
end $$;

-- ---------- RLS ----------
alter table public.channels enable row level security;
alter table public.messages enable row level security;
alter table public.message_reports enable row level security;
alter table public.chat_mutes enable row level security;
alter table public.announcements enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.incidents enable row level security;
alter table public.incident_events enable row level security;
alter table public.sos_alerts enable row level security;
alter table public.live_locations enable row level security;

create policy channels_read on public.channels for select to authenticated using (public.channel_access(id));
create policy channels_write on public.channels for all to authenticated
  using (public.is_staff() and edition_id = public.my_edition()) with check (public.is_staff() and edition_id = public.my_edition());

create policy messages_read on public.messages for select to authenticated using (
  public.channel_access(channel_id) and (hidden_at is null or public.is_staff() or sender_id = auth.uid()));
create policy messages_insert on public.messages for insert to authenticated with check (
  sender_id = auth.uid() and edition_id = public.my_edition() and public.channel_access(channel_id) and not public.is_muted());
create policy messages_staff_update on public.messages for update to authenticated
  using (public.is_staff() and edition_id = public.my_edition()) with check (public.is_staff() and edition_id = public.my_edition());

create policy reports_insert on public.message_reports for insert to authenticated with check (
  reporter_id = auth.uid() and edition_id = public.my_edition() and public.can_access());
create policy reports_staff on public.message_reports for all to authenticated
  using (public.is_staff() and edition_id = public.my_edition()) with check (public.is_staff() and edition_id = public.my_edition());

create policy mutes_staff on public.chat_mutes for all to authenticated
  using (public.is_staff() and edition_id = public.my_edition()) with check (public.is_staff() and edition_id = public.my_edition());

create policy ann_read on public.announcements for select to authenticated using (
  public.can_access() and edition_id = public.my_edition()
  and (public.is_staff() or expires_at is null or expires_at > now())
  and (public.is_staff() or audience in ('all','volunteers')
       or (audience = 'team' and team_id = public.my_team())
       or (audience = 'zone' and zone_id = public.my_zone())));
create policy ann_write on public.announcements for all to authenticated
  using (public.is_staff() and edition_id = public.my_edition()) with check (public.is_staff() and edition_id = public.my_edition());

create policy push_own on public.push_subscriptions for all to authenticated
  using (profile_id = auth.uid()) with check (profile_id = auth.uid() and edition_id = public.my_edition());

create policy incidents_read on public.incidents for select to authenticated using (
  public.can_access() and edition_id = public.my_edition()
  and (reporter_id = auth.uid() or assignee_id = auth.uid() or public.is_staff()));
create policy incidents_staff_update on public.incidents for update to authenticated
  using (public.is_staff() and edition_id = public.my_edition()) with check (public.is_staff() and edition_id = public.my_edition());

create policy incident_events_read on public.incident_events for select to authenticated using (
  public.can_access() and edition_id = public.my_edition()
  and exists (select 1 from public.incidents i where i.id = incident_id));

create policy sos_read on public.sos_alerts for select to authenticated using (
  public.can_access() and edition_id = public.my_edition() and (profile_id = auth.uid() or public.is_staff()));

create policy locations_staff on public.live_locations for select to authenticated using (
  public.is_staff() and edition_id = public.my_edition() and updated_at > now() - interval '10 minutes');

-- ---------- Práva na RPC ----------
grant execute on function public.report_incident, public.add_incident_note, public.trigger_sos, public.my_sos,
  public.ack_sos, public.resolve_sos, public.share_location, public.stop_sharing_location, public.live_summary to authenticated;
revoke execute on function public.report_incident, public.add_incident_note, public.trigger_sos, public.my_sos,
  public.ack_sos, public.resolve_sos, public.share_location, public.stop_sharing_location, public.live_summary from anon, public;

-- ---------- Automatické odhlásenie: čisti aj push odbery a polohy ----------
create or replace function public.expire_volunteer_access() returns int
language plpgsql security definer set search_path = public, auth as $$
declare n int := 0; r record;
begin
  for r in
    select p.id, p.edition_id from public.profiles p
    join public.editions e on e.id = p.edition_id
    where p.role in ('volunteer','team_lead') and p.status = 'active'
      and e.ends_on is not null and now() >= public.volunteer_cutoff(e)
  loop
    delete from auth.sessions where user_id = r.id;
    delete from auth.refresh_tokens where user_id = r.id::text;
    delete from public.push_subscriptions where profile_id = r.id;
    delete from public.live_locations where profile_id = r.id;
    update public.profiles set status = 'disabled' where id = r.id;
    insert into public.audit_log(edition_id, actor_id, action, target_type, target_id, meta)
      values (r.edition_id, null, 'auto_logout', 'profile', r.id::text, '{"reason":"festival_ended"}');
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.expire_volunteer_access from public, anon, authenticated;

-- ---------- Realtime ----------
do $$
declare t text;
begin
  foreach t in array array['messages','announcements','incidents','incident_events','sos_alerts','live_locations','attendance','program_items','shifts'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when others then null;
    end;
  end loop;
end $$;
