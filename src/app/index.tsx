import { Link, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar, Banner, Button, Card, Field, T } from '@/components/ui';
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
import { confirmAction } from '@/lib/confirm';
import { formatDateRange, formatMoney, friendlyError, phaseLabel, roleLabel, tripPhase } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { colors, font, radius } from '@/lib/theme';
import type { PendingInvite, Profile } from '@/lib/types';

export default function Home() {
  const { session } = useAuth();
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
      setTrips((prev) => prev ?? []);
    }
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  async function onAccept(inv: PendingInvite) {
    setBusyInvite(inv.invite_id);
    try {
      const tripId = await acceptInvite(inv.invite_id);
      await load();
      router.push({ pathname: '/trips/[id]', params: { id: tripId } });
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusyInvite(null);
    }
  }

  async function onDecline(inv: PendingInvite) {
    if (!(await confirmAction('Từ chối lời mời?', `Bạn sẽ không tham gia "${inv.trip_name}".`, 'Từ chối'))) return;
    setBusyInvite(inv.invite_id);
    try {
      await declineInvite(inv.invite_id);
      await load();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusyInvite(null);
    }
  }

  async function onJoin() {
    setCodeError(null);
    setJoining(true);
    try {
      const tripId = await joinByCode(code);
      setCode('');
      router.push({ pathname: '/trips/[id]', params: { id: tripId } });
    } catch (e) {
      setCodeError(friendlyError(e));
    } finally {
      setJoining(false);
    }
  }

  async function signOut() {
    if (await confirmAction('Đăng xuất?', 'Bạn có thể đăng nhập lại bất cứ lúc nào.', 'Đăng xuất')) {
      await supabase.auth.signOut();
    }
  }

  const name = profile?.display_name || session?.user.email || '';

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'left', 'right']}>
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
        <View style={styles.header}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T variant="eyebrow">Xin chào{name ? `, ${name}` : ''}</T>
            <T variant="h1">Chuyến đi của bạn</T>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Đăng xuất" onPress={signOut} hitSlop={8}>
            <Avatar id={userId} name={name || '?'} size={40} />
          </Pressable>
        </View>

        {error ? <Banner tone="red">{error}</Banner> : null}

        {invites.length > 0 ? (
          <View style={{ gap: 10 }}>
            <T variant="h2">Lời mời ({invites.length})</T>
            {invites.map((inv) => (
              <Card key={inv.invite_id} style={{ borderLeftWidth: 0 }}>
                <View
                  style={{
                    flexDirection: 'row',
                    gap: 12,
                    alignItems: 'center',
                  }}>
                  <View style={[styles.swatch, { backgroundColor: inv.cover_color }]} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T style={styles.tripName}>{inv.trip_name}</T>
                    <T variant="small">
                      {inv.invited_by_name} mời bạn làm {roleLabel[inv.role].toLowerCase()} ·{' '}
                      {formatDateRange(inv.start_date, inv.end_date)}
                    </T>
                  </View>
                </View>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button
                    title="Tham gia"
                    style={{ flex: 1 }}
                    loading={busyInvite === inv.invite_id}
                    onPress={() => onAccept(inv)}
                  />
                  <Button
                    title="Từ chối"
                    kind="secondary"
                    style={{ flex: 1 }}
                    disabled={busyInvite === inv.invite_id}
                    onPress={() => onDecline(inv)}
                  />
                </View>
              </Card>
            ))}
          </View>
        ) : null}

        <Link href="/trips/new" asChild>
          <Button title="+ Tạo chuyến đi mới" kind="dark" />
        </Link>

        {trips === null ? (
          <T variant="eyebrow">Đang tải…</T>
        ) : trips.length === 0 ? (
          <Card style={{ alignItems: 'center', paddingVertical: 28 }}>
            <T style={styles.tripName}>Chưa có chuyến đi nào</T>
            <T variant="eyebrow" style={{ textAlign: 'center' }}>
              Tạo chuyến đầu tiên rồi mời cả nhóm, hoặc nhập mã tham gia bạn bè gửi cho bạn.
            </T>
          </Card>
        ) : (
          <View style={styles.grid}>
            {trips.map((t) => (
              <TripCard key={t.id} trip={t} />
            ))}
          </View>
        )}

        <Card>
          <T variant="h2">Có mã tham gia?</T>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}>
              <Field
                label="Mã 8 ký tự"
                value={code}
                onChangeText={(t) => setCode(t.toUpperCase())}
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={8}
                placeholder="VD: 7F3A9C21"
                onSubmitEditing={onJoin}
              />
            </View>
            <Button
              title="Vào nhóm"
              kind="secondary"
              onPress={onJoin}
              loading={joining}
              disabled={code.trim().length < 8}
            />
          </View>
          {codeError ? (
            <T variant="small" style={{ color: colors.red }}>
              {codeError}
            </T>
          ) : null}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

function TripCard({ trip }: { trip: TripWithMembers }) {
  const phase = tripPhase(trip.start_date, trip.end_date);
  const members = trip.members ?? [];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Mở chuyến ${trip.name}`}
      onPress={() => router.push({ pathname: '/trips/[id]', params: { id: trip.id } })}
      style={({ pressed }) => [styles.tripCard, pressed && { transform: [{ scale: 0.98 }] }]}>
      <View style={[styles.cover, { backgroundColor: trip.cover_color }]}>
        <T style={styles.phase}>{phaseLabel[phase]}</T>
        <T style={styles.coverTitle} numberOfLines={2}>
          {trip.name}
        </T>
        {trip.destination ? <T style={styles.coverSub}>{trip.destination}</T> : null}
      </View>
      <View style={styles.tripBody}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T variant="label">{formatDateRange(trip.start_date, trip.end_date)}</T>
          <T variant="small">
            {members.length} người
            {trip.budget_total ? ` · ngân sách ${formatMoney(trip.budget_total, trip.currency)}` : ''}
          </T>
        </View>
        <View style={{ flexDirection: 'row', paddingLeft: 8 }}>
          {members.slice(0, 4).map((m) => (
            <View key={m.user_id} style={{ marginLeft: -8 }}>
              <Avatar id={m.user_id} name={m.profile?.display_name ?? '?'} size={28} ring="#fff" />
            </View>
          ))}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    maxWidth: 960,
    alignSelf: 'center',
    padding: 20,
    paddingBottom: 48,
    gap: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 4,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  tripCard: {
    flexGrow: 1,
    flexBasis: 280,
    backgroundColor: '#fff',
    borderRadius: radius.lg,
    overflow: 'hidden',
    shadowColor: colors.ink,
    shadowOpacity: 0.06,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  cover: { padding: 18, minHeight: 120, justifyContent: 'flex-end', gap: 2 },
  phase: {
    position: 'absolute',
    top: 14,
    left: 18,
    fontFamily: font.bold,
    fontSize: 11,
    color: '#fff',
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 99,
    overflow: 'hidden',
  },
  coverTitle: {
    fontFamily: font.extrabold,
    fontSize: 22,
    color: '#fff',
    letterSpacing: -0.4,
  },
  coverSub: {
    fontFamily: font.medium,
    fontSize: 13,
    color: 'rgba(255,255,255,0.85)',
  },
  tripBody: { flexDirection: 'row', alignItems: 'center', padding: 14, gap: 8 },
  tripName: { fontFamily: font.bold, fontSize: 15, color: colors.ink },
  swatch: { width: 40, height: 40, borderRadius: 12 },
});
