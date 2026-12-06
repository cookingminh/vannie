-- Where the group sleeps: one row per stay (a hotel, homestay or resort) with the night it
-- starts and the morning it ends. A trip can have several stays, e.g. two nights in town and
-- one at a resort, and the calendar shows which night is spent where (and which have none yet).

create table public.stays (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  place_id uuid references public.places (id) on delete set null,
  check_in date not null,
  check_out date not null,
  note text check (char_length(note) <= 1000),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (check_out > check_in)
);
create index stays_trip_idx on public.stays (trip_id, check_in);

create trigger stays_touch before update on public.stays
  for each row execute function public.touch_updated_at();

-- A stay's place must belong to the same trip.
create or replace function public.check_stay_place_trip()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.place_id is not null
     and not exists (select 1 from public.places where id = new.place_id and trip_id = new.trip_id) then
    raise exception 'Địa điểm không thuộc chuyến đi này';
  end if;
  return new;
end;
$$;
create trigger stays_place_trip before insert or update on public.stays
  for each row execute function public.check_stay_place_trip();

alter table public.stays enable row level security;

create policy "stays: members read" on public.stays
  for select to authenticated using (public.is_trip_member(trip_id));
create policy "stays: editors insert" on public.stays
  for insert to authenticated with check (public.can_edit_trip(trip_id));
create policy "stays: editors update" on public.stays
  for update to authenticated using (public.can_edit_trip(trip_id)) with check (public.can_edit_trip(trip_id));
create policy "stays: editors delete" on public.stays
  for delete to authenticated using (public.can_edit_trip(trip_id));

revoke update on public.stays from authenticated;
grant update (name, place_id, check_in, check_out, note) on public.stays to authenticated;

alter publication supabase_realtime add table public.stays;
