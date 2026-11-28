-- Prvý ročník a prvý administrátor (spusti raz v Supabase SQL editore).
-- 1) Vytvor ročník.
insert into public.editions (year, name, status, starts_on, ends_on)
values (2027, 'Festival 2027', 'configuration', null, null)
on conflict (year) do nothing;

-- 2) V Supabase -> Authentication -> Users vytvor používateľa (e-mail + heslo) pre prvého admina,
--    skopíruj jeho UUID a doplň ho nižšie. Potom spusti:
--
-- insert into public.profiles (id, edition_id, first_name, last_name, birth_date, email, role, status, source)
-- select '<UUID-POUZIVATELA>', e.id, 'Meno', 'Priezvisko', '1990-01-01', 'admin@example.com', 'admin', 'active', 'admin'
-- from public.editions e where e.year = 2027;
