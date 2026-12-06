import { useEffect, useRef, useState } from 'react';
import { Image, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { Glow } from '@/components/surface';
import { PaperPlane } from '@/components/brand';
import { Icon } from '@/components/icon';
import { CATEGORIES } from '@/lib/categories';
import { dow, hhmm, nowMinutes, toMin, todayISO } from '@/lib/dates';
import { formatMoneyShort, parseISODate } from '@/lib/format';
import { distanceM, formatDistance } from '@/lib/geo';
import { colors, font, palette, radius } from '@/lib/theme';
import type { Activity, Place } from '@/lib/types';

import { stayOnNight, stayTone, StayRibbon } from './stays';
import { activitiesOn, useTrip } from './trip-context';

/**
 * "Hành trình": the whole trip as one vertical story. Each day is a chapter; each timed
 * activity is a stop on a rail, with the travel leg (distance, rough travel time) and any
 * free time between consecutive stops, the cost, and a photo of the place when there is one.
 */

type Status = 'past' | 'now' | 'next';

const TIME_W = 50;
const RAIL_W = 30;

function minutesLabel(m: number): string {
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h) return `${r} phút`;
  return r ? `${h}g${String(r).padStart(2, '0')}` : `${h} giờ`;
}

/** A rough door-to-door estimate: walk short hops, ride a motorbike/taxi otherwise. */
function travel(m: number) {
  const road = m * 1.3;
  if (road < 900) return { walk: true, min: Math.max(2, Math.round(road / 80)) };
  return { walk: false, min: Math.max(3, Math.round(road / 420) + 3) };
}

function stopStatus(day: string, a: Activity, today: string, now: number): Status {
  if (day < today) return 'past';
  if (day > today) return 'next';
  const s = toMin(a.start_time) ?? 0;
  const e = toMin(a.end_time) ?? s + 60;
  if (now >= e) return 'past';
  if (now >= s) return 'now';
  return 'next';
}

function useNow() {
  const [now, setNow] = useState(nowMinutes());
  useEffect(() => {
    const id = setInterval(() => setNow(nowMinutes()), 60000);
    return () => clearInterval(id);
  }, []);
  return now;
}

export function JourneyView({ onOpenDay }: { onOpenDay: (d: string) => void }) {
  const t = useTrip();
  const today = todayISO();
  const now = useNow();
  const [width, setWidth] = useState(0);
  const wide = width >= 680;
  const ongoing = t.days.includes(today);
  // Past days start folded while the trip is running, so today is the first open chapter.
  const [open, setOpen] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(t.days.map((d) => [d, !(ongoing && d < today)])),
  );
  const sections = useRef<Record<string, unknown>>({});

  const placeById = new Map(t.places.map((p) => [p.id, p]));
  const photoByPlace = new Map<string, string>();
  for (const ph of t.photos) if (ph.url && !photoByPlace.has(ph.place_id)) photoByPlace.set(ph.place_id, ph.url);

  // Whole-trip numbers for the header.
  const timedAll = t.activities.filter((a) => a.start_time);
  let km = 0;
  for (const d of t.days) {
    const ps = activitiesOn(timedAll, d)
      .map((a) => (a.place_id ? placeById.get(a.place_id) : undefined))
      .filter((p): p is Place => !!p);
    for (let i = 1; i < ps.length; i++) km += distanceM(ps[i - 1], ps[i]);
  }
  const stops = new Set(t.activities.map((a) => a.place_id).filter(Boolean)).size;
  const est = t.activities.reduce((s, a) => s + a.est_cost, 0);

  const jump = (d: string) => {
    setOpen((o) => ({ ...o, [d]: true }));
    const node = sections.current[d] as unknown as { scrollIntoView?: (o: object) => void } | null;
    if (Platform.OS === 'web') setTimeout(() => node?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }), 60);
    else onOpenDay(d);
  };

  return (
    <Animated.View
      entering={FadeIn.duration(250)}
      style={{ gap: 16 }}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <RouteStrip days={t.days} today={today} onPick={jump} />

      <View style={styles.statsRow}>
        <Stat icon="calendar" value={`${t.days.length} ngày`} label={`${t.activities.length} hoạt động`} />
        <Stat
          icon="mapPin"
          value={`${stops} điểm`}
          label={km ? `khoảng ${formatDistance(km)} đường đi` : 'chưa có địa điểm'}
        />
        <Stat
          icon="wallet"
          value={formatMoneyShort(t.spentTotal)}
          label={`đã chi / ${formatMoneyShort(est)} dự kiến`}
          tone={est && t.spentTotal > est ? palette.coralDark : undefined}
        />
      </View>

      <StayRibbon />

      {t.days.map((d, i) => (
        <View key={d} ref={(r) => void (sections.current[d] = r)} collapsable={false}>
          <DayChapter
            day={d}
            index={i}
            today={today}
            now={now}
            wide={wide}
            open={open[d] ?? true}
            toggle={() => setOpen((o) => ({ ...o, [d]: !(o[d] ?? true) }))}
            last={i === t.days.length - 1}
            placeById={placeById}
            photoByPlace={photoByPlace}
            onOpenDay={onOpenDay}
          />
        </View>
      ))}
    </Animated.View>
  );
}

/* ------------------------------------------------------------------ route strip */

function RouteStrip({ days, today, onPick }: { days: string[]; today: string; onPick: (d: string) => void }) {
  const idx = days.indexOf(today);
  const state = idx < 0 ? (today < days[0] ? 'before' : 'after') : 'during';
  const progress = state === 'before' ? 0 : state === 'after' ? 1 : days.length === 1 ? 0.5 : idx / (days.length - 1);
  const headline =
    state === 'during'
      ? `Ngày ${idx + 1}/${days.length} của chuyến đi`
      : state === 'before'
        ? `Còn ${Math.round((parseISODate(days[0]).getTime() - parseISODate(today).getTime()) / 864e5)} ngày nữa là khởi hành`
        : 'Chuyến đi đã kết thúc';
  return (
    <View style={styles.strip}>
      <Glow />
      <View style={styles.stripSun} />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <View style={{ gap: 2, flexShrink: 1 }}>
          <Text style={styles.stripEyebrow}>Hành trình</Text>
          <Text style={styles.stripTitle}>{headline}</Text>
        </View>
        <PaperPlane size={22} color="#fff" trailColor="#fff" />
      </View>
      <View style={styles.track}>
        <View style={styles.trackLine} />
        <View style={[styles.trackFill, { width: `${progress * 100}%` }]} />
        <View style={styles.stations}>
          {days.map((d, i) => {
            const past = d < today;
            const on = d === today;
            return (
              <Pressable
                key={d}
                accessibilityRole="button"
                accessibilityLabel={`Ngày ${i + 1}`}
                onPress={() => onPick(d)}
                hitSlop={6}
                style={styles.station}>
                <View
                  style={[
                    styles.stationDot,
                    past && { backgroundColor: palette.sun, borderColor: palette.sun },
                    on && styles.stationNow,
                  ]}>
                  {past ? <Icon name="check" size={11} color={palette.purpleDark} strokeWidth={3} /> : null}
                  {on ? <View style={styles.stationCore} /> : null}
                </View>
                <Text style={[styles.stationDay, on && { color: '#fff' }]}>N{i + 1}</Text>
                <Text style={styles.stationDate}>{dow(d)}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

function Stat({
  icon,
  value,
  label,
  tone,
}: {
  icon: 'calendar' | 'mapPin' | 'wallet';
  value: string;
  label: string;
  tone?: string;
}) {
  return (
    <View style={styles.stat}>
      <View style={styles.statIcon}>
        <Icon name={icon} size={15} color={colors.accent} />
      </View>
      <View style={{ flexShrink: 1, minWidth: 0 }}>
        <Text style={[styles.statValue, tone ? { color: tone } : null]} numberOfLines={1}>
          {value}
        </Text>
        <Text style={styles.statLabel} numberOfLines={2}>
          {label}
        </Text>
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ one day */

function DayChapter({
  day,
  index,
  today,
  now,
  wide,
  open,
  toggle,
  last,
  placeById,
  photoByPlace,
  onOpenDay,
}: {
  day: string;
  index: number;
  today: string;
  now: number;
  wide: boolean;
  open: boolean;
  toggle: () => void;
  last: boolean;
  placeById: Map<string, Place>;
  photoByPlace: Map<string, string>;
  onOpenDay: (d: string) => void;
}) {
  const t = useTrip();
  const acts = activitiesOn(t.activities, day);
  const timed = acts.filter((a) => a.start_time);
  const untimed = acts.filter((a) => !a.start_time);
  const est = acts.reduce((s, a) => s + a.est_cost, 0);
  const spent = t.expenses.filter((e) => e.spent_on === day).reduce((s, e) => s + e.amount, 0);
  const isToday = day === today;
  const past = day < today;
  const date = parseISODate(day);
  const span = timed.length
    ? `${hhmm(timed[0].start_time)} – ${hhmm(timed[timed.length - 1].end_time ?? timed[timed.length - 1].start_time)}`
    : null;
  // Where everyone sleeps tonight (from the trip's stays), shown as the day's last stop.
  const stay = stayOnNight(t.stays, day);
  const tone = stay ? stayTone(t.stays, stay.id) : null;
  const night = !last;
  const highlights = [
    ...new Set(timed.map((a) => (a.place_id ? placeById.get(a.place_id)?.name : null)).filter(Boolean)),
  ].slice(0, 3) as string[];

  const side = wide && open;
  const summary = (
    <View style={{ gap: 4 }}>
      {highlights.length && (side || !open) ? (
        <View style={styles.hlRow}>
          <Icon name="route" size={13} color={colors.accent} />
          <Text style={styles.dayHighlights} numberOfLines={side ? 4 : 1}>
            {highlights.join('  →  ')}
          </Text>
        </View>
      ) : null}
      <Text style={styles.dayMoney}>
        {spent ? `Đã chi ${formatMoneyShort(spent)}` : `Dự kiến ${formatMoneyShort(est)}`}
        {spent && est ? (
          <Text style={{ color: spent > est ? palette.coralDark : palette.mintDark }}>
            {'  ·  '}
            {spent > est ? 'vượt' : 'dưới dự kiến'} {formatMoneyShort(Math.abs(spent - est))}
          </Text>
        ) : null}
      </Text>
    </View>
  );

  const head = (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      onPress={toggle}
      style={[styles.dayHead, side && styles.dayHeadWide]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View
          style={[
            styles.dayNum,
            past && { backgroundColor: palette.purpleLight },
            isToday && { backgroundColor: palette.coral },
          ]}>
          <Text style={[styles.dayNumSmall, isToday && { color: '#fff' }]}>Ngày</Text>
          <Text style={[styles.dayNumBig, isToday && { color: '#fff' }]}>{index + 1}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <Text style={styles.dayDate}>
              {dow(day)}, {date.getDate()}/{date.getMonth() + 1}
            </Text>
            {isToday ? (
              <View style={[styles.badge, { backgroundColor: palette.coralLight }]}>
                <Text style={[styles.badgeText, { color: palette.coralDark }]}>Hôm nay</Text>
              </View>
            ) : past ? (
              <View style={[styles.badge, { backgroundColor: palette.mintLight }]}>
                <Text style={[styles.badgeText, { color: palette.mintDark }]}>Đã đi</Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.dayMeta} numberOfLines={side ? 2 : 1}>
            {acts.length ? `${acts.length} hoạt động${span ? ` · ${span}` : ''}` : 'Chưa có kế hoạch'}
          </Text>
        </View>
        <View style={[styles.chev, open && { transform: [{ rotate: '90deg' }] }]}>
          <Icon name="chevronRight" size={16} color={colors.muted} />
        </View>
      </View>
      {side || !open ? summary : null}
    </Pressable>
  );

  const body = open ? (
    <Animated.View entering={FadeIn.duration(220)} style={{ flex: 1, minWidth: 0 }}>
      {timed.length === 0 && untimed.length === 0 ? (
        <View style={styles.emptyDay}>
          <Text style={styles.emptyText}>Ngày trống, còn nhiều chỗ cho những điều bất ngờ.</Text>
        </View>
      ) : null}
      {timed.map((a, i) => {
        const prev = timed[i - 1];
        const place = a.place_id ? placeById.get(a.place_id) : undefined;
        const prevPlace = prev?.place_id ? placeById.get(prev.place_id) : undefined;
        const raw = stopStatus(day, a, today, now);
        // Money already spent on it means it happened, whatever the clock says.
        const status: Status = raw === 'next' && day <= today && t.actualByActivity.has(a.id) ? 'past' : raw;
        return (
          <View key={a.id}>
            {prev ? <Leg prev={prev} next={a} from={prevPlace} to={place} past={status !== 'next'} /> : null}
            <Stop
              a={a}
              index={i}
              status={status}
              place={place}
              photo={place ? photoByPlace.get(place.id) : undefined}
              actual={t.actualByActivity.get(a.id)}
              first={i === 0}
              last={i === timed.length - 1 && !night}
            />
          </View>
        );
      })}
      {night ? (
        <View style={styles.row}>
          <View style={styles.timeCol} />
          <View style={styles.railCol}>
            <View style={[styles.railLine, { top: 0, height: 10 }, past && styles.railPast]} />
            <View
              style={[
                styles.node,
                styles.nodeNight,
                tone && { backgroundColor: tone.main },
                !stay && styles.nodeNightMissing,
              ]}>
              <Icon name="moon" size={13} color={stay ? '#fff' : palette.coralDark} />
            </View>
          </View>
          <Pressable
            accessibilityRole="button"
            disabled={!stay && !t.canEdit}
            onPress={() => t.openEditor(stay ? { kind: 'stay', stay } : { kind: 'stay', night: day })}
            style={[styles.nightCard, tone && { backgroundColor: tone.light }, !stay && styles.nightCardMissing]}>
            {stay ? (
              <Text style={styles.nightText} numberOfLines={1}>
                Nghỉ đêm ở <Text style={{ fontFamily: font.bold, color: colors.ink }}>{stay.name}</Text>
                {stay.check_in === day ? <Text style={{ color: tone!.dark }}> · nhận phòng</Text> : null}
              </Text>
            ) : (
              <Text style={[styles.nightText, { color: palette.coralDark, fontFamily: font.bold }]} numberOfLines={1}>
                Đêm này chưa có chỗ ở{t.canEdit ? ' · chạm để thêm' : ''}
              </Text>
            )}
          </Pressable>
        </View>
      ) : null}
      {untimed.length ? (
        <View style={styles.untimedBox}>
          <Text style={styles.caps}>Chưa xếp giờ</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {untimed.map((a) => {
              const c = CATEGORIES[a.category];
              return (
                <Pressable
                  key={a.id}
                  accessibilityRole="button"
                  onPress={() => t.openEditor({ kind: 'activity', activity: a })}
                  style={[styles.untimedChip, { backgroundColor: c.bg }]}>
                  <Icon name={c.icon} size={13} color={c.color} />
                  <Text style={[styles.untimedText, { color: c.color }]} numberOfLines={1}>
                    {a.title}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}
      <View style={[styles.dayActions, { paddingLeft: wide ? 0 : TIME_W + RAIL_W + 8 }]}>
        {t.canEdit ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => t.openEditor({ kind: 'activity', day })}
            style={styles.addStop}>
            <Icon name="plus" size={14} color={colors.accent} strokeWidth={2.6} />
            <Text style={styles.addStopText}>Thêm điểm dừng</Text>
          </Pressable>
        ) : null}
        <Pressable accessibilityRole="button" onPress={() => onOpenDay(day)} style={styles.addStop}>
          <Icon name="clock" size={14} color={colors.accent} />
          <Text style={styles.addStopText}>Xem theo giờ</Text>
        </Pressable>
      </View>
    </Animated.View>
  ) : null;

  return (
    <Animated.View
      entering={FadeInDown.delay(Math.min(index, 6) * 50).duration(380)}
      style={[styles.chapter, side && { flexDirection: 'row', gap: 18 }, isToday && styles.chapterToday]}>
      {head}
      {body}
    </Animated.View>
  );
}

/* ------------------------------------------------------------------ stop & leg */

function Stop({
  a,
  index,
  status,
  place,
  photo,
  actual,
  first,
  last,
}: {
  a: Activity;
  index: number;
  status: Status;
  place: Place | undefined;
  photo: string | undefined;
  actual: number | undefined;
  first: boolean;
  last: boolean;
}) {
  const t = useTrip();
  const c = CATEGORIES[a.category];
  const s = toMin(a.start_time) ?? 0;
  const e = toMin(a.end_time);
  const dur = e != null && e > s ? e - s : null;
  const over = actual != null && a.est_cost > 0 && actual > a.est_cost;
  const money =
    actual != null
      ? {
          text: `Đã chi ${formatMoneyShort(actual)}`,
          bg: '#fff',
          bd: over ? palette.coral : `${c.color}44`,
          fg: over ? palette.coralDark : c.color,
        }
      : a.est_cost && status === 'past'
        ? {
            // Over and nothing logged: a gentle nudge rather than a plan figure.
            text: `Chưa ghi · ~${formatMoneyShort(a.est_cost)}`,
            bg: '#fff',
            bd: palette.coral,
            fg: palette.coralDark,
          }
        : a.est_cost
          ? {
              text: `Dự kiến ${formatMoneyShort(a.est_cost)}`,
              bg: palette.sunLight,
              bd: palette.sunLight,
              fg: palette.sunDark,
            }
          : { text: 'Miễn phí', bg: palette.mintLight, bd: palette.mintLight, fg: palette.mintDark };
  const done = status === 'past';
  const now = status === 'now';

  return (
    <Animated.View entering={FadeInDown.delay(Math.min(index, 8) * 45).duration(360)} style={styles.row}>
      <View style={styles.timeCol}>
        <Text style={[styles.timeStart, now && { color: palette.coralDark }, done && { color: colors.muted }]}>
          {hhmm(a.start_time)}
        </Text>
        {dur ? <Text style={styles.timeDur}>{minutesLabel(dur)}</Text> : null}
      </View>
      <View style={styles.railCol}>
        {!first ? (
          <View style={[styles.railLine, { top: 0, height: 14 }, done || now ? styles.railPast : null]} />
        ) : null}
        {!last ? <View style={[styles.railLine, { top: 14, bottom: 0 }, done ? styles.railPast : null]} /> : null}
        {now ? <Pulse /> : null}
        <View
          style={[
            styles.node,
            { backgroundColor: done || now ? c.color : '#fff', borderColor: c.color },
            now && { borderColor: palette.coral, borderWidth: 3 },
          ]}>
          {done ? (
            <Icon name="check" size={13} color="#fff" strokeWidth={3} />
          ) : (
            <Icon name={c.icon} size={13} color={now ? '#fff' : c.color} />
          )}
        </View>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${hhmm(a.start_time)} ${a.title}`}
        onPress={() => t.openEditor({ kind: 'activity', activity: a })}
        style={({ pressed }) => [
          styles.card,
          now && styles.cardNow,
          done && { backgroundColor: '#FBFAFE' },
          { opacity: pressed ? 0.88 : 1 },
        ]}>
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          {now ? (
            <View style={styles.nowTag}>
              <View style={styles.nowDot} />
              <Text style={styles.nowTagText}>Đang diễn ra</Text>
            </View>
          ) : null}
          <Text style={[styles.cardTitle, done && { color: colors.inkSoft }]} numberOfLines={2}>
            {a.title}
          </Text>
          {place ? (
            <View
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', maxWidth: '100%' }}>
              <Icon name="mapPin" size={12} color={colors.accent} />
              {/* A Text link, not a nested button: the card itself is already pressable. */}
              <Text
                accessibilityRole="link"
                accessibilityLabel={`Xem ${place.name} trên bản đồ`}
                onPress={() => t.showPlace(place.id)}
                style={styles.cardPlace}
                numberOfLines={1}>
                {place.name}
              </Text>
            </View>
          ) : null}
          {a.note ? (
            <Text style={styles.cardNote} numberOfLines={2}>
              {a.note}
            </Text>
          ) : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 2 }}>
            <View style={[styles.money, { backgroundColor: money.bg, borderColor: money.bd }]}>
              <Text style={[styles.moneyText, { color: money.fg }]}>{money.text}</Text>
            </View>
            <Text style={[styles.catText, { color: c.color }]}>{c.name}</Text>
          </View>
        </View>
        {photo ? <Image source={{ uri: photo }} style={styles.photo} accessibilityIgnoresInvertColors /> : null}
      </Pressable>
    </Animated.View>
  );
}

function Leg({
  prev,
  next,
  from,
  to,
  past,
}: {
  prev: Activity;
  next: Activity;
  from: Place | undefined;
  to: Place | undefined;
  past: boolean;
}) {
  const end = toMin(prev.end_time) ?? (toMin(prev.start_time) ?? 0) + 60;
  const gap = (toMin(next.start_time) ?? 0) - end;
  const same = from && to && from.id === to.id;
  const dist = from && to && !same ? distanceM(from, to) : null;
  const tr = dist != null ? travel(dist) : null;
  const tight = tr && gap >= 0 && gap < tr.min;
  const parts: string[] = [];
  if (tr && dist != null)
    parts.push(`${formatDistance(dist)} · ${tr.walk ? 'đi bộ' : 'đi xe'} ${minutesLabel(tr.min)}`);
  if (gap >= 30) parts.push(`rảnh ${minutesLabel(gap - (tr?.min ?? 0) > 0 ? gap - (tr?.min ?? 0) : gap)}`);
  if (gap < 0) parts.push('trùng giờ');
  if (!parts.length)
    return (
      <View style={styles.legSpacer}>
        <View style={[styles.railLine, styles.legRail, past && styles.railPast]} />
      </View>
    );
  return (
    <View style={styles.legRow}>
      <View style={styles.timeCol} />
      <View style={styles.railCol}>
        <View style={[styles.railLine, { top: 0, bottom: 0 }, past && styles.railPast]} />
      </View>
      <View style={[styles.leg, (tight || gap < 0) && { backgroundColor: palette.coralLight }]}>
        <Icon
          name={tr ? (tr.walk ? 'walk' : 'catGo') : 'clock'}
          size={13}
          color={tight || gap < 0 ? palette.coralDark : colors.muted}
        />
        <Text style={[styles.legText, (tight || gap < 0) && { color: palette.coralDark }]} numberOfLines={2}>
          {parts.join(' · ')}
          {tight ? ' · hơi gấp' : ''}
        </Text>
      </View>
    </View>
  );
}

function Pulse() {
  const v = useSharedValue(0);
  useEffect(() => {
    v.set(withRepeat(withTiming(1, { duration: 1600, easing: Easing.out(Easing.quad) }), -1));
  }, [v]);
  const st = useAnimatedStyle(() => ({ opacity: 0.45 * (1 - v.get()), transform: [{ scale: 1 + v.get() * 0.9 }] }));
  return <Animated.View pointerEvents="none" style={[styles.pulse, st]} />;
}

const styles = StyleSheet.create({
  strip: {
    backgroundColor: palette.purple,
    borderRadius: radius.lg,
    padding: 18,
    paddingBottom: 14,
    gap: 16,
    overflow: 'hidden',
  },
  stripSun: {
    position: 'absolute',
    right: -36,
    top: -46,
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: palette.sun,
    opacity: 0.28,
  },
  stripEyebrow: {
    fontFamily: font.bold,
    fontSize: 11,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: '#E4DEFF',
  },
  stripTitle: { fontFamily: font.extrabold, fontSize: 18, color: '#fff' },
  track: { position: 'relative', paddingHorizontal: 4 },
  trackLine: {
    position: 'absolute',
    left: 18,
    right: 18,
    top: 10,
    borderTopWidth: 2,
    borderStyle: 'dashed',
    borderColor: 'rgba(255,255,255,0.4)',
  },
  trackFill: { position: 'absolute', left: 18, top: 10, height: 2, backgroundColor: palette.sun, maxWidth: '92%' },
  stations: { flexDirection: 'row', justifyContent: 'space-between' },
  station: { alignItems: 'center', gap: 3, minWidth: 30 },
  stationDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.7)',
    backgroundColor: palette.purple,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stationNow: { borderColor: '#fff', borderWidth: 3, backgroundColor: palette.coral, transform: [{ scale: 1.15 }] },
  stationCore: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#fff' },
  stationDay: { fontFamily: font.extrabold, fontSize: 12, color: '#E4DEFF' },
  stationDate: { fontFamily: font.medium, fontSize: 10, color: 'rgba(255,255,255,0.7)', marginTop: -3 },
  statsRow: { flexDirection: 'row', gap: 8 },
  stat: {
    flex: 1,
    minWidth: 0,
    gap: 8,
    backgroundColor: '#fff',
    borderRadius: radius.md,
    padding: 12,
  },
  statIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: palette.purpleLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statValue: { fontFamily: font.extrabold, fontSize: 15, color: colors.ink },
  statLabel: { fontFamily: font.medium, fontSize: 11, color: colors.muted },
  chapter: { backgroundColor: '#fff', borderRadius: radius.lg, padding: 14, gap: 12 },
  dayHead: { gap: 10 },
  dayHeadWide: { width: 210, alignSelf: 'flex-start' },
  chapterToday: { borderWidth: 2, borderColor: palette.coralLight },
  hlRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  dayNum: {
    width: 50,
    height: 54,
    borderRadius: 14,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayNumSmall: { fontFamily: font.bold, fontSize: 10, color: colors.muted, marginBottom: -2 },
  dayNumBig: { fontFamily: font.display, fontSize: 22, color: colors.ink },
  dayDate: { fontFamily: font.extrabold, fontSize: 15, color: colors.ink },
  dayMeta: { fontFamily: font.medium, fontSize: 12, color: colors.muted },
  dayHighlights: { flex: 1, fontFamily: font.semibold, fontSize: 12, color: colors.inkSoft, lineHeight: 17 },
  dayMoney: { fontFamily: font.bold, fontSize: 12, color: colors.ink },
  badge: { borderRadius: 99, paddingHorizontal: 8, paddingVertical: 1 },
  badgeText: { fontFamily: font.extrabold, fontSize: 10, lineHeight: 16 },
  chev: { width: 22, alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'stretch' },
  legRow: { flexDirection: 'row', alignItems: 'stretch', minHeight: 34 },
  legSpacer: { height: 10, marginLeft: TIME_W, width: RAIL_W },
  legRail: { top: 0, bottom: 0 },
  timeCol: { width: TIME_W, paddingTop: 6, paddingRight: 6, alignItems: 'flex-end' },
  timeStart: { fontFamily: font.extrabold, fontSize: 13, color: colors.ink },
  timeDur: { fontFamily: font.medium, fontSize: 10, color: colors.muted },
  railCol: { width: RAIL_W, alignItems: 'center', position: 'relative' },
  railLine: {
    position: 'absolute',
    left: RAIL_W / 2 - 1,
    width: 0,
    borderLeftWidth: 2,
    borderStyle: 'dashed',
    borderColor: '#D6D3E6',
  },
  railPast: { borderStyle: 'solid', borderColor: '#B9ACFF' },
  node: {
    marginTop: 3,
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  nodeNight: { backgroundColor: palette.purpleDark, borderColor: palette.purpleDark, marginTop: 6 },
  nodeNightMissing: { backgroundColor: palette.coralLight, borderColor: palette.coral, borderStyle: 'dashed' },
  pulse: {
    position: 'absolute',
    top: 3,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: palette.coral,
  },
  card: {
    flex: 1,
    minWidth: 0,
    marginLeft: 8,
    flexDirection: 'row',
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fff',
    padding: 10,
  },
  cardNow: { borderColor: palette.coral, borderWidth: 2, backgroundColor: '#FFF8F6' },
  cardTitle: { fontFamily: font.bold, fontSize: 14, color: colors.ink, lineHeight: 19 },
  cardPlace: { fontFamily: font.semibold, fontSize: 12, color: colors.accent, flexShrink: 1 },
  cardNote: { fontFamily: font.regular, fontSize: 12, color: colors.muted, lineHeight: 17 },
  catText: { fontFamily: font.semibold, fontSize: 11 },
  money: { borderRadius: 99, borderWidth: 1, paddingHorizontal: 8 },
  moneyText: { fontFamily: font.bold, fontSize: 11, lineHeight: 18 },
  photo: { width: 56, height: 56, borderRadius: 12, backgroundColor: colors.bg },
  nowTag: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  nowDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: palette.coral },
  nowTagText: {
    fontFamily: font.extrabold,
    fontSize: 10,
    color: palette.coralDark,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  leg: {
    alignSelf: 'center',
    marginLeft: 8,
    marginVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.bg,
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 4,
    flexShrink: 1,
  },
  legText: { fontFamily: font.semibold, fontSize: 11, color: colors.muted, flexShrink: 1 },
  nightCard: {
    flex: 1,
    marginLeft: 8,
    marginTop: 4,
    borderRadius: 12,
    backgroundColor: palette.purpleLight,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  nightCardMissing: {
    backgroundColor: '#FFF6F2',
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: `${palette.coral}AA`,
  },
  nightText: { fontFamily: font.medium, fontSize: 12, color: colors.inkSoft },
  untimedBox: { gap: 8, marginTop: 12, paddingLeft: TIME_W + RAIL_W + 8 },
  caps: { fontFamily: font.bold, fontSize: 11, letterSpacing: 0.8, color: colors.muted, textTransform: 'uppercase' },
  untimedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 5,
    maxWidth: '100%',
  },
  untimedText: { fontFamily: font.bold, fontSize: 12, flexShrink: 1 },
  dayActions: { flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap' },
  addStop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 99,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: palette.purpleMist,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  addStopText: { fontFamily: font.bold, fontSize: 12, color: colors.accent },
  emptyDay: { paddingVertical: 10, paddingLeft: TIME_W + RAIL_W + 8 },
  emptyText: { fontFamily: font.medium, fontSize: 13, color: colors.muted },
});
