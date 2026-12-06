import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown, FadeOut, LinearTransition, ZoomIn } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useFeedback } from '@/components/feedback';
import { Icon } from '@/components/icon';
import { MapArt, SuitcaseArt } from '@/components/illustrations';
import {
  Appear,
  Avatar,
  AvatarStack,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  IconBubble,
  IconButton,
  SectionTitle,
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
  type TripWithMembers,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';
import {
  formatDateRange,
  formatMoney,
  friendlyError,
  greeting,
  tripPhase,
  tripStatusLine,
  type TripPhase,
} from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { colors, font, radius, shadow } from '@/lib/theme';
import type { PendingInvite, Profile } from '@/lib/types';

const groups: { key: TripPhase | 'undated'; title: string }[] = [
  { key: 'ongoing', title: 'Đang đi' },
  { key: 'planning', title: 'Sắp tới' },
  { key: 'undated', title: 'Chưa chọn ngày' },
  { key: 'done', title: 'Đã đi' },
];

export default function Home() {
  const { session } = useAuth();
  const { toast, confirm } = useFeedback();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= 720;
  const userId = session!.user.id;

  const [profile, setProfile] = useState<Profile | null>(null);
  const [trips, setTrips] = useState<TripWithMembers[] | null>(null);
  const [invites, setInvites] = useState<PendingInvite[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busyInvite, setBusyInvite] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  const load = useCallback(async () => {
    try {
      const [p, t, i] = await Promise.all([getMyProfile(userId), listMyTrips(), myPendingInvites()]);
      setProfile(p);
      setTrips(t);
      setInvites(i);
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

  const grouped = useMemo(() => {
    const out: Record<string, TripWithMembers[]> = { ongoing: [], planning: [], undated: [], done: [] };
    for (const t of trips ?? []) {
      const key = !t.start_date && !t.end_date ? 'undated' : tripPhase(t.start_date, t.end_date);
      out[key].push(t);
    }
    out.done.reverse();
    return out;
  }, [trips]);

  const spotlight = grouped.ongoing[0] ?? grouped.planning[0] ?? null;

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
      message: 'Bạn có thể đăng nhập lại bất cứ lúc nào.',
      confirmLabel: 'Đăng xuất',
      tone: 'default',
      icon: 'logOut',
    });
    if (ok) await supabase.auth.signOut();
  }

  const name = profile?.display_name || session?.user.email?.split('@')[0] || '';
  const newTrip = () => router.push('/trips/new');
  let idx = 1;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'left', 'right']}>
      <ScrollView
        contentContainerStyle={[styles.container, { paddingBottom: wide ? 48 : 120 + insets.bottom }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.ink} />}>
        <Appear style={styles.header}>
          <Avatar id={userId} name={name || '?'} size={44} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T variant="eyebrow">{greeting()}</T>
            <T variant="h1" numberOfLines={1}>
              {name || 'bạn'}
            </T>
          </View>
          {wide ? <Button title="Chuyến đi mới" icon="plus" kind="dark" onPress={newTrip} /> : null}
          <IconButton icon="logOut" label="Đăng xuất" onPress={signOut} />
        </Appear>

        {error ? <ErrorState message={error} onRetry={load} /> : null}

        {invites.length > 0 ? (
          <Animated.View layout={LinearTransition} style={{ gap: 10 }}>
            <SectionTitle
              title="Lời mời cho bạn"
              icon="inbox"
              right={<Badge label={`${invites.length}`} tone="red" />}
            />
            {invites.map((inv, i) => (
              <Animated.View
                key={inv.invite_id}
                entering={FadeInDown.delay(i * 60)}
                exiting={FadeOut.duration(180)}
                layout={LinearTransition}
                style={styles.invite}>
                <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                  <View style={[styles.swatch, { backgroundColor: inv.cover_color }]}>
                    <Icon name="mapPin" size={20} color="#fff" />
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <T style={styles.tripName} numberOfLines={1}>
                      {inv.trip_name}
                    </T>
                    <T variant="small" numberOfLines={2}>
                      <T variant="small" style={{ fontFamily: font.bold, color: colors.inkSoft }}>
                        {inv.invited_by_name}
                      </T>{' '}
                      mời bạn {inv.role === 'viewer' ? 'xem chuyến' : 'cùng lên kế hoạch'} ·{' '}
                      {formatDateRange(inv.start_date, inv.end_date)}
                    </T>
                  </View>
                </View>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button
                    title="Tham gia"
                    icon="check"
                    size="sm"
                    style={{ flex: 1 }}
                    loading={busyInvite === inv.invite_id}
                    onPress={() => onAccept(inv)}
                  />
                  <Button
                    title="Từ chối"
                    kind="secondary"
                    size="sm"
                    style={{ flex: 1 }}
                    disabled={busyInvite === inv.invite_id}
                    onPress={() => onDecline(inv)}
                  />
                </View>
              </Animated.View>
            ))}
          </Animated.View>
        ) : null}

        {trips === null && !error ? (
          <HomeSkeleton />
        ) : trips && trips.length === 0 ? (
          <Appear index={1}>
            <EmptyState
              art={<SuitcaseArt size={128} />}
              title="Chưa có chuyến đi nào"
              body="Tạo chuyến đầu tiên rồi mời cả nhóm. Hoặc nhập mã tham gia bạn bè gửi cho bạn ở bên dưới."
              action={<Button title="Tạo chuyến đi đầu tiên" icon="plus" onPress={newTrip} />}
            />
          </Appear>
        ) : trips ? (
          <>
            {spotlight ? (
              <Appear index={idx++}>
                <Spotlight trip={spotlight} />
              </Appear>
            ) : null}
            {groups.map((g) => {
              const list = grouped[g.key].filter((t) => t.id !== spotlight?.id);
              if (list.length === 0) return null;
              return (
                <View key={g.key} style={{ gap: 10 }}>
                  <Appear index={idx++}>
                    <T variant="caps">{g.title}</T>
                  </Appear>
                  <View style={styles.grid}>
                    {list.map((t) => (
                      <Appear key={t.id} index={idx++} style={styles.gridItem}>
                        <TripCard trip={t} dim={g.key === 'done'} />
                      </Appear>
                    ))}
                  </View>
                </View>
              );
            })}
          </>
        ) : null}

        <Appear index={idx++}>
          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <IconBubble name="ticket" color="#6D3FD6" bg="#EFE9FC" />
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
        </Appear>
      </ScrollView>

      {!wide && trips && trips.length > 0 ? (
        <Animated.View entering={ZoomIn.delay(300).springify()} style={[styles.fab, { bottom: 24 + insets.bottom }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Tạo chuyến đi mới"
            onPress={newTrip}
            style={({ pressed }) => [styles.fabInner, pressed && { transform: [{ scale: 0.94 }] }]}>
            <Icon name="plus" size={22} color="#fff" strokeWidth={2.6} />
            <T style={{ fontFamily: font.bold, fontSize: 15, color: '#fff' }}>Chuyến đi mới</T>
          </Pressable>
        </Animated.View>
      ) : null}
    </SafeAreaView>
  );
}

function people(trip: TripWithMembers) {
  return (trip.members ?? []).map((m) => ({ id: m.user_id, name: m.profile?.display_name ?? '?' }));
}

function open(trip: TripWithMembers) {
  router.push({ pathname: '/trips/[id]', params: { id: trip.id } });
}

/** Large card for the ongoing or next upcoming trip. */
function Spotlight({ trip }: { trip: TripWithMembers }) {
  const phase = tripPhase(trip.start_date, trip.end_date);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Mở chuyến ${trip.name}`}
      onPress={() => open(trip)}
      style={({ pressed }) => [styles.spotlight, pressed && { transform: [{ scale: 0.985 }] }]}>
      <View style={StyleSheet.absoluteFill}>
        <MapArt width="100%" height={260} dark pins={false} />
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Badge
          label={phase === 'ongoing' ? 'Đang đi' : 'Chuyến sắp tới'}
          tone="onDark"
          icon={phase === 'ongoing' ? 'route' : 'clock'}
        />
        <AvatarStack people={people(trip)} ring={colors.ink} />
      </View>
      <View style={{ gap: 4 }}>
        <T style={styles.spotTitle} numberOfLines={2}>
          {trip.name}
        </T>
        <T style={styles.spotSub}>
          {[trip.destination, formatDateRange(trip.start_date, trip.end_date)].filter(Boolean).join(' · ')}
        </T>
      </View>
      <View style={styles.spotFooter}>
        <View>
          <T style={styles.spotLabel}>{phase === 'ongoing' ? 'Hôm nay' : 'Khởi hành'}</T>
          <T style={{ fontFamily: font.extrabold, fontSize: 22, color: '#fff' }}>
            {tripStatusLine(trip.start_date, trip.end_date)}
          </T>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <T style={styles.spotLabel}>Ngân sách</T>
          <T style={{ fontFamily: font.bold, fontSize: 16, color: '#fff' }}>
            {trip.budget_total ? formatMoney(trip.budget_total, trip.currency) : 'Chưa đặt'}
          </T>
        </View>
      </View>
    </Pressable>
  );
}

function TripCard({ trip, dim }: { trip: TripWithMembers; dim?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Mở chuyến ${trip.name}`}
      onPress={() => open(trip)}
      style={(state) => {
        const { pressed, hovered } = state as { pressed: boolean; hovered?: boolean };
        return [
          styles.tripCard,
          hovered && { transform: [{ translateY: -3 }], ...shadow.raised },
          pressed && { transform: [{ scale: 0.98 }] },
          dim && { opacity: 0.8 },
        ];
      }}>
      <View style={[styles.cover, { backgroundColor: trip.cover_color }]}>
        <View style={[StyleSheet.absoluteFill, { opacity: 0.5 }]}>
          <MapArt width="100%" height={140} dark pins={false} />
        </View>
        <Badge label={tripStatusLine(trip.start_date, trip.end_date)} tone="onDark" />
        <T style={styles.coverTitle} numberOfLines={2}>
          {trip.name}
        </T>
        {trip.destination ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Icon name="mapPin" size={13} color="rgba(255,255,255,0.88)" />
            <T style={styles.coverSub} numberOfLines={1}>
              {trip.destination}
            </T>
          </View>
        ) : null}
      </View>
      <View style={styles.tripBody}>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="calendar" size={14} color={colors.muted} />
            <T variant="label">{formatDateRange(trip.start_date, trip.end_date)}</T>
          </View>
          <T variant="small" numberOfLines={1}>
            {trip.members.length} người
            {trip.budget_total ? ` · ${formatMoney(trip.budget_total, trip.currency)}` : ''}
          </T>
        </View>
        <AvatarStack people={people(trip)} size={28} max={3} />
      </View>
    </Pressable>
  );
}

function HomeSkeleton() {
  return (
    <View style={{ gap: 14 }}>
      <Skeleton height={210} r={radius.xl} />
      <Skeleton width={90} height={12} />
      <View style={styles.grid}>
        {[0, 1].map((i) => (
          <View key={i} style={[styles.gridItem, styles.tripCard]}>
            <Skeleton height={130} r={0} />
            <View style={{ padding: 14, gap: 8 }}>
              <Skeleton width="60%" height={14} />
              <Skeleton width="40%" height={12} />
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%', maxWidth: 980, alignSelf: 'center', padding: 20, gap: 18 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  gridItem: { flexGrow: 1, flexBasis: 280, maxWidth: '100%' },
  invite: {
    backgroundColor: '#fff',
    borderRadius: radius.lg,
    padding: 14,
    gap: 12,
    borderWidth: 1.5,
    borderColor: '#F8D3CB',
    ...shadow.card,
  },
  spotlight: {
    backgroundColor: colors.ink,
    borderRadius: radius.xl,
    padding: 20,
    gap: 18,
    overflow: 'hidden',
    minHeight: 220,
    justifyContent: 'space-between',
    ...shadow.raised,
  },
  spotTitle: { fontFamily: font.extrabold, fontSize: 28, lineHeight: 34, letterSpacing: -0.6, color: '#fff' },
  spotSub: { fontFamily: font.medium, fontSize: 14, color: '#DDE3EE' },
  spotLabel: { fontFamily: font.medium, fontSize: 12, color: colors.mutedOnDark },
  spotFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.12)',
    paddingTop: 14,
  },
  tripCard: { backgroundColor: '#fff', borderRadius: radius.lg, overflow: 'hidden', ...shadow.card },
  cover: { padding: 16, minHeight: 140, justifyContent: 'flex-end', gap: 6, overflow: 'hidden' },
  coverTitle: { fontFamily: font.extrabold, fontSize: 21, lineHeight: 26, color: '#fff', letterSpacing: -0.4 },
  coverSub: { fontFamily: font.medium, fontSize: 13, color: 'rgba(255,255,255,0.88)' },
  tripBody: { flexDirection: 'row', alignItems: 'center', padding: 14, gap: 8 },
  tripName: { fontFamily: font.bold, fontSize: 15, color: colors.ink },
  swatch: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  fab: { position: 'absolute', right: 20 },
  fabInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.accent,
    borderRadius: 99,
    paddingHorizontal: 20,
    height: 56,
    ...shadow.raised,
  },
});
