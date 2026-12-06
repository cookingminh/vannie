-- MVP: user profiles, trips, members, invites.
-- Built to extend later: expenses by category, scheduled activities, map places and
-- expense splitting will be child tables keyed on trip_id that reuse is_trip_member() in RLS.

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.trip_role as enum ('owner', 'editor', 'viewer');
create type public.invite_status as enum ('pending', 'accepted', 'declined', 'revoked');

-- ---------------------------------------------------------------------------
-- Profiles (1:1 with auth.users)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique check (email = lower(email)),
  display_name text not null default '',
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, display_name)
  values (
    new.id,
    lower(new.email),
    coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), split_part(new.email, '@', 1))
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Trips
-- ---------------------------------------------------------------------------
create table public.trips (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  destination text,
  start_date date,
  end_date date,
  currency char(3) not null default 'VND',
  -- Total planned budget, in the currency's smallest unit (VND has no minor unit).
  -- Per-category budgets will live in their own table; this is the quick total.
  budget_total bigint check (budget_total is null or budget_total >= 0),
  cover_color text not null default '#1F4FD8',
  -- Short join code to share over chat.
  invite_code text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  created_by uuid not null default auth.uid() references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint trips_dates_ok check (end_date is null or start_date is null or end_date >= start_date)
);

create table public.trip_members (
  trip_id uuid not null references public.trips (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.trip_role not null default 'editor',
  joined_at timestamptz not null default now(),
  primary key (trip_id, user_id)
);
create index trip_members_user_idx on public.trip_members (user_id);

create table public.trip_invites (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  email text not null check (email = lower(email)),
  role public.trip_role not null default 'editor' check (role <> 'owner'),
  status public.invite_status not null default 'pending',
  invited_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  responded_at timestamptz
);
create unique index trip_invites_one_pending
  on public.trip_invites (trip_id, email) where status = 'pending';
create index trip_invites_email_idx on public.trip_invites (email) where status = 'pending';

-- Emails are always stored lowercase so matching is case-insensitive.
create or replace function public.normalize_invite_email()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.email = lower(trim(new.email));
  return new;
end;
$$;
create trigger trip_invites_normalize before insert or update of email on public.trip_invites
  for each row execute function public.normalize_invite_email();

-- updated_at
create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
create trigger trips_touch before update on public.trips
  for each row execute function public.touch_updated_at();
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- RLS helpers (security definer to avoid recursive policies)
-- ---------------------------------------------------------------------------
create or replace function public.is_trip_member(p_trip_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.trip_members
    where trip_id = p_trip_id and user_id = auth.uid()
  );
$$;

create or replace function public.trip_role_of(p_trip_id uuid)
returns public.trip_role
language sql stable security definer set search_path = ''
as $$
  select role from public.trip_members
  where trip_id = p_trip_id and user_id = auth.uid();
$$;

create or replace function public.can_edit_trip(p_trip_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(public.trip_role_of(p_trip_id) in ('owner', 'editor'), false);
$$;

create or replace function public.shares_trip_with(p_user_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.trip_members a
    join public.trip_members b on b.trip_id = a.trip_id
    where a.user_id = auth.uid() and b.user_id = p_user_id
  );
$$;

create or replace function public.current_email()
returns text
language sql stable security definer set search_path = ''
as $$
  select email from public.profiles where id = auth.uid();
$$;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.trips enable row level security;
alter table public.trip_members enable row level security;
alter table public.trip_invites enable row level security;

-- profiles: read yourself and people you share a trip with; update only yourself.
create policy "profiles: self or co-traveller can read" on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.shares_trip_with(id));
create policy "profiles: self update" on public.profiles
  for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- trips: members read; owner/editor update; owner deletes. Create via create_trip().
create policy "trips: members read" on public.trips
  for select to authenticated
  using (public.is_trip_member(id));
create policy "trips: editors update" on public.trips
  for update to authenticated
  using (public.can_edit_trip(id)) with check (public.can_edit_trip(id));
create policy "trips: owner delete" on public.trips
  for delete to authenticated
  using (public.trip_role_of(id) = 'owner');

-- trip_members: members read the list; leave yourself (not the owner) or the owner removes others.
-- Members are only added through the accept_invite / join_trip_by_code RPCs.
create policy "members: members read" on public.trip_members
  for select to authenticated
  using (public.is_trip_member(trip_id));
create policy "members: leave or owner removes" on public.trip_members
  for delete to authenticated
  using (
    (user_id = auth.uid() and role <> 'owner')
    or (public.trip_role_of(trip_id) = 'owner' and user_id <> auth.uid())
  );
create policy "members: owner changes role" on public.trip_members
  for update to authenticated
  using (public.trip_role_of(trip_id) = 'owner' and user_id <> auth.uid())
  with check (public.trip_role_of(trip_id) = 'owner' and role <> 'owner');

-- trip_invites: trip members and the invitee read; owner/editor invite and revoke.
create policy "invites: trip members or invitee read" on public.trip_invites
  for select to authenticated
  using (public.is_trip_member(trip_id) or email = public.current_email());
create policy "invites: editors create" on public.trip_invites
  for insert to authenticated
  with check (public.can_edit_trip(trip_id) and invited_by = auth.uid() and status = 'pending');
create policy "invites: editors revoke" on public.trip_invites
  for update to authenticated
  using (public.can_edit_trip(trip_id) and status = 'pending')
  with check (status = 'revoked');

-- ---------------------------------------------------------------------------
-- RPC
-- ---------------------------------------------------------------------------
create or replace function public.create_trip(
  p_name text,
  p_destination text default null,
  p_start_date date default null,
  p_end_date date default null,
  p_budget_total bigint default null,
  p_currency text default 'VND',
  p_cover_color text default '#1F4FD8'
)
returns public.trips
language plpgsql security definer set search_path = ''
as $$
declare
  t public.trips;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  insert into public.trips (name, destination, start_date, end_date, budget_total, currency, cover_color, created_by)
  values (trim(p_name), nullif(trim(p_destination), ''), p_start_date, p_end_date, p_budget_total,
          upper(coalesce(p_currency, 'VND')), coalesce(p_cover_color, '#1F4FD8'), auth.uid())
  returning * into t;
  insert into public.trip_members (trip_id, user_id, role) values (t.id, auth.uid(), 'owner');
  return t;
end;
$$;

create or replace function public.accept_invite(p_invite_id uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  inv public.trip_invites;
begin
  select * into inv from public.trip_invites
  where id = p_invite_id and status = 'pending' and email = public.current_email()
  for update;
  if not found then
    raise exception 'Lời mời không tồn tại hoặc đã hết hiệu lực' using errcode = 'P0002';
  end if;
  insert into public.trip_members (trip_id, user_id, role)
  values (inv.trip_id, auth.uid(), inv.role)
  on conflict (trip_id, user_id) do nothing;
  update public.trip_invites set status = 'accepted', responded_at = now() where id = inv.id;
  return inv.trip_id;
end;
$$;

create or replace function public.decline_invite(p_invite_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.trip_invites set status = 'declined', responded_at = now()
  where id = p_invite_id and status = 'pending' and email = public.current_email();
  if not found then
    raise exception 'Lời mời không tồn tại hoặc đã hết hiệu lực' using errcode = 'P0002';
  end if;
end;
$$;

create or replace function public.join_trip_by_code(p_code text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_trip_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  select id into v_trip_id from public.trips where invite_code = upper(trim(p_code));
  if v_trip_id is null then
    raise exception 'Mã tham gia không đúng' using errcode = 'P0002';
  end if;
  insert into public.trip_members (trip_id, user_id, role)
  values (v_trip_id, auth.uid(), 'editor')
  on conflict (trip_id, user_id) do nothing;
  -- If this person also has an email invite, mark it accepted.
  update public.trip_invites set status = 'accepted', responded_at = now()
  where trip_id = v_trip_id and email = public.current_email() and status = 'pending';
  return v_trip_id;
end;
$$;

create or replace function public.regenerate_invite_code(p_trip_id uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_code text;
begin
  if public.trip_role_of(p_trip_id) is distinct from 'owner' then
    raise exception 'Chỉ trưởng nhóm mới đổi được mã' using errcode = '42501';
  end if;
  v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  update public.trips set invite_code = v_code where id = p_trip_id;
  return v_code;
end;
$$;

-- Only signed-in users may call the RPCs.
revoke execute on function public.create_trip(text, text, date, date, bigint, text, text) from public, anon;
revoke execute on function public.accept_invite(uuid) from public, anon;
revoke execute on function public.decline_invite(uuid) from public, anon;
revoke execute on function public.join_trip_by_code(text) from public, anon;
revoke execute on function public.regenerate_invite_code(uuid) from public, anon;
grant execute on function public.create_trip(text, text, date, date, bigint, text, text) to authenticated;
grant execute on function public.accept_invite(uuid) to authenticated;
grant execute on function public.decline_invite(uuid) to authenticated;
grant execute on function public.join_trip_by_code(text) to authenticated;
grant execute on function public.regenerate_invite_code(uuid) to authenticated;

-- An invitee is not a member yet, so cannot read trips:
-- this returns their pending invites with the trip name and inviter.
create or replace function public.my_pending_invites()
returns table (
  invite_id uuid,
  trip_id uuid,
  trip_name text,
  destination text,
  start_date date,
  end_date date,
  cover_color text,
  role public.trip_role,
  invited_by_name text,
  created_at timestamptz
)
language sql stable security definer set search_path = ''
as $$
  select i.id, t.id, t.name, t.destination, t.start_date, t.end_date, t.cover_color,
         i.role, p.display_name, i.created_at
  from public.trip_invites i
  join public.trips t on t.id = i.trip_id
  join public.profiles p on p.id = i.invited_by
  where i.status = 'pending' and i.email = public.current_email()
  order by i.created_at desc;
$$;
revoke execute on function public.my_pending_invites() from public, anon;
grant execute on function public.my_pending_invites() to authenticated;

-- Limit which columns can be updated directly (email drives invites, so it can't be edited).
revoke update on public.profiles, public.trips, public.trip_members, public.trip_invites from anon, authenticated;
grant update (display_name, avatar_url) on public.profiles to authenticated;
grant update (name, destination, start_date, end_date, currency, budget_total, cover_color) on public.trips to authenticated;
grant update (role) on public.trip_members to authenticated;
grant update (status) on public.trip_invites to authenticated;
