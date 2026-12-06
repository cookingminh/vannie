import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/icon';
import { Logo, motifFor, TripMotif } from '@/components/brand';
import { TopBar } from '@/components/top-bar';
import { AvatarStack, Button, ErrorState, IconButton, Skeleton } from '@/components/ui';
import { AddMenu } from '@/features/trip/add-menu';
import { CalendarTab } from '@/features/trip/calendar';
import { Editors } from '@/features/trip/editors';
import { MapTab } from '@/features/trip/map-tab';
import { MembersTab } from '@/features/trip/members';
import { OverviewTab } from '@/features/trip/overview';
import { SplitTab } from '@/features/trip/split';
import { TripProvider, useTrip, type TripTab } from '@/features/trip/trip-context';
import { formatDateRange, tripStatusLine } from '@/lib/format';
import { usePref } from '@/lib/prefs';
import { colors, coverTheme, font, palette, radius, shadow } from '@/lib/theme';

const TABS: { key: TripTab; label: string; icon: IconName }[] = [
  { key: 'overview', label: 'Tổng quan', icon: 'chart' },
  { key: 'calendar', label: 'Lịch trình', icon: 'calendar' },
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
  const [mapOpen, setMapOpen] = usePref<boolean>('splitMap', true);

  // Desktop: press N anywhere (outside a text field) to log a purchase.
  const editorOpen = !!t.editor;
  useEffect(() => {
    if (Platform.OS !== 'web' || !t.canEdit || editorOpen) return;
    const onKey = (ev: KeyboardEvent) => {
      const el = ev.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      if (ev.key === 'n' || ev.key === 'N') {
        ev.preventDefault();
        t.openEditor({ kind: 'expense', now: true });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editorOpen, t.canEdit]);

  // Arrived from "Ghi chi tiêu" on the home screen: open the log sheet straight away.
  const { log } = useLocalSearchParams<{ log?: string }>();
  useEffect(() => {
    if (log !== 'now' || !t.canEdit) return;
    t.openEditor({ kind: 'expense', now: true });
    router.setParams({ log: undefined });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [log]);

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
  // Wide screens: the plan and the map live side by side on one page.
  const plan = wide && (t.tab === 'calendar' || t.tab === 'map');

  const scroller = (
    <ScrollView
      key={t.tab}
      contentContainerStyle={[styles.container, { paddingBottom: navH + 32, paddingTop: wide ? 24 : 4 }]}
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
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {wide ? <TopNav /> : <PhoneTopBar />}
      {plan ? (
        <View style={[styles.split, !mapOpen && { justifyContent: 'center' }]}>
          <View style={[styles.splitLeft, !mapOpen && { maxWidth: 1180 }]}>
            <ScrollView contentContainerStyle={styles.splitScroll} showsVerticalScrollIndicator={false}>
              <CalendarTab />
            </ScrollView>
          </View>
          {mapOpen ? (
            <Animated.View entering={FadeIn.duration(220)} style={styles.splitMap}>
              <MapTab onCollapse={() => setMapOpen(false)} />
            </Animated.View>
          ) : (
            <MapRail onOpen={() => setMapOpen(true)} />
          )}
        </View>
      ) : t.tab === 'map' ? (
        <View style={{ flex: 1, marginBottom: navH }}>
          <MapTab />
        </View>
      ) : (
        scroller
      )}
      {!wide ? <BottomNav /> : null}
      <Editors />
    </View>
  );
}

/** The folded map: a slim strip that gives the plan the whole width. */
function MapRail({ onOpen }: { onOpen: () => void }) {
  const t = useTrip();
  const pins = t.places.length;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Mở bản đồ"
      onPress={onOpen}
      style={({ hovered, pressed }) => [
        styles.mapRail,
        hovered && { backgroundColor: '#DCE9D6' },
        pressed && { transform: [{ scale: 0.98 }] },
      ]}>
      <View style={styles.mapRailIcon}>
        <Icon name="mapPin" size={18} color={palette.purple} strokeWidth={2.4} />
      </View>
      <Text style={styles.mapRailText}>Bản đồ</Text>
      <View style={styles.mapRailCount}>
        <Text style={styles.mapRailCountText}>{pins}</Text>
      </View>
      <View style={{ flex: 1 }} />
      <Icon name="chevronLeft" size={18} color={colors.muted} />
    </Pressable>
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
  const [menu, setMenu] = useState(false);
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
            accessibilityLabel="Thêm: ghi chi tiêu, lên kế hoạch"
            onPress={() => setMenu(true)}
            style={({ pressed }) => [styles.fab, pressed && { transform: [{ rotate: '-6deg' }, { scale: 0.94 }] }]}>
            <Icon name="plus" size={28} color={colors.ink} strokeWidth={2.8} />
          </Pressable>
        </View>
      ) : null}
      {right.map(item)}
      <AddMenu open={menu} onClose={() => setMenu(false)} anchor={{ bottom: 64 + insets.bottom + 16 }} />
    </View>
  );
}

const WIDE_TABS: { key: TripTab; label: string; icon: IconName }[] = [
  { key: 'overview', label: 'Tổng quan', icon: 'chart' },
  { key: 'calendar', label: 'Lịch trình', icon: 'calendar' },
  { key: 'split', label: 'Chia tiền', icon: 'wallet' },
  { key: 'members', label: 'Nhóm', icon: 'users' },
];

function TopNav() {
  const t = useTrip();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { trip } = t;
  const c = coverTheme(trip.cover_color);
  const roomy = width >= 1180;
  const people = t.members.map((m) => ({ id: m.user_id, name: m.profile?.display_name ?? '?' }));
  const active = t.tab === 'map' ? 'calendar' : t.tab;
  const [menu, setMenu] = useState(false);
  return (
    <View style={[styles.top, { paddingTop: insets.top }]}>
      <View style={styles.topLeft}>
        <Pressable accessibilityRole="link" accessibilityLabel="Trang chủ" onPress={() => router.replace('/')}>
          <Logo size={30} />
        </Pressable>
        <View style={styles.topDivider} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Tất cả chuyến đi"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          style={({ hovered }) => [styles.topBack, hovered && { backgroundColor: colors.bg }]}>
          <Icon name="arrowLeft" size={18} color={colors.inkSoft} />
        </Pressable>
        <View style={styles.topCover}>
          <TripMotif
            motif={motifFor(trip.destination)}
            light={c.light}
            main={c.main}
            sun={c.sun}
            width={40}
            height={40}
          />
        </View>
        <View style={{ minWidth: 0, flexShrink: 1 }}>
          <Text style={styles.topName} numberOfLines={1}>
            {trip.name}
          </Text>
          <Text style={styles.topStatus} numberOfLines={1}>
            {tripStatusLine(trip.start_date, trip.end_date)} · {formatDateRange(trip.start_date, trip.end_date)}
          </Text>
        </View>
      </View>

      <View style={styles.tabs}>
        {WIDE_TABS.map((x) => {
          const on = active === x.key;
          return (
            <Pressable
              key={x.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              onPress={() => t.setTab(x.key)}
              style={({ hovered }) => [styles.tab, on ? styles.tabOn : hovered ? { backgroundColor: '#fff' } : null]}>
              <Icon name={x.icon} size={17} color={on ? '#fff' : colors.inkSoft} strokeWidth={on ? 2.4 : 2} />
              {roomy || on ? <Text style={[styles.tabText, on && { color: '#fff' }]}>{x.label}</Text> : null}
              {x.key === 'members' && !on ? <Text style={styles.tabCount}>{t.members.length}</Text> : null}
            </Pressable>
          );
        })}
      </View>

      <View style={styles.topRight}>
        <Pressable accessibilityRole="button" accessibilityLabel="Nhóm" onPress={() => t.setTab('members')}>
          <AvatarStack people={people} size={30} ring="#fff" max={4} />
        </Pressable>
        {t.canEdit ? <Button title="Thêm" icon="plus" kind="coral" size="sm" onPress={() => setMenu(true)} /> : null}
        {t.canEdit ? (
          <IconButton
            icon="settings"
            label="Sửa thông tin chuyến"
            bg={colors.bg}
            size={38}
            onPress={() => router.push({ pathname: '/trips/new', params: { id: trip.id } })}
          />
        ) : null}
      </View>
      <AddMenu open={menu} onClose={() => setMenu(false)} anchor={{ top: insets.top + 64, right: 66 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  static: { width: '100%', maxWidth: 760, alignSelf: 'center', padding: 20, gap: 16 },
  container: { width: '100%', maxWidth: 1180, alignSelf: 'center', paddingHorizontal: 24 },
  groupBtn: { backgroundColor: '#fff', borderRadius: 99, paddingVertical: 5, paddingHorizontal: 8, ...shadow.card },
  nav: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: '#EFE7DB',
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
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    minHeight: 68,
    paddingHorizontal: 20,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    zIndex: 10,
  },
  topLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minWidth: 0 },
  topDivider: { width: 1, height: 28, backgroundColor: colors.line },
  topBack: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  topCover: { width: 40, height: 40, borderRadius: 12, overflow: 'hidden' },
  topName: { fontFamily: font.extrabold, fontSize: 15, color: colors.ink },
  topStatus: { fontFamily: font.semibold, fontSize: 12, color: colors.muted },
  tabs: { flexDirection: 'row', gap: 4, backgroundColor: colors.bg, borderRadius: 16, padding: 4 },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 12,
  },
  tabOn: { backgroundColor: palette.purple, boxShadow: '0 6px 14px rgba(91,61,245,0.32)' },
  tabText: { fontFamily: font.bold, fontSize: 14, color: colors.inkSoft },
  tabCount: { fontFamily: font.bold, fontSize: 11, color: colors.muted },
  topRight: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 12 },
  split: { flex: 1, flexDirection: 'row', gap: 16, padding: 16, paddingBottom: 16 },
  splitLeft: { flex: 1, minWidth: 460, maxWidth: 780 },
  splitScroll: { paddingBottom: 40, paddingHorizontal: 4, paddingTop: 4 },
  mapRail: {
    width: 64,
    borderRadius: 24,
    backgroundColor: '#E4EDE0',
    alignItems: 'center',
    paddingVertical: 16,
    gap: 10,
    ...shadow.card,
  },
  mapRailIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mapRailText: {
    fontFamily: font.bold,
    fontSize: 12,
    color: colors.ink,
  },
  mapRailCount: {
    minWidth: 24,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 6,
    backgroundColor: palette.purple,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mapRailCountText: { fontFamily: font.extrabold, fontSize: 11, color: '#fff' },
  splitMap: {
    flex: 1.05,
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: '#E4EDE0',
    ...shadow.card,
  },
});
