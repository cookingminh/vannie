import { supabase } from './supabase';
import type { PendingInvite, Profile, Trip, TripInvite, TripMember, TripRole } from './types';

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
