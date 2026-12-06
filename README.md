# Đi đâu đó (vannie)

A group trip planner. One codebase runs on **web, iOS and Android** (Expo + React Native), with **Supabase** as the backend. The app UI is in Vietnamese; amounts are in VND.

## Features

- **Accounts**: sign up / sign in with email and password.
- **Trips**: name, destination, dates, cover colour. Edit and delete.
- **Invites**: by email (the invite shows on the invitee's home screen; pick "plan together" = editor or "view only" = viewer; revoke pending ones) or by an 8-character join code the owner can rotate. Roles: owner / editor / viewer.
- **Overview** (`Tổng quan`): spent vs. budget card, today's plan, a smart tip (e.g. which category is over budget), counters, and per-category cards that expand into estimated → actual rows for each linked activity.
- **Budgets by category** (go, stay, eat, play, shop, other). The first time, budgets are prefilled from the itinerary's estimates. The trip total follows the sum.
- **Plan** (`Lịch trình`): on wide screens (≥900px) the schedule and the map share one page, schedule on the left and map on the right. On phones they are two tabs.
  - **Journey** (`Hành trình`, the default): the whole trip as one vertical story. A route strip shows past days, today and what's left (tap a day to jump to it). Each day is a chapter with its stops on a rail: time and duration, category, place (tap to see it on the map), a photo of the place, the cost (planned or spent), and the leg to the next stop (distance, walk or ride time, free time, or a warning when the timing is tight). The stop happening right now pulses; past days fold up while the trip is running.
  - **Day** (opening a day also highlights it on the map): a ticket strip to pick the day, a purple summary card (route of the day, start and return times, spent vs. planned), a "next up" card with a countdown on the current day, and an hour grid with night hours tinted, travel legs in the gaps, a live "now" line and the activity happening right now highlighted. On wide screens a sticky side column shows untimed items and where the day's money goes, by category.
  - **Week**: a vertical calendar with the days as columns and time running down in 30-minute slots. Drag over empty slots (or tap one on a touch screen) to pick a range such as 08:30–10:00, and a form opens to plan it. Dragging also works over an existing activity (a plain click opens it), and each day keeps a free strip on the right, so one time slot can hold several activities. Tap a day's header to highlight that day on the map. Below: highlight tiles (busiest day, priciest day, spent so far) and a planned vs. spent bar chart per day.
  - **Month**: the trip drawn as a band across the month, with departure and return days, today, and coloured dots per activity, plus a card per trip day with its route, category mix and budget status.
  - Tap an empty hour in the Day view to add an activity there. Each activity has a category, estimated cost, place and note, and lists what was actually spent on it (tap an entry to fix the amount, payer or split).
  - "Where?" in the activity form is a small map: tap one of the trip's pins, search for a place, or drop a new pin, name it and save it to the trip's map in one step.
  - **Day timeline, plan and money side by side** (`Dòng thời gian`): the Day view lists the day row by row in time order. Each activity shows its plan on the left and, on the right, every expense paid for it (time, item, who paid, amount) against the estimate, with a "Ghi chi tiêu" button; once an activity has ended with nothing logged it turns coral ("Chưa ghi"). Spending logged while an activity was going on (a 9:30 snack during a 9:00–10:00 flight) sits in that activity's row tagged "phát sinh"; spending outside any activity gets its own row at its time. Empty stretches of an hour or more show as "Trống …" rows with quick add buttons, travel legs sit between places, and on the current day a "Bây giờ" line marks now. On phones the money block sits under each activity. A quick-log bar on top records a purchase in one line (`Chè` · `30k` · time, defaulting to now), paid by you and split with everyone; amounts accept `30k`, `1tr5` or a bare `45` (= 45.000đ). Time fields accept `9:30`, `930` or `9h30`.
  - **Fast logging**: an activity that ended with nothing logged offers "Đúng 400k", which logs its estimate in one tap (paid by you, shared by everyone). Every new expense can be undone from the confirmation toast. The quick-log bar guesses the category from the words (`Grab` → go, `chè` → eat) and suggests what the group logged before, so a repeat purchase is one tap. On the current day a recap card lists the plans still missing their spending; days still being planned show their free morning and evening. On desktop, press `N` anywhere to log and `Enter` to save.
  - **Typo guard**: an amount far beyond its plan (10× the estimate and over 2 tr, or over 20 tr on its own) is marked "Kiểm tra?" in the timeline, flagged on the overview, and the expense form offers to drop the extra `000`. A tiny amount (under 1.000đ) gets the opposite offer.
  - **Smart planning**: the plan form lists the day's free slots (morning, noon, afternoon, evening) as one-tap chips, warns when a time clashes with another plan, keeps the length when the start moves, and guesses the category from the title. A new expense whose time falls inside a planned activity offers to count toward it.
  - **Before you go**: an upcoming trip's overview lists what is still missing: nights without a stay, days without a plan, plans without a cost. Each item opens the place to fix it. A stay shows the room payments logged for its nights and can log one in a tap.
  - **Settle safely**: Split warns about a likely typo before anyone transfers money, and the overview's category rows open Split already filtered to that category.
  - **Folding map**: on wide screens the map can fold into a slim strip so the plan gets the full width. The app remembers that choice and the calendar view you used last.
  - **Stays** (`Chỗ ở`): a trip can have several places to sleep. The Journey view opens with a ribbon of every night: each stay is a coloured band over its nights, and nights with nowhere booked yet show as dashed gaps you can tap to fill. The Day view shows where everyone sleeps tonight (night 2/3, check-in, or moving from one place to another), and each day in the Journey ends with that night's stay. Stays live in their own `stays` table (name, optional map pin, check-in and check-out dates); the editor won't let two stays cover the same night.
- **Expenses and splitting** (`Chia tiền`):
  - The "+" button (top bar on wide screens) opens a menu: "Ghi chi tiêu ngay" logs a purchase right now with today's date and the current time, "Lên kế hoạch" adds an activity, "Khoản chi khác" adds an expense for any day. Expenses can carry a time of day.
  - Add an expense with a keypad (pinned above the save button on phones; typing on web works too), choosing who paid and who shares it.
  - Each member gets a balance, and the app suggests the fewest transfers to settle up.
  - Tap "Đã trả" to record a payment, and undo it from the history.
  - Expenses are listed by day, newest first, with their time; filter by category or "mine", or search by item or payer.
- **Map** (`Bản đồ`):
  - Pins show places you want to visit, places you visited, and stays. Filter them by type.
  - Pick a day (on the map's day chips, or in the calendar) and that day's stops are numbered in visiting order and joined by a dotted route, together with that night's stay; every other pin fades. "Mọi ngày" shows them all again.
  - Search as you type (OpenStreetMap Nominatim, biased to the area on screen), or explore what's around with one tap: food, cafés, hotels, sights, markets in the current view, sorted by distance from your stay. Results show as numbered pins and a list with each place's type and distance.
  - Pick a result (or tap "Ghim" and then anywhere on the map: the address is looked up for you) to get a preview card. Save it in one tap as "want to go" or as a stay, or open the full form to rename it and add a note first. Places already on the trip are recognised instead of duplicated.
  - Each place card shows the plans scheduled there and an "add to schedule" button (it adds to the highlighted day when one is picked). A place you just pinned opens its card right away, so you can schedule it in one more tap.
  - Mark a place as visited (with the time) and add photos. Photos open in a full-screen viewer.
- **Realtime**: changes by other members show up live (Supabase Realtime).
- Responsive: phone layout with bottom tabs and a quick "add expense" button; wide screens (≥900px) get a top navigation bar and the plan + map split view.

## Run it locally

Needs Node 20+, Docker (for local Supabase) and the [Supabase CLI](https://supabase.com/docs/guides/cli).

```bash
npm install
npm run db:start          # start local Supabase, apply migrations
npm run db:reset          # reload the schema + demo data (supabase/seed.sql) and upload demo photos
npx expo start            # press w for web (http://localhost:8081), or scan the QR code with Expo Go
```

`.env.local` (not committed) points the app at local Supabase on port 55321. Local Supabase uses ports 553xx so it doesn't clash with other local Supabase projects.

- Studio (browse the database): http://127.0.0.1:55323
- Mailpit (emails, if confirmation is enabled): http://127.0.0.1:55324
- RLS smoke test (invites, roles, expenses, splits, photos): `npm run test:db`
- Demo photos only: `npm run db:photos` (generates landscape PNGs and uploads them as the demo users)

### Demo accounts

`npm run db:reset` loads demo data. Every account uses the password **`demo1234`**. Trip dates are relative to the day you reset, so "ongoing", "upcoming" and "done" always make sense.

| Account | What you'll see |
| --- | --- |
| `minh@demo.test` | **Start here.** Owns an ongoing trip (Đà Lạt, 4 people, today is day 3 of 4, with a full itinerary, budgets, 17 expenses, 10 map pins and photos), a past trip (Hội An) and an undated one (Sapa, with 2 pending invites). Member of Lan's upcoming trip. Has a pending invite to Huy's Bangkok trip. |
| `lan@demo.test` | Owns the upcoming Phú Quốc trip (with a pending invite to Linh); editor on Đà Lạt. |
| `huy@demo.test` | Owns the upcoming Bangkok trip; editor on Đà Lạt and Hội An. |
| `an@demo.test` | View-only member on Đà Lạt; editor on Bangkok; pending invite to Sapa. |
| `linh@demo.test` | No trips yet (empty state) and one pending invite to Phú Quốc. |

Join codes in the demo data: `DALAT001`, `PHUQUOC2`, `HOIAN003`, `SAPA0004`, `BKK00005`.

## Use a hosted Supabase project

1. Create a project at https://supabase.com/dashboard.
2. Apply the schema: `supabase link --project-ref <ref>` then `supabase db push` (or paste the files in `supabase/migrations/` into the SQL Editor). Do **not** load `seed.sql` into a real project.
3. Copy `.env.example` to `.env` and fill in `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` (Project Settings › API). The anon/publishable key is safe to ship in the app; **never** put the service_role key in the app.
4. Hosted Supabase requires email confirmation on sign-up by default. The app handles this ("check your inbox"). To turn it off while testing: Authentication › Providers › Email › Confirm email.

## Project layout

```
src/app/                 screens (Expo Router)
  sign-in.tsx, sign-up.tsx
  index.tsx              home: featured trip with countdown, invites, trips by tab (upcoming / ongoing / past), join by code
  trips/new.tsx          create / edit a trip (?id=)
  trips/[id].tsx         trip shell: top nav + plan/map split (wide) or top bar + bottom tabs (phone)
src/features/trip/       the trip tabs
  trip-context.tsx       loads a trip's data, realtime reload, derived totals, editor state
  overview.tsx, calendar.tsx, split.tsx, map-tab.tsx, members.tsx
  editors.tsx            activity / expense / place / budget sheets
  trip-map.web.tsx       Leaflet + OpenStreetMap tiles (web)
  trip-map.tsx           react-native-maps (iOS / Android)
src/components/          shared UI: ui.tsx, feedback.tsx (toast + confirm), sheet.tsx, icon.tsx, illustrations.tsx
src/lib/                 Supabase client, auth, API calls, formatting, theme,
                         categories.ts, money.ts (splits, balances, transfers), dates.ts
supabase/migrations/     schema + RLS + RPCs
supabase/seed.sql        local demo data
scripts/smoke-test.mjs   RLS checks against local Supabase
scripts/seed-photos.mjs  uploads generated demo photos (local only)
```

Look and feel follow the approved mockup's "Hè rực rỡ" palette (`src/lib/theme.ts`): purple `#5B3DF5` as the main colour, coral `#FF6B4A` for the tilted + button and overspend, sun `#FFC93C` for upcoming trips and invites, mint `#22C79A` for ongoing trips and savings, sky `#3BA8FF` for transport, ink `#1C1838` text on a warm paper `#FBF5EC`, with every grey tinted the same sand hue and shadows tinted brown instead of black. Headlines and big numbers use Bricolage Grotesque, body text is Be Vietnam Pro; the `vannie` wordmark is Sacramento with a coral underline (`src/components/brand.tsx`, which also has the paper-plane decoration and trip cover art). On web, `src/components/surface.tsx` adds a faint paper grain, a coral focus ring and tabular numbers; its `Glow` puts soft sun and coral light into the coloured hero cards. Buttons and cards lift on hover. Wide screens get two columns on the overview and split tabs.

## Data model

- `profiles`: 1:1 with `auth.users`, created on sign-up. Emails are stored lowercase and can't be edited directly.
- `trips` + `trip_members` (role `owner` / `editor` / `viewer`) + `trip_invites` (email, status `pending/accepted/declined/revoked`).
- `trip_budgets` (trip, category, amount), `activities` (day, start/end time, category, estimated cost, place, note), `expenses` (amount, category, day, payer, optional activity) + `expense_shares` (who shares it, equal split), `settlements` (from, to, amount).
- `places` (`spot` or `stay`, lat/lng, `visited_at`) + `place_photos`. Photo files live in the private `trip-photos` storage bucket at `<trip_id>/<place_id>/<file>` and are shown via signed URLs.
- Every table carries `trip_id`. Members read; editors write; viewers only read. Triggers stop rows from pointing at another trip's places, activities or members. `save_expense` and `set_trip_budgets` write several rows in one transaction.
- Invite and trip actions run as `security definer` RPCs: `create_trip`, `accept_invite`, `decline_invite`, `join_trip_by_code`, `regenerate_invite_code`, `my_pending_invites`.
- Money is stored as `bigint` in the currency's smallest unit (VND has none), with a `currency` column for later multi-currency support.

## Maps

- Web base map: Esri's World Street Map is the base layer everywhere, and OpenStreetMap tiles are laid on top from zoom 8 except over the South China Sea, where the OSM tiles show another country's claims over Hoàng Sa and Trường Sa. The app adds its own labels naming both archipelagos as Vietnam's. Esri's free tiles are for development and light use; check Esri's terms (or switch provider) before going to production.

- Web uses Leaflet with the standard OpenStreetMap tiles (softened with a CSS filter). That's fine for development and light use; for production traffic, switch to a tile provider with a key (MapTiler, Stadia, Mapbox…) in `trip-map.web.tsx`, per the [OSM tile usage policy](https://operations.osmfoundation.org/policies/tiles/).
- iOS uses Apple Maps and Android uses Google Maps via `react-native-maps`. Android release builds need a Google Maps API key (`android.config.googleMaps.apiKey` in `app.json`).
