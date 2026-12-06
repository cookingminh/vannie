import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated';

import { DateField } from '@/components/date-field';
import { useFeedback } from '@/components/feedback';
import { Icon } from '@/components/icon';
import { Sheet } from '@/components/sheet';
import { TimeField } from '@/components/time-field';
import { Banner, Button, Field, IconButton, Segmented } from '@/components/ui';
import {
  deleteActivity,
  deleteExpense,
  deletePlace,
  saveActivity,
  saveExpense,
  savePlace,
  setBudgets,
} from '@/lib/api';
import { CATEGORIES, CATEGORY_ORDER, guessCategory } from '@/lib/categories';
import { dayShort, dow, fromMin, hhmm, nowMinutes, toMin, todayISO } from '@/lib/dates';
import { formatMoney, formatMoneyShort, friendlyError, parseISODate, parseMoney } from '@/lib/format';
import { looksOff } from '@/lib/money';
import { colors, font, palette, radius } from '@/lib/theme';
import type { Activity, Category, Expense, Place, PlaceKind } from '@/lib/types';

import { CatChip, PersonChip, SmallLabel } from './bits';
import { PlacePicker } from './place-picker';
import { StaySheet } from './stays';
import { useTrip, type Editor } from './trip-context';

/** Renders whichever editor sheet is open. */
export function Editors() {
  const t = useTrip();
  const e = t.editor;
  // Keep the last editor while the sheet animates closed.
  const [shown, setShown] = useState<Editor | null>(e);
  if (e && e !== shown) setShown(e);
  const visible = !!e;
  const cur = e ?? shown;
  if (!cur) return null;
  const key = String(cur.seq ?? 0);
  switch (cur.kind) {
    case 'activity':
      return <ActivitySheet key={key} visible={visible} editor={cur} />;
    case 'expense':
      return <ExpenseSheet key={key} visible={visible} editor={cur} />;
    case 'place':
      return <PlaceSheet key={key} visible={visible} editor={cur} />;
    case 'stay':
      return <StaySheet key={key} visible={visible} editor={cur} />;
    case 'budget':
      return <BudgetSheet key={key} visible={visible} />;
  }
}

/* ------------------------------------------------------------------ shared */

function DayPicker({ value, onChange }: { value: string; onChange: (d: string) => void }) {
  const t = useTrip();
  if (t.days.length === 0) {
    return <DateField label="Ngày" value={value} onChange={(d) => d && onChange(d)} />;
  }
  return (
    <View style={{ gap: 6 }}>
      <SmallLabel>Ngày</SmallLabel>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {t.days.map((d) => {
          const on = d === value;
          return (
            <Pressable
              key={d}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              onPress={() => onChange(d)}
              style={[styles.dayBtn, on && { backgroundColor: colors.accent, borderColor: colors.accent }]}>
              <Text style={[styles.dayBtnText, on && { color: '#fff' }]}>
                {dow(d)} {parseISODate(d).getDate()}/{parseISODate(d).getMonth() + 1}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

function MoneyField({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 4 }}>
      <SmallLabel>{label}</SmallLabel>
      <View style={[styles.moneyWrap, focused && { borderColor: colors.blue }]}>
        <TextInput
          accessibilityLabel={label}
          inputMode="numeric"
          keyboardType="number-pad"
          value={value ? value.toLocaleString('vi-VN') : ''}
          placeholder="0"
          placeholderTextColor="#8E8BA8"
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChangeText={(s) => onChange(parseMoney(s) ?? 0)}
          style={[styles.moneyInput, Platform.OS === 'web' && ({ outlineStyle: 'none' } as object)]}
        />
        <Text style={{ fontFamily: font.bold, fontSize: 14, color: colors.ink }}>đ</Text>
      </View>
    </View>
  );
}

function defaultDay(days: string[]): string {
  const today = todayISO();
  return days.includes(today) || days.length === 0 ? today : days[0];
}

/* ------------------------------------------------------------------ activity */

/** Free stretches of at least an hour between 07:00 and 22:00, named by part of day. */
function gaps(busy: { s: number; e: number }[]) {
  const out: { s: number; e: number; label: string }[] = [];
  let cur = 7 * 60;
  const push = (from: number, to: number) => {
    if (to - from < 60) return;
    const label = from < 11 * 60 ? 'Sáng' : from < 13 * 60 + 30 ? 'Trưa' : from < 18 * 60 ? 'Chiều' : 'Tối';
    out.push({ s: Math.ceil(from / 15) * 15, e: to, label });
  };
  for (const b of busy) {
    push(cur, b.s);
    cur = Math.max(cur, b.e);
  }
  push(cur, 22 * 60);
  return out.slice(0, 5);
}

function ActivitySheet({ visible, editor }: { visible: boolean; editor: Extract<Editor, { kind: 'activity' }> }) {
  const t = useTrip();
  const { toast, confirm } = useFeedback();
  const a = editor.activity;
  const presetPlace = !a && editor.placeId ? t.places.find((x) => x.id === editor.placeId) : undefined;
  const [title, setTitle] = useState(a?.title ?? presetPlace?.name ?? '');
  const [day, setDay] = useState(a?.day ?? editor.day ?? defaultDay(t.days));
  const [start, setStart] = useState(hhmm(a?.start_time) || editor.start || '');
  const [end, setEnd] = useState(
    hhmm(a?.end_time) ||
      editor.end ||
      (editor.start ? fromMin(Math.min((toMin(editor.start) ?? 0) + 60, 23 * 60 + 59)) : ''),
  );
  const [cat, setCat] = useState<Category>(a?.category ?? (presetPlace?.kind === 'stay' ? 'stay' : 'play'));
  const [est, setEst] = useState(a?.est_cost ?? 0);
  const [note, setNote] = useState(a?.note ?? '');
  const [placeId, setPlaceId] = useState<string | null>(a?.place_id ?? editor.placeId ?? null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const place = t.places.find((p) => p.id === placeId);
  const actual = a ? t.actualByActivity.get(a.id) : undefined;
  const linked = a ? t.expenses.filter((e) => e.activity_id === a.id) : [];
  const ro = !t.canEdit;
  const [catPicked, setCatPicked] = useState(!!a || !!presetPlace);
  // The rest of that day's plan, to warn about clashes and offer free slots.
  const sameDay = t.activities
    .filter((x) => x.day === day && x.id !== a?.id && x.start_time)
    .map((x) => {
      const s0 = toMin(x.start_time)!;
      return { act: x, s: s0, e: Math.max(toMin(x.end_time) ?? s0 + 60, s0 + 15) };
    })
    .sort((p, q) => p.s - q.s);
  const sMin = toMin(start);
  const eMin = sMin != null ? Math.max(toMin(end) ?? sMin + 60, sMin + 15) : null;
  const clash = sMin != null && eMin != null ? sameDay.find((x) => sMin < x.e && x.s < eMin) : undefined;
  const freeSlots = sMin == null && !ro ? gaps(sameDay) : [];

  // Moving the start keeps the length the person already set.
  function moveStart(v: string) {
    const from = toMin(start);
    const to = toMin(end);
    const next = toMin(v);
    setStart(v);
    if (from != null && to != null && next != null && to > from) {
      setEnd(fromMin(Math.min(next + (to - from), 23 * 60 + 59)));
    }
  }

  async function save() {
    setError(null);
    if (!title.trim()) return setError('Đặt tên cho hoạt động nhé.');
    if (start && end && (toMin(end) ?? 0) < (toMin(start) ?? 0)) return setError('Giờ xong phải sau giờ bắt đầu.');
    setSaving(true);
    try {
      await saveActivity(t.trip.id, a?.id ?? null, {
        title: title.trim(),
        day,
        start_time: start || null,
        end_time: start ? end || null : null,
        category: cat,
        est_cost: est,
        note: note.trim() || null,
        place_id: placeId,
      });
      await t.reload();
      toast(a ? 'Đã lưu thay đổi' : `Đã thêm vào ${dow(day)} ${dayShort(day)}`);
      t.closeEditor();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!a) return;
    const ok = await confirm({
      title: 'Xoá hoạt động?',
      message: linked.length
        ? `"${a.title}" sẽ bị xoá khỏi lịch. ${linked.length} khoản chi đã ghi vẫn được giữ lại.`
        : `"${a.title}" sẽ bị xoá khỏi lịch.`,
      confirmLabel: 'Xoá',
      icon: 'trash',
    });
    if (!ok) return;
    try {
      await deleteActivity(a.id);
      await t.reload();
      toast('Đã xoá hoạt động', 'info');
      t.closeEditor();
    } catch (e) {
      toast(friendlyError(e), 'error');
    }
  }

  return (
    <Sheet
      visible={visible}
      onClose={t.closeEditor}
      title={a ? (ro ? a.title : 'Sửa hoạt động') : 'Lên kế hoạch'}
      footer={
        ro ? undefined : (
          <View style={styles.footerRow}>
            {a ? (
              <IconButton icon="trash" label="Xoá hoạt động" color={colors.red} bg="#FFE8E1" onPress={remove} />
            ) : null}
            <Button
              title={a ? 'Lưu thay đổi' : 'Thêm vào lịch'}
              icon="check"
              onPress={save}
              loading={saving}
              style={{ flex: 1 }}
            />
          </View>
        )
      }>
      {place ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            t.closeEditor();
            t.showPlace(place.id);
          }}
          style={styles.placeChip}>
          <Icon name="mapPin" size={14} color={colors.accent} strokeWidth={2.4} />
          <Text style={styles.placeChipText} numberOfLines={1}>
            {place.name}
          </Text>
          <Text style={{ fontFamily: font.semibold, fontSize: 12, color: colors.blue }}>Xem bản đồ</Text>
        </Pressable>
      ) : null}
      {a ? (
        <View style={styles.actualBox}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: font.semibold, fontSize: 12, color: colors.muted }}>Thực tế đã chi</Text>
            <Text style={{ fontFamily: font.extrabold, fontSize: 16, color: colors.ink }}>
              {actual != null ? formatMoney(actual) : 'Chưa ghi'}
              {actual != null && a.est_cost ? (
                <Text style={{ fontSize: 12, color: actual > a.est_cost ? colors.red : colors.green }}>
                  {'  '}
                  {actual > a.est_cost ? '+' : '−'}
                  {formatMoneyShort(Math.abs(actual - a.est_cost))}
                </Text>
              ) : null}
            </Text>
          </View>
          {!ro ? (
            <Button
              title="Ghi chi phí"
              icon="wallet"
              kind="dark"
              size="sm"
              onPress={() => t.openEditor({ kind: 'expense', activity: a })}
            />
          ) : null}
        </View>
      ) : null}
      {linked.length ? (
        <View style={{ gap: 6 }}>
          <SmallLabel>Các khoản đã chi (chạm để sửa số tiền, người trả…)</SmallLabel>
          {linked.map((x) => (
            <Pressable
              key={x.id}
              accessibilityRole="button"
              accessibilityLabel={`Sửa khoản chi ${x.title}`}
              onPress={() => t.openEditor({ kind: 'expense', expense: x })}
              style={({ pressed, hovered }) => [
                styles.linkedRow,
                (pressed || hovered) && { backgroundColor: '#E8E6F2' },
              ]}>
              <Text style={styles.linkedTime}>{hhmm(x.spent_at) || dayShort(x.spent_on)}</Text>
              <Text style={styles.linkedTitle} numberOfLines={1}>
                {x.title} · {t.memberName(x.paid_by)} trả
              </Text>
              <Text style={styles.linkedMoney}>{formatMoney(x.amount)}</Text>
              {!ro ? <Icon name="edit" size={14} color={colors.muted} /> : null}
            </Pressable>
          ))}
        </View>
      ) : null}
      {ro ? <Banner tone="blue">Bạn đang ở chế độ chỉ xem.</Banner> : null}
      <Field
        label="Làm gì?"
        value={title}
        onChangeText={(v) => {
          setTitle(v);
          if (!catPicked) {
            const g = guessCategory(v);
            if (g) setCat(g);
          }
        }}
        placeholder="VD: Ăn lẩu gà lá é"
        editable={!ro}
        error={error}
      />
      <DayPicker value={day} onChange={ro ? () => {} : setDay} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <TimeField label="Bắt đầu" value={start} onChange={ro ? () => {} : moveStart} />
        <TimeField label="Xong / quay về lúc" value={end} onChange={ro ? () => {} : setEnd} />
      </View>
      {clash && !ro ? (
        <View style={styles.oddBox}>
          <Icon name="alert" size={15} color={palette.sunDark} />
          <Text style={styles.oddText}>
            Trùng giờ với “{clash.act.title}” ({hhmm(clash.act.start_time)}
            {clash.act.end_time ? `–${hhmm(clash.act.end_time)}` : ''}). Vẫn lưu được, lịch sẽ xếp hai việc song song.
          </Text>
        </View>
      ) : null}
      {freeSlots.length ? (
        <View style={{ gap: 6 }}>
          <SmallLabel>
            {sameDay.length ? `Giờ còn trống ${dow(day)} ${dayShort(day)}` : 'Chọn nhanh một buổi'}
          </SmallLabel>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {freeSlots.map((g) => (
              <Pressable
                key={g.s}
                accessibilityRole="button"
                accessibilityLabel={`Đặt giờ ${fromMin(g.s)} đến ${fromMin(g.e)}`}
                onPress={() => {
                  setStart(fromMin(g.s));
                  setEnd(fromMin(Math.min(g.e, g.s + 120)));
                }}
                style={({ hovered, pressed }) => [
                  styles.slotChip,
                  (hovered || pressed) && { backgroundColor: palette.mintLight, borderColor: palette.mint },
                ]}>
                <Text style={styles.slotLabel}>{g.label}</Text>
                <Text style={styles.slotTime}>
                  {fromMin(g.s)}–{fromMin(g.e)}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {CATEGORY_ORDER.map((k) => (
          <CatChip
            key={k}
            cat={k}
            on={cat === k}
            onPress={() => {
              if (ro) return;
              setCat(k);
              setCatPicked(true);
            }}
          />
        ))}
      </ScrollView>
      <MoneyField label="Chi phí dự kiến (cả nhóm)" value={est} onChange={ro ? () => {} : setEst} />
      <PlacePicker value={placeId} onChange={setPlaceId} readOnly={ro} />
      <Field
        label="Ghi chú"
        value={note}
        onChangeText={setNote}
        placeholder="Đặt bàn trước, mang áo ấm…"
        multiline
        editable={!ro}
        style={{ minHeight: 64, paddingTop: 12, textAlignVertical: 'top' }}
      />
    </Sheet>
  );
}

/* ------------------------------------------------------------------ expense */

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '000', '0', 'del'] as const;

function ExpenseSheet({ visible, editor }: { visible: boolean; editor: Extract<Editor, { kind: 'expense' }> }) {
  const t = useTrip();
  const { toast, confirm } = useFeedback();
  const e: Expense | undefined = editor.expense;
  const act: Activity | undefined =
    editor.activity ?? (e?.activity_id ? t.activities.find((x) => x.id === e.activity_id) : undefined);
  const memberIds = t.members.map((m) => m.user_id);

  const [mode, setMode] = useState<'act' | 'est'>(editor.planned ? 'est' : 'act');
  const [amount, setAmount] = useState(e ? String(e.amount) : '');
  const [cat, setCat] = useState<Category>(e?.category ?? act?.category ?? editor.category ?? 'eat');
  const [title, setTitle] = useState(e?.title ?? act?.title ?? editor.title ?? '');
  const [day, setDay] = useState(
    e?.spent_on ?? act?.day ?? editor.day ?? (editor.now ? todayISO() : defaultDay(t.days)),
  );
  // Logged on the spot: the current time. Otherwise the linked activity's start, if any.
  const [time, setTime] = useState(
    hhmm(e?.spent_at) || (editor.now ? fromMin(nowMinutes()) : '') || editor.time || (!e ? hhmm(act?.start_time) : ''),
  );
  const [payer, setPayer] = useState(e?.paid_by ?? t.me);
  const [split, setSplit] = useState<string[]>(e ? e.shares.map((s) => s.user_id) : memberIds);
  const [linkAct, setLinkAct] = useState<Activity | undefined>(act);
  const [catPicked, setCatPicked] = useState(!!editor.category);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const value = Number(amount || '0');
  const ro = !t.canEdit;
  const est = mode === 'act' ? (linkAct?.est_cost ?? 0) : 0;
  const narrow = useWindowDimensions().width < 700;
  // A new entry whose time falls inside a planned activity: offer to count it there.
  const at = toMin(time);
  const hostAct =
    !e && !linkAct && mode === 'act' && at != null
      ? t.activities.find((x) => {
          if (x.day !== day || !x.start_time) return false;
          const s0 = toMin(x.start_time)!;
          return at >= s0 && at < (toMin(x.end_time) ?? s0 + 60);
        })
      : undefined;
  // Nobody pays 45đ: a short number is almost always thousands.
  const tiny = value > 0 && value < 1000;
  const odd = mode === 'act' && looksOff(value, est) && value >= 1_000_000;

  function press(k: (typeof KEYS)[number]) {
    if (ro) return;
    setError(null);
    if (k === 'del') setAmount((s) => s.slice(0, -1));
    else setAmount((s) => (s + k).replace(/^0+/, '').slice(0, 12));
  }

  // Desktop web: type digits on the keyboard, Enter saves (the title field submits on its own).
  const saveRef = useRef<() => void>(() => {});
  useEffect(() => {
    if (Platform.OS !== 'web' || !visible || ro) return;
    const onKey = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      if (ev.key === 'Enter' && target?.tagName !== 'TEXTAREA' && target?.getAttribute('role') !== 'button') {
        ev.preventDefault();
        saveRef.current();
        return;
      }
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (/^\d$/.test(ev.key)) setAmount((s) => (s + ev.key).replace(/^0+/, '').slice(0, 12));
      else if (ev.key === 'Backspace') setAmount((s) => s.slice(0, -1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible, ro]);

  saveRef.current = () => {
    if (!saving) save();
  };
  async function save() {
    setError(null);
    if (!value) return setError('Nhập số tiền nhé.');
    const name = title.trim() || CATEGORIES[cat].name;
    setSaving(true);
    try {
      if (mode === 'est') {
        await saveActivity(t.trip.id, null, {
          title: name,
          day,
          start_time: null,
          end_time: null,
          category: cat,
          est_cost: value,
          note: null,
          place_id: null,
        });
        toast(`Đã thêm khoản dự kiến ${formatMoney(value)}`);
      } else {
        if (split.length === 0) {
          setSaving(false);
          return setError('Chọn ít nhất một người để chia.');
        }
        const id = await saveExpense(t.trip.id, e?.id ?? null, {
          title: name,
          amount: value,
          category: cat,
          spent_on: day,
          spent_at: time || null,
          paid_by: payer,
          split,
          activity_id: linkAct?.id ?? null,
          note: e?.note ?? null,
        });
        if (e) toast('Đã lưu khoản chi');
        else
          toast(`Đã ghi ${formatMoney(value)} · ${name}`, 'success', {
            label: 'Hoàn tác',
            run: () => {
              deleteExpense(id)
                .then(() => t.reload())
                .then(() => toast('Đã bỏ khoản vừa ghi', 'info'))
                .catch((err) => toast(friendlyError(err), 'error'));
            },
          });
      }
      await t.reload();
      t.closeEditor();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!e) return;
    const ok = await confirm({
      title: 'Xoá khoản chi?',
      message: `"${e.title}" (${formatMoney(e.amount)}) sẽ bị xoá và số dư của cả nhóm được tính lại.`,
      confirmLabel: 'Xoá',
      icon: 'trash',
    });
    if (!ok) return;
    try {
      await deleteExpense(e.id);
      await t.reload();
      toast('Đã xoá khoản chi', 'info');
      t.closeEditor();
    } catch (err) {
      toast(friendlyError(err), 'error');
    }
  }

  const keypad = (
    <View style={styles.keypad}>
      {KEYS.map((k) => (
        <Pressable
          key={k}
          accessibilityRole="button"
          accessibilityLabel={k === 'del' ? 'Xoá số' : k}
          onPress={() => press(k)}
          onLongPress={() => k === 'del' && setAmount('')}
          style={({ pressed }) => [styles.key, pressed && { backgroundColor: '#E8E6F2' }]}>
          {k === 'del' ? (
            <Icon name="backspace" size={20} />
          ) : (
            <Text style={{ fontFamily: font.bold, fontSize: 18, color: colors.ink }}>{k}</Text>
          )}
        </Pressable>
      ))}
    </View>
  );
  const each = split.length ? Math.round(value / split.length) : 0;
  const heading = e ? 'Sửa khoản chi' : editor.now ? 'Ghi chi tiêu ngay' : `Thêm khoản chi · ${dayShort(day)}`;

  return (
    <Sheet
      visible={visible}
      onClose={t.closeEditor}
      title={heading}
      footer={
        ro ? undefined : (
          <View style={{ gap: 10 }}>
            {/* Phones: the keypad stays in reach under the sheet, the way a calculator would. */}
            {narrow ? keypad : null}
            <View style={styles.footerRow}>
              {e ? (
                <IconButton icon="trash" label="Xoá khoản chi" color={colors.red} bg="#FFE8E1" onPress={remove} />
              ) : null}
              <Button
                title={mode === 'est' ? 'Lưu khoản dự kiến' : e ? 'Lưu thay đổi' : 'Lưu khoản chi'}
                onPress={save}
                loading={saving}
                disabled={!value}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        )
      }>
      {!e && !ro ? (
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: 'act', label: 'Đã chi', icon: 'check' },
            { value: 'est', label: 'Dự kiến', icon: 'clock' },
          ]}
        />
      ) : null}
      {ro ? <Banner tone="blue">Bạn đang ở chế độ chỉ xem.</Banner> : null}
      <Animated.Text
        key={mode}
        entering={ZoomIn.duration(180)}
        style={[styles.amount, { color: mode === 'est' ? '#7A5200' : value ? colors.ink : '#9C99B5' }]}
        numberOfLines={1}
        adjustsFontSizeToFit>
        {formatMoney(value)}
      </Animated.Text>
      {!narrow && !value && !ro ? (
        <Text
          style={{ textAlign: 'center', marginTop: -6, fontFamily: font.medium, fontSize: 12, color: colors.muted }}>
          Gõ số tiền trên bàn phím máy, hoặc bấm các phím số ở cuối
        </Text>
      ) : null}
      {tiny && !ro ? (
        <Animated.View entering={FadeInDown.duration(180)} style={styles.oddBox}>
          <Icon name="alert" size={16} color={palette.sunDark} strokeWidth={2.4} />
          <Text style={styles.oddText}>Ý bạn là {formatMoney(value * 1000)}?</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => setAmount(String(value * 1000))}
            style={({ pressed }) => [styles.oddFix, pressed && { opacity: 0.8 }]}>
            <Text style={styles.oddFixText}>Đổi thành {formatMoneyShort(value * 1000)}</Text>
          </Pressable>
        </Animated.View>
      ) : null}
      {odd && !ro ? (
        <Animated.View entering={FadeInDown.duration(180)} style={styles.oddBox}>
          <Icon name="alert" size={16} color={palette.sunDark} strokeWidth={2.4} />
          <Text style={styles.oddText}>
            {est
              ? `Gấp ${Math.round(value / est)} lần dự kiến (~${formatMoneyShort(est)}). Bấm thừa 000?`
              : `${formatMoneyShort(value)} khá lớn. Bấm thừa 000?`}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => setAmount(String(Math.round(value / 1000)))}
            style={({ pressed }) => [styles.oddFix, pressed && { opacity: 0.8 }]}>
            <Text style={styles.oddFixText}>Sửa thành {formatMoneyShort(Math.round(value / 1000))}</Text>
          </Pressable>
        </Animated.View>
      ) : null}
      {error ? (
        <Animated.Text
          entering={FadeInDown}
          style={{ textAlign: 'center', color: colors.red, fontFamily: font.semibold }}>
          {error}
        </Animated.Text>
      ) : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {CATEGORY_ORDER.map((k) => (
          <CatChip
            key={k}
            tile
            cat={k}
            on={cat === k}
            onPress={() => {
              if (ro) return;
              setCat(k);
              setCatPicked(true);
            }}
          />
        ))}
      </ScrollView>
      <Field
        label={mode === 'est' ? 'Dự kiến cho việc gì?' : 'Chi cho gì?'}
        value={title}
        returnKeyType="done"
        onSubmitEditing={() => saveRef.current()}
        onChangeText={(v) => {
          setTitle(v);
          // A new, unlinked entry: let the words pick the category until the person picks one.
          if (!e && !linkAct && !catPicked) {
            const g = guessCategory(v);
            if (g) setCat(g);
          }
        }}
        placeholder="VD: Bánh tráng nướng"
        editable={!ro}
      />
      {linkAct && mode === 'act' ? (
        <View style={styles.linkChip}>
          <Icon name="calendar" size={14} color={colors.blue} />
          <Text style={{ flex: 1, fontFamily: font.semibold, fontSize: 13, color: '#4326D9' }} numberOfLines={1}>
            Cho hoạt động: {linkAct.title}
            {linkAct.est_cost ? ` (dự kiến ${formatMoneyShort(linkAct.est_cost)})` : ''}
          </Text>
          {!ro ? (
            <Pressable accessibilityLabel="Bỏ liên kết" onPress={() => setLinkAct(undefined)} hitSlop={8}>
              <Icon name="x" size={14} color="#4326D9" />
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <DayPicker value={day} onChange={ro ? () => {} : setDay} />
      {mode === 'act' ? (
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
          <TimeField label="Lúc mấy giờ?" value={time} onChange={ro ? () => {} : setTime} />
          {!ro ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setTime(fromMin(nowMinutes()));
                setDay(todayISO());
              }}
              style={styles.nowBtn}>
              <Icon name="clock" size={14} color={colors.accent} strokeWidth={2.4} />
              <Text style={styles.nowBtnText}>Bây giờ</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {hostAct && !ro ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setLinkAct(hostAct);
            if (!catPicked) setCat(hostAct.category);
          }}
          style={({ hovered }) => [styles.linkSuggest, hovered && { backgroundColor: '#EEEBFF' }]}>
          <Icon name="route" size={14} color={colors.blue} />
          <Text style={{ flex: 1, fontFamily: font.semibold, fontSize: 13, color: '#4326D9' }} numberOfLines={1}>
            Lúc {hhmm(time)} đang “{hostAct.title}”. Tính vào đó?
          </Text>
          <Text style={{ fontFamily: font.extrabold, fontSize: 12, color: colors.blue }}>Gắn</Text>
        </Pressable>
      ) : null}

      {mode === 'act' ? (
        <>
          <View style={{ gap: 8 }}>
            <SmallLabel>Ai trả?</SmallLabel>
            <View style={styles.people}>
              {t.members.map((m) => (
                <PersonChip
                  key={m.user_id}
                  id={m.user_id}
                  name={m.profile?.display_name ?? '?'}
                  showName
                  on={payer === m.user_id}
                  onPress={() => !ro && setPayer(m.user_id)}
                />
              ))}
            </View>
          </View>
          <View style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <SmallLabel>Chia cho</SmallLabel>
              <Text style={{ fontFamily: font.semibold, fontSize: 12, color: colors.muted }}>
                {split.length === memberIds.length ? `chia đều ${split.length}` : `${split.length} người`}
                {value && split.length ? ` · mỗi người ${formatMoneyShort(each)}` : ''}
              </Text>
            </View>
            <View style={styles.people}>
              {t.members.map((m) => {
                const on = split.includes(m.user_id);
                return (
                  <PersonChip
                    key={m.user_id}
                    id={m.user_id}
                    name={m.profile?.display_name ?? '?'}
                    size={34}
                    on={on}
                    onPress={() => !ro && setSplit((s) => (on ? s.filter((x) => x !== m.user_id) : [...s, m.user_id]))}
                  />
                );
              })}
              {split.length !== memberIds.length && !ro ? (
                <Pressable onPress={() => setSplit(memberIds)} style={styles.allBtn}>
                  <Text style={{ fontFamily: font.bold, fontSize: 12, color: colors.blue }}>Cả nhóm</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        </>
      ) : (
        <Text style={{ fontFamily: font.medium, fontSize: 13, color: colors.muted, lineHeight: 19 }}>
          Khoản dự kiến được thêm vào lịch ngày đó (chưa xếp giờ) để so với thực tế sau này.
        </Text>
      )}
      {!narrow && !ro ? keypad : null}
    </Sheet>
  );
}

/* ------------------------------------------------------------------ place */

function PlaceSheet({ visible, editor }: { visible: boolean; editor: Extract<Editor, { kind: 'place' }> }) {
  const t = useTrip();
  const { toast, confirm } = useFeedback();
  const p: Place | undefined = editor.place;
  const [name, setName] = useState(p?.name ?? editor.name ?? '');
  const [kind, setKind] = useState<PlaceKind>(p?.kind ?? editor.placeKind ?? 'spot');
  const [note, setNote] = useState(p?.note ?? '');
  const [address, setAddress] = useState(p?.address ?? editor.address ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save() {
    setError(null);
    if (!name.trim()) return setError('Đặt tên cho địa điểm nhé.');
    const lat = p?.lat ?? editor.lat;
    const lng = p?.lng ?? editor.lng;
    if (lat == null || lng == null) return setError('Chưa có vị trí trên bản đồ.');
    setSaving(true);
    try {
      const id = await savePlace(t.trip.id, p?.id ?? null, {
        name: name.trim(),
        kind,
        lat,
        lng,
        address: address.trim() || null,
        note: note.trim() || null,
      });
      await t.reload();
      toast(p ? 'Đã lưu địa điểm' : `Đã ghim ${name.trim()}`);
      t.closeEditor();
      t.showPlace(id);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!p) return;
    const photos = t.photos.filter((x) => x.place_id === p.id);
    const plans = t.activities.filter((a) => a.place_id === p.id).length;
    const ok = await confirm({
      title: `Xoá ${p.name}?`,
      message: `Ghim${photos.length ? `, ${photos.length} ảnh` : ''} sẽ bị xoá.${plans ? ` ${plans} hoạt động trong lịch vẫn giữ, chỉ bỏ gắn địa điểm.` : ''}`,
      confirmLabel: 'Xoá',
      icon: 'trash',
    });
    if (!ok) return;
    try {
      await deletePlace(
        p.id,
        photos.map((x) => x.path),
      );
      t.clearFocus();
      await t.reload();
      toast('Đã xoá địa điểm', 'info');
      t.closeEditor();
    } catch (e) {
      toast(friendlyError(e), 'error');
    }
  }

  return (
    <Sheet
      visible={visible}
      onClose={t.closeEditor}
      title={p ? 'Sửa địa điểm' : 'Ghim địa điểm mới'}
      footer={
        <View style={styles.footerRow}>
          {p ? <IconButton icon="trash" label="Xoá địa điểm" color={colors.red} bg="#FFE8E1" onPress={remove} /> : null}
          <Button
            title={p ? 'Lưu' : 'Ghim lên bản đồ'}
            icon="mapPin"
            onPress={save}
            loading={saving}
            style={{ flex: 1 }}
          />
        </View>
      }>
      <Segmented
        value={kind}
        onChange={setKind}
        options={[
          { value: 'spot', label: 'Điểm đến', icon: 'heart' },
          { value: 'stay', label: 'Chỗ ở', icon: 'catStay' },
        ]}
      />
      <Field label="Tên địa điểm" value={name} onChangeText={setName} placeholder="VD: Quán Gió" error={error} />
      <Field label="Địa chỉ" value={address} onChangeText={setAddress} placeholder="Không bắt buộc" icon="mapPin" />
      <Field
        label="Ghi chú"
        value={note}
        onChangeText={setNote}
        placeholder={kind === 'stay' ? '3 đêm · check-out 11h' : 'Đi lúc hoàng hôn cho đẹp'}
        multiline
        style={{ minHeight: 64, paddingTop: 12, textAlignVertical: 'top' }}
      />
    </Sheet>
  );
}

/* ------------------------------------------------------------------ budget */

function BudgetSheet({ visible }: { visible: boolean }) {
  const t = useTrip();
  const { toast } = useFeedback();
  const [values, setValues] = useState<Record<Category, number>>(() => {
    const v = { ...t.budgetByCategory };
    // Nothing set yet: start from the itinerary estimates.
    if (t.budgets.length === 0) for (const k of CATEGORY_ORDER) v[k] = t.estByCategory[k];
    return v;
  });
  const [saving, setSaving] = useState(false);
  const total = CATEGORY_ORDER.reduce((s, k) => s + (values[k] || 0), 0);

  async function save() {
    setSaving(true);
    try {
      await setBudgets(t.trip.id, values);
      const fresh = { ...t.trip, budget_total: total || null };
      t.setTrip(fresh);
      await t.reload();
      toast('Đã cập nhật ngân sách');
      t.closeEditor();
    } catch (e) {
      toast(friendlyError(e), 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet
      visible={visible}
      onClose={t.closeEditor}
      title="Ngân sách theo hạng mục"
      footer={<Button title="Lưu ngân sách" icon="check" onPress={save} loading={saving} />}>
      <View style={styles.totalBox}>
        <Text style={{ fontFamily: font.medium, fontSize: 12, color: colors.mutedOnDark }}>Tổng ngân sách</Text>
        <Text style={{ fontFamily: font.display, fontSize: 26, color: '#fff' }}>{formatMoney(total)}</Text>
        {t.members.length > 1 ? (
          <Text style={{ fontFamily: font.medium, fontSize: 12, color: colors.mutedOnDark }}>
            khoảng {formatMoneyShort(Math.round(total / t.members.length))} mỗi người
          </Text>
        ) : null}
      </View>
      {CATEGORY_ORDER.map((k) => {
        const c = CATEGORIES[k];
        return (
          <View key={k} style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
            <View style={[styles.budgetIcon, { backgroundColor: c.bg }]}>
              <Icon name={c.icon} size={18} color={c.color} />
            </View>
            <View style={{ flex: 1 }}>
              <MoneyField
                label={`${c.name}${t.estByCategory[k] ? ` · lịch ước tính ${formatMoneyShort(t.estByCategory[k])}` : ''}`}
                value={values[k]}
                onChange={(n) => setValues((v) => ({ ...v, [k]: n }))}
              />
            </View>
          </View>
        );
      })}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  oddBox: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    padding: 10,
    borderRadius: 14,
    backgroundColor: palette.sunLight,
  },
  oddText: { flex: 1, minWidth: 160, fontFamily: font.semibold, fontSize: 13, color: palette.sunDark, lineHeight: 18 },
  slotChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 99,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.card,
  },
  slotLabel: { fontFamily: font.extrabold, fontSize: 12, color: palette.mintDark },
  slotTime: { fontFamily: font.semibold, fontSize: 12, color: colors.inkSoft, fontVariant: ['tabular-nums'] },
  oddFix: {
    paddingHorizontal: 12,
    height: 32,
    borderRadius: 99,
    backgroundColor: palette.sunDark,
    justifyContent: 'center',
  },
  oddFixText: { fontFamily: font.extrabold, fontSize: 12, color: '#fff' },
  linkedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.bg,
    borderRadius: 12,
    paddingVertical: 9,
    paddingHorizontal: 12,
  },
  linkedTime: { fontFamily: font.extrabold, fontSize: 12, color: colors.inkSoft },
  linkedTitle: { flex: 1, fontFamily: font.semibold, fontSize: 13, color: colors.ink },
  linkedMoney: { fontFamily: font.extrabold, fontSize: 13, color: colors.ink },
  nowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 48,
    paddingHorizontal: 14,
    borderRadius: radius.sm,
    backgroundColor: '#EEEBFF',
  },
  nowBtnText: { fontFamily: font.bold, fontSize: 13, color: colors.accent },
  footerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1.5,
    borderColor: '#E3D9CB',
    borderRadius: 12,
    minHeight: 42,
    paddingHorizontal: 12,
    backgroundColor: '#fff',
  },
  dayBtnText: { fontFamily: font.bold, fontSize: 13, color: colors.ink },
  moneyWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#E3D9CB',
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    backgroundColor: '#fff',
  },
  moneyInput: { flex: 1, minWidth: 0, height: 46, fontFamily: font.bold, fontSize: 15, color: colors.ink },
  placeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    backgroundColor: colors.bg,
    borderRadius: 99,
    paddingHorizontal: 12,
    paddingVertical: 7,
    maxWidth: '100%',
  },
  placeChipText: { fontFamily: font.bold, fontSize: 13, color: colors.ink, flexShrink: 1 },
  actualBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.bg,
    borderRadius: radius.md,
    padding: 12,
  },
  amount: { textAlign: 'center', fontFamily: font.display, fontSize: 38, letterSpacing: -0.8 },
  linkSuggest: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#C9C0FF',
  },
  linkChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#EEEBFF',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  people: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'center' },
  allBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 99, backgroundColor: '#EEEBFF' },
  keypad: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  key: {
    width: '32%',
    flexGrow: 1,
    height: 42,
    borderRadius: 12,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  totalBox: { backgroundColor: colors.accent, borderRadius: radius.lg, padding: 16, gap: 2 },
  budgetIcon: { width: 40, height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
