import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/icon';
import { Logo, motifFor, PaperPlane, TripMotif } from '@/components/brand';
import { TopBar } from '@/components/top-bar';
import { AvatarStack, Button, ErrorState, IconButton, Skeleton } from '@/components/ui';
import { CalendarTab } from '@/features/trip/calendar';
import { Editors } from '@/features/trip/editors';
import { MapTab } from '@/features/trip/map-tab';
import { MembersTab } from '@/features/trip/members';
import { OverviewTab } from '@/features/trip/overview';
import { SplitTab } from '@/features/trip/split';
import { TripProvider, useTrip, type TripTab } from '@/features/trip/trip-context';
import { formatDateRange, tripStatusLine } from '@/lib/format';
import { colors, coverTheme, font, palette, radius, shadow } from '@/lib/theme';

const TABS: { key: TripTab; label: string; icon: IconName }[] = [
  { key: 'overview', label: 'Tổng quan', icon: 'chart' },
  { key: 'calendar', label: 'Lịch', icon: 'calendar' },
  { key: 'split', label: 'Chia tiền', icon: 'wallet' },
  { key: 'map', label: 'Bản đồ', icon: 'mapPin' },
  { key: 'members', label: 'Nhóm', icon: 'users' },
];
const isTab = (v: unknown): v is TripTab => TABS.some((t) => t.key === v);

export default function TripScreen() {
  const { id, tab } = useLocalSearchParams<{ id: string; tab?: string }>();
  const onTabChange = useCallback((t: TripTab) => router.setParams({ tab: t === 'overview' ? undefined : t }), []);
  return (
    <TripProvider
      key={id}
      tripId={id}
      initialTab={isTab(tab) ? tab : 'overview'}
      onTabChange={onTabChange}
      fallback={({ status, message, retry }) =>
        status === 'loading' ? (
          <View style={{ flex: 1, backgroundColor: colors.bg }}>
            <TopBar />
            <View style={styles.static}>
              <Skeleton width="60%" height={30} />
              <Skeleton height={150} r={radius.xl} />
              <Skeleton height={70} r={radius.lg} />
              <Skeleton height={200} r={radius.lg} />
            </View>
          </View>
        ) : (
          <View style={{ flex: 1, backgroundColor: colors.bg }}>
            <TopBar title="Chuyến đi" />
            <View style={styles.static}>
              <ErrorState
                message={message ?? 'Không tìm thấy chuyến đi, hoặc bạn không còn là thành viên.'}
                onRetry={status === 'error' ? retry : undefined}
              />
              <Button title="Về danh sách chuyến đi" kind="secondary" onPress={() => router.replace('/')} />
            </View>
          </View>
        )
      }>
      <TripShell />
    </TripProvider>
  );
}

function TripShell() {
  const t = useTrip();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const wide = width >= 900;
  const [refreshing, setRefreshing] = useState(false);

  // Coming back from "edit trip": refresh.
  const first = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (first.current) {
        first.current = false;
        return;
      }
      t.reload().catch(() => {});
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  const content: Record<TripTab, ReactNode> = {
    overview: <OverviewTab />,
    calendar: <CalendarTab />,
    split: <SplitTab />,
    map: <MapTab />,
    members: <MembersTab />,
  };
  const navH = wide ? 0 : 64 + insets.bottom;

  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.bg }}>
      {wide ? <Sidebar /> : null}
      <View style={{ flex: 1 }}>
        {!wide ? <PhoneTopBar /> : null}
        {t.tab === 'map' ? (
          <View style={{ flex: 1, marginBottom: navH }}>
            <MapTab />
          </View>
        ) : (
          <ScrollView
            key={t.tab}
            contentContainerStyle={[
              styles.container,
              { paddingBottom: navH + 32, paddingTop: wide ? 28 + insets.top : 4 },
            ]}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                tintColor={colors.ink}
                onRefresh={async () => {
                  setRefreshing(true);
                  await t.reload().catch(() => {});
                  setRefreshing(false);
                }}
              />
            }>
            <Animated.View entering={FadeIn.duration(220)}>{content[t.tab]}</Animated.View>
          </ScrollView>
        )}
        {!wide ? <BottomNav /> : null}
      </View>
      <Editors />
    </View>
  );
}

function PhoneTopBar() {
  const t = useTrip();
  const people = t.members.map((m) => ({ id: m.user_id, name: m.profile?.display_name ?? '?' }));
  return (
    <TopBar
      title={t.tab === 'overview' ? '' : t.trip.name}
      right={
        t.tab === 'members' ? null : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Nhóm"
            onPress={() => t.setTab('members')}
            style={styles.groupBtn}>
            <AvatarStack people={people} size={26} ring="#fff" max={3} />
          </Pressable>
        )
      }
    />
  );
}

function BottomNav() {
  const t = useTrip();
  const insets = useSafeAreaInsets();
  const left = TABS.slice(0, 2);
  const right = TABS.slice(2, 4);
  const item = (x: (typeof TABS)[number]) => {
    const on = t.tab === x.key;
    return (
      <Pressable
        key={x.key}
        accessibilityRole="tab"
        accessibilityState={{ selected: on }}
        onPress={() => t.setTab(x.key)}
        style={styles.navItem}>
        <Icon name={x.icon} size={22} color={on ? palette.purple : '#9C99B5'} strokeWidth={on ? 2.3 : 2} />
        <Text
          style={[styles.navText, { color: on ? palette.purple : '#9C99B5' }, on && { fontFamily: font.extrabold }]}>
          {x.label}
        </Text>
      </Pressable>
    );
  };
  return (
    <View style={[styles.nav, { height: 64 + insets.bottom, paddingBottom: insets.bottom }]}>
      {left.map(item)}
      {t.canEdit ? (
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Thêm khoản chi"
            onPress={() => t.openEditor({ kind: 'expense' })}
            style={({ pressed }) => [styles.fab, pressed && { transform: [{ rotate: '-6deg' }, { scale: 0.94 }] }]}>
            <Icon name="plus" size={28} color={colors.ink} strokeWidth={2.8} />
          </Pressable>
        </View>
      ) : null}
      {right.map(item)}
    </View>
  );
}

function Sidebar() {
  const t = useTrip();
  const insets = useSafeAreaInsets();
  const { trip } = t;
  const c = coverTheme(trip.cover_color);
  return (
    <View style={[styles.side, { paddingTop: 16 + insets.top }]}>
      <Pressable accessibilityRole="link" accessibilityLabel="Trang chủ" onPress={() => router.replace('/')}>
        <Logo size={34} />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        style={styles.backRow}>
        <Icon name="arrowLeft" size={18} color={colors.muted} />
        <Text style={{ fontFamily: font.semibold, fontSize: 13, color: colors.muted }}>Tất cả chuyến đi</Text>
      </Pressable>
      <View style={styles.sideCover}>
        <View style={{ height: 64 }}>
          <TripMotif
            motif={motifFor(trip.destination)}
            light={c.light}
            main={c.main}
            sun={c.sun}
            width="100%"
            height={64}
          />
          <PaperPlane size={18} color={c.dark} style={{ position: 'absolute', left: 12, top: 10 }} />
        </View>
        <View style={{ padding: 14, paddingTop: 10, gap: 2, backgroundColor: palette.purple }}>
          <Text style={styles.sideStatus}>{tripStatusLine(trip.start_date, trip.end_date)}</Text>
          <Text style={styles.sideName} numberOfLines={2}>
            {trip.name}
          </Text>
          <Text style={styles.sideDates}>{formatDateRange(trip.start_date, trip.end_date)}</Text>
        </View>
      </View>
      <View style={{ gap: 4 }}>
        {TABS.map((x) => {
          const on = t.tab === x.key;
          return (
            <Pressable
              key={x.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              onPress={() => t.setTab(x.key)}
              style={({ hovered }) => [
                styles.sideItem,
                on ? styles.sideItemOn : hovered ? { backgroundColor: colors.bg } : null,
              ]}>
              <Icon name={x.icon} size={20} color={on ? '#fff' : colors.inkSoft} />
              <Text style={[styles.sideText, on && { color: '#fff' }]}>{x.label}</Text>
              {x.key === 'members' ? (
                <Text style={[styles.sideCount, on && { color: '#fff' }]}>{t.members.length}</Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>
      {t.canEdit ? (
        <View style={{ gap: 8, marginTop: 'auto' }}>
          <Button title="Thêm khoản chi" icon="plus" onPress={() => t.openEditor({ kind: 'expense' })} />
          <Button
            title="Lên kế hoạch"
            icon="calendar"
            kind="secondary"
            onPress={() => t.openEditor({ kind: 'activity' })}
          />
        </View>
      ) : null}
      {t.canEdit ? (
        <IconButton
          icon="settings"
          label="Sửa thông tin chuyến"
          bg={colors.bg}
          size={40}
          onPress={() => router.push({ pathname: '/trips/new', params: { id: trip.id } })}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  static: { width: '100%', maxWidth: 760, alignSelf: 'center', padding: 20, gap: 16 },
  container: { width: '100%', maxWidth: 780, alignSelf: 'center', paddingHorizontal: 20 },
  groupBtn: { backgroundColor: '#fff', borderRadius: 99, paddingVertical: 5, paddingHorizontal: 8, ...shadow.card },
  nav: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: '#ECEAF5',
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingTop: 8,
  },
  navItem: { flex: 1, alignItems: 'center', gap: 3, minHeight: 48 },
  navText: { fontFamily: font.bold, fontSize: 11 },
  fab: {
    width: 58,
    height: 58,
    marginTop: -28,
    borderRadius: 20,
    backgroundColor: palette.coral,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '-6deg' }],
    ...shadow.coral,
  },
  side: {
    width: 268,
    backgroundColor: '#fff',
    borderRightWidth: 1,
    borderRightColor: colors.line,
    paddingHorizontal: 16,
    paddingBottom: 20,
    gap: 16,
  },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 32 },
  sideCover: { borderRadius: radius.lg, overflow: 'hidden', ...shadow.purple },
  sideStatus: { fontFamily: font.extrabold, fontSize: 11, letterSpacing: 0.4, color: palette.purpleMist },
  sideName: { fontFamily: font.extrabold, fontSize: 20, lineHeight: 25, color: '#fff' },
  sideDates: { fontFamily: font.semibold, fontSize: 12, color: 'rgba(255,255,255,0.9)' },
  sideItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 46,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  sideItemOn: { backgroundColor: palette.purple },
  sideText: { flex: 1, fontFamily: font.bold, fontSize: 14, color: colors.inkSoft },
  sideCount: { fontFamily: font.bold, fontSize: 12, color: colors.muted },
});
