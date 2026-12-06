import { router } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type PointerEvent as RNPointerEvent,
  type ViewStyle,
} from 'react-native';
import Animated, { FadeIn, FadeInDown, ZoomIn } from 'react-native-reanimated';

import { Glow } from '@/components/surface';
import { PaperPlane } from '@/components/brand';
import { Icon, type IconName } from '@/components/icon';
import { SuitcaseArt } from '@/components/illustrations';
import { Sheet } from '@/components/sheet';
import { Button, EmptyState } from '@/components/ui';
import { CATEGORIES, CATEGORY_ORDER } from '@/lib/categories';
import { addDays, dayLabel, dayShort, dow, fromMin, hhmm, monthLabel, nowMinutes, toMin, todayISO } from '@/lib/dates';
import { formatMoney, formatMoneyShort, parseISODate, toISODate } from '@/lib/format';
import { distanceM, formatDistance } from '@/lib/geo';
import { colors, font, palette, shadow } from '@/lib/theme';
import type { Activity, Category, Expense } from '@/lib/types';

import { PageTitle } from './bits';
import { JourneyView } from './journey';
import { TonightCard } from './stays';
import { activitiesOn, useTrip } from './trip-context';

type Mode = 'journey' | 'day' | 'week' | 'month';

const MODES: { value: Mode; label: string; icon: IconName }[] = [
  { value: 'journey', label: 'Hành trình', icon: 'route' },
  { value: 'day', label: 'Ngày', icon: 'clock' },
  { value: 'week', label: 'Tuần', icon: 'columns' },
  { value: 'month', label: 'Tháng', icon: 'calendar' },
];

const PX = 60; // px per hour in the day grid
const GUTTER = 52;
const FOLD = 30; // px for a folded run of empty hours

/** Brighter category colours for fills (the CATEGORIES colours are tuned for text). */
const VIVID: Record<Category, string> = {
  go: palette.sky,
  stay: palette.purple,
  eat: palette.coral,
  play: palette.mint,
  shop: palette.sun,
  other: '#9C99B5',
};
const vivid = (k: Category) => VIVID[k];

/** Keeps a side column in view while the long hour grid scrolls (web only). */
const STICKY = (Platform.OS === 'web' ? { position: 'sticky', top: 16 } : {}) as unknown as ViewStyle;

export function CalendarTab() {
  const t = useTrip();
  const [mode, setMode] = useState<Mode>('journey');
  const [day, setDay] = useState<string | null>(t.calendarDay);
  const [width, setWidth] = useState(0);
  const wide = width >= 700;

  if (t.days.length === 0 || !day) {
    return (
      <View style={{ gap: 16 }}>
        <PageTitle title="Lịch trình" />
        <EmptyState
          art={<SuitcaseArt size={110} />}
          title="Chọn ngày đi để lên lịch"
          body="Khi chuyến đi có ngày bắt đầu và kết thúc, bạn có thể xếp hoạt động theo giờ, xem theo ngày, tuần, tháng."
          action={
            t.canEdit ? (
              <Button
                title="Chọn ngày đi"
                icon="calendar"
                onPress={() => router.push({ pathname: '/trips/new', params: { id: t.trip.id } })}
              />
            ) : undefined
          }
        />
      </View>
    );
  }

  // The map highlights the day in focus: the open day in Day mode, a picked
  // column in Week mode, nothing in Journey and Month.
  const pickDay = (d: string) => {
    setDay(d);
    t.setFocusDay(d);
  };
  const openDay = (d: string) => {
    pickDay(d);
    setMode('day');
  };
  const changeMode = (m: Mode) => {
    setMode(m);
    if (m === 'day') t.setFocusDay(day);
    else if (m !== 'week') t.setFocusDay(null);
  };
  const first = t.days[0];
  const last = t.days[t.days.length - 1];

  return (
    <View style={{ gap: 16 }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <View style={[styles.header, wide && { flexDirection: 'row', alignItems: 'flex-end' }]}>
        <View style={{ flex: wide ? 1 : undefined, gap: 2 }}>
          <Text style={styles.h1}>Lịch trình</Text>
          <Text style={styles.h1Sub}>
            {t.days.length} ngày · {dayShort(first)} – {dayShort(last)} · {t.activities.length} hoạt động
          </Text>
        </View>
        <ModeSwitch value={mode} onChange={changeMode} wide={wide} />
      </View>
      {mode === 'journey' ? (
        <JourneyView onOpenDay={openDay} />
      ) : mode === 'day' ? (
        <DayView day={day} setDay={pickDay} wide={wide} />
      ) : mode === 'week' ? (
        <WeekView open={openDay} />
      ) : (
        <MonthView selected={day} open={openDay} wide={wide} />
      )}
    </View>
  );
}

function ModeSwitch({ value, onChange, wide }: { value: Mode; onChange: (m: Mode) => void; wide: boolean }) {
  return (
    <View style={[styles.switch, wide && { width: 470 }]}>
      {MODES.map((m) => {
        const on = m.value === value;
        return (
          <Pressable
            key={m.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(m.value)}
            style={({ pressed }) => [styles.switchItem, on && styles.switchOn, pressed && !on && { opacity: 0.7 }]}>
            {wide || on ? (
              <Icon name={m.icon} size={15} color={on ? '#fff' : colors.muted} strokeWidth={on ? 2.4 : 2} />
            ) : null}
            <Text numberOfLines={1} style={[styles.switchText, on && { color: '#fff' }]}>
              {m.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/* ------------------------------------------------------------------ helpers */

function useNow() {
  const [now, setNow] = useState(nowMinutes());
  useEffect(() => {
    const id = setInterval(() => setNow(nowMinutes()), 60000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** Everything the views need to know about one day. */
function useDayInfo() {
  const t = useTrip();
  return (d: string) => {
    const acts = activitiesOn(t.activities, d);
    const timed = acts.filter((a) => a.start_time);
    const exps = t.expenses.filter((e) => e.spent_on === d);
    const est = acts.reduce((s, a) => s + a.est_cost, 0);
    const spent = exps.reduce((s, e) => s + e.amount, 0);
    const lastTimed = [...timed]
      .sort((a, b) => (a.end_time ?? a.start_time!).localeCompare(b.end_time ?? b.start_time!))
      .pop();
    const span =
      timed[0] && lastTimed ? `${hhmm(timed[0].start_time)}–${hhmm(lastTimed.end_time ?? lastTimed.start_time)}` : null;
    const estBy: Partial<Record<Category, number>> = {};
    const spentBy: Partial<Record<Category, number>> = {};
    for (const a of acts) estBy[a.category] = (estBy[a.category] ?? 0) + a.est_cost;
    for (const e of exps) spentBy[e.category] = (spentBy[e.category] ?? 0) + e.amount;
    const places = [
      ...new Set(
        timed.map((a) => (a.place_id ? t.places.find((p) => p.id === a.place_id)?.name : null)).filter(Boolean),
      ),
    ] as string[];
    // The spending log: timed entries in order, then the rest.
    const log = [...exps].sort((a, b) => (a.spent_at ?? '99').localeCompare(b.spent_at ?? '99'));
    return { acts, timed, untimed: acts.filter((a) => !a.start_time), est, spent, span, estBy, spentBy, places, log };
  };
}
type DayInfo = ReturnType<ReturnType<typeof useDayInfo>>;

/** Side-by-side lanes for overlapping activities. */
function lanes(list: Activity[]) {
  const out: Record<string, { lane: number; n: number }> = {};
  let cluster: string[] = [];
  let end = -1;
  let lane: number[] = [];
  const flush = () => {
    const n = Math.max(1, ...cluster.map((id) => out[id].lane + 1));
    cluster.forEach((id) => (out[id].n = n));
    cluster = [];
    lane = [];
  };
  for (const a of list) {
    const s = toMin(a.start_time)!;
    const e = Math.max(toMin(a.end_time) ?? s + 60, s + 30);
    if (s >= end) flush();
    let l = lane.findIndex((x) => x <= s);
    if (l < 0) l = lane.length;
    lane[l] = e;
    end = Math.max(end, e);
    out[a.id] = { lane: l, n: 1 };
    cluster.push(a.id);
  }
  flush();
  return out;
}

function hourRange(acts: Activity[], h0 = 7, h1 = 22) {
  for (const a of acts) {
    const s = toMin(a.start_time);
    if (s == null) continue;
    const e = toMin(a.end_time) ?? s + 60;
    h0 = Math.min(h0, Math.floor(s / 60));
    h1 = Math.max(h1, Math.ceil(e / 60));
  }
  return { h0, h1: Math.min(h1, 24) };
}

/** A thin stacked bar of how a day's money splits by category. */
function CategoryMix({ by, height = 8 }: { by: Partial<Record<Category, number>>; height?: number }) {
  const total = CATEGORY_ORDER.reduce((s, k) => s + (by[k] ?? 0), 0);
  return (
    <View
      style={{
        flexDirection: 'row',
        height,
        borderRadius: height,
        overflow: 'hidden',
        backgroundColor: '#EFE7DB',
        gap: total ? 2 : 0,
      }}>
      {total
        ? CATEGORY_ORDER.filter((k) => by[k]).map((k) => (
            <View key={k} style={{ flex: by[k]!, backgroundColor: vivid(k) }} />
          ))
        : null}
    </View>
  );
}

function moneyTone(spent: number, est: number) {
  if (!spent)
    return {
      text: est ? `Dự kiến ${formatMoneyShort(est)}` : 'Chưa có chi phí',
      bg: palette.sunLight,
      fg: palette.sunDark,
    };
  if (!est) return { text: `Đã chi ${formatMoneyShort(spent)}`, bg: palette.purpleLight, fg: palette.purpleDark };
  const d = spent - est;
  return d > 0
    ? { text: `Vượt ${formatMoneyShort(d)}`, bg: palette.coralLight, fg: palette.coralDark }
    : { text: `Dưới dự kiến ${formatMoneyShort(-d)}`, bg: palette.mintLight, fg: palette.mintDark };
}

/* ------------------------------------------------------------------ day */

function DayView({ day, setDay, wide }: { day: string; setDay: (d: string) => void; wide: boolean }) {
  const t = useTrip();
  const info = useDayInfo();
  const today = todayISO();
  const now = useNow();
  const d = info(day);
  const idx = t.days.indexOf(day);

  const nextUp = day === today ? <NextUp timed={d.timed} now={now} /> : null;
  const grid = <HourGrid day={day} timed={d.timed} now={now} />;
  const mix = <MixCard estBy={d.estBy} spentBy={d.spentBy} />;
  const untimed = d.untimed.length ? <UntimedCard list={d.untimed} /> : null;

  return (
    <Animated.View entering={FadeIn.duration(250)} style={{ gap: 14 }}>
      <DayStrip days={t.days} selected={day} today={today} onPick={setDay} />
      <View style={{ gap: 14 }}>
        <DayHero
          day={day}
          index={idx}
          count={t.days.length}
          info={d}
          today={today}
          onPrev={idx > 0 ? () => setDay(t.days[idx - 1]) : undefined}
          onNext={idx < t.days.length - 1 ? () => setDay(t.days[idx + 1]) : undefined}
          wide={wide}
        />
        <TonightCard day={day} />
        {wide ? (
          <View style={{ flexDirection: 'row', gap: 14, alignItems: 'flex-start' }}>
            <View style={{ flex: 1.65, minWidth: 0 }}>{grid}</View>
            <View style={[{ flex: 1, minWidth: 0, gap: 14 }, STICKY]}>
              {nextUp}
              {untimed}
              {mix}
            </View>
          </View>
        ) : (
          <>
            {nextUp}
            {grid}
            {untimed}
            {mix}
          </>
        )}
      </View>
    </Animated.View>
  );
}

function DayStrip({
  days,
  selected,
  today,
  onPick,
}: {
  days: string[];
  selected: string;
  today: string;
  onPick: (d: string) => void;
}) {
  const t = useTrip();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ flexGrow: 1, gap: 8, paddingTop: 8, paddingBottom: 6, paddingHorizontal: 2 }}>
      {days.map((d, i) => {
        const on = d === selected;
        const isToday = d === today;
        const acts = activitiesOn(t.activities, d);
        return (
          <Pressable
            key={d}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={dayLabel(d)}
            onPress={() => onPick(d)}
            style={({ pressed }) => [
              styles.ticket,
              on && styles.ticketOn,
              pressed && { transform: [{ scale: 0.96 }] },
            ]}>
            {isToday ? (
              <View style={[styles.todayFlag, on && { backgroundColor: palette.sun }]}>
                <Text style={[styles.todayFlagText, on && { color: palette.sunDark }]}>Hôm nay</Text>
              </View>
            ) : null}
            <Text style={[styles.ticketDay, on && { color: '#E4DEFF' }]}>Ngày {i + 1}</Text>
            <Text style={[styles.ticketNum, on && { color: '#fff' }]}>{parseISODate(d).getDate()}</Text>
            <Text style={[styles.ticketDow, on && { color: '#fff' }]}>{dow(d)}</Text>
            <View style={styles.ticketDots}>
              {acts.slice(0, 5).map((a) => (
                <View key={a.id} style={[styles.ticketDot, { backgroundColor: on ? '#fff' : vivid(a.category) }]} />
              ))}
              {acts.length === 0 ? (
                <View style={[styles.ticketDot, { backgroundColor: on ? '#ffffff66' : '#D6D3E6' }]} />
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function DayHero({
  day,
  index,
  count,
  info,
  today,
  onPrev,
  onNext,
  wide,
}: {
  day: string;
  index: number;
  count: number;
  wide: boolean;
  info: DayInfo;
  today: string;
  onPrev?: () => void;
  onNext?: () => void;
}) {
  const r = info.est ? info.spent / info.est : 0;
  const over = info.est > 0 && info.spent > info.est;
  const tone = moneyTone(info.spent, info.est);
  const when = day === today ? 'Hôm nay' : day < today ? 'Đã đi' : 'Sắp tới';
  return (
    <View style={styles.hero}>
      <Glow />
      <View style={styles.heroSun} />
      <View style={styles.heroDot} />
      {wide ? (
        <PaperPlane size={20} color="#fff" trailColor="#fff" style={{ position: 'absolute', right: 112, top: 22 }} />
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={styles.heroEyebrow}>
              Ngày {index + 1}/{count}
            </Text>
            <View style={[styles.heroWhen, day === today && { backgroundColor: palette.sun }]}>
              <Text style={[styles.heroWhenText, day === today && { color: palette.sunDark }]}>{when}</Text>
            </View>
          </View>
          <Text style={styles.heroTitle}>{dayLabel(day)}</Text>
          <Text style={styles.heroRoute} numberOfLines={2}>
            {info.places.length ? info.places.slice(0, 4).join('  ›  ') : 'Chưa có địa điểm nào trong ngày'}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 6, zIndex: 2 }}>
          <HeroArrow icon="chevronLeft" label="Ngày trước" onPress={onPrev} />
          <HeroArrow icon="chevronRight" label="Ngày sau" onPress={onNext} />
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <HeroStat label="Đi · về" value={info.span ?? '—'} grow={1.7} />
        <HeroStat label="Hoạt động" value={String(info.acts.length)} />
        <HeroStat label="Đã chi" value={formatMoneyShort(info.spent)} />
      </View>
      <View style={{ gap: 8 }}>
        <View style={styles.heroTrack}>
          <View
            style={[
              styles.heroFill,
              { width: `${Math.min(100, r * 100)}%`, backgroundColor: over ? palette.coral : palette.sun },
            ]}
          />
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <Text style={styles.heroSmall}>
            {formatMoneyShort(info.spent)} / {formatMoneyShort(info.est)} dự kiến
          </Text>
          <View style={[styles.chip, { backgroundColor: tone.bg }]}>
            <Text style={[styles.chipText, { color: tone.fg }]}>{tone.text}</Text>
          </View>
        </View>
      </View>
    </View>
  );
}

function HeroArrow({ icon, label, onPress }: { icon: IconName; label: string; onPress?: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [
        styles.heroArrow,
        !onPress && { opacity: 0.35 },
        pressed && { backgroundColor: 'rgba(255,255,255,0.32)' },
      ]}>
      <Icon name={icon} size={18} color="#fff" strokeWidth={2.6} />
    </Pressable>
  );
}

function HeroStat({ label, value, grow }: { label: string; value: string; grow?: number }) {
  return (
    <View style={[styles.heroStat, grow ? { flex: grow } : null]}>
      <Text style={styles.heroStatLabel} numberOfLines={1}>
        {label}
      </Text>
      <Text style={styles.heroStatValue} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

function NextUp({ timed, now }: { timed: Activity[]; now: number }) {
  const t = useTrip();
  const live = timed.find((a) => {
    const s = toMin(a.start_time)!;
    const e = toMin(a.end_time) ?? s + 60;
    return now >= s && now < e;
  });
  const next = timed.find((a) => toMin(a.start_time)! > now);
  const a = live ?? next;
  if (!a) {
    if (!timed.length) return null;
    return (
      <View style={[styles.nextCard, { backgroundColor: palette.mintLight }]}>
        <View style={[styles.nextIcon, { backgroundColor: palette.mint }]}>
          <Icon name="moon" size={18} color="#fff" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.nextEyebrow, { color: palette.mintDark }]}>Xong lịch hôm nay</Text>
          <Text style={styles.nextTitle}>Nghỉ ngơi thôi, mai đi tiếp!</Text>
        </View>
      </View>
    );
  }
  const c = CATEGORIES[a.category];
  const place = a.place_id ? t.places.find((p) => p.id === a.place_id) : undefined;
  const wait = toMin(a.start_time)! - now;
  const wh = Math.floor(wait / 60);
  return (
    <View style={[styles.nextCard, { backgroundColor: live ? palette.coral : palette.coralLight }]}>
      <Pressable
        accessibilityRole="button"
        onPress={() => t.openEditor({ kind: 'activity', activity: a })}
        style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={[styles.nextIcon, { backgroundColor: live ? '#fff' : palette.coral }]}>
          <Icon name={c.icon} size={18} color={live ? palette.coral : '#fff'} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
          <Text style={[styles.nextEyebrow, live && { color: '#FFE8E1' }]}>
            {live ? 'Đang diễn ra' : `Tiếp theo · còn ${wh ? `${wh} giờ ` : ''}${wait % 60} phút`}
          </Text>
          <Text style={[styles.nextTitle, live && { color: '#fff' }]} numberOfLines={1}>
            {a.title}
          </Text>
          <Text style={[styles.nextSub, live && { color: '#FFE8E1' }]} numberOfLines={1}>
            {hhmm(a.start_time)}
            {a.end_time ? `–${hhmm(a.end_time)}` : ''}
            {place ? ` · ${place.name}` : ''}
          </Text>
        </View>
      </Pressable>
      {place ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Xem trên bản đồ"
          onPress={() => t.showPlace(place.id)}
          hitSlop={6}
          style={[styles.nextMap, live && { backgroundColor: 'rgba(255,255,255,0.22)' }]}>
          <Icon name="mapPin" size={16} color={live ? '#fff' : palette.coralDark} />
        </Pressable>
      ) : null}
    </View>
  );
}

function UntimedCard({ list }: { list: Activity[] }) {
  const t = useTrip();
  return (
    <View style={styles.card}>
      <View style={styles.cardHead}>
        <Text style={[styles.cardTitle, { flex: 1 }]}>Chưa xếp giờ</Text>
        <Text style={styles.cardCount}>{list.length}</Text>
      </View>
      <View style={{ gap: 8 }}>
        {list.map((a) => {
          const c = CATEGORIES[a.category];
          const actual = t.actualByActivity.get(a.id);
          return (
            <Pressable
              key={a.id}
              accessibilityRole="button"
              onPress={() => t.openEditor({ kind: 'activity', activity: a })}
              style={[styles.untimed, { backgroundColor: c.bg }]}>
              <View style={[styles.catChip, { backgroundColor: vivid(a.category) }]}>
                <Icon name={c.icon} size={13} color="#fff" />
              </View>
              <Text style={styles.untimedTitle} numberOfLines={1}>
                {a.title}
              </Text>
              <Text style={[styles.untimedMoney, { color: c.color }]}>
                {actual != null ? formatMoneyShort(actual) : a.est_cost ? `~${formatMoneyShort(a.est_cost)}` : ''}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function MixCard({
  estBy,
  spentBy,
}: {
  estBy: Partial<Record<Category, number>>;
  spentBy: Partial<Record<Category, number>>;
}) {
  const cats = CATEGORY_ORDER.filter((k) => estBy[k] || spentBy[k]);
  if (!cats.length) return null;
  const max = Math.max(1, ...cats.map((k) => Math.max(estBy[k] ?? 0, spentBy[k] ?? 0)));
  return (
    <View style={styles.card}>
      <View style={styles.cardHead}>
        <Text style={[styles.cardTitle, { flex: 1 }]}>Tiền đi đâu</Text>
        <Legend swatch="#D8D2FF" label="Dự kiến" />
        <Legend swatch={palette.purple} label="Đã chi" />
      </View>
      <CategoryMix by={estBy} height={10} />
      <View style={{ gap: 10, marginTop: 4 }}>
        {cats.map((k) => {
          const c = CATEGORIES[k];
          const e = estBy[k] ?? 0;
          const s = spentBy[k] ?? 0;
          return (
            <View key={k} style={{ gap: 5 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={[styles.catChip, { backgroundColor: vivid(k) }]}>
                  <Icon name={c.icon} size={12} color="#fff" />
                </View>
                <Text style={styles.mixName}>{c.name}</Text>
                <Text style={[styles.mixMoney, s > e && e > 0 && { color: palette.coralDark }]}>
                  {formatMoneyShort(s)} / {formatMoneyShort(e)}
                </Text>
              </View>
              <View style={styles.mixTrack}>
                <View style={[styles.mixBar, { width: `${(e / max) * 100}%`, backgroundColor: `${vivid(k)}40` }]} />
                <View style={[styles.mixBar, { width: `${(s / max) * 100}%`, backgroundColor: vivid(k) }]} />
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

/** Width of the spending column for a given grid width. */
function moneyLaneW(w: number) {
  return w >= 760 ? 250 : w >= 560 ? 210 : w >= 420 ? 150 : 118;
}

type LedgerItem =
  | { kind: 'act'; key: string; a: Activity; xs: Expense[]; want: number; top: number; h: number }
  | { kind: 'extra'; key: string; e: Expense; want: number; top: number; h: number };

/**
 * The day, hour by hour, as two columns: the plan on the left and what was actually spent on the
 * right. Each activity gets a money card at the same height; unplanned spending (a snack on the way)
 * shows up in the money column at the time it was logged.
 */
function HourGrid({ day, timed, now }: { day: string; timed: Activity[]; now: number }) {
  const t = useTrip();
  const today = todayISO();
  const [width, setWidth] = useState(0);
  const [spendFor, setSpendFor] = useState<Activity | null>(null);

  const dayExps = t.expenses.filter((e) => e.spent_on === day);
  const extras = dayExps.filter((e) => !e.activity_id && e.spent_at);
  const loose = dayExps.filter((e) => !e.activity_id && !e.spent_at);
  const byAct = new Map<string, Expense[]>();
  for (const e of dayExps) {
    if (!e.activity_id) continue;
    byAct.set(e.activity_id, [...(byAct.get(e.activity_id) ?? []), e]);
  }
  for (const xs of byAct.values()) xs.sort((a, b) => (a.spent_at ?? '99').localeCompare(b.spent_at ?? '99'));

  let { h0, h1 } = hourRange(timed);
  for (const e of extras) {
    const m = toMin(e.spent_at)!;
    h0 = Math.min(h0, Math.floor(m / 60));
    h1 = Math.min(24, Math.max(h1, Math.floor(m / 60) + 1));
  }
  const L = lanes(timed);
  const showNow = day === today && now >= h0 * 60 && now <= h1 * 60;
  const placeOf = (id: string | null) => (id ? t.places.find((p) => p.id === id) : undefined);

  // Fold runs of three or more empty hours into one short row, so the day reads at a glance.
  const busy = (h: number) =>
    timed.some((a) => {
      const s0 = toMin(a.start_time)!;
      const e0 = Math.max(toMin(a.end_time) ?? s0 + 60, s0 + 30);
      return s0 < (h + 1) * 60 && e0 > h * 60;
    }) ||
    extras.some((e) => Math.floor(toMin(e.spent_at)! / 60) === h) ||
    (showNow && Math.floor(now / 60) === h);
  const rows: { h: number; span: number; top: number; height: number }[] = [];
  let gridH = 0;
  for (let h = h0; h < h1;) {
    let k = h;
    while (k < h1 && !busy(k)) k++;
    if (k - h >= 3) {
      rows.push({ h, span: k - h, top: gridH, height: FOLD });
      gridH += FOLD;
      h = k;
    } else {
      rows.push({ h, span: 1, top: gridH, height: PX });
      gridH += PX;
      h++;
    }
  }
  const yOf = (m: number) => {
    const r = rows.find((x) => m < (x.h + x.span) * 60) ?? rows[rows.length - 1];
    if (!r) return 0;
    return r.top + (Math.min(Math.max(m - r.h * 60, 0), r.span * 60) / (r.span * 60)) * r.height;
  };

  const gut = width && width < 420 ? 44 : GUTTER;
  const mW = moneyLaneW(width);
  const planW = Math.max(0, width - gut - mW - 10);
  const mL = gut + planW + 10;
  const compact = mW < 170;

  // Lay the money column out top to bottom, nudging cards down so none overlap.
  const items: LedgerItem[] = [
    ...timed.map((a) => ({
      kind: 'act' as const,
      key: a.id,
      a,
      xs: byAct.get(a.id) ?? [],
      want: yOf(toMin(a.start_time)!) + 2,
      top: 0,
      h: moneyCardH((byAct.get(a.id) ?? []).length, compact),
    })),
    ...extras.map((e) => ({
      kind: 'extra' as const,
      key: `x${e.id}`,
      e,
      want: yOf(toMin(e.spent_at)!) - (compact ? 20 : 15),
      top: 0,
      h: compact ? 40 : 34,
    })),
  ].sort((a, b) => a.want - b.want);
  let floor = 0;
  for (const it of items) {
    it.top = Math.max(it.want, floor);
    floor = it.top + it.h + 6;
  }
  const height = Math.max(gridH, floor);

  // Tap (or hover, on web) anywhere in the money column to log spending at that exact time.
  const [hoverY, setHoverY] = useState<number | null>(null);
  const mOf = (y: number) => {
    const r = rows.find((x) => y < x.top + x.height) ?? rows[rows.length - 1];
    if (!r) return h0 * 60;
    return r.h * 60 + (Math.min(Math.max(y - r.top, 0), r.height) / r.height) * r.span * 60;
  };
  const snap = (m: number) => Math.max(0, Math.min(Math.round(m / 15) * 15, 23 * 60 + 45));
  const yFrom = (e: GestureResponderEvent | RNPointerEvent) => {
    if (Platform.OS !== 'web') return (e as GestureResponderEvent).nativeEvent.locationY;
    const ev = e.nativeEvent as unknown as MouseEvent;
    const el = e.currentTarget as unknown as HTMLElement;
    return ev.clientY - el.getBoundingClientRect().top;
  };
  const hoverMin = hoverY == null ? null : snap(mOf(hoverY));

  const daySpent = dayExps.reduce((s, e) => s + e.amount, 0);
  const dayEst = timed.reduce((s, a) => s + a.est_cost, 0);
  const totalTone = moneyTone(daySpent, dayEst);

  return (
    <View style={styles.card}>
      <View style={styles.cardHead}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.cardTitle}>Theo giờ</Text>
          <Text style={styles.cardHint}>
            {t.canEdit ? 'Chạm giờ trống để thêm hoạt động, cột phải để ghi chi tiêu' : 'Chạm để xem chi tiết'}
          </Text>
        </View>
        {t.canEdit ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => t.openEditor({ kind: 'activity', day })}
            style={({ pressed }) => [styles.addBtn, pressed && { transform: [{ scale: 0.96 }] }]}>
            <Icon name="plus" size={15} color="#fff" strokeWidth={2.8} />
            <Text style={styles.addBtnText}>Thêm</Text>
          </Pressable>
        ) : null}
      </View>

      {timed.length === 0 && extras.length === 0 ? (
        <View style={styles.emptyDay}>
          <View style={styles.emptyIcon}>
            <Icon name="sun" size={26} color={palette.sunDark} />
          </View>
          <Text style={styles.emptyTitle}>Một ngày tự do</Text>
          <Text style={styles.emptyText}>Chưa có hoạt động nào được xếp giờ.</Text>
        </View>
      ) : (
        <>
          {width > 0 ? (
            <View style={[lg.heads, { paddingLeft: gut }]}>
              <View style={[lg.head, { width: planW }]}>
                <View style={[lg.headDot, { backgroundColor: palette.purple }]} />
                <Text style={lg.headText}>Kế hoạch</Text>
                <Text style={lg.headSub}>{timed.length}</Text>
              </View>
              <View style={[lg.head, lg.headMoney, { width: mW }]}>
                <Icon name="wallet" size={13} color={palette.coralDark} strokeWidth={2.4} />
                {!compact ? <Text style={[lg.headText, { color: palette.coralDark }]}>Chi tiêu</Text> : null}
                <View style={{ flex: 1 }} />
                <Text style={[lg.headTotal, { color: totalTone.fg }]} numberOfLines={1}>
                  {formatMoneyShort(daySpent)}
                </Text>
                {t.canEdit ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Ghi khoản chi trong ngày"
                    hitSlop={6}
                    onPress={() =>
                      day === todayISO()
                        ? t.openEditor({ kind: 'expense', now: true })
                        : t.openEditor({ kind: 'expense', day })
                    }
                    style={({ hovered, pressed }) => [
                      lg.headAdd,
                      (hovered || pressed) && { transform: [{ scale: 1.08 }] },
                    ]}>
                    <Icon name="plus" size={12} color="#fff" strokeWidth={3} />
                  </Pressable>
                ) : null}
              </View>
            </View>
          ) : null}

          <View
            style={{ height, position: 'relative', marginTop: 10, marginBottom: 4 }}
            onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
            {[...rows, { h: h1, span: 0, top: gridH, height: 1 }].map(({ h, span, top, height: rh }) => {
              const night = h < 6 || h >= 18;
              const last = h === h1;
              return (
                <Pressable
                  key={h}
                  disabled={!t.canEdit || last}
                  accessibilityLabel={`Thêm hoạt động lúc ${h}:00`}
                  onPress={() => t.openEditor({ kind: 'activity', day, start: fromMin(h * 60) })}
                  style={({ pressed, hovered }) => [
                    styles.hourRow,
                    { top, height: rh, right: width ? mW + 10 : 0 },
                    (pressed || hovered) && !last && t.canEdit ? { backgroundColor: '#F5F2FF' } : null,
                  ]}>
                  <View style={[styles.hourLabelBox, { width: gut - 6 }]}>
                    <Text style={[styles.hourLabel, night && { color: '#8C84D6' }]}>
                      {String(h % 24).padStart(2, '0')}:00
                    </Text>
                    {h === 6 ? (
                      <Icon name="sun" size={11} color={palette.sun} />
                    ) : h === 18 ? (
                      <Icon name="moon" size={11} color="#8C84D6" />
                    ) : null}
                  </View>
                  {span > 1 ? (
                    <View style={lg.fold}>
                      <View style={lg.foldLine} />
                      <Text style={lg.foldText} numberOfLines={1}>
                        Trống {span} tiếng{compact ? '' : ` · đến ${String(h + span).padStart(2, '0')}:00`}
                      </Text>
                      <View style={lg.foldLine} />
                    </View>
                  ) : (
                    <View style={[styles.hourLine, night && !last && [styles.hourNight, { height: rh }]]} />
                  )}
                </Pressable>
              );
            })}

            {/* The spending column: a warm receipt-paper strip; tap an hour to log money then. */}
            {width > 0 ? (
              <Pressable
                disabled={!t.canEdit}
                accessibilityLabel="Ghi chi tiêu vào giờ đã chạm"
                onPress={(e) => t.openEditor({ kind: 'expense', day, time: fromMin(snap(mOf(yFrom(e)))) })}
                onPointerMove={Platform.OS === 'web' && t.canEdit ? (e) => setHoverY(yFrom(e)) : undefined}
                onHoverOut={() => setHoverY(null)}
                style={[lg.band, { left: mL - 4, width: mW + 4, height }]}>
                {hoverMin != null ? (
                  <View pointerEvents="none" style={[lg.ghost, { top: yOf(hoverMin) - 12 }]}>
                    <View style={lg.ghostLine} />
                    <View style={lg.ghostPill}>
                      <Icon name="plus" size={11} color="#fff" strokeWidth={3} />
                      <Text style={lg.ghostText}>Ghi lúc {fromMin(hoverMin)}</Text>
                    </View>
                  </View>
                ) : null}
              </Pressable>
            ) : null}

            {width > 0
              ? timed.slice(1).map((b, i) => {
                  const a = timed[i];
                  const pa = placeOf(a.place_id);
                  const pb = placeOf(b.place_id);
                  const end = toMin(a.end_time) ?? (toMin(a.start_time) ?? 0) + 60;
                  const gap = (toMin(b.start_time) ?? 0) - end;
                  if (!pa || !pb || pa.id === pb.id || gap < 40) return null;
                  const m = distanceM(pa, pb) * 1.3;
                  const mins = m < 900 ? Math.max(2, Math.round(m / 80)) : Math.round(m / 420) + 3;
                  return (
                    <View
                      key={`leg${b.id}`}
                      pointerEvents="none"
                      style={[styles.gapLeg, { left: gut + 10, maxWidth: planW - 14, top: yOf(end + gap / 2) - 12 }]}>
                      <Icon name={m < 900 ? 'walk' : 'catGo'} size={12} color={palette.skyDark} />
                      <Text style={styles.gapLegText} numberOfLines={1}>
                        {formatDistance(m / 1.3)} · {mins} phút {m < 900 ? 'đi bộ' : 'đi xe'}
                      </Text>
                    </View>
                  );
                })
              : null}

            {/* Dotted ties from each plan block to its money card. */}
            {width > 0
              ? items.map((it) => {
                  if (it.kind !== 'act') return null;
                  const ln = L[it.a.id];
                  const st = toMin(it.a.start_time)!;
                  const en = Math.max(toMin(it.a.end_time) ?? st + 60, st + 30);
                  const bTop = yOf(st) + 2;
                  const bH = Math.max(46, ((en - st) * PX) / 60 - 4);
                  const y = it.top + 18;
                  if (ln.lane !== ln.n - 1 || y > bTop + bH - 6) return null;
                  const x0 = gut + planW - 4;
                  return (
                    <View
                      key={`tie${it.key}`}
                      pointerEvents="none"
                      style={[lg.tie, { left: x0, width: mL - x0, top: y, borderColor: `${vivid(it.a.category)}99` }]}
                    />
                  );
                })
              : null}

            {width > 0
              ? timed.map((a) => {
                  const st = toMin(a.start_time)!;
                  const en = Math.max(toMin(a.end_time) ?? st + 60, st + 30);
                  const ln = L[a.id];
                  const colW = (planW + 4) / ln.n;
                  const c = CATEGORIES[a.category];
                  const done = (byAct.get(a.id)?.length ?? 0) > 0;
                  const h = Math.max(46, ((en - st) * PX) / 60 - 4);
                  const place = placeOf(a.place_id);
                  const ended = day < today || (day === today && now >= en);
                  const live = day === today && now >= st && now < en;
                  return (
                    <View
                      key={a.id}
                      style={{
                        position: 'absolute',
                        left: gut + colW * ln.lane,
                        width: colW - 4,
                        top: yOf(st) + 2,
                        height: h,
                      }}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${hhmm(a.start_time)} ${a.title}`}
                        onPress={() => t.openEditor({ kind: 'activity', activity: a })}
                        style={({ pressed, hovered }) => [
                          styles.block,
                          done || ended
                            ? { backgroundColor: c.bg, borderColor: c.bg }
                            : { backgroundColor: '#fff', borderColor: `${vivid(a.category)}AA`, borderStyle: 'dashed' },
                          live && styles.blockLive,
                          hovered && lg.blockHover,
                          { opacity: pressed ? 0.85 : 1 },
                        ]}>
                        <View style={[styles.stripe, { backgroundColor: vivid(a.category) }]} />
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <View style={[styles.blockChip, { backgroundColor: vivid(a.category) }]}>
                            <Icon
                              name={ended ? 'check' : c.icon}
                              size={11}
                              color="#fff"
                              strokeWidth={ended ? 3.2 : 2.2}
                            />
                          </View>
                          <Text style={[styles.blockRange, { color: c.color }]} numberOfLines={1}>
                            {hhmm(a.start_time)}
                            {a.end_time && colW >= 190 ? `–${hhmm(a.end_time)}` : ''}
                          </Text>
                          {live ? (
                            <View style={styles.liveTag}>
                              <Text style={styles.liveTagText}>Đang diễn ra</Text>
                            </View>
                          ) : null}
                        </View>
                        <Text style={styles.blockTitle} numberOfLines={h > 84 ? 2 : 1}>
                          {a.title}
                        </Text>
                        {h > 66 && (place || a.note) ? (
                          <Text style={styles.blockNote} numberOfLines={h > 110 ? 2 : 1}>
                            {place ? (
                              <Text style={{ color: colors.accent, fontFamily: font.bold }}>{place.name}</Text>
                            ) : null}
                            {place && a.note ? ' · ' : ''}
                            {a.note}
                          </Text>
                        ) : null}
                      </Pressable>
                    </View>
                  );
                })
              : null}

            {/* Cards nudged down to make room keep a pin at their real time. */}
            {width > 0
              ? items.map((it) => {
                  const at = it.kind === 'act' ? yOf(toMin(it.a.start_time)!) : yOf(toMin(it.e.spent_at)!);
                  if (it.top - at < 14) return null;
                  const col = it.kind === 'act' ? vivid(it.a.category) : palette.coral;
                  return (
                    <View key={`pin${it.key}`} pointerEvents="none">
                      <View
                        style={[
                          lg.pinLine,
                          { left: mL - 6, top: at, height: it.top + 12 - at, borderColor: `${col}99` },
                        ]}
                      />
                      <View style={[lg.pinDot, { left: mL - 9, top: at - 3, backgroundColor: col }]} />
                    </View>
                  );
                })
              : null}

            {width > 0
              ? items.map((it) =>
                  it.kind === 'act' ? (
                    <MoneyCard
                      key={it.key}
                      a={it.a}
                      xs={it.xs}
                      day={day}
                      now={now}
                      compact={compact}
                      style={{ left: mL, width: mW - 6, top: it.top, height: it.h }}
                      onPress={() =>
                        it.xs.length || !t.canEdit
                          ? setSpendFor(it.a)
                          : t.openEditor({ kind: 'expense', activity: it.a })
                      }
                      onAdd={
                        t.canEdit
                          ? () =>
                              t.openEditor({
                                kind: 'expense',
                                activity: it.a,
                                ...(day === todayISO() && now >= toMin(it.a.start_time)! ? { time: fromMin(now) } : {}),
                              })
                          : undefined
                      }
                    />
                  ) : (
                    <ExtraCard
                      key={it.key}
                      e={it.e}
                      compact={compact}
                      style={{ left: mL, width: mW - 6, top: it.top, height: it.h }}
                    />
                  ),
                )
              : null}

            {showNow ? (
              <View pointerEvents="none" style={[styles.nowLine, { left: gut - 8, top: yOf(now) }]}>
                <Animated.View entering={ZoomIn} style={styles.nowDot} />
                <Text style={[styles.nowText, lg.nowText, { left: -(gut - 4) }]}>{fromMin(now)}</Text>
              </View>
            ) : null}
          </View>

          {loose.length ? (
            <View style={lg.loose}>
              <Text style={lg.looseHead}>Chưa ghi giờ</Text>
              {loose.map((e) => (
                <Pressable
                  key={e.id}
                  accessibilityRole="button"
                  onPress={() => t.openEditor({ kind: 'expense', expense: e })}
                  style={({ hovered }) => [styles.logRow, hovered && { backgroundColor: colors.bg }]}>
                  <View style={[styles.catChip, { backgroundColor: vivid(e.category) }]}>
                    <Icon name={CATEGORIES[e.category].icon} size={12} color="#fff" />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.logTitle} numberOfLines={1}>
                      {e.title}
                    </Text>
                    <Text style={styles.logSub} numberOfLines={1}>
                      Ngoài kế hoạch · {t.memberName(e.paid_by)} trả
                    </Text>
                  </View>
                  <Text style={[styles.logMoney, { color: palette.coralDark }]}>{formatMoneyShort(e.amount)}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </>
      )}

      <SpendSheet activity={spendFor} day={day} now={now} onClose={() => setSpendFor(null)} />
    </View>
  );
}

/** The money side of one activity: what it cost so far, against the plan. */
const MAX_LINES = 3;

/** Height of an activity's money card: a header, then one line per expense (up to three). */
function moneyCardH(n: number, compact: boolean) {
  if (!n) return compact ? 54 : 58;
  return 34 + Math.min(n, MAX_LINES) * 17 + (n > MAX_LINES ? 15 : 0);
}

function MoneyCard({
  a,
  xs,
  day,
  now,
  compact,
  style,
  onPress,
  onAdd,
}: {
  a: Activity;
  xs: Expense[];
  day: string;
  now: number;
  compact: boolean;
  style: ViewStyle;
  onPress: () => void;
  onAdd?: () => void;
}) {
  const today = todayISO();
  const st = toMin(a.start_time)!;
  const en = Math.max(toMin(a.end_time) ?? st + 60, st + 30);
  const ended = day < today || (day === today && now >= en);
  const spent = xs.reduce((s, e) => s + e.amount, 0);
  const d = spent - a.est_cost;
  const c = CATEGORIES[a.category];

  let big: string;
  let sub = '';
  let tone: { bg: string; fg: string; border: string; dashed?: boolean };
  let pill: { text: string; bg: string; fg: string } | null = null;
  if (xs.length) {
    big = formatMoneyShort(spent);
    tone = { bg: '#fff', fg: colors.ink, border: `${vivid(a.category)}55` };
    if (a.est_cost)
      pill =
        d > 0
          ? { text: `+${formatMoneyShort(d)}`, bg: palette.coralLight, fg: palette.coralDark }
          : { text: d === 0 ? 'Đúng' : `−${formatMoneyShort(-d)}`, bg: palette.mintLight, fg: palette.mintDark };
  } else if (ended && a.est_cost) {
    big = 'Chưa ghi';
    sub = `Dự kiến ~${formatMoneyShort(a.est_cost)}`;
    tone = { bg: '#FFF3EE', fg: palette.coralDark, border: `${palette.coral}88`, dashed: true };
  } else {
    big = a.est_cost ? `~${formatMoneyShort(a.est_cost)}` : 'Miễn phí';
    sub = a.est_cost ? 'dự kiến' : 'không tốn đồng nào';
    tone = { bg: 'rgba(255,255,255,0.7)', fg: colors.muted, border: '#E8DDCC', dashed: true };
  }

  return (
    <View style={[lg.moneyWrap, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Chi tiêu cho ${a.title}: ${big}`}
        onPress={onPress}
        style={({ hovered, pressed }) => [
          lg.money,
          { backgroundColor: tone.bg, borderColor: tone.border, borderStyle: tone.dashed ? 'dashed' : 'solid' },
          xs.length ? shadow.card : null,
          hovered && lg.moneyHover,
          pressed && { transform: [{ scale: 0.98 }] },
        ]}>
        <View style={[lg.moneyDot, { backgroundColor: vivid(a.category) }]} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingRight: onAdd ? 22 : 0 }}>
          {!compact ? (
            <View style={[lg.moneyIcon, { backgroundColor: xs.length ? c.bg : 'transparent' }]}>
              <Icon
                name={xs.length ? 'wallet' : ended ? 'plus' : 'clock'}
                size={12}
                color={xs.length ? c.color : tone.fg}
                strokeWidth={2.4}
              />
            </View>
          ) : null}
          <Text style={[lg.moneyBig, { color: tone.fg }, compact && { fontSize: 14 }]} numberOfLines={1}>
            {big}
          </Text>
          <View style={{ flex: 1 }} />
          {pill && !compact ? (
            <Text style={[lg.pill, { backgroundColor: pill.bg, color: pill.fg }]}>{pill.text}</Text>
          ) : null}
        </View>
        {xs.length ? (
          <View style={{ marginTop: 2 }}>
            {xs.slice(0, MAX_LINES).map((e) => (
              <View key={e.id} style={lg.line}>
                {!compact ? (
                  <Text style={lg.lineTime} numberOfLines={1}>
                    {hhmm(e.spent_at) || '··'}
                  </Text>
                ) : null}
                <Text style={lg.lineTitle} numberOfLines={1}>
                  {e.title}
                </Text>
                <Text style={lg.lineMoney}>{formatMoneyShort(e.amount)}</Text>
              </View>
            ))}
            {xs.length > MAX_LINES ? <Text style={lg.lineMore}>+{xs.length - MAX_LINES} khoản nữa</Text> : null}
          </View>
        ) : (
          <Text style={[lg.moneySub, ended && a.est_cost ? { color: palette.coralDark } : null]} numberOfLines={1}>
            {sub}
          </Text>
        )}
      </Pressable>
      {onAdd ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Thêm khoản chi cho ${a.title}`}
          onPress={onAdd}
          hitSlop={6}
          style={({ hovered, pressed }) => [
            lg.moneyAdd,
            (hovered || pressed) && { backgroundColor: palette.coral, transform: [{ scale: 1.08 }] },
          ]}>
          {({ hovered, pressed }) => (
            <Icon name="plus" size={12} color={hovered || pressed ? '#fff' : palette.coralDark} strokeWidth={3} />
          )}
        </Pressable>
      ) : null}
    </View>
  );
}

/** Spending that wasn't in the plan, pinned at the time it was logged. */
function ExtraCard({ e, compact, style }: { e: Expense; compact: boolean; style: ViewStyle }) {
  const t = useTrip();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${hhmm(e.spent_at)} ${e.title} ${formatMoneyShort(e.amount)}`}
      onPress={() => t.openEditor({ kind: 'expense', expense: e })}
      style={({ hovered, pressed }) => [
        lg.extra,
        compact && { borderRadius: 14 },
        style,
        hovered && lg.moneyHover,
        pressed && { transform: [{ scale: 0.98 }] },
      ]}>
      <View style={[lg.extraChip, { backgroundColor: vivid(e.category) }]}>
        <Icon name={CATEGORIES[e.category].icon} size={11} color="#fff" />
      </View>
      {compact ? (
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[lg.extraTitle, { fontSize: 11 }]} numberOfLines={1}>
            {e.title}
          </Text>
          <Text style={[lg.extraMoney, { fontSize: 12 }]} numberOfLines={1}>
            {formatMoneyShort(e.amount)} · {hhmm(e.spent_at)}
          </Text>
        </View>
      ) : (
        <>
          <Text style={lg.extraTime}>{hhmm(e.spent_at)}</Text>
          <Text style={lg.extraTitle} numberOfLines={1}>
            {e.title}
          </Text>
          <Text style={lg.extraMoney} numberOfLines={1}>
            {formatMoneyShort(e.amount)}
          </Text>
        </>
      )}
    </Pressable>
  );
}

/** What exactly was spent on one activity, with a way to add more. */
function SpendSheet({
  activity,
  day,
  now,
  onClose,
}: {
  activity: Activity | null;
  day: string;
  now: number;
  onClose: () => void;
}) {
  const t = useTrip();
  // Keep the last activity around while the sheet animates out.
  const [shown, setShown] = useState<Activity | null>(activity);
  if (activity && activity !== shown) setShown(activity);
  const a = activity ?? shown;
  if (!a) return null;
  const c = CATEGORIES[a.category];
  const xs = t.expenses
    .filter((e) => e.activity_id === a.id)
    .sort((x, y) => (x.spent_at ?? '99').localeCompare(y.spent_at ?? '99'));
  const spent = xs.reduce((s, e) => s + e.amount, 0);
  const est = a.est_cost;
  const d = spent - est;
  const max = Math.max(spent, est, 1);
  const st = toMin(a.start_time) ?? 0;
  const en = toMin(a.end_time) ?? st + 60;
  const during = day === todayISO() && now >= st && now <= en + 30;
  const go = (fn: () => void) => {
    onClose();
    fn();
  };

  return (
    <Sheet
      visible={!!activity}
      onClose={onClose}
      title="Chi tiêu của hoạt động"
      footer={
        t.canEdit ? (
          <Button
            title="Thêm chi tiêu cho hoạt động này"
            icon="plus"
            kind="coral"
            onPress={() =>
              go(() => t.openEditor({ kind: 'expense', activity: a, ...(during ? { time: fromMin(now) } : {}) }))
            }
          />
        ) : undefined
      }>
      <View style={{ gap: 16 }}>
        <Pressable
          accessibilityRole="button"
          onPress={() => go(() => t.openEditor({ kind: 'activity', activity: a }))}
          style={[lg.sheetAct, { backgroundColor: c.bg }]}>
          <View style={[lg.sheetActIcon, { backgroundColor: vivid(a.category) }]}>
            <Icon name={c.icon} size={18} color="#fff" />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[lg.sheetActTime, { color: c.color }]}>
              {hhmm(a.start_time)}
              {a.end_time ? `–${hhmm(a.end_time)}` : ''} · {dayLabel(a.day)}
            </Text>
            <Text style={lg.sheetActTitle} numberOfLines={2}>
              {a.title}
            </Text>
          </View>
          <Icon name="edit" size={16} color={c.color} />
        </Pressable>

        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={lg.stat}>
            <Text style={lg.statLabel}>Đã chi</Text>
            <Text style={lg.statValue}>{formatMoney(spent)}</Text>
          </View>
          <View style={lg.stat}>
            <Text style={lg.statLabel}>Dự kiến</Text>
            <Text style={[lg.statValue, { color: colors.muted }]}>{est ? formatMoney(est) : 'Không đặt'}</Text>
          </View>
        </View>
        {est ? (
          <View style={{ gap: 6 }}>
            <View style={lg.cmpTrack}>
              <View
                style={[lg.cmpBar, { width: `${(est / max) * 100}%`, backgroundColor: `${vivid(a.category)}33` }]}
              />
              <View
                style={[
                  lg.cmpBar,
                  { width: `${(spent / max) * 100}%`, backgroundColor: d > 0 ? palette.coral : vivid(a.category) },
                ]}
              />
            </View>
            <Text style={[lg.cmpText, { color: d > 0 ? palette.coralDark : palette.mintDark }]}>
              {!spent
                ? 'Chưa ghi khoản nào'
                : d > 0
                  ? `Vượt dự kiến ${formatMoney(d)}`
                  : d === 0
                    ? 'Đúng như dự kiến'
                    : `Còn dư ${formatMoney(-d)} so với dự kiến`}
            </Text>
          </View>
        ) : null}

        <View style={{ gap: 2 }}>
          {xs.length ? (
            xs.map((e, i) => (
              <Pressable
                key={e.id}
                accessibilityRole="button"
                onPress={() => go(() => t.openEditor({ kind: 'expense', expense: e }))}
                style={({ hovered, pressed }) => [lg.sheetRow, (hovered || pressed) && { backgroundColor: colors.bg }]}>
                <View style={{ alignItems: 'center', width: 44 }}>
                  <Text style={styles.logTime}>{hhmm(e.spent_at) || '--:--'}</Text>
                  {i < xs.length - 1 ? <View style={styles.logRail} /> : null}
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.logTitle} numberOfLines={1}>
                    {e.title}
                  </Text>
                  <Text style={styles.logSub} numberOfLines={1}>
                    {t.memberName(e.paid_by)} trả · chia {e.shares.length} người
                  </Text>
                </View>
                <Text style={styles.logMoney}>{formatMoney(e.amount)}</Text>
              </Pressable>
            ))
          ) : (
            <Text style={lg.sheetEmpty}>Chưa có khoản nào. Ghi lại khi bạn trả tiền nhé.</Text>
          )}
        </View>
      </View>
    </Sheet>
  );
}

const lg = StyleSheet.create({
  heads: { flexDirection: 'row', gap: 10, marginTop: 4 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 4, height: 30 },
  headMoney: {
    backgroundColor: '#FFF1E6',
    borderRadius: 10,
    paddingHorizontal: 10,
    marginLeft: -4,
  },
  headDot: { width: 8, height: 8, borderRadius: 4 },
  headText: { fontFamily: font.extrabold, fontSize: 12, letterSpacing: 0.2, color: colors.ink },
  headSub: { fontFamily: font.bold, fontSize: 12, color: colors.muted },
  headAdd: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: palette.coral,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -4,
  },
  headTotal: { fontFamily: font.display, fontSize: 15, letterSpacing: -0.3, flexShrink: 1 },
  band: {
    position: 'absolute',
    top: 0,
    borderRadius: 14,
    backgroundColor: 'rgba(255,170,100,0.09)',
    borderLeftWidth: 1.5,
    borderLeftColor: 'rgba(255,107,74,0.18)',
    borderStyle: 'dashed',
    overflow: 'hidden',
  },
  nowText: { right: undefined, paddingHorizontal: 5, fontSize: 10 },
  fold: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, height: FOLD },
  foldLine: { flex: 1, height: 0, borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: '#E3D9CB' },
  foldText: { fontFamily: font.bold, fontSize: 11, color: colors.muted },
  tie: { position: 'absolute', height: 0, borderTopWidth: 1.5, borderStyle: 'dashed', zIndex: 1 },
  blockHover: { transform: [{ translateY: -1 }], boxShadow: '0 8px 18px -8px rgba(120,84,40,0.35)' },
  moneyWrap: { position: 'absolute', zIndex: 2 },
  money: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1.5,
    paddingLeft: 12,
    paddingRight: 8,
    paddingVertical: 7,
    justifyContent: 'center',
    gap: 2,
    zIndex: 2,
    transitionDuration: '160ms',
  },
  moneyAdd: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: palette.coralLight,
    alignItems: 'center',
    justifyContent: 'center',
    transitionDuration: '140ms',
    zIndex: 3,
  },
  line: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 17 },
  lineTime: { fontFamily: font.bold, fontSize: 10, color: colors.muted, width: 34 },
  lineTitle: { flex: 1, minWidth: 0, fontFamily: font.medium, fontSize: 11, color: colors.inkSoft },
  lineMoney: { fontFamily: font.extrabold, fontSize: 11, color: colors.ink },
  lineMore: { fontFamily: font.bold, fontSize: 10, color: colors.muted, height: 15 },
  ghost: { position: 'absolute', left: 0, right: 0, height: 24, justifyContent: 'center', alignItems: 'center' },
  ghostLine: {
    position: 'absolute',
    left: 4,
    right: 4,
    top: 12,
    borderTopWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: `${palette.coral}AA`,
  },
  ghostPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 22,
    paddingHorizontal: 9,
    borderRadius: 99,
    backgroundColor: palette.coral,
    boxShadow: '0 4px 10px rgba(255,107,74,0.35)',
  },
  ghostText: { fontFamily: font.extrabold, fontSize: 11, color: '#fff' },
  pinLine: { position: 'absolute', width: 0, borderLeftWidth: 1.5, borderStyle: 'dotted', zIndex: 1 },
  pinDot: {
    position: 'absolute',
    width: 7,
    height: 7,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: '#fff',
    zIndex: 3,
  },
  moneyHover: { transform: [{ translateY: -1 }], boxShadow: '0 10px 22px -10px rgba(120,84,40,0.4)' },
  moneyDot: { position: 'absolute', left: 4, top: 10, bottom: 10, width: 3, borderRadius: 2 },
  moneyIcon: { width: 20, height: 20, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  moneyBig: { fontFamily: font.display, fontSize: 16, letterSpacing: -0.3, flexShrink: 1 },
  moneySub: { fontFamily: font.medium, fontSize: 11, color: colors.muted },
  pill: {
    fontFamily: font.extrabold,
    fontSize: 10,
    lineHeight: 18,
    paddingHorizontal: 6,
    borderRadius: 99,
    overflow: 'hidden',
  },
  extra: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    borderRadius: 99,
    backgroundColor: '#FFE9E1',
    borderWidth: 1.5,
    borderColor: '#fff',
    boxShadow: '0 6px 14px -6px rgba(255,107,74,0.5)',
    zIndex: 3,
    transitionDuration: '160ms',
  },
  extraChip: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  extraTime: { fontFamily: font.extrabold, fontSize: 11, color: palette.coralDark },
  extraTitle: { flex: 1, minWidth: 0, fontFamily: font.bold, fontSize: 12, color: colors.ink },
  extraMoney: { fontFamily: font.display, fontSize: 13, color: palette.coralDark },
  loose: { borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 10, gap: 2 },
  looseHead: { fontFamily: font.extrabold, fontSize: 12, color: colors.muted, marginBottom: 2 },
  sheetAct: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 18 },
  sheetActIcon: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  sheetActTime: { fontFamily: font.extrabold, fontSize: 12 },
  sheetActTitle: { fontFamily: font.display, fontSize: 18, letterSpacing: -0.3, color: colors.ink },
  stat: { flex: 1, backgroundColor: colors.bg, borderRadius: 16, padding: 12, gap: 2 },
  statLabel: { fontFamily: font.medium, fontSize: 12, color: colors.muted },
  statValue: { fontFamily: font.display, fontSize: 20, letterSpacing: -0.4, color: colors.ink },
  cmpTrack: { height: 10, borderRadius: 5, backgroundColor: '#EFE7DB', overflow: 'hidden' },
  cmpBar: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 5 },
  cmpText: { fontFamily: font.bold, fontSize: 12 },
  sheetRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderRadius: 12 },
  sheetEmpty: { fontFamily: font.medium, fontSize: 13, color: colors.muted, paddingVertical: 8 },
});

/* ------------------------------------------------------------------ week */

const SPX = 22; // px per 30-minute slot in the week grid
const WGUT = 46;

type Sel = { col: number; a: number; b: number };
type HostRef = ComponentRef<typeof View>;

function WeekView({ open }: { open: (d: string) => void }) {
  const t = useTrip();
  const info = useDayInfo();
  const today = todayISO();
  const pages = Math.ceil(t.days.length / 7);
  const startPage = Math.max(0, Math.floor(Math.max(0, t.days.indexOf(t.focusDay ?? today)) / 7));
  const [page, setPage] = useState(startPage);
  const days = t.days.slice(page * 7, page * 7 + 7);
  const infos = days.map((d) => info(d));
  const maxMoney = Math.max(1, ...infos.map((x) => Math.max(x.est, x.spent)));
  const weekEst = infos.reduce((s, x) => s + x.est, 0);
  const weekSpent = infos.reduce((s, x) => s + x.spent, 0);
  const busiest = days.reduce(
    (b, d, i) => (infos[i].acts.length > infos[days.indexOf(b)].acts.length ? d : b),
    days[0],
  );
  const priciest = days.reduce(
    (b, d, i) =>
      Math.max(infos[i].spent, infos[i].est) > Math.max(infos[days.indexOf(b)].spent, infos[days.indexOf(b)].est)
        ? d
        : b,
    days[0],
  );
  const bi = infos[days.indexOf(busiest)];
  const pi = infos[days.indexOf(priciest)];
  const used = new Set(infos.flatMap((x) => x.timed.map((a) => a.category)));

  const tiles = (
    <View style={styles.tiles}>
      <Tile
        icon="sparkle"
        bg={palette.sunLight}
        fg={palette.sunDark}
        dot={palette.sun}
        label="Ngày bận nhất"
        value={`${dow(busiest)} ${dayShort(busiest)}`}
        sub={`${bi.acts.length} hoạt động`}
        onPress={() => open(busiest)}
      />
      <Tile
        icon="wallet"
        bg={palette.coralLight}
        fg={palette.coralDark}
        dot={palette.coral}
        label="Tốn nhất"
        value={`${dow(priciest)} ${dayShort(priciest)}`}
        sub={formatMoneyShort(Math.max(pi.spent, pi.est))}
        onPress={() => open(priciest)}
      />
      <Tile
        icon="chart"
        bg={weekSpent > weekEst ? palette.coralLight : palette.mintLight}
        fg={weekSpent > weekEst ? palette.coralDark : palette.mintDark}
        dot={weekSpent > weekEst ? palette.coral : palette.mint}
        label={pages > 1 ? 'Tuần này' : 'Cả chuyến'}
        value={formatMoneyShort(weekSpent)}
        sub={`trên ${formatMoneyShort(weekEst)}`}
      />
    </View>
  );

  const chart = (
    <View style={styles.card}>
      <View style={{ gap: 2 }}>
        <Text style={styles.cardTitle}>Chi tiêu từng ngày</Text>
        <Text style={styles.cardHint}>
          Đã chi {formatMoneyShort(weekSpent)} / {formatMoneyShort(weekEst)} dự kiến
        </Text>
      </View>
      <View style={styles.chart}>
        {days.map((d, i) => {
          const x = infos[i];
          const over = x.est > 0 && x.spent > x.est;
          const isToday = d === today;
          return (
            <Pressable
              key={d}
              accessibilityRole="button"
              accessibilityLabel={dayLabel(d)}
              onPress={() => open(d)}
              style={({ pressed }) => [styles.chartCol, pressed && { opacity: 0.7 }]}>
              <Text style={[styles.chartVal, over && { color: palette.coralDark }]} numberOfLines={1}>
                {formatMoneyShort(x.spent || x.est)}
              </Text>
              <View style={styles.chartBars}>
                <View
                  style={[
                    styles.chartBar,
                    { height: `${Math.max(4, (x.est / maxMoney) * 100)}%`, backgroundColor: '#D8D2FF' },
                  ]}
                />
                <View
                  style={[
                    styles.chartBar,
                    {
                      height: `${x.spent ? Math.max(4, (x.spent / maxMoney) * 100) : 0}%`,
                      backgroundColor: over ? palette.coral : palette.purple,
                    },
                  ]}
                />
              </View>
              <View style={[styles.chartDay, isToday && { backgroundColor: palette.coral }]}>
                <Text style={[styles.chartDow, isToday && { color: '#fff' }]}>{dow(d)}</Text>
                <Text style={[styles.chartNum, isToday && { color: '#fff' }]}>{parseISODate(d).getDate()}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.legendRow}>
        <Legend swatch="#D8D2FF" label="Dự kiến" />
        <Legend swatch={palette.purple} label="Đã chi" />
        <Legend swatch={palette.coral} label="Vượt dự kiến" />
      </View>
    </View>
  );

  return (
    <Animated.View entering={FadeIn.duration(250)} style={{ gap: 14 }}>
      <View style={styles.pager}>
        <PagerBtn icon="chevronLeft" label="Tuần trước" disabled={page === 0} onPress={() => setPage(page - 1)} />
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={styles.pagerText}>
            {dayShort(days[0])} – {dayShort(days[days.length - 1])}
          </Text>
          <Text style={styles.cardHint}>
            {pages > 1 ? `Tuần ${page + 1}/${pages} của chuyến` : `${days.length} ngày của chuyến`}
          </Text>
        </View>
        <PagerBtn icon="chevronRight" label="Tuần sau" disabled={page >= pages - 1} onPress={() => setPage(page + 1)} />
      </View>
      <WeekGrid days={days} infos={infos} open={open} />
      <View style={styles.legendRow}>
        {CATEGORY_ORDER.filter((k) => used.has(k)).map((k) => (
          <Legend key={k} swatch={vivid(k)} label={CATEGORIES[k].name} />
        ))}
        <Legend swatch="#fff" dashed label="Chưa chi" />
      </View>
      {tiles}
      {chart}
    </Animated.View>
  );
}

/**
 * Days as columns, time running down in 30-minute slots. Drag over empty
 * slots (tap on touch screens) to pick a time range and plan it.
 */
function WeekGrid({ days, infos, open }: { days: string[]; infos: DayInfo[]; open: (d: string) => void }) {
  const t = useTrip();
  const today = todayISO();
  const now = useNow();
  const { h0, h1 } = hourRange(
    infos.flatMap((x) => x.timed),
    7,
    22,
  );
  const n = days.length;
  const slots = (h1 - h0) * 2;
  const height = slots * SPX;
  const [width, setWidth] = useState(0);
  const colW = width > 0 ? (width - WGUT) / n : 0;
  const [sel, setSel] = useState<Sel | null>(null);
  const [hover, setHover] = useState<{ col: number; slot: number } | null>(null);
  const body = useRef<HostRef>(null);
  const timeOf = (slot: number) => fromMin(Math.min(h0 * 60 + slot * 30, 23 * 60 + 59));
  const dayKey = days.join(',');
  const { canEdit, openEditor } = t;

  // Web: mouse drag selects a range; a tap (touch or pen) picks one hour.
  useEffect(() => {
    if (Platform.OS !== 'web' || !canEdit) return;
    const el = body.current as unknown as HTMLElement | null;
    if (!el) return;
    const list = dayKey.split(',');
    const at = (e: PointerEvent, clamp = false) => {
      const r = el.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      if (!clamp && (x < WGUT || x > r.width || y < 0 || y >= r.height)) return null;
      return {
        col: Math.max(0, Math.min(list.length - 1, Math.floor(((x - WGUT) / (r.width - WGUT)) * list.length))),
        slot: Math.max(0, Math.min(slots - 1, Math.floor(y / SPX))),
      };
    };
    const finish = (s: Sel) => {
      const lo = Math.min(s.a, s.b);
      const hi = Math.max(s.a, s.b) + 1;
      setSel(null);
      openEditor({ kind: 'activity', day: list[s.col], start: timeOf(lo), end: timeOf(hi) });
    };
    let drag: Sel | null = null;
    let touch = false;
    let y0 = 0;
    // Pressing on an activity: a click opens it, a drag starts a new range on top of it,
    // so one time slot can hold several activities.
    let pending: { col: number; slot: number; y: number } | null = null;
    let swallowClick = false;
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const p = at(e);
      if (!p) return;
      touch = e.pointerType !== 'mouse';
      if ((e.target as HTMLElement).closest('[role="button"]')) {
        if (!touch) pending = { col: p.col, slot: p.slot, y: e.clientY };
        return;
      }
      y0 = e.clientY;
      drag = { col: p.col, a: p.slot, b: p.slot };
      if (!touch) {
        e.preventDefault();
        setHover(null);
        setSel(drag);
      }
    };
    const onMove = (e: PointerEvent) => {
      if (pending) {
        if (Math.abs(e.clientY - pending.y) < 6) return;
        drag = { col: pending.col, a: pending.slot, b: pending.slot };
        pending = null;
        swallowClick = true;
        window.getSelection?.()?.removeAllRanges();
        setHover(null);
      }
      if (!drag) {
        if (e.pointerType !== 'mouse') return;
        const p = (e.target as HTMLElement).closest?.('[role="button"]') ? null : at(e);
        setHover((h) => (p ? (h && h.col === p.col && h.slot === p.slot ? h : p) : null));
        return;
      }
      if (touch) {
        if (Math.abs(e.clientY - y0) > 8) drag = null; // it's a scroll
        return;
      }
      e.preventDefault();
      const p = at(e, true)!;
      if (p.slot !== drag.b || !sel0) {
        drag = { ...drag, b: p.slot };
        sel0 = true;
        setSel(drag);
      }
    };
    let sel0 = false;
    const onUp = () => {
      pending = null;
      sel0 = false;
      if (swallowClick) setTimeout(() => (swallowClick = false), 0);
      if (!drag) return;
      const s = touch ? { ...drag, b: Math.min(slots - 1, drag.a + 1) } : drag;
      drag = null;
      finish(s);
    };
    const onCancel = () => {
      drag = null;
      pending = null;
      setSel(null);
    };
    const onClick = (e: MouseEvent) => {
      if (!swallowClick) return;
      swallowClick = false;
      e.stopPropagation();
      e.preventDefault();
    };
    el.addEventListener('click', onClick, true);
    el.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    return () => {
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('click', onClick, true);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayKey, h0, slots, canEdit, openEditor]);

  const box = (s: Sel) => {
    const lo = Math.min(s.a, s.b);
    const hi = Math.max(s.a, s.b) + 1;
    return { lo, hi, left: WGUT + s.col * colW + 2, width: colW - 4, top: lo * SPX, height: (hi - lo) * SPX };
  };
  const focus = t.focusDay;

  return (
    <View style={[styles.card, { padding: 10, paddingTop: 12, gap: 6 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.cardTitle}>Theo giờ</Text>
          <Text style={styles.cardHint} numberOfLines={2}>
            {canEdit
              ? Platform.OS === 'web'
                ? 'Kéo (hoặc chạm) ô trống để chọn khung giờ, mỗi ô 30 phút. Chạm tên ngày để xem trên bản đồ.'
                : 'Chạm ô trống để lên kế hoạch. Chạm tên ngày để xem trên bản đồ.'
              : 'Chạm tên ngày để xem trên bản đồ.'}
          </Text>
        </View>
      </View>

      {/* Day headers */}
      <View style={{ flexDirection: 'row' }}>
        <View style={{ width: WGUT }} />
        {days.map((d, i) => {
          const isToday = d === today;
          const on = focus === d;
          const x = infos[i];
          return (
            <Pressable
              key={d}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${dayLabel(d)}, ${x.acts.length} hoạt động`}
              onPress={() => t.setFocusDay(on ? null : d)}
              onLongPress={() => open(d)}
              style={({ hovered, pressed }) => [
                styles.wkHead,
                on && styles.wkHeadOn,
                !on && (hovered || pressed) ? { backgroundColor: '#F6F4FF' } : null,
              ]}>
              <Text style={[styles.wkDow, on && { color: palette.purpleDark }]}>{dow(d)}</Text>
              <View style={[styles.wkNum, isToday && { backgroundColor: palette.coral }]}>
                <Text style={[styles.wkNumText, isToday && { color: '#fff' }]}>{parseISODate(d).getDate()}</Text>
              </View>
              <View style={styles.wkDots}>
                {x.acts.slice(0, 4).map((a) => (
                  <View
                    key={a.id}
                    style={[styles.ticketDot, { width: 4, height: 4, backgroundColor: vivid(a.category) }]}
                  />
                ))}
              </View>
            </Pressable>
          );
        })}
      </View>

      {focus && days.includes(focus) ? (
        <View style={styles.wkFocus}>
          <View style={styles.wkFocusDot} />
          <Text style={styles.wkFocusText} numberOfLines={1}>
            Ngày {t.days.indexOf(focus) + 1} · {dayLabel(focus)} đang nổi bật trên bản đồ
          </Text>
          <Text accessibilityRole="link" onPress={() => open(focus)} style={styles.wkFocusLink}>
            Mở ngày
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Bỏ chọn ngày"
            hitSlop={8}
            onPress={() => t.setFocusDay(null)}>
            <Icon name="x" size={14} color={palette.purpleDark} strokeWidth={2.6} />
          </Pressable>
        </View>
      ) : null}

      {/* Grid */}
      <View
        ref={body}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        style={[
          { height, position: 'relative', marginTop: 4 },
          Platform.OS === 'web'
            ? ({ userSelect: 'none', cursor: canEdit ? 'crosshair' : 'default' } as ViewStyle)
            : null,
        ]}
        onPointerLeave={() => setHover(null)}>
        {Platform.OS !== 'web' && canEdit && colW > 0 ? (
          <Pressable
            accessibilityLabel="Chọn giờ để lên kế hoạch"
            style={StyleSheet.absoluteFill}
            onPress={(e) => {
              const { locationX: x, locationY: y } = e.nativeEvent;
              if (x < WGUT) return;
              const col = Math.min(n - 1, Math.floor((x - WGUT) / colW));
              const slot = Math.max(0, Math.min(slots - 2, Math.floor(y / SPX)));
              openEditor({ kind: 'activity', day: days[col], start: timeOf(slot), end: timeOf(slot + 2) });
            }}
          />
        ) : null}

        {/* night tint */}
        {Array.from({ length: h1 - h0 }, (_, i) => h0 + i)
          .filter((h) => h < 6 || h >= 18)
          .map((h) => (
            <View
              key={`n${h}`}
              pointerEvents="none"
              style={[styles.wkNight, { top: (h - h0) * 2 * SPX, height: 2 * SPX }]}
            />
          ))}

        {/* focus + today columns */}
        {colW > 0
          ? days.map((d, i) =>
              d === focus || d === today ? (
                <View
                  key={`c${d}`}
                  pointerEvents="none"
                  style={[
                    styles.wkColTint,
                    { left: WGUT + i * colW, width: colW },
                    d === focus
                      ? { backgroundColor: 'rgba(91,61,245,0.07)' }
                      : { backgroundColor: 'rgba(255,107,74,0.05)' },
                  ]}
                />
              ) : null,
            )
          : null}

        {/* slot lines + hour labels */}
        {Array.from({ length: slots + 1 }, (_, s) => (
          <View
            key={`l${s}`}
            pointerEvents="none"
            style={[styles.wkLine, { top: s * SPX }, s % 2 ? styles.wkHalf : null]}
          />
        ))}
        {Array.from({ length: h1 - h0 + 1 }, (_, i) => h0 + i).map((h) => (
          <Text
            key={`h${h}`}
            pointerEvents="none"
            style={[styles.wkHour, { top: (h - h0) * 2 * SPX - 7 }, (h < 6 || h >= 18) && { color: '#8C84D6' }]}>
            {String(h % 24).padStart(2, '0')}:00
          </Text>
        ))}

        {/* column separators */}
        {colW > 0
          ? days.map((d, i) => (
              <View key={`s${d}`} pointerEvents="none" style={[styles.wkSep, { left: WGUT + i * colW }]} />
            ))
          : null}

        {/* hover ghost */}
        {hover && !sel && colW > 0 ? (
          <View
            pointerEvents="none"
            style={[
              styles.wkGhost,
              { left: WGUT + hover.col * colW + 2, width: colW - 4, top: hover.slot * SPX + 1, height: SPX - 2 },
            ]}>
            <Text style={styles.wkGhostText} numberOfLines={1}>
              + {timeOf(hover.slot)}
            </Text>
          </View>
        ) : null}

        {/* activities */}
        {colW > 0
          ? days.flatMap((d, i) => {
              const L = lanes(infos[i].timed);
              return infos[i].timed.map((a) => {
                const st = toMin(a.start_time)!;
                const en = Math.max(toMin(a.end_time) ?? st + 60, st + 30);
                const ln = L[a.id];
                // Keep a free strip on the right of each day to drag a new range in.
                const w = (colW - 14) / ln.n;
                const c = CATEGORIES[a.category];
                const done = t.actualByActivity.has(a.id);
                const h = Math.max(SPX - 2, ((en - st) / 30) * SPX - 2);
                const dim = focus != null && focus !== d;
                return (
                  <Pressable
                    key={a.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${dayLabel(d)} ${hhmm(a.start_time)} ${a.title}`}
                    onPress={() => t.openEditor({ kind: 'activity', activity: a })}
                    style={({ hovered, pressed }) => [
                      styles.wkBlock,
                      {
                        left: WGUT + i * colW + ln.lane * w + 2,
                        width: w - 4,
                        top: ((st - h0 * 60) / 30) * SPX + 1,
                        height: h,
                        backgroundColor: c.bg,
                        borderColor: done ? c.bg : `${vivid(a.category)}99`,
                        borderStyle: done ? 'solid' : 'dashed',
                        opacity: dim ? 0.45 : 1,
                      },
                      (hovered || pressed) && { boxShadow: '0 6px 14px rgba(30,24,80,0.18)', zIndex: 3 },
                    ]}>
                    <View style={[styles.stripe, { width: 3, backgroundColor: vivid(a.category) }]} />
                    <Text style={styles.wkBlockTitle} numberOfLines={h > 60 ? 3 : h > 40 ? 2 : 1}>
                      {a.title}
                    </Text>
                    {h > 34 && w > 50 ? (
                      <Text style={[styles.wkBlockTime, { color: c.color }]} numberOfLines={1}>
                        {hhmm(a.start_time)}
                        {a.end_time && w >= 96 ? `–${hhmm(a.end_time)}` : ''}
                      </Text>
                    ) : null}
                  </Pressable>
                );
              });
            })
          : null}

        {/* unplanned spending: dots in each day's free strip */}
        {colW > 0
          ? days.flatMap((d, i) =>
              infos[i].log
                .filter((e) => e.spent_at && !e.activity_id)
                .map((e) => {
                  const m = toMin(e.spent_at)!;
                  if (m < h0 * 60 || m > h1 * 60) return null;
                  return (
                    <Pressable
                      key={`x${e.id}`}
                      accessibilityRole="button"
                      accessibilityLabel={`Chi tiêu ${hhmm(e.spent_at)} ${e.title} ${formatMoneyShort(e.amount)}`}
                      onPress={() => t.openEditor({ kind: 'expense', expense: e })}
                      style={[styles.wkCoin, { left: WGUT + (i + 1) * colW - 13, top: ((m - h0 * 60) / 30) * SPX - 6 }]}
                    />
                  );
                }),
            )
          : null}

        {/* selection */}
        {sel && colW > 0
          ? (() => {
              const b = box(sel);
              return (
                <View
                  pointerEvents="none"
                  style={[styles.wkSel, { left: b.left, width: b.width, top: b.top, height: b.height }]}>
                  <Text style={styles.wkSelText} numberOfLines={2}>
                    {timeOf(b.lo)} – {timeOf(b.hi)}
                  </Text>
                </View>
              );
            })()
          : null}

        {/* now */}
        {colW > 0 && days.includes(today) && now >= h0 * 60 && now <= h1 * 60 ? (
          <>
            <View
              pointerEvents="none"
              style={[styles.wkNow, { top: ((now - h0 * 60) / 30) * SPX, left: WGUT, right: 0, opacity: 0.3 }]}
            />
            <View
              pointerEvents="none"
              style={[
                styles.wkNow,
                { top: ((now - h0 * 60) / 30) * SPX, left: WGUT + days.indexOf(today) * colW, width: colW },
              ]}>
              <View style={[styles.nowDot, { left: -5 }]} />
            </View>
          </>
        ) : null}
      </View>
    </View>
  );
}

function Tile({
  icon,
  bg,
  fg,
  dot,
  label,
  value,
  sub,
  onPress,
}: {
  icon: IconName;
  bg: string;
  fg: string;
  dot: string;
  label: string;
  value: string;
  sub: string;
  onPress?: () => void;
}) {
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.tile, { backgroundColor: bg }, pressed && { transform: [{ scale: 0.97 }] }]}>
      <View style={[styles.tileIcon, { backgroundColor: dot }]}>
        <Icon name={icon} size={15} color="#fff" strokeWidth={2.4} />
      </View>
      <Text style={[styles.tileLabel, { color: fg }]} numberOfLines={1}>
        {label}
      </Text>
      <Text style={styles.tileValue} numberOfLines={1}>
        {value}
      </Text>
      <Text style={[styles.tileSub, { color: fg }]} numberOfLines={1}>
        {sub}
      </Text>
    </Pressable>
  );
}

function Legend({ swatch, label, dashed }: { swatch: string; label: string; dashed?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      <View
        style={[
          { width: 10, height: 10, borderRadius: 3, backgroundColor: swatch },
          dashed && { borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.muted },
        ]}
      />
      <Text style={styles.legendText}>{label}</Text>
    </View>
  );
}

function PagerBtn({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: IconName;
  label: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      hitSlop={6}
      style={[styles.pagerBtn, disabled && { opacity: 0.35 }]}>
      <Icon name={icon} size={18} color={colors.accent} strokeWidth={2.6} />
    </Pressable>
  );
}

/* ------------------------------------------------------------------ month */

function MonthView({ selected, open, wide }: { selected: string; open: (d: string) => void; wide: boolean }) {
  const t = useTrip();
  const info = useDayInfo();
  const today = todayISO();
  const first = parseISODate(t.days[0]);
  const last = parseISODate(t.days[t.days.length - 1]);
  const sel = parseISODate(selected);
  const [ym, setYm] = useState({ y: sel.getFullYear(), m: sel.getMonth() });
  const canPrev = ym.y > first.getFullYear() || (ym.y === first.getFullYear() && ym.m > first.getMonth());
  const canNext = ym.y < last.getFullYear() || (ym.y === last.getFullYear() && ym.m < last.getMonth());
  const shift = (n: number) => {
    const d = new Date(ym.y, ym.m + n, 1);
    setYm({ y: d.getFullYear(), m: d.getMonth() });
  };

  const lead = (new Date(ym.y, ym.m, 1).getDay() + 6) % 7; // Monday first
  const daysInMonth = new Date(ym.y, ym.m + 1, 0).getDate();
  const cells: (string | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => toISODate(new Date(ym.y, ym.m, i + 1))),
  ];
  while (cells.length % 7) cells.push(null);
  const inTrip = new Set(t.days);
  const startDay = t.days[0];
  const endDay = t.days[t.days.length - 1];
  const rows = t.days.filter((d) => {
    const x = parseISODate(d);
    return x.getFullYear() === ym.y && x.getMonth() === ym.m;
  });

  const calendar = (
    <View style={styles.card}>
      <View style={styles.monthHead}>
        <PagerBtn icon="chevronLeft" label="Tháng trước" disabled={!canPrev} onPress={() => shift(-1)} />
        <Text style={styles.monthTitle}>{monthLabel(ym.y, ym.m)}</Text>
        <PagerBtn icon="chevronRight" label="Tháng sau" disabled={!canNext} onPress={() => shift(1)} />
      </View>
      <View style={styles.grid7}>
        {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((d) => (
          <Text key={d} style={[styles.gridHead, d === 'CN' && { color: palette.coralDark }]}>
            {d}
          </Text>
        ))}
      </View>
      <View style={styles.grid7}>
        {cells.map((d, i) => {
          if (!d) return <View key={`x${i}`} style={styles.cell} />;
          const on = inTrip.has(d);
          const col = i % 7;
          const isStart = d === startDay;
          const isEnd = d === endDay;
          const isToday = d === today;
          const x = on ? info(d) : null;
          return (
            <Pressable
              key={d}
              disabled={!on}
              accessibilityLabel={dayLabel(d)}
              onPress={() => open(d)}
              style={({ pressed }) => [styles.cell, pressed && { opacity: 0.7 }]}>
              {on ? (
                <View
                  style={[
                    styles.band,
                    (isStart || col === 0) && styles.bandStart,
                    (isEnd || col === 6) && styles.bandEnd,
                  ]}
                />
              ) : null}
              <View
                style={[
                  styles.cellNum,
                  on && (isStart || isEnd) && { backgroundColor: palette.purple },
                  isToday && { backgroundColor: palette.coral, ...shadow.coral },
                ]}>
                <Text
                  style={[
                    styles.cellNumText,
                    !on && { color: '#B5B2CC', fontFamily: font.semibold },
                    on && (isStart || isEnd || isToday) && { color: '#fff' },
                  ]}>
                  {parseISODate(d).getDate()}
                </Text>
              </View>
              {x ? (
                <View style={styles.cellDots}>
                  {x.acts.slice(0, 4).map((a) => (
                    <View key={a.id} style={[styles.cellDot, { backgroundColor: vivid(a.category) }]} />
                  ))}
                </View>
              ) : null}
              {x ? (
                <Text style={styles.cellMoney} numberOfLines={1}>
                  {isStart ? 'Đi' : isEnd ? 'Về' : formatMoneyShort(x.est)}
                </Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>
      <View style={styles.legendRow}>
        <Legend swatch={palette.purpleLight} label="Ngày của chuyến" />
        <Legend swatch={palette.purple} label="Đi / về" />
        <Legend swatch={palette.coral} label="Hôm nay" />
      </View>
    </View>
  );

  const list = (
    <View style={{ gap: 10 }}>
      {rows.map((d, i) => {
        const x = info(d);
        const isToday = d === today;
        const idx = t.days.indexOf(d);
        const tone = moneyTone(x.spent, x.est);
        return (
          <Animated.View key={d} entering={FadeInDown.delay(i * 45).duration(360)}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={dayLabel(d)}
              onPress={() => open(d)}
              style={({ pressed }) => [styles.monthRow, isToday && styles.monthRowToday, pressed && { opacity: 0.85 }]}>
              <View
                style={[
                  styles.monthBadge,
                  d < today && { backgroundColor: palette.purpleLight },
                  isToday && { backgroundColor: palette.coral },
                ]}>
                <Text style={[styles.monthBadgeSmall, isToday && { color: '#FFE8E1' }]}>Ngày {idx + 1}</Text>
                <Text style={[styles.monthBadgeNum, isToday && { color: '#fff' }]}>{parseISODate(d).getDate()}</Text>
                <Text style={[styles.monthBadgeSmall, isToday && { color: '#FFE8E1' }]}>{dow(d)}</Text>
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
                <Text style={styles.monthRowTitle} numberOfLines={1}>
                  {x.acts.length ? `${x.acts.length} hoạt động` : 'Ngày tự do'}
                  {x.span ? <Text style={styles.monthRowSpan}>{`  ${x.span}`}</Text> : null}
                </Text>
                {x.places.length ? (
                  <Text style={styles.monthRowPlaces} numberOfLines={1}>
                    {x.places.slice(0, 3).join(' › ')}
                  </Text>
                ) : null}
                <CategoryMix by={x.estBy} height={6} />
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <Text style={styles.monthRowMoney}>
                    {x.spent ? formatMoneyShort(x.spent) : 'Chưa chi'} / {formatMoneyShort(x.est)}
                  </Text>
                  <View style={[styles.chip, { backgroundColor: tone.bg }]}>
                    <Text style={[styles.chipText, { color: tone.fg }]}>{tone.text}</Text>
                  </View>
                </View>
              </View>
            </Pressable>
          </Animated.View>
        );
      })}
      {rows.length === 0 ? (
        <Text style={[styles.emptyText, { textAlign: 'center', paddingVertical: 12 }]}>
          Tháng này không có ngày nào của chuyến đi ({dayShort(t.days[0])} –{' '}
          {dayShort(addDays(t.days[0], t.days.length - 1))}).
        </Text>
      ) : null}
    </View>
  );

  return (
    <Animated.View entering={FadeIn.duration(250)} style={{ gap: 14 }}>
      {wide ? (
        <View style={{ flexDirection: 'row', gap: 14, alignItems: 'flex-start' }}>
          <View style={{ flex: 1.15, minWidth: 0 }}>{calendar}</View>
          <View style={{ flex: 1, minWidth: 0 }}>{list}</View>
        </View>
      ) : (
        <>
          {calendar}
          {list}
        </>
      )}
      <Text style={styles.footNote}>
        Cả chuyến dự kiến <Text style={styles.b}>{formatMoney(t.activities.reduce((s, a) => s + a.est_cost, 0))}</Text>{' '}
        · đã chi <Text style={styles.b}>{formatMoney(t.spentTotal)}</Text>
      </Text>
    </Animated.View>
  );
}

/* ------------------------------------------------------------------ styles */

const styles = StyleSheet.create({
  coin: {
    position: 'absolute',
    right: 4,
    height: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    borderRadius: 11,
    backgroundColor: palette.coral,
    borderWidth: 2,
    borderColor: '#fff',
    zIndex: 4,
    boxShadow: '0 3px 8px rgba(255,107,74,0.35)',
  },
  coinText: { fontFamily: font.extrabold, fontSize: 10, color: '#fff' },
  wkCoin: {
    position: 'absolute',
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: palette.coral,
    borderWidth: 2,
    borderColor: '#fff',
    zIndex: 4,
  },
  logRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, borderRadius: 12 },
  logTime: { fontFamily: font.extrabold, fontSize: 12, color: colors.inkSoft },
  logRail: { position: 'absolute', top: 20, bottom: -18, width: 2, backgroundColor: '#EFE7DB' },
  logTitle: { fontFamily: font.bold, fontSize: 13, color: colors.ink },
  logSub: { fontFamily: font.medium, fontSize: 11, color: colors.muted },
  logMoney: { fontFamily: font.extrabold, fontSize: 13, color: colors.ink },
  wkHead: { flex: 1, minWidth: 0, alignItems: 'center', gap: 3, paddingVertical: 6, borderRadius: 14 },
  wkHeadOn: { backgroundColor: palette.purpleLight },
  wkDow: { fontFamily: font.bold, fontSize: 11, color: colors.muted },
  wkNum: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  wkNumText: { fontFamily: font.extrabold, fontSize: 17, color: colors.ink },
  wkDots: { flexDirection: 'row', gap: 2, height: 4 },
  wkFocus: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: palette.purpleLight,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  wkFocusDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: palette.purple },
  wkFocusText: { flex: 1, fontFamily: font.bold, fontSize: 12, color: palette.purpleDark },
  wkFocusLink: { fontFamily: font.extrabold, fontSize: 12, color: palette.purple, textDecorationLine: 'underline' },
  wkLine: { position: 'absolute', left: WGUT - 4, right: 0, height: 1, backgroundColor: '#ECE4D8' },
  wkHalf: { backgroundColor: '#F6F0E7', left: WGUT },
  wkHour: {
    position: 'absolute',
    left: 0,
    width: WGUT - 8,
    textAlign: 'right',
    fontFamily: font.bold,
    fontSize: 10,
    color: colors.muted,
  },
  wkNight: { position: 'absolute', left: WGUT, right: 0, backgroundColor: '#F8F7FF' },
  wkColTint: { position: 'absolute', top: 0, bottom: 0 },
  wkSep: { position: 'absolute', top: 0, bottom: 0, width: 1, backgroundColor: '#F1EADF' },
  wkGhost: {
    position: 'absolute',
    borderRadius: 6,
    backgroundColor: 'rgba(91,61,245,0.10)',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  wkGhostText: { fontFamily: font.extrabold, fontSize: 10, color: palette.purple },
  wkBlock: {
    position: 'absolute',
    borderRadius: 7,
    borderWidth: 1,
    overflow: 'hidden',
    paddingLeft: 6,
    paddingRight: 3,
    paddingVertical: 2,
    gap: 1,
    zIndex: 2,
  },
  wkBlockTitle: { fontFamily: font.bold, fontSize: 11, lineHeight: 14, color: colors.ink },
  wkBlockTime: { fontFamily: font.bold, fontSize: 10, lineHeight: 13 },
  wkSel: {
    position: 'absolute',
    zIndex: 4,
    borderRadius: 8,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: palette.coral,
    backgroundColor: 'rgba(255,107,74,0.16)',
    padding: 4,
  },
  wkSelText: { fontFamily: font.extrabold, fontSize: 11, color: palette.coralDark },
  wkNow: { position: 'absolute', height: 2, backgroundColor: palette.coral, zIndex: 5 },
  header: { gap: 12, justifyContent: 'space-between' },
  h1: { fontFamily: font.display, fontSize: 32, letterSpacing: -1, color: colors.ink },
  h1Sub: { fontFamily: font.medium, fontSize: 13, color: colors.muted },
  switch: { flexDirection: 'row', backgroundColor: '#fff', borderRadius: 16, padding: 4, gap: 4, ...shadow.card },
  switchItem: {
    flexGrow: 1,
    flexBasis: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 40,
    borderRadius: 12,
    paddingHorizontal: 6,
  },
  switchOn: { backgroundColor: palette.purple, boxShadow: '0 6px 14px rgba(91,61,245,0.35)' },
  switchText: { fontFamily: font.bold, fontSize: 13, color: colors.muted },

  card: { backgroundColor: '#fff', borderRadius: 22, padding: 14, gap: 10, ...shadow.card },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardTitle: { fontFamily: font.display, fontSize: 18, letterSpacing: -0.3, color: colors.ink },
  cardHint: { fontFamily: font.medium, fontSize: 12, color: colors.muted },
  cardCount: {
    fontFamily: font.extrabold,
    fontSize: 12,
    color: palette.purpleDark,
    backgroundColor: palette.purpleLight,
    borderRadius: 99,
    paddingHorizontal: 8,
    lineHeight: 20,
    overflow: 'hidden',
  },
  catChip: { width: 22, height: 22, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  chip: { borderRadius: 99, paddingHorizontal: 9 },
  chipText: { fontFamily: font.extrabold, fontSize: 11, lineHeight: 20 },

  // day strip
  ticket: {
    flexGrow: 1,
    minWidth: 70,
    maxWidth: 120,
    borderRadius: 18,
    paddingVertical: 10,
    alignItems: 'center',
    backgroundColor: '#fff',
    ...shadow.card,
  },
  ticketOn: {
    backgroundColor: palette.purple,
    boxShadow: '0 10px 20px rgba(91,61,245,0.35)',
    transform: [{ translateY: -2 }],
  },
  ticketDay: { fontFamily: font.bold, fontSize: 10, color: colors.muted },
  ticketNum: { fontFamily: font.display, fontSize: 24, lineHeight: 30, color: colors.ink },
  ticketDow: { fontFamily: font.bold, fontSize: 12, color: colors.inkSoft },
  ticketDots: { flexDirection: 'row', gap: 3, marginTop: 6, height: 5 },
  ticketDot: { width: 5, height: 5, borderRadius: 3 },
  todayFlag: {
    position: 'absolute',
    top: -8,
    alignSelf: 'center',
    backgroundColor: palette.coral,
    borderRadius: 99,
    paddingHorizontal: 6,
    zIndex: 2,
  },
  todayFlagText: { fontFamily: font.extrabold, fontSize: 9, lineHeight: 15, color: '#fff' },

  // hero
  hero: {
    backgroundColor: palette.purple,
    borderRadius: 26,
    padding: 18,
    gap: 16,
    overflow: 'hidden',
    boxShadow: '0 14px 30px rgba(91,61,245,0.3)',
  },
  heroSun: {
    position: 'absolute',
    right: -40,
    top: -50,
    width: 150,
    height: 150,
    borderRadius: 75,
    backgroundColor: palette.sun,
    opacity: 0.3,
  },
  heroDot: {
    position: 'absolute',
    right: 120,
    top: -26,
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: palette.coral,
    opacity: 0.55,
  },
  heroEyebrow: {
    fontFamily: font.extrabold,
    fontSize: 12,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: '#E4DEFF',
  },
  heroWhen: { backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: 99, paddingHorizontal: 8 },
  heroWhenText: { fontFamily: font.extrabold, fontSize: 10, lineHeight: 18, color: '#fff' },
  heroTitle: { fontFamily: font.display, fontSize: 24, letterSpacing: -0.4, color: '#fff' },
  heroRoute: { fontFamily: font.semibold, fontSize: 13, color: '#E4DEFF', lineHeight: 19 },
  heroArrow: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroStat: { flex: 1, minWidth: 0, backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 14, padding: 10, gap: 3 },
  heroStatLabel: { fontFamily: font.semibold, fontSize: 11, color: '#E4DEFF', flexShrink: 1 },
  heroStatValue: { fontFamily: font.extrabold, fontSize: 16, letterSpacing: -0.2, color: '#fff' },
  heroTrack: { height: 10, borderRadius: 5, backgroundColor: 'rgba(255,255,255,0.2)', overflow: 'hidden' },
  heroFill: { height: 10, borderRadius: 5 },
  heroSmall: { fontFamily: font.semibold, fontSize: 12, color: '#E4DEFF', flexShrink: 1 },

  // next up
  nextCard: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 20, padding: 12 },
  nextIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  nextEyebrow: {
    fontFamily: font.extrabold,
    fontSize: 11,
    letterSpacing: 0.4,
    color: palette.coralDark,
    textTransform: 'uppercase',
  },
  nextTitle: { fontFamily: font.extrabold, fontSize: 15, color: colors.ink },
  nextSub: { fontFamily: font.medium, fontSize: 12, color: colors.inkSoft },
  nextMap: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },

  // mix
  mixName: { flex: 1, fontFamily: font.bold, fontSize: 13, color: colors.ink },
  mixMoney: { fontFamily: font.bold, fontSize: 12, color: colors.inkSoft },
  mixTrack: { height: 6, borderRadius: 3, backgroundColor: '#F1F0F8', overflow: 'hidden' },
  mixBar: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 3 },

  // untimed
  untimed: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    paddingHorizontal: 10,
    minHeight: 44,
  },
  untimedTitle: { flex: 1, fontFamily: font.bold, fontSize: 13, color: colors.ink },
  untimedMoney: { fontFamily: font.extrabold, fontSize: 12 },

  // hour grid
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: palette.coral,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 34,
    boxShadow: '0 6px 14px rgba(255,107,74,0.35)',
  },
  addBtnText: { fontFamily: font.extrabold, fontSize: 13, color: '#fff' },
  emptyDay: { alignItems: 'center', gap: 6, paddingVertical: 26 },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 20,
    backgroundColor: palette.sunLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: { fontFamily: font.extrabold, fontSize: 15, color: colors.ink },
  emptyText: { fontFamily: font.medium, fontSize: 13, color: colors.muted },
  hourRow: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', alignItems: 'flex-start', borderRadius: 8 },
  hourLabelBox: { width: GUTTER - 6, alignItems: 'flex-end', paddingRight: 8, marginTop: -8, gap: 2 },
  hourLabel: { fontFamily: font.bold, fontSize: 11, color: colors.muted },
  hourLine: { flex: 1, height: 1, backgroundColor: '#EFE7DB' },
  hourNight: { height: PX, backgroundColor: '#F8F7FF', borderTopWidth: 1, borderTopColor: '#EFE7DB' },
  nowLine: { position: 'absolute', left: GUTTER - 8, right: 0, height: 2, backgroundColor: palette.coral, zIndex: 5 },
  nowDot: {
    position: 'absolute',
    left: -6,
    top: -5,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: palette.coral,
    borderWidth: 2,
    borderColor: '#fff',
  },
  nowText: {
    position: 'absolute',
    right: 0,
    top: -10,
    fontFamily: font.extrabold,
    fontSize: 11,
    lineHeight: 20,
    color: '#fff',
    backgroundColor: palette.coral,
    borderRadius: 99,
    paddingHorizontal: 8,
    overflow: 'hidden',
  },
  block: {
    flex: 1,
    borderWidth: 1.5,
    borderRadius: 14,
    paddingLeft: 12,
    paddingRight: 8,
    paddingVertical: 6,
    overflow: 'hidden',
    gap: 2,
  },
  blockLive: {
    borderColor: palette.coral,
    borderWidth: 2,
    borderStyle: 'solid',
    boxShadow: '0 6px 16px rgba(255,107,74,0.3)',
  },
  stripe: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 5 },
  blockChip: { width: 18, height: 18, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  blockRange: { fontFamily: font.extrabold, fontSize: 12, flexShrink: 1 },
  blockMoney: {
    fontFamily: font.extrabold,
    fontSize: 11,
    lineHeight: 18,
    borderRadius: 99,
    paddingHorizontal: 7,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.8)',
  },
  blockTitle: { fontFamily: font.extrabold, fontSize: 14, color: colors.ink, lineHeight: 19 },
  blockNote: { fontFamily: font.medium, fontSize: 11, color: colors.muted, lineHeight: 15 },
  liveTag: { backgroundColor: palette.coral, borderRadius: 99, paddingHorizontal: 6 },
  liveTagText: { fontFamily: font.extrabold, fontSize: 9, lineHeight: 16, color: '#fff' },
  gapLeg: {
    position: 'absolute',
    left: GUTTER + 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: palette.skyLight,
    borderRadius: 99,
    paddingHorizontal: 10,
    height: 24,
  },
  gapLegText: { fontFamily: font.bold, fontSize: 11, color: palette.skyDark },

  // week
  pager: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 6,
    ...shadow.card,
  },
  pagerText: { fontFamily: font.extrabold, fontSize: 14, color: colors.ink },
  pagerBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: palette.purpleLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chart: { flexDirection: 'row', gap: 6, height: 190, alignItems: 'flex-end', marginTop: 4 },
  chartCol: { flex: 1, alignItems: 'center', gap: 6, height: '100%' },
  chartVal: { fontFamily: font.extrabold, fontSize: 11, color: colors.inkSoft },
  chartBars: { flex: 1, width: '100%', flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 3 },
  chartBar: { width: '34%', maxWidth: 18, borderRadius: 6 },
  chartDay: { alignItems: 'center', borderRadius: 10, paddingVertical: 3, paddingHorizontal: 4, minWidth: 34 },
  chartDow: { fontFamily: font.bold, fontSize: 10, color: colors.muted },
  chartNum: { fontFamily: font.extrabold, fontSize: 14, color: colors.ink },
  tick: {
    position: 'absolute',
    top: 0,
    marginLeft: -8,
    width: 16,
    textAlign: 'center',
    fontFamily: font.bold,
    fontSize: 10,
    color: colors.muted,
  },
  weekRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 14, paddingVertical: 4 },
  weekBadge: {
    width: 44,
    height: 50,
    borderRadius: 14,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekBadgeDow: { fontFamily: font.bold, fontSize: 10, color: colors.muted },
  weekBadgeNum: { fontFamily: font.extrabold, fontSize: 17, color: colors.ink, lineHeight: 21 },
  track: { height: 30, borderRadius: 10, backgroundColor: '#F4F2FF', position: 'relative', overflow: 'hidden' },
  trackTick: { position: 'absolute', top: 0, bottom: 0, width: 1, backgroundColor: '#E6E2FA' },
  trackNow: { position: 'absolute', top: 0, bottom: 0, width: 2, marginLeft: -1, backgroundColor: palette.coral },
  seg: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    borderRadius: 7,
    minWidth: 14,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  weekLine: { fontFamily: font.medium, fontSize: 12, color: colors.muted },
  legendRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 4 },
  legendText: { fontFamily: font.semibold, fontSize: 11, color: colors.inkSoft },

  tiles: { flexDirection: 'row', gap: 10 },
  tile: { flex: 1, minWidth: 0, borderRadius: 20, padding: 12, gap: 2 },
  tileIcon: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  tileLabel: { fontFamily: font.bold, fontSize: 11 },
  tileValue: { fontFamily: font.extrabold, fontSize: 17, color: colors.ink },
  tileSub: { fontFamily: font.semibold, fontSize: 11 },

  // month
  monthHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  monthTitle: { fontFamily: font.extrabold, fontSize: 17, color: colors.ink },
  grid7: { flexDirection: 'row', flexWrap: 'wrap' },
  gridHead: {
    width: `${100 / 7}%`,
    textAlign: 'center',
    fontFamily: font.bold,
    fontSize: 11,
    color: colors.muted,
    marginBottom: 2,
  },
  cell: { width: `${100 / 7}%`, height: 66, alignItems: 'center', paddingTop: 8, gap: 3 },
  band: { position: 'absolute', left: 0, right: 0, top: 4, bottom: 4, backgroundColor: palette.purpleLight },
  bandStart: { left: 3, borderTopLeftRadius: 16, borderBottomLeftRadius: 16 },
  bandEnd: { right: 3, borderTopRightRadius: 16, borderBottomRightRadius: 16 },
  cellNum: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  cellNumText: { fontFamily: font.extrabold, fontSize: 14, color: colors.ink },
  cellDots: { flexDirection: 'row', gap: 2, height: 4 },
  cellDot: { width: 4, height: 4, borderRadius: 2 },
  cellMoney: { fontFamily: font.bold, fontSize: 9, color: palette.purpleDark },
  monthRow: {
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    ...shadow.card,
  },
  monthRowToday: { borderWidth: 2, borderColor: palette.coralLight },
  monthBadge: { width: 56, paddingVertical: 8, borderRadius: 16, backgroundColor: colors.bg, alignItems: 'center' },
  monthBadgeSmall: { fontFamily: font.bold, fontSize: 10, color: palette.purpleDark },
  monthBadgeNum: { fontFamily: font.display, fontSize: 22, lineHeight: 26, color: palette.purpleDark },
  monthRowTitle: { fontFamily: font.extrabold, fontSize: 15, color: colors.ink },
  monthRowSpan: { fontFamily: font.semibold, fontSize: 12, color: colors.muted },
  monthRowPlaces: { fontFamily: font.semibold, fontSize: 12, color: colors.accent },
  monthRowMoney: { fontFamily: font.bold, fontSize: 12, color: colors.inkSoft },
  footNote: { fontFamily: font.medium, fontSize: 12, color: colors.muted, textAlign: 'center' },
  b: { fontFamily: font.bold, color: colors.ink },
});
