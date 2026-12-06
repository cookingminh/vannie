import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import {
  getTrip,
  getTripContents,
  listTripInvites,
  signPhotoUrls,
  type TripContents,
  type TripWithMembers,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { daysBetween, todayISO } from '@/lib/dates';
import { friendlyError } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import type {
  Activity,
  Category,
  Expense,
  Place,
  PlaceKind,
  Stay,
  TripInvite,
  TripMember,
  TripRole,
} from '@/lib/types';

/** What the shared editor sheets can open with. */
export type Editor = (
  | { kind: 'activity'; activity?: Activity; day?: string; placeId?: string; start?: string; end?: string }
  | {
      kind: 'expense';
      expense?: Expense;
      activity?: Activity;
      day?: string;
      /** Prefilled clock time (HH:MM), e.g. from tapping the spending column. */
      time?: string;
      planned?: boolean;
      now?: boolean;
      /** Prefill for a new entry, e.g. the room payment of a stay. */
      title?: string;
      category?: Category;
    }
  | { kind: 'place'; place?: Place; lat?: number; lng?: number; name?: string; address?: string; placeKind?: PlaceKind }
  | { kind: 'stay'; stay?: Stay; night?: string; placeId?: string }
  | { kind: 'budget' }
) & { seq?: number };

let editorSeq = 0;

export type TripTab = 'overview' | 'calendar' | 'split' | 'map' | 'members';

type TripData = TripContents & {
  trip: TripWithMembers;
  invites: TripInvite[];
  me: string;
  myRole: TripRole;
  canEdit: boolean;
  members: TripMember[];
  memberName: (id: string) => string;
  /** Trip days (from dates, or from planned activities when the trip has no dates). */
  days: string[];
  /** Total spent per activity (sum of linked expenses). */
  actualByActivity: Map<string, number>;
  spentTotal: number;
  spentByCategory: Record<Category, number>;
  estByCategory: Record<Category, number>;
  budgetByCategory: Record<Category, number>;
  budgetTotal: number;
  reload: () => Promise<void>;
  setTrip: (t: TripWithMembers) => void;
  editor: Editor | null;
  openEditor: (e: Editor) => void;
  closeEditor: () => void;
  tab: TripTab;
  setTab: (t: TripTab) => void;
  /** Map focus request (e.g. "show this place on the map"). */
  focusPlaceId: string | null;
  showPlace: (id: string) => void;
  clearFocus: () => void;
  calendarDay: string | null;
  showDay: (day: string) => void;
  /** True once after showDay: the calendar opens that day in Day view, whatever view was last used. */
  takeDayRequest: () => boolean;
  /** Open the split tab with its expense list filtered to one category. */
  showSpending: (cat: Category) => void;
  /** The category showSpending asked for, once. */
  takeSpendingRequest: () => Category | null;
  /** The day picked in the calendar; the map highlights that day's places. Null = whole trip. */
  focusDay: string | null;
  setFocusDay: (day: string | null) => void;
};

const Ctx = createContext<TripData | null>(null);

export function useTrip(): TripData {
  const v = useContext(Ctx);
  if (!v) throw new Error('useTrip outside TripProvider');
  return v;
}

const zero = (): Record<Category, number> => ({ go: 0, stay: 0, eat: 0, play: 0, shop: 0, other: 0 });

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'missing' }
  | { status: 'ready'; trip: TripWithMembers; invites: TripInvite[]; contents: TripContents };

export function TripProvider({
  tripId,
  initialTab = 'overview',
  onTabChange,
  children,
  fallback,
}: {
  tripId: string;
  initialTab?: TripTab;
  onTabChange?: (t: TripTab) => void;
  children: ReactNode;
  fallback: (state: { status: 'loading' | 'error' | 'missing'; message?: string; retry: () => void }) => ReactNode;
}) {
  const { session } = useAuth();
  const me = session!.user.id;
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [editor, setEditor] = useState<Editor | null>(null);
  const [tab, setTabState] = useState<TripTab>(initialTab);
  const [focusPlaceId, setFocusPlaceId] = useState<string | null>(null);
  const [calendarDay, setCalendarDay] = useState<string | null>(null);
  const dayRequest = useRef(false);
  const spendingRequest = useRef<Category | null>(null);
  const [focusDay, setFocusDay] = useState<string | null>(null);
  const urlCache = useRef<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      const trip = await getTrip(tripId);
      if (!trip) {
        setState({ status: 'missing' });
        return;
      }
      const [invites, contents] = await Promise.all([listTripInvites(tripId), getTripContents(tripId)]);
      const missing = contents.photos.map((p) => p.path).filter((p) => !urlCache.current[p]);
      if (missing.length) Object.assign(urlCache.current, await signPhotoUrls(missing));
      contents.photos = contents.photos.map((p) => ({ ...p, url: urlCache.current[p.path] }));
      setState({ status: 'ready', trip, invites, contents });
    } catch (e) {
      setState((s) => (s.status === 'ready' ? s : { status: 'error', message: friendlyError(e) }));
      throw e;
    }
  }, [tripId]);

  useEffect(() => {
    load().catch(() => {});
  }, [load]);

  // Live updates from other members: reload (debounced) on any change to this trip's rows.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const bump = () => {
      clearTimeout(timer);
      timer = setTimeout(() => load().catch(() => {}), 350);
    };
    const tables = [
      'activities',
      'stays',
      'expenses',
      'expense_shares',
      'settlements',
      'places',
      'place_photos',
      'trip_budgets',
      'trip_members',
    ];
    let channel = supabase.channel(`trip:${tripId}`);
    for (const table of tables) {
      channel = channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table, filter: `trip_id=eq.${tripId}` },
        bump,
      );
    }
    channel.subscribe();
    return () => {
      clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [tripId, load]);

  const setTab = useCallback(
    (t: TripTab) => {
      setTabState(t);
      onTabChange?.(t);
    },
    [onTabChange],
  );

  const value = useMemo<TripData | null>(() => {
    if (state.status !== 'ready') return null;
    const { trip, invites, contents } = state;
    const members = trip.members;
    const myRole = members.find((m) => m.user_id === me)?.role ?? 'viewer';
    const nameMap = new Map(members.map((m) => [m.user_id, m.profile?.display_name || m.profile?.email || '?']));

    let days: string[] = [];
    if (trip.start_date && trip.end_date) days = daysBetween(trip.start_date, trip.end_date);
    else if (contents.activities.length) {
      const all = [...new Set(contents.activities.map((a) => a.day))].sort();
      days = daysBetween(all[0], all[all.length - 1]);
    }

    const actualByActivity = new Map<string, number>();
    const spentByCategory = zero();
    let spentTotal = 0;
    for (const e of contents.expenses) {
      spentTotal += e.amount;
      spentByCategory[e.category] += e.amount;
      if (e.activity_id) actualByActivity.set(e.activity_id, (actualByActivity.get(e.activity_id) ?? 0) + e.amount);
    }
    const estByCategory = zero();
    for (const a of contents.activities) estByCategory[a.category] += a.est_cost;
    const budgetByCategory = zero();
    for (const b of contents.budgets) budgetByCategory[b.category] = b.amount;
    const catBudgetSum = contents.budgets.reduce((s, b) => s + b.amount, 0);

    return {
      ...contents,
      trip,
      invites,
      me,
      myRole,
      canEdit: myRole === 'owner' || myRole === 'editor',
      members,
      memberName: (id: string) => nameMap.get(id) ?? 'Thành viên cũ',
      days,
      actualByActivity,
      spentTotal,
      spentByCategory,
      estByCategory,
      budgetByCategory,
      budgetTotal: trip.budget_total ?? catBudgetSum,
      reload: load,
      setTrip: (t) => setState((s) => (s.status === 'ready' ? { ...s, trip: t } : s)),
      editor,
      openEditor: (e) => setEditor({ ...e, seq: ++editorSeq }),
      closeEditor: () => setEditor(null),
      tab,
      setTab,
      focusPlaceId,
      showPlace: (id) => {
        setFocusPlaceId(id);
        setTab('map');
      },
      clearFocus: () => setFocusPlaceId(null),
      calendarDay: calendarDay ?? (days.includes(todayISO()) ? todayISO() : (days[0] ?? null)),
      showDay: (day) => {
        dayRequest.current = true;
        setCalendarDay(day);
        setTab('calendar');
      },
      takeDayRequest: () => {
        const asked = dayRequest.current;
        dayRequest.current = false;
        return asked;
      },
      showSpending: (cat) => {
        spendingRequest.current = cat;
        setTab('split');
      },
      takeSpendingRequest: () => {
        const asked = spendingRequest.current;
        spendingRequest.current = null;
        return asked;
      },
      focusDay,
      setFocusDay,
    };
  }, [state, me, editor, tab, setTab, focusPlaceId, calendarDay, focusDay, load]);

  if (!value) {
    if (state.status === 'ready') return null;
    return (
      <>
        {fallback({
          status: state.status,
          message: state.status === 'error' ? state.message : undefined,
          retry: () => {
            setState({ status: 'loading' });
            load().catch(() => {});
          },
        })}
      </>
    );
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Activities of one day, timed ones sorted by start. */
export function activitiesOn(activities: Activity[], day: string): Activity[] {
  return activities.filter((a) => a.day === day).sort((a, b) => (a.start_time ?? '').localeCompare(b.start_time ?? ''));
}
