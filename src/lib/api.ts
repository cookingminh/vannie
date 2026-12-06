import { supabase } from './supabase';
import type {
  Activity,
  Budget,
  Category,
  Expense,
  PendingInvite,
  Place,
  PlaceKind,
  PlacePhoto,
  Profile,
  Settlement,
  Stay,
  Trip,
  TripInvite,
  TripMember,
  TripRole,
} from './types';

export type TripWithMembers = Trip & { members: TripMember[] };

const MEMBER_SELECT = 'trip_id, user_id, role, joined_at, profile:profiles(id, email, display_name, avatar_url)';

export async function getMyProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle();
  if (error) throw error;
  return data;
}

export async function listMyTrips(): Promise<TripWithMembers[]> {
  const { data, error } = await supabase
    .from('trips')
    .select(`*, members:trip_members(${MEMBER_SELECT})`)
    .order('start_date', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as TripWithMembers[];
}

export async function getTrip(id: string): Promise<TripWithMembers | null> {
  const { data, error } = await supabase
    .from('trips')
    .select(`*, members:trip_members(${MEMBER_SELECT})`)
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return data as unknown as TripWithMembers | null;
}

export type TripInput = {
  name: string;
  destination: string | null;
  start_date: string | null;
  end_date: string | null;
  budget_total: number | null;
  cover_color: string;
};

export async function createTrip(input: TripInput): Promise<Trip> {
  const { data, error } = await supabase.rpc('create_trip', {
    p_name: input.name,
    p_destination: input.destination,
    p_start_date: input.start_date,
    p_end_date: input.end_date,
    p_budget_total: input.budget_total,
    p_cover_color: input.cover_color,
  });
  if (error) throw error;
  return data as Trip;
}

export async function updateTrip(id: string, input: TripInput): Promise<void> {
  const { error } = await supabase.from('trips').update(input).eq('id', id);
  if (error) throw error;
}

export async function deleteTrip(id: string): Promise<void> {
  const { error } = await supabase.from('trips').delete().eq('id', id);
  if (error) throw error;
}

export async function removeMember(tripId: string, userId: string): Promise<void> {
  const { error } = await supabase.from('trip_members').delete().eq('trip_id', tripId).eq('user_id', userId);
  if (error) throw error;
}

export async function listTripInvites(tripId: string): Promise<TripInvite[]> {
  const { data, error } = await supabase
    .from('trip_invites')
    .select('id, trip_id, email, role, status, created_at')
    .eq('trip_id', tripId)
    .eq('status', 'pending')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function inviteByEmail(tripId: string, userId: string, email: string, role: TripRole = 'editor') {
  const { error } = await supabase.from('trip_invites').insert({
    trip_id: tripId,
    email: email.trim().toLowerCase(),
    role,
    invited_by: userId,
  });
  if (error) throw error;
}

export async function revokeInvite(inviteId: string) {
  const { error } = await supabase.from('trip_invites').update({ status: 'revoked' }).eq('id', inviteId);
  if (error) throw error;
}

export async function myPendingInvites(): Promise<PendingInvite[]> {
  const { data, error } = await supabase.rpc('my_pending_invites');
  if (error) throw error;
  return (data ?? []) as PendingInvite[];
}

export async function acceptInvite(inviteId: string): Promise<string> {
  const { data, error } = await supabase.rpc('accept_invite', {
    p_invite_id: inviteId,
  });
  if (error) throw error;
  return data as string;
}

export async function declineInvite(inviteId: string): Promise<void> {
  const { error } = await supabase.rpc('decline_invite', {
    p_invite_id: inviteId,
  });
  if (error) throw error;
}

export async function joinByCode(code: string): Promise<string> {
  const { data, error } = await supabase.rpc('join_trip_by_code', {
    p_code: code,
  });
  if (error) throw error;
  return data as string;
}

export async function regenerateInviteCode(tripId: string): Promise<string> {
  const { data, error } = await supabase.rpc('regenerate_invite_code', {
    p_trip_id: tripId,
  });
  if (error) throw error;
  return data as string;
}

/* ------------------------------------------------------------------ Trip contents */

export type TripContents = {
  budgets: Budget[];
  places: Place[];
  photos: PlacePhoto[];
  activities: Activity[];
  stays: Stay[];
  expenses: Expense[];
  settlements: Settlement[];
};

export async function getTripContents(tripId: string): Promise<TripContents> {
  const [budgets, places, photos, activities, stays, expenses, settlements] = await Promise.all([
    supabase.from('trip_budgets').select('*').eq('trip_id', tripId),
    supabase.from('places').select('*').eq('trip_id', tripId).order('created_at'),
    supabase.from('place_photos').select('*').eq('trip_id', tripId).order('created_at'),
    supabase
      .from('activities')
      .select('*')
      .eq('trip_id', tripId)
      .order('day')
      .order('start_time', { nullsFirst: true }),
    supabase.from('stays').select('*').eq('trip_id', tripId).order('check_in'),
    supabase
      .from('expenses')
      .select('*, shares:expense_shares(user_id)')
      .eq('trip_id', tripId)
      .order('spent_on', { ascending: false })
      .order('created_at', { ascending: false }),
    supabase.from('settlements').select('*').eq('trip_id', tripId).order('created_at'),
  ]);
  for (const r of [budgets, places, photos, activities, stays, expenses, settlements]) if (r.error) throw r.error;
  return {
    budgets: (budgets.data ?? []) as Budget[],
    places: (places.data ?? []) as Place[],
    photos: (photos.data ?? []) as PlacePhoto[],
    activities: (activities.data ?? []) as Activity[],
    stays: (stays.data ?? []) as Stay[],
    expenses: (expenses.data ?? []) as unknown as Expense[],
    settlements: (settlements.data ?? []) as Settlement[],
  };
}

export async function signPhotoUrls(paths: string[]): Promise<Record<string, string>> {
  if (paths.length === 0) return {};
  const { data, error } = await supabase.storage.from('trip-photos').createSignedUrls(paths, 60 * 60 * 6);
  if (error) throw error;
  const out: Record<string, string> = {};
  for (const d of data ?? []) if (d.path && d.signedUrl) out[d.path] = d.signedUrl;
  return out;
}

export type ActivityInput = {
  day: string;
  start_time: string | null;
  end_time: string | null;
  title: string;
  category: Category;
  est_cost: number;
  note: string | null;
  place_id: string | null;
};

export async function saveActivity(tripId: string, id: string | null, input: ActivityInput): Promise<string> {
  if (id) {
    const { error } = await supabase.from('activities').update(input).eq('id', id);
    if (error) throw error;
    return id;
  }
  const { data, error } = await supabase
    .from('activities')
    .insert({ ...input, trip_id: tripId })
    .select('id')
    .single();
  if (error) throw error;
  return data.id as string;
}

export type StayInput = {
  name: string;
  place_id: string | null;
  check_in: string;
  check_out: string;
  note: string | null;
};

export async function saveStay(tripId: string, id: string | null, input: StayInput): Promise<string> {
  if (id) {
    const { error } = await supabase.from('stays').update(input).eq('id', id);
    if (error) throw error;
    return id;
  }
  const { data, error } = await supabase
    .from('stays')
    .insert({ ...input, trip_id: tripId })
    .select('id')
    .single();
  if (error) throw error;
  return data.id as string;
}

export async function deleteStay(id: string) {
  const { error } = await supabase.from('stays').delete().eq('id', id);
  if (error) throw error;
}

export async function deleteActivity(id: string) {
  const { error } = await supabase.from('activities').delete().eq('id', id);
  if (error) throw error;
}

export type ExpenseInput = {
  title: string;
  amount: number;
  category: Category;
  spent_on: string;
  spent_at?: string | null;
  paid_by: string;
  split: string[];
  activity_id: string | null;
  note: string | null;
};

export async function saveExpense(tripId: string, id: string | null, input: ExpenseInput): Promise<string> {
  const { data, error } = await supabase.rpc('save_expense', {
    p_trip_id: tripId,
    p_id: id,
    p_title: input.title,
    p_amount: input.amount,
    p_category: input.category,
    p_spent_on: input.spent_on,
    p_paid_by: input.paid_by,
    p_split: input.split,
    p_activity_id: input.activity_id,
    p_note: input.note,
    p_spent_at: input.spent_at || null,
  });
  if (error) throw error;
  return data as string;
}

export async function deleteExpense(id: string) {
  const { error } = await supabase.from('expenses').delete().eq('id', id);
  if (error) throw error;
}

export async function addSettlement(tripId: string, from: string, to: string, amount: number) {
  const { error } = await supabase
    .from('settlements')
    .insert({ trip_id: tripId, from_user: from, to_user: to, amount });
  if (error) throw error;
}

export async function deleteSettlement(id: string) {
  const { error } = await supabase.from('settlements').delete().eq('id', id);
  if (error) throw error;
}

export async function setBudgets(tripId: string, budgets: Partial<Record<Category, number>>) {
  const { error } = await supabase.rpc('set_trip_budgets', { p_trip_id: tripId, p_budgets: budgets });
  if (error) throw error;
}

export type PlaceInput = {
  name: string;
  kind: PlaceKind;
  lat: number;
  lng: number;
  address: string | null;
  note: string | null;
};

export async function savePlace(tripId: string, id: string | null, input: PlaceInput): Promise<string> {
  if (id) {
    const { error } = await supabase.from('places').update(input).eq('id', id);
    if (error) throw error;
    return id;
  }
  const { data, error } = await supabase
    .from('places')
    .insert({ ...input, trip_id: tripId })
    .select('id')
    .single();
  if (error) throw error;
  return data.id as string;
}

export async function setPlaceVisited(id: string, visitedAt: string | null) {
  const { error } = await supabase.from('places').update({ visited_at: visitedAt }).eq('id', id);
  if (error) throw error;
}

export async function deletePlace(id: string, photoPaths: string[]) {
  if (photoPaths.length) await supabase.storage.from('trip-photos').remove(photoPaths);
  const { error } = await supabase.from('places').delete().eq('id', id);
  if (error) throw error;
}

/** Upload a picked image (uri from expo-image-picker) and attach it to a place. */
export async function uploadPlacePhoto(
  tripId: string,
  placeId: string,
  userId: string,
  file: { uri: string; mimeType?: string | null },
) {
  const type = file.mimeType && file.mimeType.startsWith('image/') ? file.mimeType : 'image/jpeg';
  const ext = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : type === 'image/heic' ? 'heic' : 'jpg';
  const path = `${tripId}/${placeId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const body = await (await fetch(file.uri)).arrayBuffer();
  const { error: upErr } = await supabase.storage.from('trip-photos').upload(path, body, { contentType: type });
  if (upErr) throw upErr;
  const { error } = await supabase
    .from('place_photos')
    .insert({ trip_id: tripId, place_id: placeId, path, uploaded_by: userId });
  if (error) {
    await supabase.storage.from('trip-photos').remove([path]);
    throw error;
  }
}

export async function deletePlacePhoto(photo: PlacePhoto) {
  const { error } = await supabase.from('place_photos').delete().eq('id', photo.id);
  if (error) throw error;
  await supabase.storage.from('trip-photos').remove([photo.path]);
}

/** Free-text place search (OpenStreetMap Nominatim). */
export type GeoResult = {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  /** Short Vietnamese label such as "Cà phê" or "Chỗ ở"; empty when unknown. */
  type: string;
  /** Suggested pin kind: hotels and the like become "stay". */
  kind: 'spot' | 'stay';
};

type NominatimRow = {
  place_id: number;
  name?: string;
  display_name: string;
  lat: string;
  lon: string;
  category?: string;
  type?: string;
};

const STAY_TYPES = new Set(['hotel', 'guest_house', 'hostel', 'motel', 'apartment', 'chalet', 'resort', 'camp_site']);
const TYPE_LABELS: Record<string, string> = {
  cafe: 'Cà phê',
  restaurant: 'Quán ăn',
  fast_food: 'Quán ăn',
  food_court: 'Quán ăn',
  bar: 'Quán bar',
  pub: 'Quán bar',
  ice_cream: 'Kem',
  marketplace: 'Chợ',
  attraction: 'Tham quan',
  viewpoint: 'Ngắm cảnh',
  museum: 'Bảo tàng',
  gallery: 'Triển lãm',
  zoo: 'Vườn thú',
  theme_park: 'Khu vui chơi',
  park: 'Công viên',
  waterfall: 'Thác',
  peak: 'Đỉnh núi',
  beach: 'Bãi biển',
  place_of_worship: 'Chùa, nhà thờ',
  station: 'Nhà ga',
  aerodrome: 'Sân bay',
  bus_station: 'Bến xe',
};

function toGeo(r: NominatimRow): GeoResult {
  const parts = r.display_name.split(',').map((x) => x.trim());
  const stay = STAY_TYPES.has(r.type ?? '');
  return {
    id: String(r.place_id),
    name: r.name || parts[0],
    address: parts.slice(1, 4).join(', '),
    lat: Number(r.lat),
    lng: Number(r.lon),
    type: stay ? 'Chỗ ở' : (TYPE_LABELS[r.type ?? ''] ?? (r.category === 'shop' ? 'Cửa hàng' : '')),
    kind: stay ? 'stay' : 'spot',
  };
}

/**
 * Place search (OpenStreetMap Nominatim). `box` is [west, south, east, north]; with `bounded`
 * only results inside it are returned, which makes keyword searches like "cafe" work as "cafes here".
 */
export async function searchPlaces(
  query: string,
  opts: { near?: { lat: number; lng: number }; box?: [number, number, number, number]; bounded?: boolean } = {},
): Promise<GeoResult[]> {
  const params = new URLSearchParams({ q: query, format: 'jsonv2', limit: '8', 'accept-language': 'vi' });
  const box =
    opts.box ??
    (opts.near
      ? ([opts.near.lng - 0.6, opts.near.lat - 0.6, opts.near.lng + 0.6, opts.near.lat + 0.6] as const)
      : null);
  if (box) {
    params.set('viewbox', `${box[0]},${box[3]},${box[2]},${box[1]}`);
    if (opts.bounded) params.set('bounded', '1');
  }
  const res = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) throw new Error('Không tìm được địa điểm, thử lại sau.');
  return ((await res.json()) as NominatimRow[]).map(toGeo);
}

/** Name and address for a point the user dropped on the map. */
export async function reversePlace(lat: number, lng: number): Promise<{ name: string; address: string } | null> {
  const params = new URLSearchParams({
    lat: String(lat),
    lon: String(lng),
    format: 'jsonv2',
    zoom: '18',
    'accept-language': 'vi',
  });
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/reverse?${params}`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const r = (await res.json()) as NominatimRow & { error?: string };
    if (r.error) return null;
    const g = toGeo(r);
    return { name: r.name || g.address.split(',')[0] || 'Điểm đã ghim', address: g.address };
  } catch {
    return null;
  }
}

/** Spent total and activity count per trip, for the home screen cards. */
export async function tripSummaries(): Promise<Record<string, { spent: number; activities: number }>> {
  const [exp, acts] = await Promise.all([
    supabase.from('expenses').select('trip_id, amount'),
    supabase.from('activities').select('trip_id'),
  ]);
  if (exp.error) throw exp.error;
  if (acts.error) throw acts.error;
  const out: Record<string, { spent: number; activities: number }> = {};
  const get = (id: string) => (out[id] ??= { spent: 0, activities: 0 });
  for (const e of exp.data ?? []) get(e.trip_id).spent += Number(e.amount);
  for (const a of acts.data ?? []) get(a.trip_id).activities += 1;
  return out;
}
