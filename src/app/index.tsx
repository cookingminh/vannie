import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeOut,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
  ZoomIn,
} from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { Glow } from '@/components/surface';
import { Logo, motifFor, PaperPlane, TripMotif } from '@/components/brand';
import { useFeedback } from '@/components/feedback';
import { Icon } from '@/components/icon';
import { SuitcaseArt } from '@/components/illustrations';
import {
  Avatar,
  AvatarStack,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  IconBubble,
  Skeleton,
  T,
} from '@/components/ui';
import {
  acceptInvite,
  declineInvite,
  getMyProfile,
  joinByCode,
  listMyTrips,
  myPendingInvites,
  tripSummaries,
  type TripWithMembers,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';
import {
  daysFromToday,
  formatDateRange,
  formatMoneyShort,
  friendlyError,
  parseISODate,
  tripDays,
  tripPhase,
  tripStatusLine,
} from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { colors, coverTheme, font, palette, shadow } from '@/lib/theme';
import type { PendingInvite, Profile } from '@/lib/types';

type Tab = 'upcoming' | 'live' | 'past';
type Summary = Record<string, { spent: number; activities: number }>;

const TABS: { key: Tab; label: string }[] = [
  { key: 'upcoming', label: 'Sắp tới' },
  { key: 'live', label: 'Đang đi' },
  { key: 'past', label: 'Đã đi' },
];

function groupOf(t: TripWithMembers): Tab {
  if (!t.start_date && !t.end_date) return 'upcoming';
  const p = tripPhase(t.start_date, t.end_date);
  return p === 'ongoing' ? 'live' : p === 'done' ? 'past' : 'upcoming';
}

export default function Home() {
  const { session } = useAuth();
  const { toast, confirm } = useFeedback();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const userId = session!.user.id;

  const [profile, setProfile] = useState<Profile | null>(null);
  const [trips, setTrips] = useState<TripWithMembers[] | null>(null);
  const [sums, setSums] = useState<Summary>({});
  const [invites, setInvites] = useState<PendingInvite[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busyInvite, setBusyInvite] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [tab, setTab] = useState<Tab | null>(null);

  const load = useCallback(async () => {
    try {
      const [p, t, i, s] = await Promise.all([
        getMyProfile(userId),
        listMyTrips(),
        myPendingInvites(),
        tripSummaries(),
      ]);
      setProfile(p);
      setTrips(t);
      setInvites(i);
      setSums(s);
      setError(null);
    } catch (e) {
      setError(friendlyError(e));
    }
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const groups = useMemo(() => {
    const out: Record<Tab, TripWithMembers[]> = { upcoming: [], live: [], past: [] };
    for (const t of trips ?? []) out[groupOf(t)].push(t);
    // Dated trips first, soonest first; undated ones last.
    out.upcoming.sort((a, b) => (a.start_date ?? '9999').localeCompare(b.start_date ?? '9999'));
    out.past.sort((a, b) => (b.end_date ?? '').localeCompare(a.end_date ?? ''));
    return out;
  }, [trips]);

  const featured = groups.upcoming.find((t) => t.start_date) ?? null;
  const live = groups.live[0] ?? null;
  // Default to the tab that has something in it.
  const shownTab: Tab =
    tab ??
    (groups.upcoming.length ? 'upcoming' : groups.live.length ? 'live' : groups.past.length ? 'past' : 'upcoming');

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  async function onAccept(inv: PendingInvite) {
    setBusyInvite(inv.invite_id);
    try {
      const tripId = await acceptInvite(inv.invite_id);
      toast(`Đã tham gia "${inv.trip_name}"`);
      await load();
      router.push({ pathname: '/trips/[id]', params: { id: tripId } });
    } catch (e) {
      toast(friendlyError(e), 'error');
    } finally {
      setBusyInvite(null);
    }
  }

  async function onDecline(inv: PendingInvite) {
    const ok = await confirm({
      title: 'Từ chối lời mời?',
      message: `Bạn sẽ không tham gia "${inv.trip_name}". ${inv.invited_by_name} có thể mời lại sau.`,
      confirmLabel: 'Từ chối',
    });
    if (!ok) return;
    setBusyInvite(inv.invite_id);
    try {
      await declineInvite(inv.invite_id);
      setInvites((list) => list.filter((x) => x.invite_id !== inv.invite_id));
      toast('Đã từ chối lời mời', 'info');
    } catch (e) {
      toast(friendlyError(e), 'error');
    } finally {
      setBusyInvite(null);
    }
  }

  async function onJoin() {
    setCodeError(null);
    if (code.trim().length < 8) return setCodeError('Mã gồm 8 ký tự.');
    setJoining(true);
    try {
      const tripId = await joinByCode(code);
      setCode('');
      toast('Đã vào nhóm');
      router.push({ pathname: '/trips/[id]', params: { id: tripId } });
    } catch (e) {
      setCodeError(friendlyError(e));
    } finally {
      setJoining(false);
    }
  }

  async function signOut() {
    const ok = await confirm({
      title: 'Đăng xuất?',
      message: `Bạn đang đăng nhập bằng ${session?.user.email ?? 'tài khoản này'}. Có thể đăng nhập lại bất cứ lúc nào.`,
      confirmLabel: 'Đăng xuất',
      tone: 'default',
      icon: 'logOut',
    });
    if (ok) await supabase.auth.signOut();
  }

  const name = profile?.display_name || session?.user.email?.split('@')[0] || '';
  const firstName = name.trim().split(/\s+/).pop() || 'bạn';
  const newTrip = () => router.push('/trips/new');

  const inviteList = invites.length ? (
    <Animated.View layout={LinearTransition} style={{ gap: 12 }}>
      {invites.map((inv, i) => (
        <InviteCard
          key={inv.invite_id}
          inv={inv}
          index={i}
          busy={busyInvite === inv.invite_id}
          onAccept={() => onAccept(inv)}
          onDecline={() => onDecline(inv)}
        />
      ))}
    </Animated.View>
  ) : null;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'left', 'right']}>
      <ScrollView
        contentContainerStyle={[
          styles.container,
          wide && styles.containerWide,
          { paddingBottom: wide ? 56 : 120 + insets.bottom },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.purple} />}>
        {/* Header */}
        <Animated.View entering={FadeIn.duration(400)} style={styles.header}>
          <Logo size={wide ? 46 : 42} />
          <View style={{ flex: 1 }} />
          {wide ? <Button title="Chuyến mới" icon="plus" kind="coral" onPress={newTrip} /> : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Lời mời"
            onPress={() =>
              toast(invites.length ? `Bạn có ${invites.length} lời mời ngay bên dưới` : 'Chưa có lời mời mới', 'info')
            }
            style={styles.headBtn}>
            <Icon name="bell" size={20} color={colors.ink} />
            {invites.length ? <View style={styles.dot} /> : null}
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Tài khoản, đăng xuất" onPress={signOut}>
            <View style={styles.meBox}>
              <Avatar id={userId} name={name || '?'} size={44} ring="transparent" />
            </View>
          </Pressable>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(60).duration(450)} style={styles.helloRow}>
          <Text style={[styles.hello, wide && { fontSize: 36, lineHeight: 44 }]}>
            Chào {firstName},{wide ? ' ' : '\n'}đi đâu tiếp nhỉ?
          </Text>
          <PaperPlane size={wide ? 30 : 26} delay={400} style={{ marginBottom: wide ? 8 : 6 }} />
        </Animated.View>

        {error ? <ErrorState message={error} onRetry={load} /> : null}

        {trips === null && !error ? (
          <HomeSkeleton />
        ) : trips && trips.length === 0 ? (
          <>
            {inviteList}
            <Animated.View entering={FadeInDown.delay(120)} style={{ position: 'relative' }}>
              <EmptyState
                art={<SuitcaseArt size={128} />}
                title="Chưa có chuyến đi nào"
                body="Tạo chuyến đầu tiên rồi mời cả nhóm. Hoặc nhập mã tham gia bạn bè gửi cho bạn ở bên dưới."
                action={<Button title="Tạo chuyến đi đầu tiên" icon="plus" onPress={newTrip} />}
              />
              <PaperPlane size={24} color={palette.coral} style={{ position: 'absolute', top: 24, right: 28 }} />
            </Animated.View>
          </>
        ) : trips ? (
          <>
            {!wide && live && featured ? (
              <Animated.View entering={FadeInDown.delay(100).duration(500)}>
                <LiveCard trip={live} sum={sums[live.id]} me={userId} />
              </Animated.View>
            ) : null}
            <View style={[styles.topRow, wide && { flexDirection: 'row' }]}>
              {featured || live ? (
                <Animated.View entering={FadeInDown.delay(120).duration(500)} style={wide ? { flex: 2 } : undefined}>
                  <Featured trip={(featured ?? live)!} sum={sums[(featured ?? live)!.id]} wide={wide} />
                </Animated.View>
              ) : null}
              {wide && (live && featured ? true : invites.length > 0) ? (
                <View style={{ flex: 1, gap: 20, minWidth: 0 }}>
                  {live && featured ? (
                    <Animated.View entering={FadeInDown.delay(180).duration(500)}>
                      <LiveCard trip={live} sum={sums[live.id]} me={userId} />
                    </Animated.View>
                  ) : null}
                  {inviteList}
                </View>
              ) : null}
            </View>
            {!wide ? inviteList : null}

            {/* Trip list */}
            <Animated.View entering={FadeInDown.delay(220).duration(500)} style={{ gap: 14 }}>
              <View style={[styles.listHead, wide && { flexDirection: 'row', alignItems: 'center' }]}>
                <View
                  style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', flex: 1 }}>
                  <Text style={[styles.h2, wide && { fontSize: 24 }]}>Chuyến của bạn</Text>
                  {!wide ? <Text style={styles.muted}>{trips.length} chuyến</Text> : null}
                </View>
                <View style={[styles.tabs, wide && { flex: 0, minWidth: 380 }]}>
                  {TABS.map((t) => {
                    const on = t.key === shownTab;
                    return (
                      <Pressable
                        key={t.key}
                        accessibilityRole="tab"
                        accessibilityState={{ selected: on }}
                        onPress={() => setTab(t.key)}
                        style={[styles.tab, on && styles.tabOn]}>
                        {t.key === 'live' && groups.live.length ? <LiveDot /> : null}
                        <Text style={[styles.tabText, on && { color: colors.ink }]}>{t.label}</Text>
                        <Text style={styles.tabCount}>{groups[t.key].length}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {groups[shownTab].length === 0 ? (
                <View style={styles.emptyTab}>
                  <PaperPlane size={22} color={palette.sky} />
                  <Text style={[styles.muted, { textAlign: 'center' }]}>
                    {shownTab === 'live'
                      ? 'Chưa có chuyến nào đang đi.'
                      : shownTab === 'past'
                        ? 'Những chuyến đã đi sẽ nằm ở đây.'
                        : 'Chưa có chuyến sắp tới. Lên kế hoạch một chuyến mới nhé!'}
                  </Text>
                </View>
              ) : (
                <View style={[styles.grid, !wide && { flexDirection: 'column' }]}>
                  {groups[shownTab].map((t, i) => (
                    <Animated.View
                      key={`${shownTab}-${t.id}`}
                      entering={FadeInDown.delay(i * 70).duration(420)}
                      style={wide ? styles.gridItem : undefined}>
                      {wide ? <TripTile trip={t} sum={sums[t.id]} /> : <TripRow trip={t} sum={sums[t.id]} />}
                    </Animated.View>
                  ))}
                </View>
              )}
            </Animated.View>
          </>
        ) : null}

        <Animated.View entering={FadeInDown.delay(300).duration(500)}>
          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <IconBubble name="ticket" color={palette.purpleDark} bg={palette.purpleLight} />
              <View style={{ flex: 1 }}>
                <T variant="h3">Có mã tham gia?</T>
                <T variant="small">Nhập mã 8 ký tự bạn bè gửi để vào nhóm.</T>
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
              <View style={{ flex: 1 }}>
                <Field
                  label="Mã tham gia"
                  value={code}
                  onChangeText={(t) => {
                    setCode(t.toUpperCase().replace(/[^A-Z0-9]/g, ''));
                    setCodeError(null);
                  }}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  maxLength={8}
                  placeholder="VD: 7F3A9C21"
                  onSubmitEditing={onJoin}
                  error={codeError}
                  style={{ fontFamily: font.bold, letterSpacing: 2 }}
                />
              </View>
              <Button
                title="Vào nhóm"
                kind="dark"
                style={{ marginTop: 25 }}
                onPress={onJoin}
                loading={joining}
                disabled={code.length < 8}
              />
            </View>
          </Card>
        </Animated.View>
      </ScrollView>

      {!wide ? <BottomBar bottom={insets.bottom} onNew={newTrip} onMe={signOut} /> : null}
    </SafeAreaView>
  );
}

function open(trip: TripWithMembers, tab?: string) {
  router.push({ pathname: '/trips/[id]', params: tab ? { id: trip.id, tab } : { id: trip.id } });
}

function people(trip: TripWithMembers) {
  return (trip.members ?? []).map((m) => ({ id: m.user_id, name: m.profile?.display_name ?? '?' }));
}

/* ------------------------------------------------------------ Featured */

function useCountdown(startISO: string | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!startISO) return;
    const iv = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(iv);
  }, [startISO]);
  if (!startISO) return null;
  const target = parseISODate(startISO).getTime();
  const s = Math.max(0, Math.floor((target - now) / 1000));
  return [
    [Math.floor(s / 86400), 'NGÀY'],
    [Math.floor((s % 86400) / 3600), 'GIỜ'],
    [Math.floor((s % 3600) / 60), 'PHÚT'],
    [s % 60, 'GIÂY'],
  ] as const;
}

function Floaty({ size, color, style, delay = 0 }: { size: number; color: string; style: object; delay?: number }) {
  const t = useSharedValue(0);
  useEffect(() => {
    const loop = withRepeat(
      withSequence(
        withTiming(1, { duration: 3000, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 3000, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
    );
    const id = setTimeout(() => t.set(loop), delay);
    return () => clearTimeout(id);
  }, [t, delay]);
  const anim = useAnimatedStyle(() => ({ transform: [{ translateY: -9 * t.get() }] }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        { position: 'absolute', width: size, height: size, borderRadius: size, backgroundColor: color },
        style,
        anim,
      ]}
    />
  );
}

function Featured({
  trip,
  sum,
  wide,
}: {
  trip: TripWithMembers;
  sum?: { spent: number; activities: number };
  wide: boolean;
}) {
  const isLive = groupOf(trip) === 'live';
  const countdown = useCountdown(isLive ? null : trip.start_date);
  const sub = [
    formatDateRange(trip.start_date, trip.end_date),
    `${trip.members.length} người`,
    trip.destination,
    wide && sum?.activities ? `${sum.activities} hoạt động đã lên lịch` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const day = isLive && trip.start_date ? -daysFromToday(trip.start_date) + 1 : 0;
  const total = tripDays(trip.start_date, trip.end_date) ?? 0;
  const stats: [string, string][] = isLive
    ? [
        [`${day}/${total}`, 'NGÀY'],
        [formatMoneyShort(sum?.spent ?? 0), 'ĐÃ CHI'],
        [`${sum?.activities ?? 0}`, 'HOẠT ĐỘNG'],
      ]
    : (countdown ?? []).map(([v, l]) => [String(v).padStart(2, '0'), l]);

  return (
    <View style={[styles.featured, wide && styles.featuredWide]}>
      <Glow strength={0.4} />
      <Floaty size={wide ? 240 : 140} color={palette.sun} style={{ right: wide ? -50 : -30, top: wide ? -60 : -30 }} />
      <Floaty
        size={wide ? 48 : 34}
        color={palette.coral}
        style={{ right: wide ? 170 : 70, top: wide ? 60 : 40 }}
        delay={900}
      />
      <Svg
        width={wide ? 220 : 140}
        height={60}
        viewBox="0 0 140 60"
        style={{ position: 'absolute', left: -10, bottom: wide ? 90 : 56, opacity: 0.35 }}
        aria-hidden>
        <Path
          d="M0 40 C 30 10, 60 60, 90 30 S 130 20, 140 25"
          fill="none"
          stroke="#fff"
          strokeWidth={2}
          strokeDasharray="4 6"
        />
      </Svg>
      <PaperPlane
        size={wide ? 30 : 24}
        color="#fff"
        trailColor="#fff"
        delay={200}
        style={wide ? { position: 'absolute', right: 36, bottom: 96 } : { position: 'absolute', left: 104, top: 18 }}
      />

      <View style={{ gap: wide ? 20 : 14 }}>
        <View style={[styles.pill, isLive && { backgroundColor: palette.mintLight }]}>
          {isLive ? <LiveDot /> : null}
          <Text style={[styles.pillText, isLive && { color: '#0A5E47' }]}>{isLive ? 'ĐANG ĐI' : 'SẮP TỚI'}</Text>
        </View>
        <View>
          <Text style={[styles.featTitle, wide && { fontSize: 40, lineHeight: 46, maxWidth: 460 }]} numberOfLines={2}>
            {trip.name}
          </Text>
          <Text style={[styles.featSub, wide && { fontSize: 15 }]}>{sub}</Text>
        </View>
        <View style={[styles.countRow, wide && { maxWidth: stats.length * 122 }]}>
          {stats.map(([v, l]) => (
            <View key={l} style={[styles.countBox, wide && { paddingVertical: 14, borderRadius: 20 }]}>
              <Text style={[styles.countNum, wide && { fontSize: 34, lineHeight: 38 }]} numberOfLines={1}>
                {v}
              </Text>
              <Text style={styles.countLabel}>{l}</Text>
            </View>
          ))}
        </View>
        <View style={styles.featFoot}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 }}>
            <AvatarStack people={people(trip)} size={30} ring={palette.purple} max={4} />
            <Text style={styles.featBudgetLabel}>
              Ngân sách{'\n'}
              <Text style={styles.featBudget}>
                {trip.budget_total ? formatMoneyShort(trip.budget_total, trip.currency) : 'Chưa đặt'}
              </Text>
            </Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {wide ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => open(trip, 'calendar')}
                style={({ pressed }) => [styles.ghostBtn, pressed && { opacity: 0.8 }]}>
                <Text style={styles.ghostBtnText}>Xem lịch trình</Text>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Mở chuyến ${trip.name}`}
              onPress={() => open(trip)}
              style={({ pressed }) => [styles.openBtn, pressed && { transform: [{ scale: 0.96 }] }]}>
              <Text style={styles.openBtnText}>Mở chuyến</Text>
              <Icon name="arrowRight" size={16} color={colors.ink} strokeWidth={2.6} />
            </Pressable>
          </View>
        </View>
      </View>
    </View>
  );
}

function LiveDot() {
  const t = useSharedValue(0);
  useEffect(() => {
    t.set(withRepeat(withTiming(1, { duration: 1600, easing: Easing.out(Easing.quad) }), -1));
  }, [t]);
  const ring = useAnimatedStyle(() => ({ opacity: 0.6 * (1 - t.get()), transform: [{ scale: 1 + 1.4 * t.get() }] }));
  return (
    <View style={{ width: 8, height: 8 }}>
      <Animated.View style={[styles.liveDot, ring]} />
      <View style={styles.liveDot} />
    </View>
  );
}

/** The ongoing trip: beside the featured upcoming one on wide screens, above it on phones. */
function LiveCard({
  trip,
  sum,
  me,
}: {
  trip: TripWithMembers;
  sum?: { spent: number; activities: number };
  me: string;
}) {
  const canLog = trip.members.find((m) => m.user_id === me)?.role !== 'viewer';
  const r = trip.budget_total ? (sum?.spent ?? 0) / trip.budget_total : 0;
  return (
    <View style={styles.liveCard}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Mở chuyến ${trip.name}`}
        onPress={() => open(trip)}
        style={({ pressed }) => [{ gap: 10 }, pressed && { opacity: 0.8 }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <LiveDot />
          <Text style={{ fontFamily: font.extrabold, fontSize: 13, color: '#0A5E47' }}>ĐANG ĐI</Text>
        </View>
        <Text style={{ fontFamily: font.display, fontSize: 20, color: colors.ink }} numberOfLines={1}>
          {trip.name}
        </Text>
        <Text style={styles.muted}>
          {tripStatusLine(trip.start_date, trip.end_date)} · {trip.members.length} người · đã chi{' '}
          {formatMoneyShort(sum?.spent ?? 0, trip.currency)}
          {trip.budget_total ? ` / ${formatMoneyShort(trip.budget_total, trip.currency)}` : ''}
        </Text>
        <BudgetBar pct={r * 100} color={r > 1 ? palette.coral : palette.mint} height={8} />
      </Pressable>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Pressable
          accessibilityRole="button"
          onPress={() => open(trip, 'calendar')}
          style={({ hovered, pressed }) => [
            styles.liveBtn,
            hovered && { backgroundColor: '#C9F0E2' },
            pressed && { transform: [{ scale: 0.97 }] },
          ]}>
          <Icon name="calendar" size={15} color="#0A5E47" strokeWidth={2.4} />
          <Text style={[styles.liveBtnText, { color: '#0A5E47' }]}>Lịch hôm nay</Text>
        </Pressable>
        {canLog ? (
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              router.push({ pathname: '/trips/[id]', params: { id: trip.id, tab: 'calendar', log: 'now' } })
            }
            style={({ hovered, pressed }) => [
              styles.liveBtn,
              { backgroundColor: palette.coral },
              hovered && { backgroundColor: '#F25A39' },
              pressed && { transform: [{ scale: 0.97 }] },
            ]}>
            <Icon name="wallet" size={15} color="#fff" strokeWidth={2.4} />
            <Text style={[styles.liveBtnText, { color: '#fff' }]}>Ghi chi tiêu</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/* ------------------------------------------------------------ Invites */

function InviteCard({
  inv,
  index,
  busy,
  onAccept,
  onDecline,
}: {
  inv: PendingInvite;
  index: number;
  busy: boolean;
  onAccept: () => void;
  onDecline: () => void;
}) {
  const c = coverTheme(inv.cover_color);
  return (
    <Animated.View
      entering={FadeInDown.delay(160 + index * 60)}
      exiting={FadeOut.duration(180)}
      layout={LinearTransition}
      style={styles.invite}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <View style={[styles.inviteAvatar, { backgroundColor: c.main }]}>
          <Text style={{ fontFamily: font.extrabold, fontSize: 16, color: c.on }}>
            {(inv.invited_by_name || '?').trim().split(/\s+/).pop()![0]?.toUpperCase()}
          </Text>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.inviteText}>
            <Text style={{ fontFamily: font.extrabold }}>{inv.invited_by_name}</Text> mời bạn{' '}
            {inv.role === 'viewer' ? 'xem' : 'vào'} <Text style={{ fontFamily: font.extrabold }}>{inv.trip_name}</Text>
          </Text>
          <Text style={styles.inviteSub}>
            {formatDateRange(inv.start_date, inv.end_date)} · {inv.role === 'viewer' ? 'chỉ xem' : 'cùng lên kế hoạch'}
          </Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button title="Tham gia" kind="dark" size="sm" style={{ flex: 2 }} loading={busy} onPress={onAccept} />
        <Button title="Để sau" kind="light" size="sm" style={{ flex: 1 }} disabled={busy} onPress={onDecline} />
      </View>
    </Animated.View>
  );
}

/* ------------------------------------------------------------ Trip cards */

function tripMeta(trip: TripWithMembers, sum?: { spent: number }) {
  const g = groupOf(trip);
  const spent = sum?.spent ?? 0;
  const budget = trip.budget_total ?? 0;
  const r = budget ? spent / budget : 0;
  let tag = tripStatusLine(trip.start_date, trip.end_date);
  let tagBg: string = palette.sunLight;
  let tagFg: string = palette.sunDark;
  if (g === 'live') {
    tagBg = palette.mintLight;
    tagFg = '#0A5E47';
  } else if (g === 'past') {
    if (budget && spent > budget) {
      tag = `Vượt ${formatMoneyShort(spent - budget, trip.currency)}`;
      tagBg = palette.coralLight;
      tagFg = '#A42E14';
    } else {
      tag = budget && spent ? `Tiết kiệm ${formatMoneyShort(budget - spent, trip.currency)}` : 'Đã đi';
      tagBg = palette.mintLight;
      tagFg = '#0A5E47';
    }
  }
  const bar = r > 1 ? palette.coral : g === 'live' ? palette.mint : palette.purple;
  const money =
    spent && budget
      ? `${formatMoneyShort(spent, trip.currency)} / ${formatMoneyShort(budget, trip.currency)}`
      : spent
        ? `Đã chi ${formatMoneyShort(spent, trip.currency)}`
        : budget
          ? `Ngân sách ${formatMoneyShort(budget, trip.currency)}`
          : 'Chưa có ngân sách';
  return { tag, tagBg, tagFg, bar, money, pct: Math.min(100, r * 100), hasMoney: !!(spent || budget) };
}

function BudgetBar({ pct, color, height = 6 }: { pct: number; color: string; height?: number }) {
  return (
    <View
      style={{
        height,
        borderRadius: 99,
        backgroundColor: colors.line,
        overflow: 'hidden',
        flexGrow: 1,
        flexShrink: 1,
      }}>
      <View style={{ width: `${Math.min(100, pct)}%`, height: '100%', borderRadius: 99, backgroundColor: color }} />
    </View>
  );
}

function TripRow({ trip, sum }: { trip: TripWithMembers; sum?: { spent: number } }) {
  const c = coverTheme(trip.cover_color);
  const m = tripMeta(trip, sum);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Mở chuyến ${trip.name}`}
      onPress={() => open(trip)}
      style={({ pressed }) => [styles.row, pressed && { transform: [{ scale: 0.98 }] }]}>
      <View style={{ width: 68, height: 68, borderRadius: 18, overflow: 'hidden' }}>
        <TripMotif
          motif={motifFor(trip.destination)}
          light={c.light}
          main={c.main}
          sun={c.sun}
          width={68}
          height={68}
        />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {trip.name}
        </Text>
        <Text style={styles.rowSub} numberOfLines={1}>
          {formatDateRange(trip.start_date, trip.end_date)} · {trip.members.length} người
        </Text>
        {m.hasMoney ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <BudgetBar pct={m.pct} color={m.bar} />
            <Text style={styles.rowMoney} numberOfLines={1}>
              {m.money}
            </Text>
          </View>
        ) : (
          <Text style={styles.rowMoney} numberOfLines={1}>
            {m.money}
          </Text>
        )}
      </View>
      <View style={[styles.tag, { backgroundColor: m.tagBg }]}>
        <Text style={[styles.tagText, { color: m.tagFg }]}>{m.tag}</Text>
      </View>
    </Pressable>
  );
}

function TripTile({ trip, sum }: { trip: TripWithMembers; sum?: { spent: number } }) {
  const c = coverTheme(trip.cover_color);
  const m = tripMeta(trip, sum);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Mở chuyến ${trip.name}`}
      onPress={() => open(trip)}
      style={(state) => {
        const { pressed, hovered } = state as { pressed: boolean; hovered?: boolean };
        return [
          styles.tile,
          hovered && { transform: [{ translateY: -4 }], boxShadow: '0 14px 30px rgba(28,24,56,.1)' },
          pressed && { transform: [{ scale: 0.98 }] },
        ];
      }}>
      <View>
        <TripMotif
          motif={motifFor(trip.destination)}
          light={c.light}
          main={c.main}
          sun={c.sun}
          width="100%"
          height={130}
        />
        <View style={[styles.tag, { position: 'absolute', top: 14, left: 14, backgroundColor: m.tagBg }]}>
          <Text style={[styles.tagText, { color: m.tagFg, fontSize: 12 }]}>{m.tag}</Text>
        </View>
      </View>
      <View style={{ padding: 16, paddingTop: 14, gap: 6 }}>
        <Text style={[styles.rowTitle, { fontSize: 17 }]} numberOfLines={1}>
          {trip.name}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <Text style={styles.rowSub} numberOfLines={1}>
            {formatDateRange(trip.start_date, trip.end_date)} · {trip.members.length} người
          </Text>
          <AvatarStack people={people(trip)} size={24} max={3} />
        </View>
        <View style={{ flexDirection: 'row', marginTop: 4 }}>
          <BudgetBar pct={m.pct} color={m.bar} />
        </View>
        <Text style={styles.rowMoney}>{m.money}</Text>
      </View>
    </Pressable>
  );
}

/* ------------------------------------------------------------ Bottom bar */

function BottomBar({ bottom, onNew, onMe }: { bottom: number; onNew: () => void; onMe: () => void }) {
  return (
    <View style={[styles.nav, { paddingBottom: 10 + bottom }]}>
      <View style={styles.navItem}>
        <Icon name="home" size={22} color={palette.purple} strokeWidth={2.2} />
        <Text style={[styles.navText, { color: palette.purple, fontFamily: font.extrabold }]}>Trang chủ</Text>
      </View>
      <View style={{ flex: 1, alignItems: 'center' }}>
        <Animated.View entering={ZoomIn.delay(300).springify()}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Tạo chuyến đi mới"
            onPress={onNew}
            style={({ pressed }) => [styles.plus, pressed && { transform: [{ rotate: '-6deg' }, { scale: 0.94 }] }]}>
            <Icon name="plus" size={28} color={colors.ink} strokeWidth={2.8} />
          </Pressable>
        </Animated.View>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Tài khoản" onPress={onMe} style={styles.navItem}>
        <Icon name="user" size={22} color={colors.muted} />
        <Text style={styles.navText}>Tôi</Text>
      </Pressable>
    </View>
  );
}

function HomeSkeleton() {
  return (
    <View style={{ gap: 14 }}>
      <Skeleton height={300} r={30} />
      <Skeleton width={160} height={18} />
      <Skeleton height={44} r={16} />
      {[0, 1].map((i) => (
        <Skeleton key={i} height={92} r={22} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%', maxWidth: 1200, alignSelf: 'center', padding: 20, paddingTop: 14, gap: 18 },
  containerWide: { paddingHorizontal: 28, gap: 26 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  headBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0 2px 8px rgba(28,24,56,.06)',
  },
  dot: {
    position: 'absolute',
    top: 9,
    right: 10,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: palette.coral,
    borderWidth: 2,
    borderColor: '#fff',
  },
  meBox: { borderRadius: 14, overflow: 'hidden' },
  helloRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  hello: { fontFamily: font.display, fontSize: 28, lineHeight: 34, letterSpacing: -0.5, color: colors.ink },
  topRow: { gap: 18 },

  featured: {
    backgroundColor: palette.purple,
    borderRadius: 30,
    padding: 20,
    overflow: 'hidden',
    ...shadow.purple,
  },
  featuredWide: { borderRadius: 34, padding: 32 },
  pill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#fff',
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  pillText: { fontFamily: font.extrabold, fontSize: 11, letterSpacing: 0.7, color: palette.purpleDark },
  featTitle: {
    fontFamily: font.display,
    fontSize: 25,
    lineHeight: 30,
    letterSpacing: -0.5,
    color: '#fff',
    maxWidth: 240,
  },
  featSub: { fontFamily: font.medium, fontSize: 13, color: palette.purpleMist, marginTop: 6 },
  countRow: { flexDirection: 'row', gap: 8 },
  countBox: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderRadius: 16,
    paddingTop: 10,
    paddingBottom: 8,
    alignItems: 'center',
  },
  countNum: {
    fontFamily: font.display,
    fontSize: 24,
    lineHeight: 28,
    color: '#fff',
    fontVariant: ['tabular-nums'],
  },
  countLabel: { fontFamily: font.bold, fontSize: 10, letterSpacing: 0.6, color: palette.purpleMist, marginTop: 2 },
  featFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  featBudgetLabel: { fontFamily: font.medium, fontSize: 12, color: palette.purpleMist },
  featBudget: { fontFamily: font.extrabold, fontSize: 14, color: '#fff' },
  openBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#fff',
    borderRadius: 99,
    minHeight: 44,
    paddingHorizontal: 16,
  },
  openBtnText: { fontFamily: font.extrabold, fontSize: 14, color: colors.ink },
  ghostBtn: {
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.6)',
    borderRadius: 99,
    minHeight: 44,
    paddingHorizontal: 18,
    justifyContent: 'center',
  },
  ghostBtnText: { fontFamily: font.bold, fontSize: 14, color: '#fff' },
  liveDot: { position: 'absolute', width: 8, height: 8, borderRadius: 4, backgroundColor: palette.mint },

  liveCard: { backgroundColor: '#fff', borderRadius: 28, padding: 22, gap: 12, ...shadow.card },
  liveBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 42,
    borderRadius: 14,
    backgroundColor: '#DCF7EE',
  },
  liveBtnText: { fontFamily: font.extrabold, fontSize: 14 },
  liveNext: { backgroundColor: palette.mintLight, borderRadius: 16, paddingVertical: 10, paddingHorizontal: 12 },

  invite: { backgroundColor: palette.sunLight, borderRadius: 22, padding: 14, gap: 12 },
  inviteAvatar: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  inviteText: { fontFamily: font.medium, fontSize: 14, lineHeight: 20, color: colors.ink },
  inviteSub: { fontFamily: font.medium, fontSize: 12, color: palette.sunDark, marginTop: 2 },

  listHead: { gap: 12, justifyContent: 'space-between' },
  h2: { fontFamily: font.display, fontSize: 19, color: colors.ink },
  muted: { fontFamily: font.medium, fontSize: 13, color: colors.muted },
  tabs: { flexDirection: 'row', gap: 6, backgroundColor: colors.line, borderRadius: 16, padding: 4 },
  tab: {
    flex: 1,
    minHeight: 40,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 10,
  },
  tabOn: { backgroundColor: '#fff', boxShadow: '0 2px 8px rgba(28,24,56,.1)' },
  tabText: { fontFamily: font.extrabold, fontSize: 13, color: colors.muted },
  tabCount: { fontFamily: font.bold, fontSize: 11, color: colors.muted, opacity: 0.8 },
  emptyTab: {
    backgroundColor: '#fff',
    borderRadius: 22,
    padding: 22,
    alignItems: 'center',
    gap: 10,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.border,
  },

  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 18 },
  gridItem: { flexGrow: 1, flexBasis: 260, maxWidth: '100%' },
  row: {
    backgroundColor: '#fff',
    borderRadius: 22,
    padding: 12,
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    ...shadow.card,
  },
  rowTitle: { fontFamily: font.extrabold, fontSize: 15, color: colors.ink },
  rowSub: { fontFamily: font.medium, fontSize: 12, color: colors.muted, flexShrink: 1 },
  rowMoney: { fontFamily: font.bold, fontSize: 11, color: colors.muted },
  tag: { alignSelf: 'flex-start', borderRadius: 99, paddingHorizontal: 8, paddingVertical: 4 },
  tagText: { fontFamily: font.extrabold, fontSize: 11 },
  tile: { backgroundColor: '#fff', borderRadius: 26, overflow: 'hidden', ...shadow.card },

  nav: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingTop: 10,
    backgroundColor: '#fff',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    boxShadow: '0 -6px 24px rgba(28,24,56,.06)',
  },
  navItem: { flex: 1, alignItems: 'center', gap: 4, minHeight: 48 },
  navText: { fontFamily: font.bold, fontSize: 11, color: colors.muted },
  plus: {
    width: 60,
    height: 60,
    marginTop: -28,
    borderRadius: 22,
    backgroundColor: palette.coral,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '-6deg' }],
    ...shadow.coral,
  },
});
