# Đi đâu đó (vannie)

A group trip planner. One codebase runs on **web, iOS and Android** (Expo + React Native), with **Supabase** as the backend. The app UI is in Vietnamese; amounts are in VND.

## What the MVP does

- Sign up / sign in with email and password.
- Create a trip: name, destination, start/end dates, planned budget, cover colour. Edit and delete trips.
- Invite friends two ways:
  - **By email**: the invite shows on the invitee's home screen when they sign in with that email (Join / Decline). Pick "plan together" (editor) or "view only" (viewer); revoke pending invites.
  - **By 8-character join code**: share it over chat; the friend enters it on the home screen. The owner can rotate the code.
- Member list with roles (owner / editor / viewer); members can leave, the owner can remove members.

Not built yet (see the mockup): planned vs actual expenses by category, day/week/month itinerary, map with places and photos, expense splitting.

## Run it locally

Needs Node 20+, Docker (for local Supabase) and the [Supabase CLI](https://supabase.com/docs/guides/cli).

```bash
npm install
npm run db:start          # start local Supabase, apply migrations
npm run db:reset          # reload the schema and the demo data in supabase/seed.sql
npx expo start            # press w for web (http://localhost:8081), or scan the QR code with Expo Go
```

`.env.local` (not committed) points the app at local Supabase on port 55321. Local Supabase uses ports 553xx so it doesn't clash with other local Supabase projects.

- Studio (browse the database): http://127.0.0.1:55323
- Mailpit (emails, if confirmation is enabled): http://127.0.0.1:55324
- RLS and invite-flow smoke test: `npm run test:db`

### Demo accounts

`npm run db:reset` loads demo data. Every account uses the password **`demo1234`**. Trip dates are relative to the day you reset, so "ongoing", "upcoming" and "done" always make sense.

| Account | What you'll see |
| --- | --- |
| `minh@demo.test` | Owns an ongoing trip (Đà Lạt, 4 people), a past trip (Hội An) and an undated one (Sapa, with 2 pending invites). Member of Lan's upcoming trip. Has a pending invite to Huy's Bangkok trip. |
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
  index.tsx              trip list, pending invites, join by code
  trips/new.tsx          create / edit a trip (?id=)
  trips/[id].tsx         trip details, members, invite sheet
src/components/          shared UI: ui.tsx, feedback.tsx (toast + confirm), sheet.tsx, icon.tsx, illustrations.tsx
src/lib/                 Supabase client, auth, API calls, formatting, theme
supabase/migrations/     schema + RLS + RPCs
supabase/seed.sql        local demo data
scripts/smoke-test.mjs   RLS and invite-flow checks against local Supabase
```

Look and feel follow the approved mockup: Be Vietnam Pro, navy `#12213A`, background `#F3F5F9`, accent `#E8492F`, rounded 20px cards.

## Data model

- `profiles`: 1:1 with `auth.users`, created on sign-up. Emails are stored lowercase and can't be edited directly.
- `trips` + `trip_members` (role `owner` / `editor` / `viewer`) + `trip_invites` (email, status `pending/accepted/declined/revoked`).
- Future tables (expenses, budget categories, itinerary activities, places/photos, splits) only need a `trip_id` column and can reuse `is_trip_member()` / `can_edit_trip()` in their RLS policies.
- Multi-step actions run as `security definer` RPCs: `create_trip`, `accept_invite`, `decline_invite`, `join_trip_by_code`, `regenerate_invite_code`, `my_pending_invites`.
- Money is stored as `bigint` in the currency's smallest unit (VND has none), with a `currency` column for later multi-currency support.
