import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeInUp, ZoomIn } from 'react-native-reanimated';

import { Icon } from '@/components/icon';
import { Button, EmptyState, Segmented } from '@/components/ui';
import { SuitcaseArt } from '@/components/illustrations';
import { CATEGORIES, CATEGORY_ORDER, ratioBar, ratioTone } from '@/lib/categories';
import { addDays, dayLabel, dayShort, dow, fromMin, hhmm, monthLabel, nowMinutes, toMin, todayISO } from '@/lib/dates';
import { formatMoney, formatMoneyShort, parseISODate, toISODate } from '@/lib/format';
import { distanceM, formatDistance } from '@/lib/geo';
import { colors, font, radius } from '@/lib/theme';
import type { Activity } from '@/lib/types';

import { Bar, DashedButton, PageTitle, StatBox } from './bits';
import { JourneyView } from './journey';
import { activitiesOn, useTrip } from './trip-context';

type View_ = 'journey' | 'day' | 'week' | 'month';

const PX = 56; // px per hour in day view
const PXW = 26; // px per hour in week view
const GUTTER = 50;

export function CalendarTab() {
  const t = useTrip();
  const [view, setView] = useState<View_>('journey');
  const [day, setDay] = useState<string | null>(t.calendarDay);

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

  const tripEst = t.activities.reduce((s, a) => s + a.est_cost, 0);

  return (
    <View style={{ gap: 14 }}>
      <PageTitle
        title="Lịch trình"
        right={
          <View style={{ width: 360, maxWidth: '100%' }}>
            <Segmented
              value={view}
              onChange={setView}
              options={[
                { value: 'journey', label: 'Hành trình' },
                { value: 'day', label: 'Ngày' },
                { value: 'week', label: 'Tuần' },
                { value: 'month', label: 'Tháng' },
              ]}
            />
          </View>
        }
      />
      {view === 'journey' ? (
        <JourneyView
          onOpenDay={(d) => {
            setDay(d);
            setView('day');
          }}
        />
      ) : view === 'day' ? (
        <DayView day={day} setDay={setDay} />
      ) : view === 'week' ? (
        <WeekView
          tripEst={tripEst}
          open={(d) => {
            setDay(d);
            setView('day');
          }}
        />
      ) : (
        <MonthView
          selected={day}
          open={(d) => {
            setDay(d);
            setView('day');
          }}
        />
      )}
    </View>
  );
}

/* ------------------------------------------------------------------ helpers */

function dayStats(acts: Activity[], spentOn: number) {
  const est = acts.reduce((s, a) => s + a.est_cost, 0);
  const timed = acts.filter((a) => a.start_time);
  const first = timed[0];
  const last = [...timed]
    .sort((a, b) => (a.end_time ?? a.start_time!).localeCompare(b.end_time ?? b.start_time!))
    .pop();
  return {
    est,
    act: spentOn,
    n: acts.length,
    span: first && last ? `${hhmm(first.start_time)}–${hhmm(last.end_time ?? last.start_time)}` : '—',
  };
}

function useDayStats() {
  const t = useTrip();
  return (d: string) =>
    dayStats(
      activitiesOn(t.activities, d),
      t.expenses.filter((e) => e.spent_on === d).reduce((s, e) => s + e.amount, 0),
    );
}

/** Side-by-side lanes for overlapping activities (from the mockup). */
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

function hourRange(acts: Activity[]) {
  let h0 = 7;
  let h1 = 22;
  for (const a of acts) {
    const s = toMin(a.start_time);
    if (s == null) continue;
    const e = toMin(a.end_time) ?? s + 60;
    h0 = Math.min(h0, Math.floor(s / 60));
    h1 = Math.max(h1, Math.ceil(e / 60));
  }
  return { h0, h1: Math.min(h1, 24) };
}

function blockLook(a: Activity, actual: number | undefined) {
  const c = CATEGORIES[a.category];
  const done = actual != null;
  return {
    c,
    done,
    border: done ? 'solid' : 'dashed',
    bg: done ? c.bg : '#fff',
    pill: done
      ? `Đã chi ${formatMoneyShort(actual)}`
      : a.est_cost
        ? `Dự kiến ${formatMoneyShort(a.est_cost)}`
        : 'Không tốn',
    pillBg: done ? '#fff' : '#FFF5D6',
    pillBd: done ? `${c.color}55` : '#FFC93C',
    pillFg: done ? c.color : '#7A5200',
  } as const;
}

/* ------------------------------------------------------------------ day */

function DayView({ day, setDay }: { day: string; setDay: (d: string) => void }) {
  const t = useTrip();
  const stats = useDayStats();
  const today = todayISO();
  const acts = activitiesOn(t.activities, day);
  const timed = acts.filter((a) => a.start_time);
  const untimed = acts.filter((a) => !a.start_time);
  const s = stats(day);
  const r = s.est ? s.act / s.est : 0;
  const delta = s.act - s.est;
  const { h0, h1 } = hourRange(timed);
  const L = lanes(timed);
  const height = (h1 - h0) * PX;
  const [nowMin, setNowMin] = useState(nowMinutes());
  useEffect(() => {
    const id = setInterval(() => setNowMin(nowMinutes()), 60000);
    return () => clearInterval(id);
  }, []);
  const showNow = day === today && nowMin >= h0 * 60 && nowMin <= h1 * 60;
  const [width, setWidth] = useState(0);
  const placeName = (id: string | null) => (id ? t.places.find((p) => p.id === id)?.name : undefined);

  return (
    <Animated.View key={day} entering={FadeIn.duration(250)} style={{ gap: 14 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {t.days.map((d) => {
          const on = d === day;
          return (
            <Pressable
              key={d}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={dayLabel(d)}
              onPress={() => setDay(d)}
              style={[styles.dayPill, on && { backgroundColor: colors.accent }]}>
              <Text style={[styles.pillDow, on && { color: '#fff' }]}>
                {dow(d)}
                {d === today ? ' · nay' : ''}
              </Text>
              <Text style={[styles.pillNum, on && { color: '#fff' }]}>{parseISODate(d).getDate()}</Text>
              <Text style={[styles.pillEst, on && { color: '#fff' }]}>{formatMoneyShort(stats(d).est)}</Text>
              <View style={styles.pillDots}>
                {activitiesOn(t.activities, d)
                  .slice(0, 6)
                  .map((a) => (
                    <View
                      key={a.id}
                      style={[styles.pillDot, { backgroundColor: on ? '#fff' : CATEGORIES[a.category].color }]}
                    />
                  ))}
              </View>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={styles.summary}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
          <Text style={{ fontFamily: font.extrabold, fontSize: 16, color: colors.ink }}>{dayLabel(day)}</Text>
          <Text style={{ fontFamily: font.bold, fontSize: 12, color: s.act ? ratioTone(r) : colors.muted }}>
            {s.act === 0
              ? `${s.n} hoạt động`
              : delta > 0
                ? `Vượt ${formatMoneyShort(delta)}`
                : `Dưới dự kiến ${formatMoneyShort(-delta)}`}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <StatBox label="Dự kiến" value={formatMoneyShort(s.est)} />
          <StatBox label="Đã chi" value={formatMoneyShort(s.act)} />
          <StatBox label="Đi · về" value={s.span} grow={1.7} />
        </View>
        <Bar pct={r * 100} color={ratioBar(r, colors.green)} />
      </View>

      {t.canEdit ? (
        <DashedButton title="Thêm hoạt động vào ngày này" onPress={() => t.openEditor({ kind: 'activity', day })} />
      ) : null}

      {untimed.length ? (
        <View style={{ gap: 8 }}>
          <Text style={styles.caps}>Chưa xếp giờ</Text>
          {untimed.map((a) => {
            const look = blockLook(a, t.actualByActivity.get(a.id));
            return (
              <Pressable
                key={a.id}
                accessibilityRole="button"
                onPress={() => t.openEditor({ kind: 'activity', activity: a })}
                style={[
                  styles.untimed,
                  { borderColor: look.c.color, borderStyle: look.border, backgroundColor: look.bg },
                ]}>
                <Icon name={look.c.icon} size={16} color={look.c.color} />
                <Text style={styles.blockTitle} numberOfLines={1}>
                  {a.title}
                </Text>
                <Pill look={look} />
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {timed.length === 0 && untimed.length === 0 ? (
        <Animated.View entering={FadeInUp} style={styles.emptyDay}>
          <Icon name="calendar" size={28} color={colors.muted} />
          <Text style={styles.emptyText}>Ngày này chưa có hoạt động nào.</Text>
        </Animated.View>
      ) : null}

      {timed.length ? (
        <View style={{ height, position: 'relative' }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
          {Array.from({ length: h1 - h0 + 1 }, (_, i) => h0 + i).map((h) => (
            <Pressable
              key={h}
              disabled={!t.canEdit || h === h1}
              accessibilityLabel={`Thêm hoạt động lúc ${h}:00`}
              onPress={() => t.openEditor({ kind: 'activity', day, start: fromMin(h * 60) })}
              style={[styles.hourRow, { top: (h - h0) * PX, height: h === h1 ? 1 : PX }]}>
              <Text style={styles.hourLabel}>{String(h % 24).padStart(2, '0')}:00</Text>
              <View style={styles.hourLine} />
            </Pressable>
          ))}
          {width > 0
            ? timed.slice(1).map((b, i) => {
                const a = timed[i];
                const pa = a.place_id ? t.places.find((p) => p.id === a.place_id) : undefined;
                const pb = b.place_id ? t.places.find((p) => p.id === b.place_id) : undefined;
                const end = toMin(a.end_time) ?? (toMin(a.start_time) ?? 0) + 60;
                const gap = (toMin(b.start_time) ?? 0) - end;
                if (!pa || !pb || pa.id === pb.id || gap < 40) return null;
                const m = distanceM(pa, pb) * 1.3;
                const mins = m < 900 ? Math.max(2, Math.round(m / 80)) : Math.round(m / 420) + 3;
                return (
                  <View
                    key={`leg${b.id}`}
                    pointerEvents="none"
                    style={[styles.gapLeg, { top: ((end + gap / 2 - h0 * 60) * PX) / 60 - 11 }]}>
                    <Icon name={m < 900 ? 'walk' : 'catGo'} size={12} color={colors.muted} />
                    <Text style={styles.gapLegText}>
                      {formatDistance(m / 1.3)} · {mins} phút {m < 900 ? 'đi bộ' : 'đi xe'}
                    </Text>
                  </View>
                );
              })
            : null}
          {showNow ? (
            <View pointerEvents="none" style={[styles.nowLine, { top: ((nowMin - h0 * 60) * PX) / 60 }]}>
              <Animated.View entering={ZoomIn} style={styles.nowDot} />
              <Text style={styles.nowText}>Bây giờ {fromMin(nowMin)}</Text>
            </View>
          ) : null}
          {width > 0
            ? timed.map((a, idx) => {
                const st = toMin(a.start_time)!;
                const en = Math.max(toMin(a.end_time) ?? st + 60, st + 30);
                const ln = L[a.id];
                const colW = (width - GUTTER) / ln.n;
                const look = blockLook(a, t.actualByActivity.get(a.id));
                const h = Math.max(42, ((en - st) * PX) / 60 - 3);
                const place = placeName(a.place_id);
                const ended = day < today || (day === today && nowMin >= en);
                const live = day === today && nowMin >= st && nowMin < en;
                return (
                  <Animated.View
                    key={a.id}
                    entering={FadeInDown.delay(idx * 40).duration(380)}
                    style={{
                      position: 'absolute',
                      left: GUTTER + colW * ln.lane,
                      width: colW - 3,
                      top: ((st - h0 * 60) * PX) / 60,
                      height: h,
                    }}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${hhmm(a.start_time)} ${a.title}`}
                      onPress={() => t.openEditor({ kind: 'activity', activity: a })}
                      style={({ pressed }) => [
                        styles.block,
                        {
                          borderColor: `${look.c.color}66`,
                          borderStyle: look.border,
                          backgroundColor: look.bg,
                          opacity: pressed ? 0.85 : 1,
                        },
                        live && styles.blockLive,
                      ]}>
                      <View style={[styles.stripe, { backgroundColor: look.c.color }]} />
                      <View
                        style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 6, alignItems: 'center' }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 }}>
                          <Icon name={ended ? 'check' : look.c.icon} size={13} color={look.c.color} strokeWidth={ended ? 3 : 2} />
                          <Text style={[styles.blockRange, { color: look.c.color }]} numberOfLines={1}>
                            {hhmm(a.start_time)}–{a.end_time ? hhmm(a.end_time) : '?'}
                          </Text>
                        </View>
                        {h > 48 || ln.n === 1 ? <Pill look={look} /> : null}
                      </View>
                      <Text style={styles.blockTitleCol} numberOfLines={1}>
                        {a.title}
                      </Text>
                      {h > 62 && (a.note || place) ? (
                        <Text style={styles.blockNote} numberOfLines={h > 90 ? 2 : 1}>
                          {place ? <Text style={{ color: colors.accent, fontFamily: font.semibold }}>{place}</Text> : null}
                          {place && a.note ? ' · ' : ''}
                          {a.note}
                        </Text>
                      ) : null}
                    </Pressable>
                  </Animated.View>
                );
              })
            : null}
        </View>
      ) : null}
    </Animated.View>
  );
}

function Pill({ look }: { look: ReturnType<typeof blockLook> }) {
  return (
    <View style={[styles.pill, { backgroundColor: look.pillBg, borderColor: look.pillBd }]}>
      <Text style={[styles.pillText, { color: look.pillFg }]} numberOfLines={1}>
        {look.pill}
      </Text>
    </View>
  );
}

/* ------------------------------------------------------------------ week */

function WeekView({ tripEst, open }: { tripEst: number; open: (d: string) => void }) {
  const t = useTrip();
  const stats = useDayStats();
  const today = todayISO();
  const pages = Math.ceil(t.days.length / 7);
  const startPage = Math.max(0, Math.floor(Math.max(0, t.days.indexOf(today)) / 7));
  const [page, setPage] = useState(startPage);
  const days = t.days.slice(page * 7, page * 7 + 7);
  const acts = t.activities.filter((a) => days.includes(a.day) && a.start_time);
  const { h0, h1 } = hourRange(acts);
  const height = (h1 - h0) * PXW;
  const used = new Set(t.activities.map((a) => a.category));

  return (
    <Animated.View entering={FadeIn.duration(250)} style={{ gap: 12 }}>
      <Text style={styles.weekIntro}>
        Cả chuyến ước tính <Text style={styles.b}>{formatMoney(tripEst)}</Text> · đã chi{' '}
        <Text style={styles.b}>{formatMoney(t.spentTotal)}</Text>. Chạm vào ngày để xem chi tiết.
      </Text>
      {pages > 1 ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Button
            title="Tuần trước"
            kind="ghost"
            size="sm"
            icon="arrowLeft"
            disabled={page === 0}
            onPress={() => setPage(page - 1)}
          />
          <Text style={styles.caps}>
            Tuần {page + 1}/{pages}
          </Text>
          <Button
            title="Tuần sau"
            kind="ghost"
            size="sm"
            iconRight="arrowRight"
            disabled={page === pages - 1}
            onPress={() => setPage(page + 1)}
          />
        </View>
      ) : null}
      <View style={styles.weekCard}>
        <View style={{ flexDirection: 'row', gap: 4, marginBottom: 8 }}>
          <View style={{ width: 34 }} />
          {days.map((d) => {
            const isToday = d === today;
            return (
              <Pressable
                key={d}
                accessibilityRole="button"
                accessibilityLabel={dayLabel(d)}
                onPress={() => open(d)}
                style={[styles.weekHead, isToday && { backgroundColor: colors.accent }]}>
                <Text style={[styles.weekDow, isToday && { color: '#fff' }]}>{dow(d)}</Text>
                <Text style={[styles.weekNum, isToday && { color: '#fff' }]}>{parseISODate(d).getDate()}</Text>
                <Text style={[styles.weekEst, isToday && { color: '#fff' }]} numberOfLines={1}>
                  {formatMoneyShort(stats(d).est)}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <View style={{ flexDirection: 'row', gap: 4 }}>
          <View style={{ width: 34, height }}>
            {Array.from({ length: Math.floor((h1 - h0) / 3) + 1 }, (_, i) => h0 + i * 3).map((h) => (
              <Text key={h} style={[styles.weekHour, { top: (h - h0) * PXW - 6 }]}>
                {String(h % 24).padStart(2, '0')}
              </Text>
            ))}
          </View>
          {days.map((d) => (
            <Pressable key={d} onPress={() => open(d)} style={[styles.weekCol, { height }]}>
              {Array.from({ length: h1 - h0 }, (_, i) => (
                <View key={i} style={[styles.weekGrid, { top: i * PXW }]} />
              ))}
              {activitiesOn(acts, d).map((a, i) => {
                const st = toMin(a.start_time)!;
                const en = Math.max(toMin(a.end_time) ?? st + 60, st + 30);
                const look = blockLook(a, t.actualByActivity.get(a.id));
                return (
                  <Animated.View
                    key={a.id}
                    entering={FadeIn.delay(i * 30)}
                    style={[
                      styles.weekBlock,
                      {
                        top: ((st - h0 * 60) * PXW) / 60,
                        height: Math.max(14, ((en - st) * PXW) / 60 - 2),
                        backgroundColor: look.done ? look.c.color : '#fff',
                        borderColor: look.c.color,
                        borderStyle: look.border,
                      },
                    ]}>
                    <Text
                      style={[styles.weekBlockText, { color: look.done ? '#fff' : look.c.color }]}
                      numberOfLines={2}>
                      {a.title}
                    </Text>
                  </Animated.View>
                );
              })}
            </Pressable>
          ))}
        </View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {CATEGORY_ORDER.filter((k) => used.has(k)).map((k) => (
          <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: CATEGORIES[k].color }} />
            <Text style={{ fontFamily: font.medium, fontSize: 11, color: '#3B3660' }}>{CATEGORIES[k].name}</Text>
          </View>
        ))}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <View
            style={{
              width: 10,
              height: 10,
              borderRadius: 3,
              borderWidth: 1.5,
              borderStyle: 'dashed',
              borderColor: colors.muted,
            }}
          />
          <Text style={{ fontFamily: font.medium, fontSize: 11, color: '#3B3660' }}>Chưa chi</Text>
        </View>
      </View>
    </Animated.View>
  );
}

/* ------------------------------------------------------------------ month */

function MonthView({ selected, open }: { selected: string; open: (d: string) => void }) {
  const t = useTrip();
  const stats = useDayStats();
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

  const maxEst = Math.max(1, ...t.days.map((d) => stats(d).est));
  const firstOfMonth = new Date(ym.y, ym.m, 1);
  const lead = (firstOfMonth.getDay() + 6) % 7; // Monday first
  const daysInMonth = new Date(ym.y, ym.m + 1, 0).getDate();
  const cells: (string | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => toISODate(new Date(ym.y, ym.m, i + 1))),
  ];
  while (cells.length % 7) cells.push(null);
  const inTrip = new Set(t.days);
  const rows = t.days.filter((d) => {
    const x = parseISODate(d);
    return x.getFullYear() === ym.y && x.getMonth() === ym.m;
  });

  const heat = (est: number) => {
    const r = est / maxEst;
    if (r > 0.66) return { bg: colors.blue, fg: '#fff' };
    if (r > 0.33) return { bg: '#B9ACFF', fg: colors.ink };
    return { bg: '#E4DEFF', fg: colors.ink };
  };

  return (
    <Animated.View entering={FadeIn.duration(250)} style={{ gap: 12 }}>
      <View style={styles.monthCard}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {canPrev ? (
              <Pressable accessibilityLabel="Tháng trước" onPress={() => shift(-1)} hitSlop={8}>
                <Icon name="arrowLeft" size={18} />
              </Pressable>
            ) : null}
            <Text style={{ fontFamily: font.extrabold, fontSize: 15, color: colors.ink }}>
              {monthLabel(ym.y, ym.m)}
            </Text>
            {canNext ? (
              <Pressable accessibilityLabel="Tháng sau" onPress={() => shift(1)} hitSlop={8}>
                <Icon name="arrowRight" size={18} />
              </Pressable>
            ) : null}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <Text style={styles.legendText}>Ước tính ít</Text>
            {['#E4DEFF', '#B9ACFF', colors.blue].map((c) => (
              <View key={c} style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: c }} />
            ))}
            <Text style={styles.legendText}>nhiều</Text>
          </View>
        </View>
        <View style={styles.grid7}>
          {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((d) => (
            <Text key={d} style={styles.gridHead}>
              {d}
            </Text>
          ))}
        </View>
        <View style={styles.grid7}>
          {cells.map((d, i) => {
            if (!d) return <View key={`x${i}`} style={styles.cell} />;
            const on = inTrip.has(d);
            const est = on ? stats(d).est : 0;
            const h = on ? heat(est) : { bg: 'transparent', fg: '#9C99B5' };
            return (
              <Pressable
                key={d}
                disabled={!on}
                accessibilityLabel={dayLabel(d)}
                onPress={() => open(d)}
                style={[
                  styles.cell,
                  { backgroundColor: h.bg },
                  d === today && { borderWidth: 2, borderColor: colors.accent },
                ]}>
                <Text style={{ fontFamily: font.bold, fontSize: 13, color: h.fg }}>{parseISODate(d).getDate()}</Text>
                {on ? (
                  <Text style={{ fontFamily: font.bold, fontSize: 9, color: h.fg }} numberOfLines={1}>
                    {formatMoneyShort(est)}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </View>
      {rows.map((d, i) => {
        const s = stats(d);
        return (
          <Animated.View key={d} entering={FadeInDown.delay(i * 40)}>
            <Pressable accessibilityRole="button" onPress={() => open(d)} style={styles.monthRow}>
              <View style={[styles.monthDate, d === today && { backgroundColor: '#FFE8E1' }]}>
                <Text style={styles.pillDow}>{dow(d)}</Text>
                <Text style={styles.pillNum}>{parseISODate(d).getDate()}</Text>
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ fontFamily: font.bold, fontSize: 14, color: colors.ink }}>
                  {s.n} hoạt động · {s.span}
                </Text>
                <Text style={{ fontFamily: font.medium, fontSize: 12, color: colors.muted }}>
                  Ước tính {formatMoneyShort(s.est)} · đã chi {formatMoneyShort(s.act)}
                </Text>
              </View>
              <Icon name="chevronRight" size={18} color={colors.muted} />
            </Pressable>
          </Animated.View>
        );
      })}
      {rows.length === 0 ? (
        <Text style={[styles.emptyText, { textAlign: 'center' }]}>
          Tháng này không có ngày nào của chuyến đi ({dayShort(t.days[0])} –{' '}
          {dayShort(addDays(t.days[0], t.days.length - 1))}).
        </Text>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  dayPill: {
    minWidth: 72,
    borderRadius: radius.md,
    paddingVertical: 9,
    paddingHorizontal: 8,
    alignItems: 'center',
    gap: 1,
    backgroundColor: '#fff',
  },
  pillDow: { fontFamily: font.semibold, fontSize: 11, color: colors.muted },
  pillNum: { fontFamily: font.extrabold, fontSize: 18, color: colors.ink },
  pillEst: { fontFamily: font.bold, fontSize: 10, color: colors.inkSoft },
  summary: { backgroundColor: '#fff', borderRadius: radius.lg, padding: 16, gap: 10 },
  caps: { fontFamily: font.bold, fontSize: 11, letterSpacing: 0.8, color: colors.muted, textTransform: 'uppercase' },
  untimed: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 2,
    borderRadius: 12,
    paddingHorizontal: 10,
    minHeight: 44,
  },
  emptyDay: { alignItems: 'center', gap: 8, paddingVertical: 24 },
  emptyText: { fontFamily: font.medium, fontSize: 13, color: colors.muted },
  hourRow: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  hourLabel: {
    width: 42,
    textAlign: 'right',
    fontFamily: font.semibold,
    fontSize: 11,
    color: colors.muted,
    marginTop: -8,
  },
  hourLine: { flex: 1, height: 1, backgroundColor: '#E8E6F2' },
  nowLine: { position: 'absolute', left: GUTTER - 6, right: 0, height: 2, backgroundColor: '#FF6B4A', zIndex: 5 },
  nowDot: {
    position: 'absolute',
    left: -5,
    top: -4,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#FF6B4A',
  },
  nowText: {
    position: 'absolute',
    right: 0,
    top: -9,
    fontFamily: font.extrabold,
    fontSize: 10,
    lineHeight: 18,
    color: '#fff',
    backgroundColor: '#FF6B4A',
    borderRadius: 99,
    paddingHorizontal: 8,
    overflow: 'hidden',
  },
  pillDots: { flexDirection: 'row', gap: 3, marginTop: 4, minHeight: 5 },
  pillDot: { width: 5, height: 5, borderRadius: 3 },
  stripe: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4 },
  blockLive: { borderColor: '#FF6B4A', borderWidth: 2, borderStyle: 'solid' },
  gapLeg: {
    position: 'absolute',
    left: GUTTER + 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#fff',
    borderRadius: 99,
    paddingHorizontal: 9,
    height: 22,
    borderWidth: 1,
    borderColor: colors.line,
  },
  gapLegText: { fontFamily: font.semibold, fontSize: 11, color: colors.muted },
  block: {
    flex: 1,
    borderWidth: 1.5,
    borderRadius: 12,
    paddingLeft: 12,
    paddingRight: 9,
    paddingVertical: 4,
    overflow: 'hidden',
    gap: 1,
  },
  blockRange: { fontFamily: font.extrabold, fontSize: 12, flexShrink: 1 },
  blockTitle: { flex: 1, fontFamily: font.bold, fontSize: 13, color: colors.ink },
  blockTitleCol: { fontFamily: font.bold, fontSize: 13, color: colors.ink },
  blockNote: { fontFamily: font.regular, fontSize: 11, color: colors.muted, lineHeight: 15 },
  pill: { borderRadius: 99, borderWidth: 1, paddingHorizontal: 7, flexShrink: 0 },
  pillText: { fontFamily: font.bold, fontSize: 10, lineHeight: 16 },
  weekIntro: { fontFamily: font.medium, fontSize: 13, color: colors.muted, lineHeight: 19 },
  b: { fontFamily: font.bold, color: colors.ink },
  weekCard: { backgroundColor: '#fff', borderRadius: radius.lg, paddingVertical: 12, paddingRight: 10, paddingLeft: 4 },
  weekHead: { flex: 1, borderRadius: 12, paddingVertical: 6, alignItems: 'center', backgroundColor: colors.bg },
  weekDow: { fontFamily: font.semibold, fontSize: 10, color: colors.muted },
  weekNum: { fontFamily: font.extrabold, fontSize: 16, color: colors.ink },
  weekEst: { fontFamily: font.bold, fontSize: 10, color: colors.inkSoft },
  weekHour: {
    position: 'absolute',
    right: 4,
    fontFamily: font.semibold,
    fontSize: 10,
    color: colors.muted,
  },
  weekCol: { flex: 1, borderRadius: 8, backgroundColor: '#FBFAFE', position: 'relative', overflow: 'hidden' },
  weekGrid: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: '#F1F0F8' },
  weekBlock: {
    position: 'absolute',
    left: 2,
    right: 2,
    borderRadius: 6,
    borderWidth: 1.5,
    paddingHorizontal: 3,
    paddingVertical: 1,
    overflow: 'hidden',
  },
  weekBlockText: { fontFamily: font.bold, fontSize: 9, lineHeight: 11 },
  monthCard: { backgroundColor: '#fff', borderRadius: radius.lg, padding: 14 },
  legendText: { fontFamily: font.medium, fontSize: 11, color: colors.muted },
  grid7: { flexDirection: 'row', flexWrap: 'wrap' },
  gridHead: {
    width: `${100 / 7}%`,
    textAlign: 'center',
    fontFamily: font.semibold,
    fontSize: 11,
    color: colors.muted,
    marginBottom: 4,
  },
  cell: {
    width: `${100 / 7 - 1.2}%`,
    margin: '0.6%',
    height: 46,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthRow: {
    backgroundColor: '#fff',
    borderRadius: radius.md,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  monthDate: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
