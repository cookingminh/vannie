-- Itinerary, money and places for a trip.
--
--   trip_budgets    planned budget per spending category
--   places          map pins: things to see (spot) and accommodation (stay), visited or not
--   place_photos    photos taken at a place (files live in the private "trip-photos" bucket)
--   activities      calendar items: day, start / return time, category, estimated cost, place
--   expenses        money actually spent: who paid, how much, split between which members
--   expense_shares  the members an expense is split between (equal split)
--   settlements     "A paid B back x" records, used to settle balances
--
-- Every table keys on trip_id. Members read; owners and editors write; viewers are read-only.

create type public.spend_category as enum ('go', 'stay', 'eat', 'play', 'shop', 'other');

-- True when p_user_id is a member of p_trip_id (used to validate payer / split / settlement users).
create or replace function public.is_member_of(p_trip_id uuid, p_user_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.trip_members where trip_id = p_trip_id and user_id = p_user_id
  );
$$;

-- Storage helper: the first folder of an object path is the trip id.
create or replace function public.is_trip_member_path(p_name text)
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_folder text := split_part(p_name, '/', 1);
begin
  if v_folder !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  return public.is_trip_member(v_folder::uuid);
end;
$$;

create or replace function public.can_edit_trip_path(p_name text)
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_folder text := split_part(p_name, '/', 1);
begin
  if v_folder !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  return public.can_edit_trip(v_folder::uuid);
end;
$$;

create or replace function public.is_trip_owner_path(p_name text)
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_folder text := split_part(p_name, '/', 1);
begin
  if v_folder !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  return coalesce(public.trip_role_of(v_folder::uuid) = 'owner', false);
end;
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.trip_budgets (
  trip_id uuid not null references public.trips (id) on delete cascade,
  category public.spend_category not null,
  amount bigint not null check (amount >= 0),
  primary key (trip_id, category)
);

create table public.places (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  kind text not null default 'spot' check (kind in ('spot', 'stay')),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  address text check (char_length(address) <= 300),
  note text check (char_length(note) <= 1000),
  visited_at timestamptz,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index places_trip_idx on public.places (trip_id);

create table public.place_photos (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  place_id uuid not null references public.places (id) on delete cascade,
  path text not null unique,
  uploaded_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index place_photos_place_idx on public.place_photos (place_id);

create table public.activities (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  day date not null,
  start_time time,
  end_time time,
  title text not null check (char_length(trim(title)) between 1 and 120),
  category public.spend_category not null default 'play',
  est_cost bigint not null default 0 check (est_cost >= 0),
  note text check (char_length(note) <= 1000),
  place_id uuid references public.places (id) on delete set null,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index activities_trip_day_idx on public.activities (trip_id, day, start_time);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 120),
  amount bigint not null check (amount > 0),
  category public.spend_category not null default 'other',
  spent_on date not null default current_date,
  paid_by uuid not null references public.profiles (id) on delete restrict,
  activity_id uuid references public.activities (id) on delete set null,
  note text check (char_length(note) <= 1000),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index expenses_trip_idx on public.expenses (trip_id, spent_on);
create index expenses_activity_idx on public.expenses (activity_id);

create table public.expense_shares (
  expense_id uuid not null references public.expenses (id) on delete cascade,
  trip_id uuid not null references public.trips (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete restrict,
  primary key (expense_id, user_id)
);
create index expense_shares_trip_idx on public.expense_shares (trip_id);

create table public.settlements (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  from_user uuid not null references public.profiles (id) on delete restrict,
  to_user uuid not null references public.profiles (id) on delete restrict,
  amount bigint not null check (amount > 0),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check (from_user <> to_user)
);
create index settlements_trip_idx on public.settlements (trip_id);

create trigger activities_touch before update on public.activities
  for each row execute function public.touch_updated_at();

-- A share must belong to the same trip as its expense.
create or replace function public.check_expense_share_trip()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.expenses where id = new.expense_id and trip_id = new.trip_id) then
    raise exception 'Phần chia không khớp với khoản chi';
  end if;
  return new;
end;
$$;
create trigger expense_shares_trip before insert or update on public.expense_shares
  for each row execute function public.check_expense_share_trip();

-- A photo must belong to the same trip as its place.
create or replace function public.check_place_photo_trip()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.places where id = new.place_id and trip_id = new.trip_id) then
    raise exception 'Ảnh không khớp với địa điểm';
  end if;
  return new;
end;
$$;
create trigger place_photos_trip before insert or update on public.place_photos
  for each row execute function public.check_place_photo_trip();

-- An activity's place must belong to the same trip.
create or replace function public.check_activity_place_trip()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.place_id is not null
     and not exists (select 1 from public.places where id = new.place_id and trip_id = new.trip_id) then
    raise exception 'Địa điểm không thuộc chuyến đi này';
  end if;
  return new;
end;
$$;
create trigger activities_place_trip before insert or update on public.activities
  for each row execute function public.check_activity_place_trip();

-- An expense's activity must belong to the same trip.
create or replace function public.check_expense_activity_trip()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.activity_id is not null
     and not exists (select 1 from public.activities where id = new.activity_id and trip_id = new.trip_id) then
    raise exception 'Hoạt động không thuộc chuyến đi này';
  end if;
  return new;
end;
$$;
create trigger expenses_activity_trip before insert or update on public.expenses
  for each row execute function public.check_expense_activity_trip();

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.trip_budgets enable row level security;
alter table public.places enable row level security;
alter table public.place_photos enable row level security;
alter table public.activities enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_shares enable row level security;
alter table public.settlements enable row level security;

create policy "budgets: members read" on public.trip_budgets
  for select to authenticated using (public.is_trip_member(trip_id));
create policy "budgets: editors write" on public.trip_budgets
  for all to authenticated using (public.can_edit_trip(trip_id)) with check (public.can_edit_trip(trip_id));

create policy "places: members read" on public.places
  for select to authenticated using (public.is_trip_member(trip_id));
create policy "places: editors insert" on public.places
  for insert to authenticated with check (public.can_edit_trip(trip_id));
create policy "places: editors update" on public.places
  for update to authenticated using (public.can_edit_trip(trip_id)) with check (public.can_edit_trip(trip_id));
create policy "places: editors delete" on public.places
  for delete to authenticated using (public.can_edit_trip(trip_id));

create policy "photos: members read" on public.place_photos
  for select to authenticated using (public.is_trip_member(trip_id));
create policy "photos: editors add" on public.place_photos
  for insert to authenticated with check (public.can_edit_trip(trip_id) and uploaded_by = auth.uid());
create policy "photos: uploader or owner delete" on public.place_photos
  for delete to authenticated
  using (uploaded_by = auth.uid() or public.trip_role_of(trip_id) = 'owner');

create policy "activities: members read" on public.activities
  for select to authenticated using (public.is_trip_member(trip_id));
create policy "activities: editors insert" on public.activities
  for insert to authenticated with check (public.can_edit_trip(trip_id));
create policy "activities: editors update" on public.activities
  for update to authenticated using (public.can_edit_trip(trip_id)) with check (public.can_edit_trip(trip_id));
create policy "activities: editors delete" on public.activities
  for delete to authenticated using (public.can_edit_trip(trip_id));

create policy "expenses: members read" on public.expenses
  for select to authenticated using (public.is_trip_member(trip_id));
create policy "expenses: editors insert" on public.expenses
  for insert to authenticated
  with check (public.can_edit_trip(trip_id) and public.is_member_of(trip_id, paid_by));
create policy "expenses: editors update" on public.expenses
  for update to authenticated
  using (public.can_edit_trip(trip_id))
  with check (public.can_edit_trip(trip_id) and public.is_member_of(trip_id, paid_by));
create policy "expenses: editors delete" on public.expenses
  for delete to authenticated using (public.can_edit_trip(trip_id));

create policy "shares: members read" on public.expense_shares
  for select to authenticated using (public.is_trip_member(trip_id));
create policy "shares: editors insert" on public.expense_shares
  for insert to authenticated
  with check (public.can_edit_trip(trip_id) and public.is_member_of(trip_id, user_id));
create policy "shares: editors delete" on public.expense_shares
  for delete to authenticated using (public.can_edit_trip(trip_id));

create policy "settlements: members read" on public.settlements
  for select to authenticated using (public.is_trip_member(trip_id));
create policy "settlements: editors insert" on public.settlements
  for insert to authenticated
  with check (
    public.can_edit_trip(trip_id)
    and public.is_member_of(trip_id, from_user)
    and public.is_member_of(trip_id, to_user)
  );
create policy "settlements: editors delete" on public.settlements
  for delete to authenticated using (public.can_edit_trip(trip_id));

-- Only these columns can be changed after insert (ids, trip and authorship are fixed).
revoke update on public.places, public.activities, public.expenses, public.trip_budgets from authenticated;
grant update (name, kind, lat, lng, address, note, visited_at) on public.places to authenticated;
grant update (day, start_time, end_time, title, category, est_cost, note, place_id) on public.activities to authenticated;
grant update (title, amount, category, spent_on, paid_by, activity_id, note) on public.expenses to authenticated;
grant update (amount) on public.trip_budgets to authenticated;
revoke update on public.expense_shares, public.settlements, public.place_photos from authenticated;

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------

-- Create or update an expense together with its equal split, in one transaction.
-- Runs as the caller, so the RLS policies above still apply.
create or replace function public.save_expense(
  p_trip_id uuid,
  p_id uuid,
  p_title text,
  p_amount bigint,
  p_category public.spend_category,
  p_spent_on date,
  p_paid_by uuid,
  p_split uuid[],
  p_activity_id uuid default null,
  p_note text default null
)
returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  v_id uuid := p_id;
  v_user uuid;
begin
  if coalesce(array_length(p_split, 1), 0) = 0 then
    raise exception 'Chọn ít nhất một người để chia';
  end if;
  foreach v_user in array p_split loop
    if not public.is_member_of(p_trip_id, v_user) then
      raise exception 'Chỉ chia cho thành viên của chuyến đi';
    end if;
  end loop;

  if v_id is null then
    insert into public.expenses (trip_id, title, amount, category, spent_on, paid_by, activity_id, note)
    values (p_trip_id, trim(p_title), p_amount, p_category, p_spent_on, p_paid_by, p_activity_id, nullif(trim(p_note), ''))
    returning id into v_id;
  else
    update public.expenses
       set title = trim(p_title), amount = p_amount, category = p_category, spent_on = p_spent_on,
           paid_by = p_paid_by, activity_id = p_activity_id, note = nullif(trim(p_note), '')
     where id = v_id and trip_id = p_trip_id;
    if not found then
      raise exception 'Không tìm thấy khoản chi';
    end if;
    delete from public.expense_shares where expense_id = v_id;
  end if;

  insert into public.expense_shares (expense_id, trip_id, user_id)
  select v_id, p_trip_id, u from (select distinct unnest(p_split) as u) s;

  return v_id;
end;
$$;

-- Replace the per-category budget of a trip; also keeps trips.budget_total in sync.
create or replace function public.set_trip_budgets(p_trip_id uuid, p_budgets jsonb)
returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  v_total bigint;
begin
  if not public.can_edit_trip(p_trip_id) then
    raise exception 'Bạn không có quyền sửa ngân sách';
  end if;
  delete from public.trip_budgets where trip_id = p_trip_id;
  insert into public.trip_budgets (trip_id, category, amount)
  select p_trip_id, key::public.spend_category, value::bigint
    from jsonb_each_text(p_budgets)
   where value::bigint > 0;
  select sum(amount) into v_total from public.trip_budgets where trip_id = p_trip_id;
  update public.trips set budget_total = v_total where id = p_trip_id;
end;
$$;

revoke execute on function public.save_expense(uuid, uuid, text, bigint, public.spend_category, date, uuid, uuid[], uuid, text) from public, anon;
revoke execute on function public.set_trip_budgets(uuid, jsonb) from public, anon;
grant execute on function public.save_expense(uuid, uuid, text, bigint, public.spend_category, date, uuid, uuid[], uuid, text) to authenticated;
grant execute on function public.set_trip_budgets(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Photos bucket (private; files are served with signed URLs)
-- Paths: <trip_id>/<place_id>/<random>.<ext>
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('trip-photos', 'trip-photos', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;

create policy "trip photos: members read" on storage.objects
  for select to authenticated
  using (bucket_id = 'trip-photos' and public.is_trip_member_path(name));
create policy "trip photos: editors upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'trip-photos' and public.can_edit_trip_path(name));
create policy "trip photos: uploader or owner delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'trip-photos'
    and public.is_trip_member_path(name)
    and (owner_id = auth.uid()::text or public.is_trip_owner_path(name))
  );

-- ---------------------------------------------------------------------------
-- Realtime: members see each other's changes live (RLS still applies).
-- ---------------------------------------------------------------------------

alter publication supabase_realtime add table
  public.trip_budgets, public.places, public.place_photos, public.activities,
  public.expenses, public.expense_shares, public.settlements, public.trip_members;
