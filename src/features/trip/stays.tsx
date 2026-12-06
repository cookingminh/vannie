import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { DateField } from '@/components/date-field';
import { useFeedback } from '@/components/feedback';
import { Icon } from '@/components/icon';
import { Sheet } from '@/components/sheet';
import { Button, Field, IconButton } from '@/components/ui';
import { deleteStay, saveStay } from '@/lib/api';
import { addDays, dayShort, dow, todayISO } from '@/lib/dates';
import { foldVi } from '@/lib/categories';
import { formatMoney, formatMoneyShort, friendlyError } from '@/lib/format';
import { colors, font, palette, shadow } from '@/lib/theme';
import type { Stay } from '@/lib/types';

import { SmallLabel } from './bits';
import { PlacePicker } from './place-picker';
import { useTrip, type Editor } from './trip-context';

/* ------------------------------------------------------------------ helpers */

/** One colour per stay, in check-in order, so the same place keeps its colour everywhere. */
const TONES = [
  { main: palette.purple, light: palette.purpleLight, dark: palette.purpleDark },
  { main: palette.mint, light: palette.mintLight, dark: palette.mintDark },
  { main: palette.sky, light: palette.skyLight, dark: palette.skyDark },
  { main: palette.sun, light: palette.sunLight, dark: palette.sunDark },
  { main: '#B9ACFF', light: '#F1EEFF', dark: '#4326D9' },
];

export function stayTone(stays: Stay[], id: string) {
  const i = [...stays].sort((a, b) => a.check_in.localeCompare(b.check_in)).findIndex((s) => s.id === id);
  return TONES[Math.max(0, i) % TONES.length];
}

/** The nights of a trip: the night of every day but the last. */
export function tripNights(days: string[]) {
  return days.slice(0, -1);
}

/** The stay that covers the night of `day` (sleeping there that evening). */
export function stayOnNight(stays: Stay[], day: string) {
  return stays.find((s) => s.check_in <= day && day < s.check_out);
}

function nightsBetween(a: string, b: string) {
  let n = 0;
  for (let d = a; d < b && n < 120; d = addDays(d, 1)) n++;
  return n;
}

const short = (d: string) => `${dow(d)} ${dayShort(d)}`;

/* ------------------------------------------------------------------ ribbon */

/**
 * The whole trip's nights as one ribbon: each stay is a coloured band over the nights it covers,
 * and nights with nowhere booked yet show as dashed gaps you can tap to fill.
 */
export function StayRibbon() {
  const t = useTrip();
  const [w, setW] = useState(0);
  const nights = tripNights(t.days);
  const today = todayISO();
  if (nights.length === 0) return null;

  // Runs of consecutive nights with the same stay (or none).
  const runs: { stay: Stay | undefined; from: number; n: number }[] = [];
  nights.forEach((d, i) => {
    const s = stayOnNight(t.stays, d);
    const last = runs[runs.length - 1];
    if (last && last.stay?.id === s?.id) last.n++;
    else runs.push({ stay: s, from: i, n: 1 });
  });
  const missing = nights.filter((d) => !stayOnNight(t.stays, d)).length;
  const nightW = w ? Math.max(76, w / nights.length) : 0;
  const scroll = nightW * nights.length > w + 1;
  const sorted = [...t.stays].sort((a, b) => a.check_in.localeCompare(b.check_in));

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={styles.headIcon}>
          <Icon name="moon" size={16} color={palette.purpleDark} strokeWidth={2.4} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.title}>Chỗ ở</Text>
          <Text style={[styles.sub, missing > 0 && { color: palette.coralDark }]}>
            {missing
              ? `Còn ${missing}/${nights.length} đêm chưa có chỗ ở`
              : `Đủ chỗ cho cả ${nights.length} đêm · ${t.stays.length} nơi`}
          </Text>
        </View>
        {t.canEdit ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => t.openEditor({ kind: 'stay' })}
            style={({ hovered, pressed }) => [styles.addBtn, (hovered || pressed) && { backgroundColor: '#E4DEFF' }]}>
            <Icon name="plus" size={14} color={palette.purpleDark} strokeWidth={2.8} />
            <Text style={styles.addText}>Thêm</Text>
          </Pressable>
        ) : null}
      </View>

      <View onLayout={(e) => setW(e.nativeEvent.layout.width)}>
        {w > 0 ? (
          <ScrollView
            horizontal
            scrollEnabled={scroll}
            showsHorizontalScrollIndicator={false}
            style={{ margin: -6 }}
            contentContainerStyle={{ padding: 6 }}>
            <View style={{ width: nightW * nights.length }}>
              <View style={{ flexDirection: 'row' }}>
                {nights.map((d) => {
                  const on = d === today;
                  return (
                    <View key={d} style={[styles.nightHead, { width: nightW }]}>
                      <Icon name="moon" size={10} color={on ? palette.coral : '#B5AC9F'} strokeWidth={2.4} />
                      <Text style={[styles.nightText, on && { color: palette.coralDark }]} numberOfLines={1}>
                        {on ? 'Đêm nay' : short(d)}
                      </Text>
                    </View>
                  );
                })}
              </View>
              <View style={{ flexDirection: 'row' }}>
                {runs.map((r) => {
                  const width = nightW * r.n - 6;
                  if (!r.stay) {
                    return (
                      <Pressable
                        key={`gap${r.from}`}
                        accessibilityRole="button"
                        disabled={!t.canEdit}
                        accessibilityLabel={`Thêm chỗ ở cho đêm ${short(nights[r.from])}`}
                        onPress={() => t.openEditor({ kind: 'stay', night: nights[r.from] })}
                        style={({ hovered }) => [styles.gap, { width }, hovered && { backgroundColor: '#FFE8E1' }]}>
                        <Icon
                          name={t.canEdit ? 'plus' : 'moon'}
                          size={14}
                          color={palette.coralDark}
                          strokeWidth={2.6}
                        />
                        <Text style={styles.gapText} numberOfLines={1}>
                          {r.n > 1 ? `${r.n} đêm chưa có chỗ` : 'Chưa có chỗ'}
                        </Text>
                      </Pressable>
                    );
                  }
                  const s = r.stay;
                  const tone = stayTone(t.stays, s.id);
                  const live = s.check_in <= today && today < s.check_out;
                  return (
                    <Pressable
                      key={`${s.id}${r.from}`}
                      accessibilityRole="button"
                      accessibilityLabel={`${s.name}, ${r.n} đêm`}
                      onPress={() => t.openEditor({ kind: 'stay', stay: s })}
                      style={({ hovered, pressed }) => [
                        styles.band,
                        { width, backgroundColor: tone.main },
                        live && styles.bandLive,
                        (hovered || pressed) && { transform: [{ translateY: -1 }] },
                      ]}>
                      {width >= 120 ? (
                        <View style={styles.bandIcon}>
                          <Icon name="catStay" size={13} color={tone.dark} strokeWidth={2.4} />
                        </View>
                      ) : null}
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text
                          style={[styles.bandName, tone.main === palette.sun && { color: palette.sunDark }]}
                          numberOfLines={1}>
                          {s.name}
                        </Text>
                        <Text
                          style={[styles.bandSub, tone.main === palette.sun && { color: palette.sunDark }]}
                          numberOfLines={1}>
                          {r.n} đêm
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </ScrollView>
        ) : (
          <View style={{ height: 70 }} />
        )}
      </View>

      {sorted.length ? (
        <View style={styles.list}>
          {sorted.map((s) => {
            const tone = stayTone(t.stays, s.id);
            const place = s.place_id ? t.places.find((p) => p.id === s.place_id) : undefined;
            const n = nightsBetween(s.check_in, s.check_out);
            return (
              <View key={s.id} style={styles.row}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => t.openEditor({ kind: 'stay', stay: s })}
                  style={({ hovered }) => [styles.rowMain, hovered && { backgroundColor: colors.bg }]}>
                  <View style={[styles.rowDot, { backgroundColor: tone.main }]} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.rowName} numberOfLines={1}>
                      {s.name}
                    </Text>
                    <Text style={styles.rowSub} numberOfLines={1}>
                      Nhận {short(s.check_in)} · Trả {short(s.check_out)} · {n} đêm
                      {place?.address ? ` · ${place.address}` : ''}
                    </Text>
                  </View>
                </Pressable>
                {place ? (
                  <IconButton icon="mapPin" label={`Xem ${s.name} trên bản đồ`} onPress={() => t.showPlace(place.id)} />
                ) : null}
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

/* ------------------------------------------------------------------ tonight */

/** For one day: where everyone sleeps tonight, plus any check-out or check-in that day. */
export function TonightCard({ day }: { day: string }) {
  const t = useTrip();
  const nights = tripNights(t.days);
  if (!nights.length && !t.stays.length) return null;
  const tonight = stayOnNight(t.stays, day);
  const leaving = t.stays.find((s) => s.check_out === day && s.id !== tonight?.id);
  const lastDay = day === t.days[t.days.length - 1];
  const arriving = tonight && tonight.check_in === day && leaving;
  const tone = tonight ? stayTone(t.stays, tonight.id) : null;
  const k = tonight ? nightsBetween(tonight.check_in, day) + 1 : 0;
  const total = tonight ? nightsBetween(tonight.check_in, tonight.check_out) : 0;
  const place = tonight?.place_id ? t.places.find((p) => p.id === tonight.place_id) : undefined;

  if (!tonight && lastDay) {
    if (!leaving) return null;
    return (
      <View style={[styles.tonight, { backgroundColor: '#fff' }]}>
        <View style={[styles.tonightIcon, { backgroundColor: colors.bg }]}>
          <Icon name="catStay" size={18} color={colors.inkSoft} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.tonightLabel}>Ngày về</Text>
          <Text style={styles.tonightName} numberOfLines={1}>
            Trả phòng {leaving.name}
          </Text>
        </View>
      </View>
    );
  }

  if (!tonight) {
    return (
      <Pressable
        accessibilityRole="button"
        disabled={!t.canEdit}
        onPress={() => t.openEditor({ kind: 'stay', night: day })}
        style={({ hovered }) => [styles.tonight, styles.tonightMissing, hovered && { backgroundColor: '#FFE8E1' }]}>
        <View style={[styles.tonightIcon, { backgroundColor: palette.coralLight }]}>
          <Icon name="moon" size={18} color={palette.coralDark} strokeWidth={2.4} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[styles.tonightLabel, { color: palette.coralDark }]}>Đêm nay</Text>
          <Text style={styles.tonightName} numberOfLines={1}>
            Chưa có chỗ ở
          </Text>
          {leaving ? (
            <Text style={styles.tonightSub} numberOfLines={1}>
              Sáng nay trả phòng {leaving.name}
            </Text>
          ) : null}
        </View>
        {t.canEdit ? (
          <View style={styles.tonightAdd}>
            <Icon name="plus" size={14} color="#fff" strokeWidth={2.8} />
            <Text style={styles.tonightAddText}>Thêm</Text>
          </View>
        ) : null}
      </Pressable>
    );
  }

  return (
    <View style={[styles.tonight, { backgroundColor: tone!.light }]}>
      <Pressable
        accessibilityRole="button"
        onPress={() => t.openEditor({ kind: 'stay', stay: tonight })}
        style={styles.tonightMain}>
        <View style={[styles.tonightIcon, { backgroundColor: tone!.main }]}>
          <Icon name="catStay" size={18} color="#fff" />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[styles.tonightLabel, { color: tone!.dark }]}>
            Đêm nay · đêm {k}/{total}
            {tonight.check_in === day ? ' · nhận phòng' : ''}
          </Text>
          <Text style={styles.tonightName} numberOfLines={1}>
            {tonight.name}
          </Text>
          {arriving ? (
            <Text style={styles.tonightSub} numberOfLines={1}>
              Chuyển từ {leaving!.name} sang
            </Text>
          ) : place?.address ? (
            <Text style={styles.tonightSub} numberOfLines={1}>
              {place.address}
            </Text>
          ) : null}
        </View>
      </Pressable>
      {place ? (
        <IconButton icon="mapPin" label={`Xem ${tonight.name} trên bản đồ`} onPress={() => t.showPlace(place.id)} />
      ) : null}
    </View>
  );
}

/* ------------------------------------------------------------------ editor */

export function StaySheet({ visible, editor }: { visible: boolean; editor: Extract<Editor, { kind: 'stay' }> }) {
  const t = useTrip();
  const { toast, confirm } = useFeedback();
  const s = editor.stay;
  const nights = tripNights(t.days);
  // Start on the tapped night, or the first night with nowhere to sleep yet.
  const firstFree = nights.find((d) => !stayOnNight(t.stays, d)) ?? nights[0] ?? todayISO();
  const startNight = s?.check_in ?? editor.night ?? firstFree;
  const presetPlace = editor.placeId ? t.places.find((p) => p.id === editor.placeId) : undefined;
  const [placeId, setPlaceId] = useState<string | null>(s?.place_id ?? presetPlace?.id ?? null);
  const [name, setName] = useState(s?.name ?? presetPlace?.name ?? '');
  const [checkIn, setCheckIn] = useState(startNight);
  const [checkOut, setCheckOut] = useState(s?.check_out ?? addDays(startNight, 1));
  const [note, setNote] = useState(s?.note ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const ro = !t.canEdit;

  const others = t.stays.filter((x) => x.id !== s?.id);
  const clash = others.find((x) => x.check_in < checkOut && checkIn < x.check_out);
  const n = nightsBetween(checkIn, checkOut);
  // Room payments: stay-category spending during these nights, or named after the place.
  const key = s ? foldVi(s.name) : '';
  const paid = s
    ? t.expenses.filter(
        (x) =>
          x.category === 'stay' &&
          ((x.spent_on >= s.check_in && x.spent_on < s.check_out) || (key && foldVi(x.title).includes(key))),
      )
    : [];
  const paidTotal = paid.reduce((sum, x) => sum + x.amount, 0);

  // Tap a night to start the range; tap a later night to stretch it.
  function tapNight(d: string) {
    if (ro) return;
    setError(null);
    if (d >= checkIn && d < checkOut && n === 1) return;
    if (d > checkIn && addDays(d, 1) !== checkOut) setCheckOut(addDays(d, 1));
    else {
      setCheckIn(d);
      setCheckOut(addDays(d, 1));
    }
  }

  async function save() {
    setError(null);
    const finalName = name.trim() || t.places.find((p) => p.id === placeId)?.name || '';
    if (!finalName) return setError('Đặt tên chỗ ở nhé, hoặc chọn trên bản đồ.');
    if (checkOut <= checkIn) return setError('Ngày trả phòng phải sau ngày nhận phòng.');
    if (clash) return setError(`Trùng đêm với ${clash.name}. Sửa lại ngày của một trong hai nơi nhé.`);
    setSaving(true);
    try {
      await saveStay(t.trip.id, s?.id ?? null, {
        name: finalName,
        place_id: placeId,
        check_in: checkIn,
        check_out: checkOut,
        note: note.trim() || null,
      });
      await t.reload();
      toast(s ? 'Đã lưu chỗ ở' : `Đã thêm ${finalName}`);
      t.closeEditor();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!s) return;
    const ok = await confirm({
      title: `Xoá ${s.name}?`,
      message: 'Các đêm này sẽ thành chưa có chỗ ở. Hoạt động và chi tiêu vẫn giữ nguyên.',
      confirmLabel: 'Xoá',
      icon: 'trash',
    });
    if (!ok) return;
    try {
      await deleteStay(s.id);
      await t.reload();
      toast('Đã xoá chỗ ở', 'info');
      t.closeEditor();
    } catch (e) {
      toast(friendlyError(e), 'error');
    }
  }

  return (
    <Sheet
      visible={visible}
      onClose={t.closeEditor}
      title={s ? 'Sửa chỗ ở' : 'Thêm chỗ ở'}
      footer={
        ro ? undefined : (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {s ? <IconButton icon="trash" label="Xoá chỗ ở" color={colors.red} bg="#FFE8E1" onPress={remove} /> : null}
            <Button
              title={s ? 'Lưu' : `Thêm ${n} đêm`}
              icon="catStay"
              onPress={save}
              loading={saving}
              style={{ flex: 1 }}
            />
          </View>
        )
      }>
      <View style={{ gap: 16 }}>
        <View style={{ gap: 8 }}>
          <SmallLabel>Những đêm ở đây</SmallLabel>
          {nights.length ? (
            <>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {nights.map((d) => {
                  const on = d >= checkIn && d < checkOut;
                  const other = stayOnNight(others, d);
                  const otherTone = other ? stayTone(t.stays, other.id) : null;
                  return (
                    <Pressable
                      key={d}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      accessibilityLabel={`Đêm ${short(d)}`}
                      onPress={() => tapNight(d)}
                      style={[
                        styles.pick,
                        on && { backgroundColor: palette.purple, borderColor: palette.purple },
                        on && other && { backgroundColor: palette.coral, borderColor: palette.coral },
                      ]}>
                      <Text style={[styles.pickDow, on && { color: '#fff' }]}>{dow(d)}</Text>
                      <Text style={[styles.pickDay, on && { color: '#fff' }]}>{dayShort(d)}</Text>
                      {other ? (
                        <View style={[styles.pickTaken, { backgroundColor: otherTone!.main }]}>
                          <Text style={styles.pickTakenText} numberOfLines={1}>
                            {other.name}
                          </Text>
                        </View>
                      ) : (
                        <Icon name="moon" size={11} color={on ? '#fff' : '#B5AC9F'} />
                      )}
                    </Pressable>
                  );
                })}
              </ScrollView>
              <Text style={styles.pickHint}>
                Nhận phòng {short(checkIn)} · trả phòng {short(checkOut)} · {n} đêm
                {ro ? '' : '. Chạm đêm đầu, rồi chạm đêm cuối.'}
              </Text>
            </>
          ) : (
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <DateField label="Nhận phòng" value={checkIn} onChange={(d) => d && setCheckIn(d)} />
              </View>
              <View style={{ flex: 1 }}>
                <DateField label="Trả phòng" value={checkOut} onChange={(d) => d && setCheckOut(d)} />
              </View>
            </View>
          )}
          {clash ? (
            <Text style={[styles.pickHint, { color: palette.coralDark }]}>
              Trùng với {clash.name} ({short(clash.check_in)} – {short(clash.check_out)})
            </Text>
          ) : null}
        </View>

        {s ? (
          <View style={styles.payBox}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.payLabel}>Tiền phòng đã ghi</Text>
              <Text style={styles.payValue}>
                {paid.length ? formatMoney(paidTotal) : 'Chưa ghi'}
                {paid.length && n ? (
                  <Text style={styles.payPer}>
                    {'  '}~{formatMoneyShort(Math.round(paidTotal / n))}/đêm
                  </Text>
                ) : null}
              </Text>
              {paid.length ? (
                <Text style={styles.payPer} numberOfLines={1}>
                  {paid.map((x) => `${x.title} ${formatMoneyShort(x.amount)}`).join(' · ')}
                </Text>
              ) : null}
            </View>
            {!ro ? (
              <Button
                title={paid.length ? 'Ghi thêm' : 'Ghi tiền phòng'}
                icon="wallet"
                kind="dark"
                size="sm"
                onPress={() =>
                  t.openEditor({ kind: 'expense', day: s.check_in, title: s.name, category: 'stay' })
                }
              />
            ) : null}
          </View>
        ) : null}
        <Field
          label="Tên chỗ ở"
          value={name}
          onChangeText={setName}
          placeholder="VD: Homestay Đồi Thông"
          editable={!ro}
          error={error}
        />
        <PlacePicker
          value={placeId}
          readOnly={ro}
          onChange={(id) => {
            setPlaceId(id);
            const p = id ? t.places.find((x) => x.id === id) : undefined;
            if (p && !name.trim()) setName(p.name);
          }}
        />
        <Field
          label="Ghi chú"
          value={note}
          onChangeText={setNote}
          placeholder="2 phòng đôi · check-out 11h"
          editable={!ro}
          multiline
          style={{ minHeight: 60, paddingTop: 12, textAlignVertical: 'top' }}
        />
      </View>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ styles */

const styles = StyleSheet.create({
  payBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    backgroundColor: '#F1EEFF',
  },
  payLabel: { fontFamily: font.semibold, fontSize: 12, color: colors.muted },
  payValue: { fontFamily: font.extrabold, fontSize: 16, color: colors.ink },
  payPer: { fontFamily: font.semibold, fontSize: 12, color: colors.inkSoft },
  card: { backgroundColor: '#fff', borderRadius: 22, padding: 14, gap: 12, ...shadow.card },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  headIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: palette.purpleLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontFamily: font.display, fontSize: 18, letterSpacing: -0.3, color: colors.ink },
  sub: { fontFamily: font.medium, fontSize: 12, color: colors.muted },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 99,
    backgroundColor: palette.purpleLight,
  },
  addText: { fontFamily: font.extrabold, fontSize: 13, color: palette.purpleDark },
  nightHead: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 4, paddingBottom: 6 },
  nightText: { fontFamily: font.bold, fontSize: 11, color: colors.muted },
  band: {
    height: 52,
    marginHorizontal: 3,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 8,
    transitionDuration: '160ms',
  },
  bandLive: { boxShadow: '0 0 0 3px #fff, 0 0 0 5px rgba(255,107,74,0.55)' },
  bandIcon: {
    width: 28,
    height: 28,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bandName: { fontFamily: font.extrabold, fontSize: 13, color: '#fff' },
  bandSub: { fontFamily: font.bold, fontSize: 11, color: 'rgba(255,255,255,0.85)' },
  gap: {
    height: 52,
    marginHorizontal: 3,
    borderRadius: 16,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: `${palette.coral}AA`,
    backgroundColor: '#FFF6F2',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 6,
  },
  gapText: { fontFamily: font.extrabold, fontSize: 12, color: palette.coralDark, flexShrink: 1 },
  list: { gap: 2, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 6, borderRadius: 12 },
  rowDot: { width: 10, height: 10, borderRadius: 5 },
  rowName: { fontFamily: font.bold, fontSize: 14, color: colors.ink },
  rowSub: { fontFamily: font.medium, fontSize: 12, color: colors.muted },
  tonight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    paddingRight: 8,
    borderRadius: 20,
    ...shadow.card,
  },
  tonightMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  tonightMissing: {
    backgroundColor: '#FFF6F2',
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: `${palette.coral}AA`,
    boxShadow: 'none',
  },
  tonightIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  tonightLabel: { fontFamily: font.extrabold, fontSize: 11, color: colors.muted, letterSpacing: 0.2 },
  tonightName: { fontFamily: font.display, fontSize: 17, letterSpacing: -0.3, color: colors.ink },
  tonightSub: { fontFamily: font.medium, fontSize: 12, color: colors.muted },
  tonightAdd: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 99,
    backgroundColor: palette.coral,
  },
  tonightAddText: { fontFamily: font.extrabold, fontSize: 13, color: '#fff' },
  pick: {
    width: 74,
    paddingVertical: 8,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: '#fff',
    alignItems: 'center',
    gap: 2,
  },
  pickDow: { fontFamily: font.bold, fontSize: 11, color: colors.muted },
  pickDay: { fontFamily: font.display, fontSize: 16, color: colors.ink },
  pickTaken: { borderRadius: 99, paddingHorizontal: 6, maxWidth: 66 },
  pickTakenText: { fontFamily: font.bold, fontSize: 9, lineHeight: 15, color: '#fff' },
  pickHint: { fontFamily: font.medium, fontSize: 12, color: colors.muted },
});
