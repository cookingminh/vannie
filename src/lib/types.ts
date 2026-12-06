export type TripRole = 'owner' | 'editor' | 'viewer';
export type InviteStatus = 'pending' | 'accepted' | 'declined' | 'revoked';

export type Profile = {
  id: string;
  email: string;
  display_name: string;
  avatar_url: string | null;
};

export type Trip = {
  id: string;
  name: string;
  destination: string | null;
  start_date: string | null;
  end_date: string | null;
  currency: string;
  budget_total: number | null;
  cover_color: string;
  invite_code: string;
  created_by: string;
  created_at: string;
};

export type TripMember = {
  trip_id: string;
  user_id: string;
  role: TripRole;
  joined_at: string;
  profile: Profile | null;
};

export type TripInvite = {
  id: string;
  trip_id: string;
  email: string;
  role: TripRole;
  status: InviteStatus;
  created_at: string;
};

export type PendingInvite = {
  invite_id: string;
  trip_id: string;
  trip_name: string;
  destination: string | null;
  start_date: string | null;
  end_date: string | null;
  cover_color: string;
  role: TripRole;
  invited_by_name: string;
  created_at: string;
};
