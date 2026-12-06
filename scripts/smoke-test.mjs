// Smoke test for trips, invites, plans, money, places and RLS against the LOCAL Supabase.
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
const an = await user('An');
const out = await user('Out');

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

// ---------------------------------------------------------------------------
// Plans, expenses, splits, places and photos
// ---------------------------------------------------------------------------
const uid = async (u) => (await u.c.auth.getUser()).data.user.id;
const [minhId, lanId, huyId, anId] = await Promise.all([uid(minh), uid(lan), uid(huy), uid(an)]);

// An joins as a viewer.
await minh.c.from('trip_invites').insert({ trip_id: trip.id, email: an.email, role: 'viewer' });
const { data: anInv } = await an.c.rpc('my_pending_invites');
await an.c.rpc('accept_invite', { p_invite_id: anInv[0].invite_id });

const { data: place, error: eP } = await lan.c
  .from('places')
  .insert({ trip_id: trip.id, name: 'Chợ đêm', kind: 'spot', lat: 11.943, lng: 108.436 })
  .select()
  .single();
check(!eP && place?.id, `editor adds a place ${eP?.message ?? ''}`);

const { data: act, error: eA } = await lan.c
  .from('activities')
  .insert({
    trip_id: trip.id,
    day: '2026-12-18',
    start_time: '19:00',
    end_time: '21:00',
    title: 'Ăn vặt chợ đêm',
    category: 'eat',
    est_cost: 600000,
    place_id: place.id,
  })
  .select()
  .single();
check(!eA && act?.id, `editor adds an activity at the place ${eA?.message ?? ''}`);

const { error: viewerAct } = await an.c
  .from('activities')
  .insert({ trip_id: trip.id, day: '2026-12-18', title: 'Hack', category: 'play' });
check(!!viewerAct, 'viewer cannot add activities');

const { data: expId, error: eE } = await minh.c.rpc('save_expense', {
  p_trip_id: trip.id,
  p_id: null,
  p_title: 'Bánh tráng nướng',
  p_amount: 100000,
  p_category: 'eat',
  p_spent_on: '2026-12-18',
  p_paid_by: lanId,
  p_split: [minhId, lanId, huyId],
  p_activity_id: act.id,
  p_note: null,
});
check(!eE && expId, `save_expense creates an expense ${eE?.message ?? ''}`);
const { data: shares } = await an.c.from('expense_shares').select('user_id').eq('expense_id', expId);
check(shares?.length === 3, 'expense is split between the chosen members (viewer can read)');

const { error: splitOutsider } = await minh.c.rpc('save_expense', {
  p_trip_id: trip.id,
  p_id: null,
  p_title: 'x',
  p_amount: 1000,
  p_category: 'eat',
  p_spent_on: '2026-12-18',
  p_paid_by: minhId,
  p_split: [minhId, await uid(out)],
  p_activity_id: null,
  p_note: null,
});
check(!!splitOutsider, 'cannot split with someone outside the trip');

const { error: viewerExp } = await an.c.rpc('save_expense', {
  p_trip_id: trip.id,
  p_id: null,
  p_title: 'x',
  p_amount: 1000,
  p_category: 'eat',
  p_spent_on: '2026-12-18',
  p_paid_by: anId,
  p_split: [anId],
  p_activity_id: null,
  p_note: null,
});
check(!!viewerExp, 'viewer cannot add expenses');

const { data: outExp } = await out.c.from('expenses').select('id').eq('trip_id', trip.id);
check(outExp?.length === 0, 'outsider cannot read expenses');

const { error: eS } = await huy.c
  .from('settlements')
  .insert({ trip_id: trip.id, from_user: huyId, to_user: lanId, amount: 33333 });
check(!eS, `editor records a settlement ${eS?.message ?? ''}`);

const { error: eB } = await minh.c.rpc('set_trip_budgets', {
  p_trip_id: trip.id,
  p_budgets: { eat: 3000000, go: 2000000 },
});
const { data: tb } = await minh.c.from('trips').select('budget_total').eq('id', trip.id).single();
check(!eB && tb?.budget_total === 5000000, `category budgets sync the trip total ${eB?.message ?? ''}`);

const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
const path = `${trip.id}/${place.id}/smoke-${run}.png`;
const { error: eUp } = await huy.c.storage.from('trip-photos').upload(path, png, { contentType: 'image/png' });
check(!eUp, `editor uploads a place photo ${eUp?.message ?? ''}`);
const { error: viewerUp } = await an.c.storage
  .from('trip-photos')
  .upload(`${trip.id}/${place.id}/viewer-${run}.png`, png, { contentType: 'image/png' });
check(!!viewerUp, 'viewer cannot upload photos');
const { data: outSigned } = await out.c.storage.from('trip-photos').createSignedUrl(path, 60);
check(!outSigned?.signedUrl, 'outsider cannot open trip photos');
const { data: memberSigned } = await an.c.storage.from('trip-photos').createSignedUrl(path, 60);
check(!!memberSigned?.signedUrl, 'members can open trip photos');
const { data: lanDel } = await lan.c.storage.from('trip-photos').remove([path]);
check(!lanDel?.length, "editor cannot delete someone else's photo");
const { data: ownerDel } = await minh.c.storage.from('trip-photos').remove([path]);
check(ownerDel?.length === 1, 'owner can delete any photo');

const { error: eV } = await lan.c.from('places').update({ visited_at: new Date().toISOString() }).eq('id', place.id);
check(!eV, `editor marks a place visited ${eV?.message ?? ''}`);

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
