import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { useFeedback } from '@/components/feedback';
import { Icon, type IconName } from '@/components/icon';
import { Sheet } from '@/components/sheet';
import { Button } from '@/components/ui';
import { deleteExpense, saveExpense } from '@/lib/api';
import { CATEGORIES, CATEGORY_ORDER, CATEGORY_VIVID as VIVID, foldVi, guessCategory } from '@/lib/categories';
import { dayLabel, fromMin, hhmm, normalizeTime, toMin, todayISO } from '@/lib/dates';
import { formatMoney, formatMoneyShort, friendlyError, initials, colorFor } from '@/lib/format';
import { distanceM, formatDistance } from '@/lib/geo';
import { looksOff } from '@/lib/money';
import { colors, font, palette, shadow } from '@/lib/theme';
import type { Activity, Category, Expense } from '@/lib/types';

import { useTrip } from './trip-context';

const vivid = (k: Category) => VIVID[k];
const TIME_W = 50;
const RAIL_W = 24;
// Phones: a slimmer time column and rail so both cards keep room.
const TIME_SM = 40;
const RAIL_SM = 20;

/* ------------------------------------------------------------------ rows */

type Leg = { m: number; walk: boolean; mins: number };

type Row =
  | { kind: 'act'; key: string; a: Activity; start: number; end: number; xs: Expense[] }
  | { kind: 'extra'; key: string; e: Expense; at: number }
  | { kind: 'leg'; key: string; leg: Leg }
  | { kind: 'now'; key: string; at: number };

const endOf = (a: Activity) => {
  const s = toMin(a.start_time)!;
  return Math.max(toMin(a.end_time) ?? s + 60, s + 30);
};

function hoursText(mins: number) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h ? `${h} tiếng${m >= 15 ? ` ${m} phút` : ''}` : `${m} phút`;
}

/**
 * "30k" -> 30.000, "1tr5" / "1.5tr" -> 1.500.000, "45" -> 45.000 (people type thousands without the k).
 * Returns null when there are no digits.
 */
export function parseAmountLoose(s: string): number | null {
  const t = s.trim().toLowerCase().replace(/\s+/g, '').replace(/đ$/, '');
  if (!t) return null;
  const tr = t.match(/^(\d+)(?:[.,](\d+))?(tr|m|triệu)(\d*)$/);
  if (tr) {
    const whole = Number(tr[1]);
    const frac = tr[2] ?? tr[4] ?? '';
    return Math.round((whole + (frac ? Number(`0.${frac}`) : 0)) * 1_000_000);
  }
  const k = t.match(/^(\d+)(?:[.,](\d+))?k$/);
  if (k) return Math.round((Number(k[1]) + (k[2] ? Number(`0.${k[2]}`) : 0)) * 1000);
  const digits = t.replace(/\D/g, '');
  if (!digits) return null;
  const n = Number(digits);
  return n < 1000 ? n * 1000 : n;
}

/* ------------------------------------------------------------------ ledger */

/**
 * The day as a two-column timeline: what's planned on the left and what was actually paid on the
 * right, row by row in time order. Every expense shows in full next to the activity it belongs to;
 * spending logged while an activity was going on (a 9:30 snack during a 9:00–10:00 flight) sits in
 * that activity's row tagged "phát sinh", and spending outside any activity gets its own row.
 */
export function DayLedger({ day, timed, now }: { day: string; timed: Activity[]; now: number }) {
  const t = useTrip();
  const today = todayISO();
  const isToday = day === today;
  const [width, setWidth] = useState(0);
  const [spendFor, setSpendFor] = useState<Activity | null>(null);
  const wide = width >= 560;
  const placeOf = (id: string | null) => (id ? t.places.find((p) => p.id === id) : undefined);

  const dayExps = t.expenses.filter((e) => e.spent_on === day);
  const daySpent = dayExps.reduce((s, e) => s + e.amount, 0);
  const dayEst = timed.reduce((s, a) => s + a.est_cost, 0);
  const loose = dayExps.filter((e) => !e.activity_id && !e.spent_at);
  const acts = [...timed].sort((a, b) => toMin(a.start_time)! - toMin(b.start_time)!);
  const actIds = new Set(acts.map((a) => a.id));

  // Linked expenses go to their activity; unplanned ones with a time go to whatever was on then.
  const byAct = new Map<string, Expense[]>(acts.map((a) => [a.id, []]));
  const standalone: Expense[] = [];
  for (const e of dayExps) {
    if (e.activity_id && actIds.has(e.activity_id)) {
      byAct.get(e.activity_id)!.push(e);
      continue;
    }
    if (e.activity_id || !e.spent_at) continue;
    const m = toMin(e.spent_at)!;
    const host = [...acts].reverse().find((a) => toMin(a.start_time)! <= m && m < endOf(a));
    if (host) byAct.get(host.id)!.push(e);
    else standalone.push(e);
  }
  const byTime = (x: Expense, y: Expense) => (x.spent_at ?? '99').localeCompare(y.spent_at ?? '99');
  for (const xs of byAct.values()) xs.sort(byTime);

  // Merge activities and standalone spending by time, with gaps, travel legs and "now" in between.
  const base: Row[] = [
    ...acts.map((a): Row => ({
      kind: 'act',
      key: a.id,
      a,
      start: toMin(a.start_time)!,
      end: endOf(a),
      xs: byAct.get(a.id)!,
    })),
    ...standalone.map((e): Row => ({ kind: 'extra', key: `x${e.id}`, e, at: toMin(e.spent_at)! })),
  ].sort((x, y) => rowAt(x) - rowAt(y));
  const rows: Row[] = [];
  let lastAct: Activity | null = null;
  const live = isToday ? acts.find((a) => toMin(a.start_time)! <= now && now < endOf(a)) : undefined;
  let nowPlaced = !isToday || !!live;
  for (const r of base) {
    const at = rowAt(r);
    if (!nowPlaced && now < at) {
      rows.push({ kind: 'now', key: 'now', at: now });
      nowPlaced = true;
    }
    let leg: Leg | null = null;
    if (r.kind === 'act' && lastAct) {
      const pa = placeOf(lastAct.place_id);
      const pb = placeOf(r.a.place_id);
      if (pa && pb && pa.id !== pb.id) {
        const m = distanceM(pa, pb) * 1.3;
        leg = { m: m / 1.3, walk: m < 900, mins: m < 900 ? Math.max(2, Math.round(m / 80)) : Math.round(m / 420) + 3 };
      }
    }
    // Free time is not drawn: it only cost space. A travel leg between two places still shows.
    if (leg) rows.push({ kind: 'leg', key: `l${r.key}`, leg });
    rows.push(r);
    if (r.kind === 'act') lastAct = r.a;
  }
  if (!nowPlaced) rows.push({ kind: 'now', key: 'now', at: now });

  const empty = acts.length === 0 && standalone.length === 0;
  const tone = daySpent > dayEst && dayEst ? palette.coralDark : colors.ink;

  return (
    <View style={styles.card} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <View style={styles.head}>
        {wide || !t.canEdit ? (
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.title} numberOfLines={1}>
              Dòng thời gian
            </Text>
            <Text style={styles.hint}>Đi đâu bên trái, chi bao nhiêu bên phải</Text>
          </View>
        ) : null}
        {t.canEdit ? (
          <View style={[{ flexDirection: 'row', gap: 6 }, !wide && { flex: 1 }]}>
            <Pressable
              accessibilityRole="button"
              onPress={() => t.openEditor({ kind: 'activity', day })}
              style={({ hovered, pressed }) => [
                styles.headBtn,
                !wide && styles.headBtnSm,
                (hovered || pressed) && { backgroundColor: '#E4DEFF' },
              ]}>
              <Icon name="plus" size={14} color={palette.purpleDark} strokeWidth={2.8} />
              <Text style={styles.headBtnText}>Hoạt động</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => t.openEditor({ kind: 'expense', day, ...(isToday ? { now: true } : {}) })}
              style={({ hovered, pressed }) => [
                styles.headBtn,
                !wide && styles.headBtnSm,
                { backgroundColor: palette.coralLight },
                (hovered || pressed) && { backgroundColor: '#FFD9CC' },
              ]}>
              <Icon name="plus" size={14} color={palette.coralDark} strokeWidth={2.8} />
              <Text style={[styles.headBtnText, { color: palette.coralDark }]}>Chi tiêu</Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      <View style={styles.totals}>
        <Total label="Dự kiến" value={dayEst ? formatMoneyShort(dayEst) : '—'} />
        <View style={styles.totalsDivider} />
        <Total label="Đã chi" value={formatMoneyShort(daySpent)} color={tone} />
        <View style={styles.totalsDivider} />
        <Total label="Khoản chi" value={`${dayExps.length}`} />
      </View>

      {t.canEdit ? <QuickLog day={day} now={now} stacked={width > 0 && width < 460} /> : null}

      {empty ? (
        <View style={styles.empty}>
          <View style={styles.emptyIcon}>
            <Icon name="sun" size={26} color={palette.sunDark} />
          </View>
          <Text style={styles.emptyTitle}>Một ngày tự do</Text>
          <Text style={styles.emptyText}>Chưa có hoạt động nào được xếp giờ.</Text>
          {t.canEdit ? (
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
              <Pressable
                accessibilityRole="button"
                onPress={() => t.openEditor({ kind: 'activity', day, start: '09:00' })}
                style={({ hovered }) => [
                  styles.gapBtn,
                  { height: 34 },
                  hovered && { backgroundColor: palette.purpleLight },
                ]}>
                <Icon name="plus" size={12} color={palette.purpleDark} strokeWidth={3} />
                <Text style={[styles.gapBtnText, { color: palette.purpleDark, fontSize: 13 }]}>Xếp hoạt động</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => t.openEditor({ kind: 'expense', day })}
                style={({ hovered }) => [
                  styles.gapBtn,
                  { height: 34 },
                  hovered && { backgroundColor: palette.coralLight },
                ]}>
                <Icon name="plus" size={12} color={palette.coralDark} strokeWidth={3} />
                <Text style={[styles.gapBtnText, { color: palette.coralDark, fontSize: 13 }]}>Ghi chi tiêu</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : (
        <View style={{ marginTop: 4 }}>
          <View style={[styles.colHeads, !wide && { gap: 8 }]}>
            <View style={{ width: wide ? TIME_W + RAIL_W : TIME_SM + RAIL_SM }} />
            <View style={[styles.colHeadBox, { flex: wide ? 1.25 : 1 }]}>
              <Icon name="mapPin" size={12} color={palette.purpleDark} strokeWidth={2.6} />
              <Text style={[styles.colHead, { color: palette.purpleDark }]}>Địa điểm</Text>
            </View>
            <View style={[styles.colHeadBox, { flex: 1 }]}>
              <Icon name="wallet" size={12} color={palette.coralDark} strokeWidth={2.6} />
              <Text style={[styles.colHead, { color: palette.coralDark }]}>Chi tiêu</Text>
            </View>
          </View>
          {rows.map((r, i) => (
            <Animated.View key={r.key} entering={FadeIn.duration(200).delay(Math.min(i, 10) * 25)}>
              {r.kind === 'act' ? (
                <ActRow
                  r={r}
                  day={day}
                  now={now}
                  wide={wide}
                  first={i === 0}
                  last={i === rows.length - 1}
                  onMoney={() => setSpendFor(r.a)}
                />
              ) : r.kind === 'extra' ? (
                <ExtraRow e={r.e} wide={wide} first={i === 0} last={i === rows.length - 1} />
              ) : r.kind === 'leg' ? (
                <LegRow leg={r.leg} wide={wide} />
              ) : (
                <NowRow day={day} at={r.at} wide={wide} />
              )}
            </Animated.View>
          ))}
        </View>
      )}

      {loose.length ? (
        <View style={styles.loose}>
          <Text style={styles.looseHead}>Chưa ghi giờ</Text>
          {loose.map((e) => (
            <ExpenseLine key={e.id} e={e} />
          ))}
        </View>
      ) : null}

      <SpendSheet activity={spendFor} byAct={byAct} day={day} now={now} onClose={() => setSpendFor(null)} />
    </View>
  );
}

function rowAt(r: Row) {
  return r.kind === 'act' ? r.start : r.kind === 'extra' || r.kind === 'now' ? r.at : 0;
}

function Total({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 1 }}>
      <Text style={styles.totalLabel}>{label}</Text>
      <Text style={[styles.totalValue, color ? { color } : null]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

/* ------------------------------------------------------------------ quick log */

/** Log a purchase in one line: what, how much, when. Paid by me, split with everyone. */
function QuickLog({ day, now, stacked }: { day: string; now: number; stacked: boolean }) {
  const t = useTrip();
  const { toast } = useFeedback();
  const isToday = day === todayISO();
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [time, setTime] = useState('');
  const [cat, setCat] = useState<Category>('eat');
  const [catPicked, setCatPicked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const value = parseAmountLoose(amount);

  // Things this group has logged before, to fill in with one tap.
  const q = foldVi(title.trim());
  const seen = new Set<string>();
  const suggestions =
    q.length >= 1
      ? [...t.expenses]
          .sort((a, b) => b.created_at.localeCompare(a.created_at))
          .filter((e) => {
            const k = foldVi(e.title);
            if (seen.has(k) || k === q || !k.includes(q)) return false;
            const est = e.activity_id ? (t.activities.find((a) => a.id === e.activity_id)?.est_cost ?? 0) : 0;
            if (looksOff(e.amount, est)) return false;
            seen.add(k);
            return true;
          })
          .slice(0, 4)
      : [];
  const typeTitle = (s: string) => {
    setTitle(s);
    setError(null);
    if (!catPicked) setCat(guessCategory(s) ?? 'eat');
  };
  const when = time.trim() ? normalizeTime(time) : isToday ? fromMin(now) : null;
  const ready = !!title.trim() && !!value && (!time.trim() || !!when);

  async function save() {
    setError(null);
    if (!title.trim()) return setError('Chi cho gì?');
    if (!value) return setError('Bao nhiêu tiền?');
    if (time.trim() && !when) return setError('Giờ chưa đúng, gõ kiểu 9:30.');
    setSaving(true);
    try {
      const id = await saveExpense(t.trip.id, null, {
        title: title.trim(),
        amount: value,
        category: cat,
        spent_on: day,
        spent_at: when,
        paid_by: t.me,
        split: t.members.map((m) => m.user_id),
        activity_id: null,
        note: null,
      });
      await t.reload();
      toast(`Đã ghi ${title.trim()} · ${formatMoneyShort(value)}${when ? ` lúc ${when}` : ''}`, 'success', {
        label: 'Hoàn tác',
        run: () => {
          deleteExpense(id)
            .then(() => t.reload())
            .then(() => toast('Đã bỏ khoản vừa ghi', 'info'))
            .catch((err) => toast(friendlyError(err), 'error'));
        },
      });
      setTitle('');
      setAmount('');
      setTime('');
      setCatPicked(false);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setSaving(false);
    }
  }

  const c = CATEGORIES[cat];
  const web = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null;
  const titleRow = (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Hạng mục: ${c.name}. Chạm để đổi`}
        onPress={() => {
          setCatPicked(true);
          setCat(CATEGORY_ORDER[(CATEGORY_ORDER.indexOf(cat) + 1) % CATEGORY_ORDER.length]);
        }}
        style={({ hovered }) => [styles.quickCat, { backgroundColor: vivid(cat) }, hovered && { opacity: 0.85 }]}>
        <Icon name={c.icon} size={15} color="#fff" />
      </Pressable>
      <TextInput
        accessibilityLabel="Chi cho gì"
        value={title}
        onChangeText={typeTitle}
        placeholder={day > todayISO() ? 'Trả trước gì? VD: Vé cáp treo' : 'Vừa chi gì? VD: Chè'}
        placeholderTextColor="#A39C90"
        onSubmitEditing={save}
        style={[styles.quickTitle, web]}
      />
    </>
  );
  const restRow = (
    <>
      <TextInput
        accessibilityLabel="Số tiền"
        value={amount}
        onChangeText={(s) => {
          setAmount(s);
          setError(null);
        }}
        placeholder="30k"
        placeholderTextColor="#A39C90"
        inputMode="decimal"
        onSubmitEditing={save}
        style={[styles.quickAmount, web]}
      />
      <TextInput
        accessibilityLabel="Lúc mấy giờ"
        value={time}
        onChangeText={setTime}
        placeholder={isToday ? fromMin(now) : 'giờ'}
        placeholderTextColor={isToday ? palette.coralDark : '#A39C90'}
        inputMode="numeric"
        maxLength={5}
        onSubmitEditing={save}
        style={[styles.quickTime, web]}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Ghi khoản chi"
        disabled={saving}
        onPress={save}
        style={({ hovered, pressed }) => [
          styles.quickGo,
          !ready && { backgroundColor: '#F3C9BC' },
          (hovered || pressed) && ready && { transform: [{ scale: 1.05 }] },
        ]}>
        <Icon name={saving ? 'clock' : 'check'} size={16} color="#fff" strokeWidth={3} />
      </Pressable>
    </>
  );
  return (
    <View style={styles.quick}>
      {stacked ? (
        <>
          <View style={styles.quickRow}>{titleRow}</View>
          <View style={styles.quickRow}>{restRow}</View>
        </>
      ) : (
        <View style={styles.quickRow}>
          {titleRow}
          {restRow}
        </View>
      )}
      {suggestions.length ? (
        <View style={styles.suggest}>
          {suggestions.map((e) => (
            <Pressable
              key={e.id}
              accessibilityRole="button"
              accessibilityLabel={`Điền ${e.title}`}
              onPress={() => {
                setTitle(e.title);
                setCat(e.category);
                setCatPicked(true);
                if (!amount.trim()) setAmount(e.amount.toLocaleString('vi-VN'));
              }}
              style={({ hovered, pressed }) => [
                styles.suggestChip,
                (hovered || pressed) && { backgroundColor: CATEGORIES[e.category].bg },
              ]}>
              <View style={[styles.suggestDot, { backgroundColor: vivid(e.category) }]} />
              <Text style={styles.suggestText} numberOfLines={1}>
                {e.title}
              </Text>
              <Text style={styles.suggestAmt}>{formatMoneyShort(e.amount)}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {stacked && !error && !value ? null : (
        <Text style={[styles.quickHint, error ? { color: palette.coralDark } : null]} numberOfLines={2}>
          {error ??
            (value
              ? `${c.name} · ${formatMoney(value)} · ${when ? `lúc ${when}` : 'chưa ghi giờ'} · bạn trả, chia đều ${t.members.length} người`
              : `Ghi nhanh: bạn trả, chia đều cả nhóm${isToday ? ', giờ là bây giờ' : ''}. Hạng mục tự đoán theo tên, chạm biểu tượng để đổi.`)}
        </Text>
      )}
    </View>
  );
}

/* ------------------------------------------------------------------ row parts */

function Rail({
  color,
  icon,
  ring,
  first,
  last,
  dashed,
  small,
}: {
  color: string;
  icon: IconName;
  ring?: boolean;
  first?: boolean;
  last?: boolean;
  dashed?: boolean;
  small?: boolean;
}) {
  return (
    <View style={[styles.rail, small && { width: RAIL_SM }]}>
      {!first ? <View style={[styles.railLine, { top: 0, height: 14 }]} /> : null}
      {!last ? <View style={[styles.railLine, { top: 14, bottom: 0 }]} /> : null}
      <View
        style={[
          styles.node,
          dashed
            ? { backgroundColor: '#fff', borderColor: color, borderStyle: 'dashed' }
            : { backgroundColor: color, borderColor: color },
          ring && styles.nodeLive,
        ]}>
        <Icon name={icon} size={11} color={dashed ? color : '#fff'} strokeWidth={2.6} />
      </View>
    </View>
  );
}

function ActRow({
  r,
  day,
  now,
  wide,
  first,
  last,
  onMoney,
}: {
  r: Extract<Row, { kind: 'act' }>;
  day: string;
  now: number;
  wide: boolean;
  first: boolean;
  last: boolean;
  onMoney: () => void;
}) {
  const t = useTrip();
  const { a, xs, start, end } = r;
  const today = todayISO();
  const c = CATEGORIES[a.category];
  const ended = day < today || (day === today && now >= end);
  const live = day === today && now >= start && now < end;
  const place = a.place_id ? t.places.find((p) => p.id === a.place_id) : undefined;
  const spent = xs.reduce((s, e) => s + e.amount, 0);
  const planned = xs.filter((e) => e.activity_id).reduce((s, e) => s + e.amount, 0);
  const d = planned - a.est_cost;
  const dur = end - start;

  const plan = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${hhmm(a.start_time)} ${a.title}`}
      onPress={() => t.openEditor({ kind: 'activity', activity: a })}
      style={({ hovered, pressed }) => [
        styles.plan,
        ended || xs.length
          ? { backgroundColor: c.bg, borderColor: c.bg }
          : { backgroundColor: '#fff', borderColor: `${vivid(a.category)}88`, borderStyle: 'dashed' },
        live && styles.planLive,
        hovered && styles.lift,
        pressed && { transform: [{ scale: 0.99 }] },
        { flex: wide ? 1.25 : 1 },
        { alignSelf: 'flex-start' },
      ]}>
      <View style={[styles.planStripe, { backgroundColor: vivid(a.category) }]} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <Text style={[styles.planCat, { color: c.color }]}>{c.name}</Text>
        {wide ? <Text style={styles.planDur}>· {hoursText(dur)}</Text> : null}
        {live ? (
          <View style={styles.liveTag}>
            <Text style={styles.liveTagText}>{wide ? 'Đang diễn ra' : 'Đang đi'}</Text>
          </View>
        ) : null}
      </View>
      {place ? (
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 4 }}>
          <View style={{ paddingTop: wide ? 3 : 2 }}>
            <Icon name="mapPin" size={wide ? 14 : 12} color={colors.accent} strokeWidth={2.6} />
          </View>
          <Text style={[styles.planTitle, !wide && styles.planTitleSm, { flex: 1 }]} numberOfLines={2}>
            {place.name}
          </Text>
        </View>
      ) : (
        <Text style={[styles.planTitle, !wide && styles.planTitleSm]} numberOfLines={2}>
          {a.title}
        </Text>
      )}
      {place && !same(a.title, place.name) ? (
        <Text style={[styles.planNote, { color: colors.inkSoft, fontFamily: font.semibold }]} numberOfLines={2}>
          {a.title}
        </Text>
      ) : null}
      {a.note && wide ? (
        <Text style={styles.planNote} numberOfLines={2}>
          {a.note}
        </Text>
      ) : null}
    </Pressable>
  );

  const missing = !xs.length && ended && a.est_cost > 0;
  const [busy, setBusy] = useState(false);
  const { toast } = useFeedback();

  // Most plans cost what was planned: one tap logs the estimate, paid by me and shared by everyone.
  async function logAsPlanned() {
    setBusy(true);
    try {
      const id = await saveExpense(t.trip.id, null, {
        title: a.title,
        amount: a.est_cost,
        category: a.category,
        spent_on: day,
        spent_at: hhmm(a.start_time) || null,
        paid_by: t.me,
        split: t.members.map((m) => m.user_id),
        activity_id: a.id,
        note: null,
      });
      await t.reload();
      toast(`Đã ghi ${a.title} · ${formatMoneyShort(a.est_cost)}, bạn trả`, 'success', {
        label: 'Hoàn tác',
        run: () => {
          deleteExpense(id)
            .then(() => t.reload())
            .catch((err) => toast(friendlyError(err), 'error'));
        },
      });
    } catch (err) {
      toast(friendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  }
  const logMore = () =>
    t.openEditor({
      kind: 'expense',
      activity: a,
      ...(day === today && now >= start ? { time: fromMin(Math.min(now, end)) } : {}),
    });
  // Who paid, as a small stack of dots: the detail lives in the sheet.
  const payers = [...new Set(xs.map((e) => e.paid_by))];
  const money = (
    <View
      style={[
        styles.money,
        missing && styles.moneyMissing,
        !xs.length && !missing && styles.moneyIdle,
        { flex: 1, alignSelf: 'flex-start' },
        !wide && { padding: 6 },
      ]}>
      {t.canEdit && !missing ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Ghi chi tiêu cho ${a.title}`}
          hitSlop={8}
          onPress={logMore}
          style={({ hovered, pressed }) => [styles.moneyPlus, (hovered || pressed) && { backgroundColor: '#FFD9CC' }]}>
          <Icon name="plus" size={14} color={palette.coralDark} strokeWidth={3} />
        </Pressable>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Xem chi tiết chi tiêu cho ${a.title}`}
        onPress={xs.length ? onMoney : missing || !t.canEdit ? onMoney : logMore}
        style={({ hovered }) => [
          styles.moneySum,
          t.canEdit && !missing && { paddingRight: wide ? 32 : 26 },
          hovered && { opacity: 0.8 },
        ]}>
        {xs.length ? (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Text style={[styles.moneyBig, !wide && { fontSize: 15 }, { flexShrink: 1 }]} numberOfLines={1}>
                {formatMoneyShort(spent)}
              </Text>
              {xs.some((e) => looksOff(e.amount, a.est_cost)) ? (
                <Icon name="alert" size={13} color={palette.sunDark} strokeWidth={2.6} />
              ) : null}
            </View>
            {!wide ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Text
                  style={[styles.moneyOf, a.est_cost ? { color: d > 0 ? palette.coralDark : palette.mintDark } : null]}
                  numberOfLines={1}>
                  {!a.est_cost
                    ? `${xs.length} khoản`
                    : d > 0
                      ? `vượt ${formatMoneyShort(d)}`
                      : d === 0
                        ? 'đúng dự kiến'
                        : `dư ${formatMoneyShort(-d)}`}
                </Text>
              </View>
            ) : (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <View style={{ flexDirection: 'row' }}>
                  {payers.slice(0, 3).map((id, i) => (
                    <View
                      key={id}
                      style={[
                        styles.payer,
                        { backgroundColor: colorFor(id), marginLeft: i ? -4 : 0, borderWidth: 1, borderColor: '#fff' },
                      ]}>
                      <Text style={styles.payerText}>{initials(t.memberName(id))}</Text>
                    </View>
                  ))}
                </View>
                <Text style={styles.moneyOf}>{xs.length} khoản</Text>
                {a.est_cost ? (
                  <Text style={[styles.moneyOf, { color: d > 0 ? palette.coralDark : palette.mintDark }]}>
                    {d > 0 ? `vượt ${formatMoneyShort(d)}` : d === 0 ? 'đúng dự kiến' : `dư ${formatMoneyShort(-d)}`}
                  </Text>
                ) : null}
              </View>
            )}
          </>
        ) : (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name={missing ? 'wallet' : 'clock'} size={14} color={missing ? palette.coralDark : colors.muted} />
            <Text style={[styles.moneyIdleText, missing && { color: palette.coralDark }]} numberOfLines={1}>
              {missing ? 'Chưa ghi' : a.est_cost ? `Dự kiến ${formatMoneyShort(a.est_cost)}` : 'Không tốn tiền'}
            </Text>
          </View>
        )}
      </Pressable>
      {t.canEdit && missing ? (
        <View style={{ flexDirection: wide ? 'row' : 'column', gap: 6 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Ghi ${formatMoneyShort(a.est_cost)} như dự kiến cho ${a.title}`}
            disabled={busy}
            onPress={logAsPlanned}
            style={({ hovered, pressed }) => [
              styles.moneyAdd,
              wide && { flex: 1.3 },
              { backgroundColor: palette.coral },
              (hovered || pressed) && { backgroundColor: '#F25A39' },
            ]}>
            <Icon name="check" size={13} color="#fff" strokeWidth={3} />
            <Text style={[styles.moneyAddText, { color: '#fff' }]} numberOfLines={1}>
              Đúng {formatMoneyShort(a.est_cost)}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Ghi số khác cho ${a.title}`}
            onPress={logMore}
            style={({ hovered, pressed }) => [
              styles.moneyAdd,
              wide && { flex: 1 },
              { backgroundColor: '#fff' },
              (hovered || pressed) && { backgroundColor: palette.coralLight },
            ]}>
            <Icon name="edit" size={13} color={palette.coralDark} strokeWidth={2.6} />
            <Text style={styles.moneyAddText} numberOfLines={1}>
              Số khác
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );

  return (
    <View style={styles.row}>
      <View style={[styles.timeCol, !wide && styles.timeColSm]}>
        <Text style={[styles.time, !wide && styles.timeSm, live && { color: palette.coralDark }]}>
          {hhmm(a.start_time)}
        </Text>
        <Text style={styles.timeEnd}>{fromMin(end)}</Text>
      </View>
      <Rail
        color={vivid(a.category)}
        icon={ended ? 'check' : c.icon}
        ring={live}
        first={first}
        last={last}
        dashed={!ended && !xs.length}
        small={!wide}
      />
      <View style={[styles.body, { flexDirection: 'row', gap: wide ? 10 : 6 }, !wide && { paddingLeft: 2 }]}>
        {plan}
        {money}
      </View>
    </View>
  );
}

function ExtraRow({ e, wide, first, last }: { e: Expense; wide: boolean; first: boolean; last: boolean }) {
  if (!wide) {
    return (
      <View style={styles.row}>
        <View style={[styles.timeCol, styles.timeColSm]}>
          <Text style={[styles.time, styles.timeSm, { color: palette.coralDark }]}>{hhmm(e.spent_at)}</Text>
        </View>
        <Rail color={palette.coral} icon="wallet" first={first} last={last} small />
        <View style={[styles.body, { flexDirection: 'row', gap: 6, paddingLeft: 2 }]}>
          <View style={styles.extraSm}>
            <Text style={styles.extraNoteText}>Ngoài kế hoạch</Text>
          </View>
          <View style={[styles.money, styles.moneyExtra, { flex: 1, padding: 6 }]}>
            <ExpenseLine e={e} compact />
          </View>
        </View>
      </View>
    );
  }
  return (
    <View style={styles.row}>
      <View style={styles.timeCol}>
        <Text style={[styles.time, { color: palette.coralDark }]}>{hhmm(e.spent_at)}</Text>
      </View>
      <Rail color={palette.coral} icon="wallet" first={first} last={last} />
      <View style={[styles.body, wide && { flexDirection: 'row', gap: 10 }]}>
        {wide ? (
          <View style={[styles.extraNote, { flex: 1.25 }]}>
            <Text style={styles.extraNoteText}>Chi tiêu ngoài kế hoạch</Text>
            <View style={styles.extraDash} />
          </View>
        ) : null}
        <View style={[styles.money, styles.moneyExtra, wide && { flex: 1 }]}>
          <ExpenseLine e={e} extra big />
        </View>
      </View>
    </View>
  );
}

const same = (a: string, b?: string) => !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

/** One expense: time, what, who paid, how much. Tap to edit. */
function ExpenseLine({
  e,
  extra,
  big,
  host,
  odd,
  compact,
}: {
  e: Expense;
  extra?: boolean;
  big?: boolean;
  /** The activity it sits under: a title that just repeats it is left out. */
  host?: string;
  odd?: boolean;
  /** Narrow column: no category chip, shorter meta. */
  compact?: boolean;
}) {
  const t = useTrip();
  const payer = t.memberName(e.paid_by);
  const n = t.members.length;
  const split = e.shares.length === n ? `chia ${n}` : e.shares.length === 1 ? 'một mình' : `chia ${e.shares.length}`;
  const repeat = same(e.title, host);
  if (compact) {
    // Narrow column: the title gets its own line, who paid and how much sit underneath.
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${hhmm(e.spent_at)} ${e.title} ${formatMoneyShort(e.amount)}`}
        onPress={() => t.openEditor({ kind: 'expense', expense: e })}
        style={({ hovered, pressed }) => [
          styles.lineSm,
          (hovered || pressed) && { backgroundColor: 'rgba(120,84,40,0.06)' },
        ]}>
        {repeat ? null : (
          <Text style={styles.lineTitle} numberOfLines={1}>
            {e.title}
          </Text>
        )}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <View style={[styles.payer, { backgroundColor: colorFor(e.paid_by) }]}>
            <Text style={styles.payerText}>{initials(payer)}</Text>
          </View>
          <Text style={[styles.lineMeta, { flex: 1 }]} numberOfLines={1}>
            {payer}
          </Text>
          {odd ? <Icon name="alert" size={12} color={palette.sunDark} strokeWidth={2.6} /> : null}
          <Text style={[styles.lineMoney, extra && { color: palette.coralDark }]}>{formatMoneyShort(e.amount)}</Text>
        </View>
      </Pressable>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${hhmm(e.spent_at)} ${e.title} ${formatMoneyShort(e.amount)}`}
      onPress={() => t.openEditor({ kind: 'expense', expense: e })}
      style={({ hovered, pressed }) => [
        styles.line,
        (hovered || pressed) && { backgroundColor: 'rgba(120,84,40,0.06)' },
      ]}>
      {compact ? null : (
        <View style={[styles.lineChip, { backgroundColor: vivid(e.category) }]}>
          <Icon name={CATEGORIES[e.category].icon} size={11} color="#fff" />
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <Text style={[styles.lineTitle, big && { fontSize: 14 }, { flexShrink: 1 }]} numberOfLines={big ? 2 : 1}>
            {repeat ? `${payer} trả` : e.title}
          </Text>
          {extra && !compact ? (
            <View style={styles.extraTag}>
              <Text style={styles.extraTagText}>phát sinh</Text>
            </View>
          ) : null}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          {e.spent_at && !big && !compact ? <Text style={styles.lineMeta}>{hhmm(e.spent_at)}</Text> : null}
          <View style={[styles.payer, { backgroundColor: colorFor(e.paid_by) }]}>
            <Text style={styles.payerText}>{initials(payer)}</Text>
          </View>
          <Text style={styles.lineMeta} numberOfLines={1}>
            {repeat ? split : compact ? payer : `${payer} trả`}
          </Text>
        </View>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        <Text style={[styles.lineMoney, big && { fontSize: 15 }, extra && { color: palette.coralDark }]}>
          {formatMoneyShort(e.amount)}
        </Text>
        {odd ? (
          <View style={styles.oddTag}>
            <Icon name="alert" size={10} color={palette.sunDark} strokeWidth={2.6} />
            {compact ? null : <Text style={styles.oddTagText}>Kiểm tra?</Text>}
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

/** The dashed stretch of the time rail beside a gap or a travel leg (wide layout). */
function Spine({ small }: { small?: boolean }) {
  return (
    <>
      <View style={{ width: small ? TIME_SM : TIME_W }} />
      <View style={[styles.rail, small && { width: RAIL_SM }]}>
        <View style={[styles.railLine, styles.railDashed, { top: 0, bottom: 0 }]} />
      </View>
    </>
  );
}

function LegRow({ leg, wide }: { leg: Leg; wide: boolean }) {
  return (
    <View style={[styles.gap, { minHeight: 34 }]}>
      <Spine small={!wide} />
      <View style={[styles.gapBody, { paddingVertical: 4 }]}>
        <LegChip leg={leg} />
      </View>
    </View>
  );
}

function LegChip({ leg }: { leg: Leg }) {
  return (
    <View style={styles.leg}>
      <Icon name={leg.walk ? 'walk' : 'catGo'} size={12} color={palette.skyDark} />
      <Text style={styles.legText}>
        {formatDistance(leg.m)} · {leg.mins} phút {leg.walk ? 'đi bộ' : 'đi xe'}
      </Text>
    </View>
  );
}

function NowRow({ day, at, wide }: { day: string; at: number; wide: boolean }) {
  const t = useTrip();
  return (
    <View style={styles.nowRow}>
      <View style={[styles.timeCol, !wide && styles.timeColSm]}>
        <Text style={[styles.time, !wide && styles.timeSm, { color: palette.coralDark }]}>{fromMin(at)}</Text>
      </View>
      <View style={[styles.rail, !wide && { width: RAIL_SM }]}>
        <View style={[styles.railLine, { top: 0, bottom: 0 }]} />
        <View style={styles.nowDot} />
      </View>
      <View style={styles.nowBody}>
        <View style={styles.nowLine} />
        <Text style={styles.nowText}>Bây giờ</Text>
        {t.canEdit ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => t.openEditor({ kind: 'expense', day, now: true })}
            style={({ hovered }) => [styles.nowBtn, hovered && { transform: [{ scale: 1.04 }] }]}>
            <Icon name="wallet" size={12} color="#fff" strokeWidth={2.6} />
            <Text style={styles.nowBtnText}>Ghi chi tiêu lúc này</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ spend sheet */

/** What exactly was spent on one activity, with a way to add more. */
function SpendSheet({
  activity,
  byAct,
  day,
  now,
  onClose,
}: {
  activity: Activity | null;
  /** What the timeline card counts for each activity: linked entries plus unplanned ones made meanwhile. */
  byAct: Map<string, Expense[]>;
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
  const xs = byAct.get(a.id) ?? t.expenses.filter((e) => e.activity_id === a.id);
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
          style={[styles.sheetAct, { backgroundColor: c.bg }]}>
          <View style={[styles.sheetActIcon, { backgroundColor: vivid(a.category) }]}>
            <Icon name={c.icon} size={18} color="#fff" />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[styles.sheetActTime, { color: c.color }]}>
              {hhmm(a.start_time)}
              {a.end_time ? `–${hhmm(a.end_time)}` : ''} · {dayLabel(a.day)}
            </Text>
            <Text style={styles.sheetActTitle} numberOfLines={2}>
              {a.title}
            </Text>
          </View>
          <Icon name="edit" size={16} color={c.color} />
        </Pressable>

        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={styles.stat}>
            <Text style={styles.statLabel}>Đã chi</Text>
            <Text style={styles.statValue}>{formatMoney(spent)}</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statLabel}>Dự kiến</Text>
            <Text style={[styles.statValue, { color: colors.muted }]}>{est ? formatMoney(est) : 'Không đặt'}</Text>
          </View>
        </View>
        {est ? (
          <View style={{ gap: 6 }}>
            <View style={styles.cmpTrack}>
              <View
                style={[styles.cmpBar, { width: `${(est / max) * 100}%`, backgroundColor: `${vivid(a.category)}33` }]}
              />
              <View
                style={[
                  styles.cmpBar,
                  { width: `${(spent / max) * 100}%`, backgroundColor: d > 0 ? palette.coral : vivid(a.category) },
                ]}
              />
            </View>
            <Text style={[styles.cmpText, { color: d > 0 ? palette.coralDark : palette.mintDark }]}>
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
                style={({ hovered, pressed }) => [
                  styles.sheetRow,
                  (hovered || pressed) && { backgroundColor: colors.bg },
                ]}>
                <View style={{ alignItems: 'center', width: 44 }}>
                  <Text style={styles.logTime}>{hhmm(e.spent_at) || '--:--'}</Text>
                  {i < xs.length - 1 ? <View style={styles.logRail} /> : null}
                </View>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={[styles.logTitle, { flexShrink: 1 }]} numberOfLines={2}>
                      {e.title}
                    </Text>
                    {!e.activity_id ? (
                      <View style={styles.extraTag}>
                        <Text style={styles.extraTagText}>phát sinh</Text>
                      </View>
                    ) : null}
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    <View style={[styles.payer, { backgroundColor: colorFor(e.paid_by) }]}>
                      <Text style={styles.payerText}>{initials(t.memberName(e.paid_by))}</Text>
                    </View>
                    <Text style={styles.logSub} numberOfLines={1}>
                      {t.memberName(e.paid_by)} trả ·{' '}
                      {e.shares.length === t.members.length
                        ? `chia đều ${e.shares.length}`
                        : e.shares.length === 1
                          ? 'một mình'
                          : `chia ${e.shares.length} người`}
                      {e.shares.length > 1
                        ? ` · mỗi người ${formatMoneyShort(Math.round(e.amount / e.shares.length))}`
                        : ''}
                    </Text>
                  </View>
                  {e.note ? (
                    <Text style={styles.logNote} numberOfLines={3}>
                      “{e.note}”
                    </Text>
                  ) : null}
                </View>
                <Text style={styles.logMoney}>{formatMoney(e.amount)}</Text>
              </Pressable>
            ))
          ) : (
            <Text style={styles.sheetEmpty}>Chưa có khoản nào. Ghi lại khi bạn trả tiền nhé.</Text>
          )}
        </View>
      </View>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ styles */

const styles = StyleSheet.create({
  suggest: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  suggestChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 30,
    maxWidth: 220,
    paddingHorizontal: 10,
    borderRadius: 99,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#F0E2D6',
  },
  suggestDot: { width: 8, height: 8, borderRadius: 4 },
  suggestText: { flexShrink: 1, fontFamily: font.bold, fontSize: 12, color: colors.ink },
  suggestAmt: { fontFamily: font.semibold, fontSize: 11, color: colors.muted },
  oddTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    height: 20,
    borderRadius: 6,
    backgroundColor: palette.sunLight,
  },
  oddTagText: { fontFamily: font.extrabold, fontSize: 10, color: palette.sunDark },
  card: { backgroundColor: '#fff', borderRadius: 22, padding: 14, gap: 12, ...shadow.card },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { fontFamily: font.display, fontSize: 18, letterSpacing: -0.3, color: colors.ink },
  hint: { fontFamily: font.medium, fontSize: 12, color: colors.muted },
  headBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 99,
    backgroundColor: palette.purpleLight,
  },
  headBtnSm: { flex: 1, justifyContent: 'center', height: 40 },
  headBtnText: { fontFamily: font.extrabold, fontSize: 13, color: palette.purpleDark },
  totals: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bg,
    borderRadius: 16,
    paddingVertical: 8,
  },
  totalsDivider: { width: 1, height: 26, backgroundColor: colors.border },
  totalLabel: { fontFamily: font.medium, fontSize: 11, color: colors.muted },
  totalValue: { fontFamily: font.display, fontSize: 17, letterSpacing: -0.3, color: colors.ink },

  quick: {
    gap: 6,
    padding: 8,
    borderRadius: 18,
    backgroundColor: '#FFF4EC',
    borderWidth: 1.5,
    borderColor: '#FFE0D2',
  },
  quickRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  quickCat: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  quickTitle: {
    flex: 1,
    minWidth: 60,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#fff',
    paddingHorizontal: 10,
    fontFamily: font.bold,
    fontSize: 14,
    color: colors.ink,
  },
  quickAmount: {
    flexGrow: 1,
    flexBasis: 72,
    maxWidth: 140,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#fff',
    paddingHorizontal: 8,
    fontFamily: font.extrabold,
    fontSize: 14,
    color: palette.coralDark,
    textAlign: 'right',
  },
  quickTime: {
    width: 52,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#fff',
    paddingHorizontal: 6,
    fontFamily: font.bold,
    fontSize: 13,
    color: colors.ink,
    textAlign: 'center',
  },
  quickGo: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: palette.coral,
    alignItems: 'center',
    justifyContent: 'center',
    transitionDuration: '140ms',
  },
  quickHint: { fontFamily: font.medium, fontSize: 11, color: '#7E624F', paddingHorizontal: 4 },

  empty: { alignItems: 'center', gap: 6, paddingVertical: 22 },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 20,
    backgroundColor: palette.sunLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: { fontFamily: font.extrabold, fontSize: 15, color: colors.ink },
  emptyText: { fontFamily: font.medium, fontSize: 13, color: colors.muted },

  colHeads: { flexDirection: 'row', gap: 10, paddingBottom: 6 },
  colHead: {
    fontFamily: font.extrabold,
    fontSize: 11,
    letterSpacing: 0.6,
    color: colors.muted,
    textTransform: 'uppercase',
  },

  row: { flexDirection: 'row' },
  timeColSm: { width: TIME_SM, paddingRight: 4 },
  timeSm: { fontSize: 13 },
  rowSm: { flexDirection: 'row', gap: 8, paddingBottom: 10, alignItems: 'stretch' },
  colHeadBox: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  planTime: { fontFamily: font.display, fontSize: 13, letterSpacing: -0.2, color: colors.ink },
  planTitleSm: { fontSize: 14, lineHeight: 18 },
  logNote: { fontFamily: font.medium, fontSize: 12, color: colors.inkSoft, fontStyle: 'italic', lineHeight: 17 },
  moneySum: { gap: 2, paddingHorizontal: 4, paddingVertical: 2 },
  moneyPlus: {
    position: 'absolute',
    top: 5,
    right: 5,
    zIndex: 1,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: palette.coralLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moneyHeadSm: { flexDirection: 'column', alignItems: 'flex-start', gap: 0, paddingLeft: 4, paddingRight: 30 },
  extraSm: {
    flex: 1,
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: 10,
    borderRadius: 14,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#F3D5C8',
  },
  timeCol: { width: TIME_W, paddingTop: 6, alignItems: 'flex-end', paddingRight: 6 },
  time: { fontFamily: font.display, fontSize: 14, letterSpacing: -0.2, color: colors.ink },
  timeEnd: { fontFamily: font.medium, fontSize: 11, color: colors.muted },
  rail: { width: RAIL_W, alignItems: 'center' },
  railLine: { position: 'absolute', width: 2, backgroundColor: '#EADFCF', borderRadius: 1 },
  railDashed: {
    backgroundColor: 'transparent',
    borderLeftWidth: 2,
    borderStyle: 'dashed',
    borderColor: '#E3D9CB',
    width: 0,
  },
  node: {
    marginTop: 4,
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nodeLive: { boxShadow: '0 0 0 4px rgba(255,107,74,0.25)' },
  body: { flex: 1, minWidth: 0, paddingBottom: 14, paddingLeft: 4 },

  plan: {
    borderWidth: 1.5,
    borderRadius: 16,
    paddingLeft: 14,
    paddingRight: 10,
    paddingVertical: 9,
    gap: 2,
    overflow: 'hidden',
    transitionDuration: '160ms',
  },
  planLive: {
    borderColor: palette.coral,
    borderStyle: 'solid',
    boxShadow: '0 8px 20px -8px rgba(255,107,74,0.5)',
  },
  lift: { transform: [{ translateY: -1 }], boxShadow: '0 10px 22px -12px rgba(120,84,40,0.45)' },
  planStripe: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4 },
  planCat: { fontFamily: font.extrabold, fontSize: 11 },
  planDur: { fontFamily: font.medium, fontSize: 11, color: colors.muted },
  planTitle: { fontFamily: font.displaySemi, fontSize: 16, letterSpacing: -0.2, color: colors.ink, lineHeight: 21 },
  planNote: { fontFamily: font.medium, fontSize: 12, color: colors.muted, lineHeight: 17 },
  liveTag: { backgroundColor: palette.coral, borderRadius: 99, paddingHorizontal: 7, marginLeft: 'auto' },
  liveTagText: { fontFamily: font.extrabold, fontSize: 10, lineHeight: 17, color: '#fff' },

  money: {
    borderRadius: 16,
    backgroundColor: '#fff',
    borderWidth: 1.5,
    borderColor: '#F1E6D6',
    padding: 6,
    gap: 1,
  },
  moneyIdle: { backgroundColor: '#FDFAF5', borderStyle: 'dashed', borderColor: '#E8DDCC' },
  moneyMissing: { backgroundColor: '#FFF4EF', borderStyle: 'dashed', borderColor: `${palette.coral}88` },
  moneyExtra: { backgroundColor: '#FFF4EF', borderColor: '#FFE0D2' },
  moneyHead: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 6, paddingVertical: 4 },
  moneyBig: { fontFamily: font.display, fontSize: 17, letterSpacing: -0.3, color: colors.ink },
  moneyOf: { fontFamily: font.bold, fontSize: 11, color: colors.muted },
  moneyIdleText: { flex: 1, fontFamily: font.bold, fontSize: 12, color: colors.muted },
  pill: {
    fontFamily: font.extrabold,
    fontSize: 10,
    lineHeight: 18,
    paddingHorizontal: 7,
    borderRadius: 99,
    overflow: 'hidden',
  },
  moneyAdd: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    height: 30,
    marginTop: 3,
    borderRadius: 11,
    backgroundColor: '#FFF1EA',
    transitionDuration: '140ms',
  },
  moneyAddText: { fontFamily: font.extrabold, fontSize: 12, color: palette.coralDark },

  lineSm: { gap: 2, paddingHorizontal: 6, paddingVertical: 5, borderRadius: 10 },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 6,
    paddingVertical: 5,
    borderRadius: 10,
  },
  lineChip: { width: 22, height: 22, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  lineTitle: { fontFamily: font.bold, fontSize: 13, color: colors.ink },
  lineMeta: { fontFamily: font.medium, fontSize: 11, color: colors.muted, flexShrink: 1 },
  lineMoney: { fontFamily: font.extrabold, fontSize: 13, color: colors.ink },
  payer: { width: 14, height: 14, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  payerText: { fontFamily: font.extrabold, fontSize: 8, color: '#1C1838' },
  extraTag: { backgroundColor: palette.coralLight, borderRadius: 99, paddingHorizontal: 5 },
  extraTagText: { fontFamily: font.extrabold, fontSize: 9, lineHeight: 14, color: palette.coralDark },
  extraNote: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 4 },
  extraNoteText: { fontFamily: font.semibold, fontSize: 12, color: '#8A7B6C', fontStyle: 'italic' },
  extraDash: { flex: 1, borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: '#F3D5C8' },

  gap: { flexDirection: 'row', minHeight: 44 },
  gapBody: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 4,
    paddingVertical: 8,
    marginBottom: 10,
  },
  gapBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    height: 26,
    paddingHorizontal: 9,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#fff',
  },
  gapBtnText: { fontFamily: font.extrabold, fontSize: 11 },
  leg: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: palette.skyLight,
    borderRadius: 99,
    paddingHorizontal: 9,
    height: 24,
  },
  legText: { fontFamily: font.bold, fontSize: 11, color: palette.skyDark },

  nowRow: { flexDirection: 'row', minHeight: 40, marginBottom: 10 },
  nowDot: {
    marginTop: 10,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: palette.coral,
    borderWidth: 3,
    borderColor: '#fff',
    boxShadow: '0 0 0 3px rgba(255,107,74,0.3)',
  },
  nowBody: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 4, height: 34 },
  nowLine: {
    position: 'absolute',
    left: -8,
    right: 0,
    top: 16,
    height: 2,
    backgroundColor: palette.coral,
    opacity: 0.5,
  },
  nowText: {
    fontFamily: font.extrabold,
    fontSize: 11,
    color: palette.coralDark,
    backgroundColor: '#fff',
    paddingHorizontal: 6,
  },
  nowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 28,
    paddingHorizontal: 11,
    borderRadius: 99,
    backgroundColor: palette.coral,
    marginLeft: 'auto',
    boxShadow: '0 6px 14px -6px rgba(255,107,74,0.6)',
  },
  nowBtnText: { fontFamily: font.extrabold, fontSize: 12, color: '#fff' },

  loose: { borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 10, gap: 2 },
  looseHead: { fontFamily: font.extrabold, fontSize: 12, color: colors.muted, marginBottom: 2 },

  // spend sheet
  logTime: { fontFamily: font.extrabold, fontSize: 12, color: colors.inkSoft },
  logRail: { position: 'absolute', top: 20, bottom: -18, width: 2, backgroundColor: '#EFE7DB' },
  logTitle: { fontFamily: font.bold, fontSize: 13, color: colors.ink },
  logSub: { fontFamily: font.medium, fontSize: 11, color: colors.muted },
  logMoney: { fontFamily: font.extrabold, fontSize: 13, color: colors.ink },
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
