-- Demo data for LOCAL development only. Loaded by `supabase db reset`.
-- Every demo account uses the password: demo1234
--
--   minh@demo.test  owns an ongoing trip (full itinerary, expenses, map), a past trip and an undated trip;
--                   has a pending invite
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
     current_date - 2, current_date + 1, 21700000, '#5B3DF5', 'DALAT001', '11111111-1111-4111-8111-111111111111'),
  ('a0000000-0000-4000-8000-000000000002', 'Tết ở Phú Quốc', 'Phú Quốc, Kiên Giang',
     current_date + 40, current_date + 44, 35000000, '#FFC93C', 'PHUQUOC2', '22222222-2222-4222-8222-222222222222'),
  ('a0000000-0000-4000-8000-000000000003', 'Hội An cuối tuần', 'Hội An, Quảng Nam',
     current_date - 60, current_date - 58, 8000000, '#22C79A', 'HOIAN003', '11111111-1111-4111-8111-111111111111'),
  ('a0000000-0000-4000-8000-000000000004', 'Sapa mùa lúa chín', 'Sa Pa, Lào Cai',
     null, null, null, '#3BA8FF', 'SAPA0004', '11111111-1111-4111-8111-111111111111'),
  ('a0000000-0000-4000-8000-000000000005', 'Bangkok ăn sập', 'Bangkok, Thái Lan',
     current_date + 15, current_date + 19, 28000000, '#FF6B4A', 'BKK00005', '33333333-3333-4333-8333-333333333333');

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

-- ===========================================================================
-- Itinerary, money and places
-- ===========================================================================
-- Helpers used below:
--   d(n)        = trip start date + n days
--   at(n, hh:mm)= that moment in Vietnam time, for visited_at
-- Photos are not in this file: `npm run db:reset` runs scripts/seed-photos.mjs afterwards.

create function pg_temp.at(p_day date, p_time time, p_tz text default 'Asia/Ho_Chi_Minh')
returns timestamptz language sql immutable as $$ select (p_day + p_time) at time zone p_tz $$;

-- ---------------------------------------------------------------------------
-- Đà Lạt (ongoing, day 3 of 4 today). Minh, Lan, Huy, An.
-- ---------------------------------------------------------------------------
insert into public.trip_budgets (trip_id, category, amount) values
  ('a0000000-0000-4000-8000-000000000001', 'go', 6000000),
  ('a0000000-0000-4000-8000-000000000001', 'stay', 7200000),
  ('a0000000-0000-4000-8000-000000000001', 'eat', 4000000),
  ('a0000000-0000-4000-8000-000000000001', 'play', 3000000),
  ('a0000000-0000-4000-8000-000000000001', 'shop', 1500000);

insert into public.places (id, trip_id, name, kind, lat, lng, address, note, visited_at, created_by) values
  ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'Hồ Xuân Hương', 'spot',
     11.9416, 108.4419, 'Trung tâm Đà Lạt', 'Đạp vịt lúc hoàng hôn, gió lạnh nhưng rất đẹp.',
     pg_temp.at(current_date - 2, '15:10'), '11111111-1111-4111-8111-111111111111'),
  ('c0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'Chợ đêm Đà Lạt', 'spot',
     11.9430, 108.4370, 'Nguyễn Thị Minh Khai, Phường 1', 'Khu ăn vặt đông vui nhất buổi tối.',
     pg_temp.at(current_date - 2, '19:20'), '22222222-2222-4222-8222-222222222222'),
  ('c0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000001', 'Thác Datanla', 'spot',
     11.9017, 108.4497, 'Đèo Prenn', 'Máng trượt dài, nên đi sớm để tránh đông.',
     pg_temp.at(current_date - 1, '10:05'), '33333333-3333-4333-8333-333333333333'),
  ('c0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000001', 'Đồi chè Cầu Đất', 'spot',
     11.8690, 108.5600, 'Xuân Trường', 'Biển mây lúc 6 giờ sáng.',
     pg_temp.at(current_date, '05:45'), '11111111-1111-4111-8111-111111111111'),
  ('c0000000-0000-4000-8000-000000000005', 'a0000000-0000-4000-8000-000000000001', 'Quán Gió', 'spot',
     11.9545, 108.4296, 'Đường Vạn Thành', 'Quán nhạc acoustic, view đồi thông.', null,
     '33333333-3333-4333-8333-333333333333'),
  ('c0000000-0000-4000-8000-000000000006', 'a0000000-0000-4000-8000-000000000001', 'Ga Đà Lạt', 'spot',
     11.9418, 108.4554, 'Quang Trung, Phường 10', 'Ga tàu cổ, chụp ảnh đẹp.', null,
     '22222222-2222-4222-8222-222222222222'),
  ('c0000000-0000-4000-8000-000000000007', 'a0000000-0000-4000-8000-000000000001', 'Thiền viện Trúc Lâm', 'spot',
     11.9043, 108.4353, 'Hồ Tuyền Lâm', 'Đi cáp treo từ đồi Robin.', null,
     '11111111-1111-4111-8111-111111111111'),
  ('c0000000-0000-4000-8000-000000000008', 'a0000000-0000-4000-8000-000000000001', 'Làng Cù Lần', 'spot',
     12.0300, 108.4810, 'Lạc Dương', 'Cách trung tâm khoảng 20 km.', null,
     '44444444-4444-4444-8444-444444444444'),
  ('c0000000-0000-4000-8000-000000000009', 'a0000000-0000-4000-8000-000000000001', 'Homestay Đồi Thông', 'stay',
     11.9365, 108.4300, 'Đường Hoàng Hoa Thám', '2 đêm · 2 phòng đôi, có bếp chung · check-out 11h.',
     pg_temp.at(current_date - 2, '11:00'), '22222222-2222-4222-8222-222222222222'),
  ('c0000000-0000-4000-8000-000000000010', 'a0000000-0000-4000-8000-000000000001', 'Khách sạn Colline', 'stay',
     11.9427, 108.4362, '10 Phan Bội Châu', 'Đêm cuối ở trung tâm cho gần chợ, khoảng 2.100.000đ cho 2 phòng.', null,
     '11111111-1111-4111-8111-111111111111');

-- id, day offset, start, end, title, category, estimated cost, actual cost (null = not spent yet), payer, note, place
create temp table seed_items (
  n int, trip uuid, d int, t0 time, t1 time, title text, cat public.spend_category,
  est bigint, act bigint, payer uuid, note text, place int
);
insert into seed_items values
  ( 1, 'a0000000-0000-4000-8000-000000000001', 0, '06:30', '08:00', 'Bay TP.HCM → Đà Lạt', 'go', 4800000, 4320000, '11111111-1111-4111-8111-111111111111', 'Vé khứ hồi cho 4 người, đã gồm hành lý 20kg.', null),
  ( 2, 'a0000000-0000-4000-8000-000000000001', 0, '09:30', '10:15', 'Taxi về trung tâm', 'go', 400000, 360000, '33333333-3333-4333-8333-333333333333', 'Liên Khương → Phường 1.', null),
  ( 3, 'a0000000-0000-4000-8000-000000000001', 0, '11:00', '11:45', 'Nhận phòng homestay', 'stay', 5100000, 5100000, '22222222-2222-4222-8222-222222222222', '2 đêm, 2 phòng đôi, có bếp chung.', 9),
  ( 4, 'a0000000-0000-4000-8000-000000000001', 0, '12:30', '13:30', 'Bánh căn Nhà Chung', 'eat', 300000, 260000, '44444444-4444-4444-8444-444444444444', 'Bánh căn trứng + xíu mại, khoảng 75k/người.', null),
  ( 5, 'a0000000-0000-4000-8000-000000000001', 0, '15:00', '17:00', 'Đạp vịt Hồ Xuân Hương', 'play', 200000, 160000, '33333333-3333-4333-8333-333333333333', 'Đi lúc hoàng hôn cho đẹp.', 1),
  ( 6, 'a0000000-0000-4000-8000-000000000001', 0, '19:00', '21:30', 'Ăn vặt chợ đêm', 'eat', 600000, 740000, '11111111-1111-4111-8111-111111111111', 'Bánh tráng nướng, sữa đậu nành, xiên nướng.', 2),
  ( 7, 'a0000000-0000-4000-8000-000000000001', 1, '08:00', '09:15', 'Cà phê sáng', 'eat', 280000, 320000, '22222222-2222-4222-8222-222222222222', 'Túi Mơ To, ngồi ngắm đồi.', null),
  ( 8, 'a0000000-0000-4000-8000-000000000001', 1, '10:00', '12:00', 'Máng trượt thác Datanla', 'play', 1000000, 600000, '44444444-4444-4444-8444-444444444444', 'Vé máng trượt khứ hồi 4 người.', 3),
  ( 9, 'a0000000-0000-4000-8000-000000000001', 1, '13:00', '14:30', 'Lẩu gà lá é', 'eat', 800000, 950000, '33333333-3333-4333-8333-333333333333', 'Lẩu size lớn + rau rừng, khoảng 200k/người.', null),
  (10, 'a0000000-0000-4000-8000-000000000001', 1, '16:00', '16:30', 'Thuê 2 xe máy', 'go', 400000, 400000, '11111111-1111-4111-8111-111111111111', null, null),
  (11, 'a0000000-0000-4000-8000-000000000001', 1, '19:30', '21:30', 'Nướng ngói', 'eat', 700000, 820000, '44444444-4444-4444-8444-444444444444', null, null),
  (12, 'a0000000-0000-4000-8000-000000000001', 2, '05:00', '08:00', 'Săn mây Cầu Đất', 'play', 400000, 340000, '11111111-1111-4111-8111-111111111111', 'Xuất phát 4:30, mang áo ấm và đèn pin.', 4),
  (13, 'a0000000-0000-4000-8000-000000000001', 2, '12:00', '13:30', 'Cơm niêu', 'eat', 600000, 680000, '22222222-2222-4222-8222-222222222222', null, null),
  (14, 'a0000000-0000-4000-8000-000000000001', 2, '15:00', '16:30', 'Mua đặc sản', 'shop', 1500000, 820000, '22222222-2222-4222-8222-222222222222', 'Mứt, trà atiso, dâu tây sấy.', 2),
  (15, 'a0000000-0000-4000-8000-000000000001', 2, '19:00', '21:00', 'Nhạc acoustic', 'play', 400000, null, null, 'Đặt bàn trước. Mỗi người 1 ly cacao nóng ~50k + vé 50k.', 5),
  (16, 'a0000000-0000-4000-8000-000000000001', 2, '21:15', '21:45', 'Nhận phòng Colline', 'stay', 2100000, null, null, 'Chuyển đồ từ homestay sang.', 10),
  (17, 'a0000000-0000-4000-8000-000000000001', 3, '08:00', '09:00', 'Bánh mì xíu mại', 'eat', 120000, null, null, 'Hoàng Diệu.', null),
  (18, 'a0000000-0000-4000-8000-000000000001', 3, '09:15', '09:45', 'Chụp ảnh ga Đà Lạt', 'play', 0, null, null, 'Đi sớm cho vắng.', 6),
  (19, 'a0000000-0000-4000-8000-000000000001', 3, '10:00', '10:30', 'Trả phòng', 'stay', 0, null, null, 'Trả phòng trước 11h.', 10),
  (20, 'a0000000-0000-4000-8000-000000000001', 3, '11:30', '12:15', 'Taxi ra sân bay', 'go', 400000, null, null, 'Phường 1 → Liên Khương.', null),
  (21, 'a0000000-0000-4000-8000-000000000001', 3, '13:30', '14:30', 'Bay về TP.HCM', 'go', 0, null, null, 'Vé khứ hồi đã tính ở ngày đầu.', null),

-- ---------------------------------------------------------------------------
-- Hội An (done). Minh, Huy. Everything spent and settled.
-- ---------------------------------------------------------------------------
  (31, 'a0000000-0000-4000-8000-000000000003', 0, '07:00', '08:20', 'Bay TP.HCM → Đà Nẵng', 'go', 2400000, 2280000, '11111111-1111-4111-8111-111111111111', 'Vé khứ hồi 2 người.', null),
  (32, 'a0000000-0000-4000-8000-000000000003', 0, '09:00', '09:45', 'Grab về Hội An', 'go', 350000, 320000, '33333333-3333-4333-8333-333333333333', null, null),
  (33, 'a0000000-0000-4000-8000-000000000003', 0, '12:00', '12:30', 'Nhận phòng villa', 'stay', 2400000, 2400000, '33333333-3333-4333-8333-333333333333', '2 đêm, có hồ bơi.', 34),
  (34, 'a0000000-0000-4000-8000-000000000003', 0, '17:30', '20:30', 'Dạo phố cổ, thả đèn hoa đăng', 'play', 200000, 150000, '11111111-1111-4111-8111-111111111111', null, 31),
  (35, 'a0000000-0000-4000-8000-000000000003', 0, '20:30', '21:30', 'Cao lầu, bánh mì Phượng', 'eat', 300000, 280000, '11111111-1111-4111-8111-111111111111', null, 31),
  (36, 'a0000000-0000-4000-8000-000000000003', 1, '08:30', '11:30', 'Thúng chài rừng dừa Bảy Mẫu', 'play', 400000, 500000, '33333333-3333-4333-8333-333333333333', null, 35),
  (37, 'a0000000-0000-4000-8000-000000000003', 1, '12:00', '13:30', 'Hải sản biển An Bàng', 'eat', 800000, 1100000, '33333333-3333-4333-8333-333333333333', null, 33),
  (38, 'a0000000-0000-4000-8000-000000000003', 1, '16:00', '17:00', 'May áo dài', 'shop', 300000, 450000, '11111111-1111-4111-8111-111111111111', null, 31),
  (39, 'a0000000-0000-4000-8000-000000000003', 2, '10:00', '11:00', 'Bay về TP.HCM', 'go', 0, null, null, null, null),

-- ---------------------------------------------------------------------------
-- Phú Quốc (upcoming). Lan, Minh. Planned only.
-- ---------------------------------------------------------------------------
  (51, 'a0000000-0000-4000-8000-000000000002', 0, '09:00', '10:00', 'Bay TP.HCM → Phú Quốc', 'go', 3600000, null, null, 'Vé khứ hồi 2 người, mua sớm cho rẻ.', null),
  (52, 'a0000000-0000-4000-8000-000000000002', 0, '14:00', '14:30', 'Nhận phòng resort', 'stay', 12000000, null, null, '4 đêm, phòng hướng biển.', 51),
  (53, 'a0000000-0000-4000-8000-000000000002', 1, '08:00', '16:00', 'Tour 4 đảo An Thới', 'play', 1800000, null, null, 'Có lặn ngắm san hô, ăn trưa trên tàu.', 52),
  (54, 'a0000000-0000-4000-8000-000000000002', 1, '18:30', '20:30', 'Chợ đêm Dinh Cậu', 'eat', 900000, null, null, null, 53),
  (55, 'a0000000-0000-4000-8000-000000000002', 2, '15:00', '19:00', 'Hoàng hôn Sunset Town', 'play', 1200000, null, null, 'Cáp treo Hòn Thơm + show Kiss of the Sea.', null),

-- ---------------------------------------------------------------------------
-- Bangkok (upcoming). Huy, An. Planned only.
-- ---------------------------------------------------------------------------
  (71, 'a0000000-0000-4000-8000-000000000005', 0, '08:00', '09:45', 'Bay TP.HCM → Bangkok', 'go', 5000000, null, null, 'Vé khứ hồi 2 người.', null),
  (72, 'a0000000-0000-4000-8000-000000000005', 0, '13:00', '13:30', 'Nhận phòng khách sạn', 'stay', 6400000, null, null, '4 đêm gần BTS Ratchathewi.', 71),
  (73, 'a0000000-0000-4000-8000-000000000005', 0, '18:00', '22:00', 'Chợ đêm Jodd Fairs', 'eat', 1200000, null, null, 'Núi sườn cay, xoài nếp.', 72),
  (74, 'a0000000-0000-4000-8000-000000000005', 1, '09:00', '12:00', 'Cung điện Hoàng gia', 'play', 1000000, null, null, 'Mặc quần dài, áo có tay.', 73),
  (75, 'a0000000-0000-4000-8000-000000000005', 2, '10:00', '17:00', 'Chatuchak cuối tuần', 'shop', 3000000, null, null, null, 74);

insert into public.places (id, trip_id, name, kind, lat, lng, address, note, visited_at, created_by) values
  ('c0000000-0000-4000-8000-000000000031', 'a0000000-0000-4000-8000-000000000003', 'Phố cổ Hội An', 'spot',
     15.8770, 108.3280, 'Minh An, Hội An', 'Đèn lồng đẹp nhất sau 18h.', pg_temp.at(current_date - 60, '17:40'),
     '11111111-1111-4111-8111-111111111111'),
  ('c0000000-0000-4000-8000-000000000032', 'a0000000-0000-4000-8000-000000000003', 'Chùa Cầu', 'spot',
     15.8771, 108.3262, 'Nguyễn Thị Minh Khai', 'Biểu tượng trên tờ 20.000đ.', pg_temp.at(current_date - 60, '18:10'),
     '33333333-3333-4333-8333-333333333333'),
  ('c0000000-0000-4000-8000-000000000033', 'a0000000-0000-4000-8000-000000000003', 'Biển An Bàng', 'spot',
     15.9140, 108.3400, 'Cẩm An', 'Biển trong, ghế bố miễn phí nếu gọi đồ ăn.', pg_temp.at(current_date - 59, '12:10'),
     '33333333-3333-4333-8333-333333333333'),
  ('c0000000-0000-4000-8000-000000000034', 'a0000000-0000-4000-8000-000000000003', 'Villa Rừng Dừa', 'stay',
     15.8890, 108.3420, 'Cẩm Thanh', '2 đêm · có hồ bơi và xe đạp miễn phí.', pg_temp.at(current_date - 60, '12:00'),
     '33333333-3333-4333-8333-333333333333'),
  ('c0000000-0000-4000-8000-000000000035', 'a0000000-0000-4000-8000-000000000003', 'Rừng dừa Bảy Mẫu', 'spot',
     15.8770, 108.3720, 'Cẩm Thanh', 'Thúng chài xoay vòng, vui nhưng dễ say.', pg_temp.at(current_date - 59, '08:40'),
     '11111111-1111-4111-8111-111111111111'),
  ('c0000000-0000-4000-8000-000000000051', 'a0000000-0000-4000-8000-000000000002', 'Resort Bãi Trường', 'stay',
     10.1530, 103.9680, 'Bãi Trường, Dương Tơ', '4 đêm, phòng hướng biển.', null,
     '22222222-2222-4222-8222-222222222222'),
  ('c0000000-0000-4000-8000-000000000052', 'a0000000-0000-4000-8000-000000000002', 'Cảng An Thới', 'spot',
     10.0170, 104.0120, 'An Thới', 'Điểm đón tour 4 đảo.', null, '22222222-2222-4222-8222-222222222222'),
  ('c0000000-0000-4000-8000-000000000053', 'a0000000-0000-4000-8000-000000000002', 'Chợ đêm Dinh Cậu', 'spot',
     10.2170, 103.9590, 'Dương Đông', 'Hải sản nướng, kem cuộn.', null, '11111111-1111-4111-8111-111111111111'),
  ('c0000000-0000-4000-8000-000000000071', 'a0000000-0000-4000-8000-000000000005', 'Khách sạn gần Ratchathewi', 'stay',
     13.7510, 100.5310, 'Ratchathewi', '4 đêm, gần BTS.', null, '33333333-3333-4333-8333-333333333333'),
  ('c0000000-0000-4000-8000-000000000072', 'a0000000-0000-4000-8000-000000000005', 'Jodd Fairs', 'spot',
     13.7570, 100.5660, 'Rama IX', 'Chợ đêm ăn vặt.', null, '44444444-4444-4444-8444-444444444444'),
  ('c0000000-0000-4000-8000-000000000073', 'a0000000-0000-4000-8000-000000000005', 'Cung điện Hoàng gia', 'spot',
     13.7500, 100.4910, 'Phra Nakhon', 'Mở cửa 8:30 – 15:30.', null, '33333333-3333-4333-8333-333333333333'),
  ('c0000000-0000-4000-8000-000000000074', 'a0000000-0000-4000-8000-000000000005', 'Chợ Chatuchak', 'spot',
     13.7999, 100.5500, 'Chatuchak', 'Chỉ họp cuối tuần.', null, '44444444-4444-4444-8444-444444444444');

-- Activity ids: b0000000-...-0000000000NN, place ids: c0000000-...-0000000000NN.
insert into public.activities (id, trip_id, day, start_time, end_time, title, category, est_cost, note, place_id, created_by)
select
  ('b0000000-0000-4000-8000-' || lpad(i.n::text, 12, '0'))::uuid,
  i.trip, t.start_date + i.d, i.t0, i.t1, i.title, i.cat, i.est, i.note,
  case when i.place is null then null else ('c0000000-0000-4000-8000-' || lpad(i.place::text, 12, '0'))::uuid end,
  t.created_by
from seed_items i join public.trips t on t.id = i.trip;

-- One expense per activity that has been paid for, split equally between all members.
insert into public.expenses (trip_id, title, amount, category, spent_on, spent_at, paid_by, activity_id, note, created_by)
select i.trip, i.title, i.act, i.cat, t.start_date + i.d, i.t0, i.payer,
       ('b0000000-0000-4000-8000-' || lpad(i.n::text, 12, '0'))::uuid, null, i.payer
from seed_items i join public.trips t on t.id = i.trip
where i.act is not null;

-- A few small expenses that are not tied to a plan, logged on the spot.
insert into public.expenses (trip_id, title, amount, category, spent_on, spent_at, paid_by, note, created_by) values
  ('a0000000-0000-4000-8000-000000000001', 'Nước suối, khăn giấy', 85000, 'other', current_date - 2, '10:40',
     '33333333-3333-4333-8333-333333333333', 'Mua ở cửa hàng tiện lợi.', '33333333-3333-4333-8333-333333333333'),
  ('a0000000-0000-4000-8000-000000000001', 'Gửi xe chợ đêm', 20000, 'go', current_date - 2, null,
     '11111111-1111-4111-8111-111111111111', null, '11111111-1111-4111-8111-111111111111'),
  ('a0000000-0000-4000-8000-000000000001', 'Bánh tráng nướng Dì Đinh', 150000, 'eat', current_date, '17:20',
     '44444444-4444-4444-8444-444444444444', 'Ăn chiều.', '44444444-4444-4444-8444-444444444444'),
  ('a0000000-0000-4000-8000-000000000001', 'Chè Hiển', 60000, 'eat', current_date, '14:10',
     '11111111-1111-4111-8111-111111111111', 'Tạt vào sau bữa trưa.', '11111111-1111-4111-8111-111111111111'),
  ('a0000000-0000-4000-8000-000000000001', 'Kem bơ', 80000, 'eat', current_date, '15:40',
     '33333333-3333-4333-8333-333333333333', 'Mua trong lúc đi chợ.', '33333333-3333-4333-8333-333333333333');

insert into public.expense_shares (expense_id, trip_id, user_id)
select e.id, e.trip_id, m.user_id
from public.expenses e join public.trip_members m on m.trip_id = e.trip_id;

-- Where everyone sleeps. Đà Lạt moves from the homestay to a hotel for the last night.
insert into public.stays (trip_id, name, place_id, check_in, check_out, note, created_by)
select s.trip, s.name, s.place, t.start_date + s.d0, t.start_date + s.d1, s.note, t.created_by
from (values
  ('a0000000-0000-4000-8000-000000000001'::uuid, 'Homestay Đồi Thông', 'c0000000-0000-4000-8000-000000000009'::uuid, 0, 2, '2 phòng đôi, bếp chung.'),
  ('a0000000-0000-4000-8000-000000000001'::uuid, 'Khách sạn Colline', 'c0000000-0000-4000-8000-000000000010'::uuid, 2, 3, 'Gần chợ, tiện ra sân bay.'),
  ('a0000000-0000-4000-8000-000000000003'::uuid, 'Villa Rừng Dừa', 'c0000000-0000-4000-8000-000000000034'::uuid, 0, 2, null),
  ('a0000000-0000-4000-8000-000000000002'::uuid, 'Resort Bãi Trường', 'c0000000-0000-4000-8000-000000000051'::uuid, 0, 3, 'Phòng hướng biển.'),
  ('a0000000-0000-4000-8000-000000000005'::uuid, 'Khách sạn gần Ratchathewi', 'c0000000-0000-4000-8000-000000000071'::uuid, 0, 4, null)
) as s(trip, name, place, d0, d1, note)
join public.trips t on t.id = s.trip;

-- Huy already paid Minh back part of what he owes.
insert into public.settlements (trip_id, from_user, to_user, amount, created_by) values
  ('a0000000-0000-4000-8000-000000000001', '33333333-3333-4333-8333-333333333333',
     '11111111-1111-4111-8111-111111111111', 500000, '33333333-3333-4333-8333-333333333333');

-- Hội An is fully settled: whoever paid less pays the other the difference.
insert into public.settlements (trip_id, from_user, to_user, amount, created_by, created_at)
select 'a0000000-0000-4000-8000-000000000003',
       case when minh_paid < half then '11111111-1111-4111-8111-111111111111'::uuid else '33333333-3333-4333-8333-333333333333'::uuid end,
       case when minh_paid < half then '33333333-3333-4333-8333-333333333333'::uuid else '11111111-1111-4111-8111-111111111111'::uuid end,
       abs(half - minh_paid), '11111111-1111-4111-8111-111111111111', now() - interval '57 days'
from (
  select sum(amount) filter (where paid_by = '11111111-1111-4111-8111-111111111111') as minh_paid,
         sum(amount) / 2 as half
  from public.expenses where trip_id = 'a0000000-0000-4000-8000-000000000003'
) x
where minh_paid <> half;

insert into public.trip_budgets (trip_id, category, amount) values
  ('a0000000-0000-4000-8000-000000000003', 'go', 2800000),
  ('a0000000-0000-4000-8000-000000000003', 'stay', 2400000),
  ('a0000000-0000-4000-8000-000000000003', 'eat', 1800000),
  ('a0000000-0000-4000-8000-000000000003', 'play', 700000),
  ('a0000000-0000-4000-8000-000000000003', 'shop', 300000),
  ('a0000000-0000-4000-8000-000000000002', 'go', 7000000),
  ('a0000000-0000-4000-8000-000000000002', 'stay', 14000000),
  ('a0000000-0000-4000-8000-000000000002', 'eat', 6000000),
  ('a0000000-0000-4000-8000-000000000002', 'play', 6000000),
  ('a0000000-0000-4000-8000-000000000002', 'shop', 2000000),
  ('a0000000-0000-4000-8000-000000000005', 'go', 6000000),
  ('a0000000-0000-4000-8000-000000000005', 'stay', 7000000),
  ('a0000000-0000-4000-8000-000000000005', 'eat', 6000000),
  ('a0000000-0000-4000-8000-000000000005', 'play', 4000000),
  ('a0000000-0000-4000-8000-000000000005', 'shop', 5000000);

drop table seed_items;

-- Expenses tied to a planned activity happened at its start time.
update public.expenses e
   set spent_at = a.start_time
  from public.activities a
 where e.activity_id = a.id and a.start_time is not null;
