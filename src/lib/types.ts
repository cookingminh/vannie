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

export type Category = 'go' | 'stay' | 'eat' | 'play' | 'shop' | 'other';
export type PlaceKind = 'spot' | 'stay';

export type Budget = { trip_id: string; category: Category; amount: number };

export type Place = {
  id: string;
  trip_id: string;
  name: string;
  kind: PlaceKind;
  lat: number;
  lng: number;
  address: string | null;
  note: string | null;
  visited_at: string | null;
  created_by: string | null;
  created_at: string;
};

export type PlacePhoto = {
  id: string;
  trip_id: string;
  place_id: string;
  path: string;
  uploaded_by: string | null;
  created_at: string;
  /** Signed URL, filled in by the client. */
  url?: string;
};

/** A stay: where the group sleeps from check_in night until the check_out morning. */
export type Stay = {
  id: string;
  trip_id: string;
  name: string;
  place_id: string | null;
  /** First night (YYYY-MM-DD). */
  check_in: string;
  /** Morning of leaving (YYYY-MM-DD), always after check_in. */
  check_out: string;
  note: string | null;
  created_by: string | null;
};

export type Activity = {
  id: string;
  trip_id: string;
  day: string;
  /** 'HH:MM:SS' or null (no set time). */
  start_time: string | null;
  end_time: string | null;
  title: string;
  category: Category;
  est_cost: number;
  note: string | null;
  place_id: string | null;
  created_by: string | null;
};

export type Expense = {
  id: string;
  trip_id: string;
  title: string;
  amount: number;
  category: Category;
  spent_on: string;
  /** 'HH:MM:SS' when the time was logged. */
  spent_at: string | null;
  paid_by: string;
  activity_id: string | null;
  note: string | null;
  created_by: string | null;
  created_at: string;
  shares: { user_id: string }[];
};

export type Settlement = {
  id: string;
  trip_id: string;
  from_user: string;
  to_user: string;
  amount: number;
  created_at: string;
};
