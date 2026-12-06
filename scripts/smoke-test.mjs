// Smoke test for trips + invites + RLS against the LOCAL Supabase.
// Run: supabase start && npm run test:db
// Creates random users; do NOT run against a real project.
import { createClient } from '@supabase/supabase-js';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? 'http://127.0.0.1:55321';
const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
if (!key) throw new Error('Missing EXPO_PUBLIC_SUPABASE_ANON_KEY');
if (!/127\.0\.0\.1|localhost/.test(url)) throw new Error('Only runs against a local Supabase');

const run = Date.now();
let failures = 0;
const check = (cond, label) => {
  console.log(`${cond ? '✓' : '✗'} ${label}`);
  if (!cond) failures++;
};

async function user(name) {
  const c = createClient(url, key, { auth: { persistSession: false } });
  const email = `${name}.${run}@example.test`;
  const { error } = await c.auth.signUp({ email, password: 'matkhau123', options: { data: { display_name: name } } });
  if (error) throw error;
  return { c, email };
}

const minh = await user('Minh');
const lan = await user('Lan');
const huy = await user('Huy');

const { data: me } = await minh.c.from('profiles').select('*').single();
check(me?.display_name === 'Minh', 'profile is created on sign-up with a display name');

const { data: trip, error: e1 } = await minh.c.rpc('create_trip', {
  p_name: 'Đà Lạt cùng hội bạn',
  p_destination: 'Đà Lạt',
  p_start_date: '2026-12-18',
  p_end_date: '2026-12-21',
  p_budget_total: 21700000,
});
check(!e1 && trip?.id, `create trip ${e1?.message ?? ''}`);

const { data: members } = await minh.c.from('trip_members').select('role').eq('trip_id', trip.id);
check(members?.length === 1 && members[0].role === 'owner', 'creator is the owner');

const { data: lanSees } = await lan.c.from('trips').select('id');
check(lanSees?.length === 0, 'outsider cannot see the trip');

const { error: badInsert } = await lan.c.from('trip_invites').insert({ trip_id: trip.id, email: 'x@example.test' });
check(!!badInsert, 'outsider cannot invite anyone');

const { error: e2 } = await minh.c.from('trip_invites').insert({ trip_id: trip.id, email: lan.email.toUpperCase() });
check(!e2, `owner invites by email ${e2?.message ?? ''}`);
const { error: dup } = await minh.c.from('trip_invites').insert({ trip_id: trip.id, email: lan.email });
check(!!dup, 'no duplicate invite while one is pending');

const { data: huyInv } = await huy.c.rpc('my_pending_invites');
check(huyInv?.length === 0, 'others cannot see invites that are not theirs');

const { data: lanInv, error: eInv } = await lan.c.rpc('my_pending_invites');
if (eInv) console.log(eInv);
check(
  lanInv?.length === 1 && lanInv[0].trip_name === 'Đà Lạt cùng hội bạn' && lanInv[0].invited_by_name === 'Minh',
  'invitee sees the invite with trip name and inviter',
);

const { error: huySteal } = await huy.c.rpc('accept_invite', { p_invite_id: lanInv[0].invite_id });
check(!!huySteal, "cannot accept someone else's invite");

const { data: joined, error: e3 } = await lan.c.rpc('accept_invite', { p_invite_id: lanInv[0].invite_id });
check(!e3 && joined === trip.id, `accept invite ${e3?.message ?? ''}`);

const { data: lanTrip } = await lan.c
  .from('trips')
  .select('*, members:trip_members(user_id, role, profile:profiles(display_name))')
  .eq('id', trip.id)
  .single();
check(
  lanTrip?.members?.length === 2 && lanTrip.members.every((m) => m.profile?.display_name),
  "new member sees the trip and everyone's profiles",
);

const { data: huyProfiles } = await huy.c.from('profiles').select('id');
check(huyProfiles?.length === 1, 'outsider only sees their own profile');

const { error: wrongCode } = await huy.c.rpc('join_trip_by_code', { p_code: 'ZZZZZZZZ' });
check(!!wrongCode, 'wrong join code is rejected');
const { data: viaCode, error: e4 } = await huy.c.rpc('join_trip_by_code', { p_code: trip.invite_code.toLowerCase() });
check(!e4 && viaCode === trip.id, `join by code ${e4?.message ?? ''}`);

const { error: emailHack } = await huy.c
  .from('profiles')
  .update({ email: lan.email })
  .eq('id', (await huy.c.auth.getUser()).data.user.id);
check(!!emailHack, 'cannot change own profile email');
const { error: codeHack } = await lan.c.from('trips').update({ invite_code: 'AAAAAAAA' }).eq('id', trip.id);
check(!!codeHack, 'cannot edit the join code directly');

const { data: delByEditor } = await lan.c.from('trips').delete().eq('id', trip.id).select();
check(!delByEditor?.length, 'editor cannot delete the trip');

const { data: upd } = await lan.c.from('trips').update({ destination: 'Đà Lạt, Lâm Đồng' }).eq('id', trip.id).select();
check(upd?.length === 1, 'editor can update trip details');

const { data: kickOwner } = await lan.c
  .from('trip_members')
  .delete()
  .eq('trip_id', trip.id)
  .eq('user_id', (await minh.c.auth.getUser()).data.user.id)
  .select();
check(!kickOwner?.length, 'member cannot remove the owner');

const { data: leave } = await huy.c
  .from('trip_members')
  .delete()
  .eq('trip_id', trip.id)
  .eq('user_id', (await huy.c.auth.getUser()).data.user.id)
  .select();
check(leave?.length === 1, 'member can leave the trip');

const { data: del } = await minh.c.from('trips').delete().eq('id', trip.id).select();
check(del?.length === 1, 'owner can delete the trip');

console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
