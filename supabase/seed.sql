-- Demo data for LOCAL development only. Loaded by `supabase db reset`.
-- Every demo account uses the password: demo1234
--
--   minh@demo.test  owns an ongoing trip, a past trip and an undated trip; has a pending invite
--   lan@demo.test   owns an upcoming trip; member of Minh's ongoing trip
--   huy@demo.test   owns an upcoming trip; member of two of Minh's trips
--   an@demo.test    viewer on Minh's ongoing trip; has a pending invite
--   linh@demo.test  no trips yet, one pending invite (shows the empty state + invite card)
--
-- Trip dates are relative to the day you run the reset, so "ongoing", "upcoming"
-- and "done" stay meaningful.

-- ---------------------------------------------------------------------------
-- Users (the on_auth_user_created trigger creates their profiles)
-- ---------------------------------------------------------------------------
with demo(id, email, name) as (
  values
    ('11111111-1111-4111-8111-111111111111'::uuid, 'minh@demo.test', 'Minh'),
    ('22222222-2222-4222-8222-222222222222'::uuid, 'lan@demo.test', 'Lan'),
    ('33333333-3333-4333-8333-333333333333'::uuid, 'huy@demo.test', 'Huy'),
    ('44444444-4444-4444-8444-444444444444'::uuid, 'an@demo.test', 'An'),
    ('55555555-5555-4555-8555-555555555555'::uuid, 'linh@demo.test', 'Linh')
), new_users as (
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token
  )
  select
    '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email,
    extensions.crypt('demo1234', extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('display_name', name), now(), now(),
    '', '', '', ''
  from demo
  returning id, email
)
insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select id::text, id, jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true), 'email', now(), now(), now()
from new_users;

-- ---------------------------------------------------------------------------
-- Trips
-- ---------------------------------------------------------------------------
insert into public.trips (id, name, destination, start_date, end_date, budget_total, cover_color, invite_code, created_by) values
  ('a0000000-0000-4000-8000-000000000001', 'Đà Lạt cùng hội bạn', 'Đà Lạt, Lâm Đồng',
     current_date - 1, current_date + 2, 21700000, '#1F4FD8', 'DALAT001', '11111111-1111-4111-8111-111111111111'),
  ('a0000000-0000-4000-8000-000000000002', 'Tết ở Phú Quốc', 'Phú Quốc, Kiên Giang',
     current_date + 40, current_date + 44, 35000000, '#C2410C', 'PHUQUOC2', '22222222-2222-4222-8222-222222222222'),
  ('a0000000-0000-4000-8000-000000000003', 'Hội An cuối tuần', 'Hội An, Quảng Nam',
     current_date - 60, current_date - 58, 8000000, '#0B7A66', 'HOIAN003', '11111111-1111-4111-8111-111111111111'),
  ('a0000000-0000-4000-8000-000000000004', 'Sapa mùa lúa chín', 'Sa Pa, Lào Cai',
     null, null, null, '#6D3FD6', 'SAPA0004', '11111111-1111-4111-8111-111111111111'),
  ('a0000000-0000-4000-8000-000000000005', 'Bangkok ăn sập', 'Bangkok, Thái Lan',
     current_date + 15, current_date + 19, 28000000, '#B8326F', 'BKK00005', '33333333-3333-4333-8333-333333333333');

insert into public.trip_members (trip_id, user_id, role) values
  -- Đà Lạt (ongoing): Minh owner, Lan + Huy editors, An viewer
  ('a0000000-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'owner'),
  ('a0000000-0000-4000-8000-000000000001', '22222222-2222-4222-8222-222222222222', 'editor'),
  ('a0000000-0000-4000-8000-000000000001', '33333333-3333-4333-8333-333333333333', 'editor'),
  ('a0000000-0000-4000-8000-000000000001', '44444444-4444-4444-8444-444444444444', 'viewer'),
  -- Phú Quốc (upcoming): Lan owner, Minh editor
  ('a0000000-0000-4000-8000-000000000002', '22222222-2222-4222-8222-222222222222', 'owner'),
  ('a0000000-0000-4000-8000-000000000002', '11111111-1111-4111-8111-111111111111', 'editor'),
  -- Hội An (done): Minh owner, Huy editor
  ('a0000000-0000-4000-8000-000000000003', '11111111-1111-4111-8111-111111111111', 'owner'),
  ('a0000000-0000-4000-8000-000000000003', '33333333-3333-4333-8333-333333333333', 'editor'),
  -- Sapa (no dates yet): Minh alone
  ('a0000000-0000-4000-8000-000000000004', '11111111-1111-4111-8111-111111111111', 'owner'),
  -- Bangkok (upcoming): Huy owner, An editor
  ('a0000000-0000-4000-8000-000000000005', '33333333-3333-4333-8333-333333333333', 'owner'),
  ('a0000000-0000-4000-8000-000000000005', '44444444-4444-4444-8444-444444444444', 'editor');

-- ---------------------------------------------------------------------------
-- Pending invites
-- ---------------------------------------------------------------------------
insert into public.trip_invites (trip_id, email, role, invited_by) values
  -- Linh is invited to Phú Quốc by Lan
  ('a0000000-0000-4000-8000-000000000002', 'linh@demo.test', 'editor', '22222222-2222-4222-8222-222222222222'),
  -- Minh is invited to Bangkok by Huy
  ('a0000000-0000-4000-8000-000000000005', 'minh@demo.test', 'editor', '33333333-3333-4333-8333-333333333333'),
  -- Minh invited An (registered) and Bảo (no account yet) to Sapa
  ('a0000000-0000-4000-8000-000000000004', 'an@demo.test', 'editor', '11111111-1111-4111-8111-111111111111'),
  ('a0000000-0000-4000-8000-000000000004', 'bao@demo.test', 'viewer', '11111111-1111-4111-8111-111111111111');
