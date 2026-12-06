import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut, LinearTransition, ZoomIn } from 'react-native-reanimated';

import { useFeedback } from '@/components/feedback';
import { Icon } from '@/components/icon';
import { Glow } from '@/components/surface';
import { Avatar, Button, T } from '@/components/ui';
import { CATEGORIES, CATEGORY_ORDER } from '@/lib/categories';
import { addSettlement, deleteSettlement } from '@/lib/api';
import { dayLabel, hhmm } from '@/lib/dates';
import { colorFor, formatMoney, formatMoneyShort, friendlyError } from '@/lib/format';
import { computeBalances, looksOff, splitShares, suggestTransfers } from '@/lib/money';
import { colors, font, palette, radius, shadow } from '@/lib/theme';
import type { Category } from '@/lib/types';

import { Bar, CatBubble, DashedButton, PageTitle } from './bits';
import { useTrip } from './trip-context';

export function SplitTab() {
  const t = useTrip();
  const { toast } = useFeedback();
  const [asked] = useState(() => t.takeSpendingRequest());
  const [filter, setFilter] = useState<Category | 'all' | 'mine'>(asked ?? 'all');
  // Arriving from a category on the overview: bring the filtered list into view (web only).
  const listHead = useRef<React.ComponentRef<typeof View>>(null);
  useEffect(() => {
    if (!asked || Platform.OS !== 'web') return;
    const id = setTimeout(() => {
      (listHead.current as unknown as HTMLElement | null)?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    }, 350);
    return () => clearTimeout(id);
  }, [asked]);
  const [busy, setBusy] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const balances = computeBalances(
    t.members.map((m) => m.user_id),
    t.expenses,
    t.settlements,
  ).sort((a, b) => b.paid - a.paid);
  const maxPaid = Math.max(1, ...balances.map((b) => b.paid));
  const transfers = suggestTransfers(balances);
  const n = t.members.length;
  const name = (id: string) => (id === t.me ? 'Bạn' : t.memberName(id));
  const [boxW, setBoxW] = useState(0);
  const twoCol = boxW >= 900;
  const mine = balances.find((b) => b.userId === t.me);

  async function markPaid(from: string, to: string, amount: number) {
    const key = `${from}>${to}`;
    setBusy(key);
    try {
      await addSettlement(t.trip.id, from, to, amount);
      await t.reload();
      toast(`Đã ghi: ${name(from)} trả ${t.memberName(to)} ${formatMoney(amount)}`);
    } catch (e) {
      toast(friendlyError(e), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function undo(id: string) {
    setBusy(id);
    try {
      await deleteSettlement(id);
      await t.reload();
      toast('Đã hoàn tác', 'info');
    } catch (e) {
      toast(friendlyError(e), 'error');
    } finally {
      setBusy(null);
    }
  }

  const q = query.trim().toLowerCase();
  const list = t.expenses
    .filter((e) =>
      filter === 'all'
        ? true
        : filter === 'mine'
          ? e.paid_by === t.me || e.shares.some((s) => s.user_id === t.me)
          : e.category === filter,
    )
    .filter((e) => !q || e.title.toLowerCase().includes(q) || t.memberName(e.paid_by).toLowerCase().includes(q))
    // Newest day first, latest purchase first within a day.
    .sort(
      (a, b) =>
        b.spent_on.localeCompare(a.spent_on) || (b.spent_at ?? '').localeCompare(a.spent_at ?? ''),
    );
  const byDay = new Map<string, typeof list>();
  for (const e of list) byDay.set(e.spent_on, [...(byDay.get(e.spent_on) ?? []), e]);
  const estOf = (id: string | null) => (id ? (t.activities.find((a) => a.id === id)?.est_cost ?? 0) : 0);
  // One mistyped amount skews every transfer below, so flag it before anyone pays.
  const suspects = t.expenses.filter((e) => looksOff(e.amount, estOf(e.activity_id)));
  const usedCats = CATEGORY_ORDER.filter((k) => t.expenses.some((e) => e.category === k));

  return (
    <View style={{ gap: 16 }} onLayout={(e) => setBoxW(e.nativeEvent.layout.width)}>
      <PageTitle
        title="Chia tiền"
        sub={
          t.expenses.length
            ? `Tổng ${formatMoney(t.spentTotal)} · ${n} người, trung bình ${formatMoney(Math.round(t.spentTotal / n))}/người`
            : 'Ghi lại ai trả gì, app tự tính ai nợ ai.'
        }
      />

      <View style={twoCol ? styles.cols : { gap: 16 }}>
        <View style={twoCol ? { flex: 1, minWidth: 0, gap: 16 } : { gap: 16 }}>
          {mine && t.expenses.length ? (
            <View style={[styles.hero, mine.net < 0 && { backgroundColor: palette.coral }]}>
              <Glow warm={mine.net < 0 ? '#FFC93C' : '#FF6B4A'} cool={mine.net < 0 ? '#5B3DF5' : '#22C79A'} />
              <Text style={styles.heroLabel}>
                {mine.net === 0
                  ? 'Bạn đã xong phần mình'
                  : mine.net < 0
                    ? 'Bạn cần trả cả nhóm'
                    : 'Cả nhóm cần trả lại bạn'}
              </Text>
              <Text style={styles.heroBig}>{formatMoney(Math.abs(mine.net))}</Text>
              <Text style={styles.heroSmall}>
                Bạn đã trả {formatMoney(mine.paid)}, phần của bạn {formatMoney(mine.share)}.{' '}
                {transfers.length ? `Còn ${transfers.length} lượt chuyển khoản là xong.` : 'Không ai nợ ai.'}
              </Text>
            </View>
          ) : null}
          <View style={styles.panel}>
            {balances.map((b, i) => {
              const owes = b.net < 0;
              const settled = b.net === 0;
              return (
                <Animated.View
                  key={b.userId}
                  entering={FadeInDown.delay(i * 50)}
                  style={[styles.row, i > 0 && styles.divider]}>
                  <Avatar id={b.userId} name={t.memberName(b.userId)} size={42} ring="#fff" />
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Text style={styles.name} numberOfLines={1}>
                      {t.memberName(b.userId)}
                      {b.userId === t.me ? (
                        <Text style={{ color: colors.muted, fontFamily: font.medium }}> (bạn)</Text>
                      ) : null}
                    </Text>
                    <Text style={styles.sub} numberOfLines={1}>
                      Trả {formatMoneyShort(b.paid)} · phần {formatMoneyShort(b.share)}
                    </Text>
                    <View style={{ marginTop: 4 }}>
                      <Bar pct={(b.paid / maxPaid) * 100} color={colorFor(b.userId)} height={6} delay={150 + i * 60} />
                    </View>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.balLabel}>{settled ? 'Đã xong' : owes ? 'Cần trả' : 'Được nhận'}</Text>
                    <Text
                      style={[styles.balValue, { color: settled ? colors.muted : owes ? colors.red : colors.green }]}>
                      {settled ? '0đ' : formatMoney(Math.abs(b.net))}
                    </Text>
                  </View>
                </Animated.View>
              );
            })}
          </View>

          {suspects.length && transfers.length ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => t.openEditor({ kind: 'expense', expense: suspects[0] })}
              style={({ hovered, pressed }) => [styles.warn, (hovered || pressed) && { opacity: 0.85 }]}>
              <Icon name="alert" size={18} color={palette.coralDark} />
              <Text style={styles.warnText}>
                Kiểm tra trước khi chuyển tiền:{' '}
                <Text style={{ fontFamily: font.extrabold }}>
                  {suspects[0].title} {formatMoneyShort(suspects[0].amount)}
                </Text>
                {suspects.length > 1 ? ` và ${suspects.length - 1} khoản khác` : ''} có vẻ bị ghi dư số 0, nên số nợ
                bên dưới đang lệch.
              </Text>
              <Text style={styles.warnGo}>Sửa</Text>
            </Pressable>
          ) : null}
          {transfers.length || t.expenses.length === 0 ? (
            <T variant="h2" style={{ marginTop: 6 }}>
              Gợi ý thanh toán
            </T>
          ) : null}
          <Animated.View layout={LinearTransition} style={{ gap: 10 }}>
            {transfers.map((tr) => {
              const key = `${tr.from}>${tr.to}`;
              return (
                <Animated.View
                  key={key}
                  entering={FadeInDown}
                  exiting={FadeOut}
                  layout={LinearTransition}
                  style={styles.card}>
                  <Avatar id={tr.from} name={t.memberName(tr.from)} size={32} ring="#fff" />
                  {boxW > 420 ? <Icon name="arrowRight" size={18} color={colors.muted} /> : null}
                  <View style={boxW > 420 ? undefined : { marginLeft: -16 }}>
                    <Avatar id={tr.to} name={t.memberName(tr.to)} size={32} ring="#fff" />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.transferText} numberOfLines={1}>
                      {name(tr.from)} trả {tr.to === t.me ? 'bạn' : t.memberName(tr.to)}
                    </Text>
                    <Text style={styles.transferAmt} numberOfLines={1}>
                      {formatMoney(tr.amount)}
                    </Text>
                  </View>
                  {t.canEdit ? (
                    <Button
                      title="Đã trả"
                      icon="check"
                      kind="dark"
                      size="sm"
                      loading={busy === key}
                      onPress={() => markPaid(tr.from, tr.to, tr.amount)}
                    />
                  ) : null}
                </Animated.View>
              );
            })}
            {transfers.length === 0 && t.expenses.length > 0 ? (
              <Animated.View entering={ZoomIn.springify()} style={styles.done}>
                <Text style={styles.doneText}>Xong hết rồi, không ai nợ ai!</Text>
              </Animated.View>
            ) : null}
            {t.expenses.length === 0 ? <Text style={styles.sub}>Chưa có khoản chi nào để chia.</Text> : null}
          </Animated.View>

          {t.settlements.length ? (
            <View style={{ gap: 8 }}>
              <Text style={styles.caps}>Đã thanh toán</Text>
              {[...t.settlements].reverse().map((s) => (
                <Animated.View
                  key={s.id}
                  entering={FadeIn}
                  exiting={FadeOut}
                  layout={LinearTransition}
                  style={[styles.card, { opacity: 0.75 }]}>
                  <Icon name="check" size={18} color={colors.green} strokeWidth={2.6} />
                  <Text
                    style={[styles.transferText, { flex: 1, textDecorationLine: 'line-through' }]}
                    numberOfLines={1}>
                    {name(s.from_user)} → {s.to_user === t.me ? 'bạn' : t.memberName(s.to_user)} ·{' '}
                    {formatMoney(s.amount)}
                  </Text>
                  {t.canEdit ? (
                    <Button
                      title="Hoàn tác"
                      icon="undo"
                      kind="ghost"
                      size="sm"
                      loading={busy === s.id}
                      onPress={() => undo(s.id)}
                    />
                  ) : null}
                </Animated.View>
              ))}
            </View>
          ) : null}
        </View>
        <View style={twoCol ? [{ flex: 1.1, minWidth: 0, gap: 14 }] : { gap: 14 }}>
          <View
            ref={listHead}
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginTop: twoCol ? 0 : 6,
            }}>
            <T variant="h2">Các khoản chi</T>
            {filter === 'all' ? (
              <T variant="small">{t.expenses.length} khoản</T>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Bỏ lọc"
                onPress={() => setFilter('all')}
                style={({ hovered }) => [styles.filterPill, hovered && { opacity: 0.8 }]}>
                <Text style={styles.filterPillText}>
                  {filter === 'mine' ? 'Của tôi' : CATEGORIES[filter].name} · {list.length}/{t.expenses.length}
                </Text>
                <Icon name="x" size={12} color="#fff" strokeWidth={2.6} />
              </Pressable>
            )}
          </View>
          {t.canEdit ? <DashedButton title="Thêm khoản chi" onPress={() => t.openEditor({ kind: 'expense' })} /> : null}

          {t.expenses.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              <Chip label="Tất cả" on={filter === 'all'} onPress={() => setFilter('all')} />
              <Chip label="Liên quan tới tôi" on={filter === 'mine'} onPress={() => setFilter('mine')} />
              {usedCats.map((k) => (
                <Chip
                  key={k}
                  label={CATEGORIES[k].name}
                  color={CATEGORIES[k].color}
                  on={filter === k}
                  onPress={() => setFilter(k)}
                />
              ))}
            </ScrollView>
          ) : null}

          {t.expenses.length > 6 ? (
            <View style={styles.search}>
              <Icon name="search" size={16} color={colors.muted} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Tìm theo tên khoản chi hoặc người trả"
                placeholderTextColor="#9C99B5"
                accessibilityLabel="Tìm khoản chi"
                style={[styles.searchInput, Platform.OS === 'web' && ({ outlineStyle: 'none' } as object)]}
              />
              {query ? (
                <Pressable accessibilityLabel="Xoá tìm kiếm" onPress={() => setQuery('')} hitSlop={8}>
                  <Icon name="x" size={16} color={colors.muted} />
                </Pressable>
              ) : null}
            </View>
          ) : null}
          {list.length === 0 && t.expenses.length ? (
            <Text style={[styles.sub, { textAlign: 'center', paddingVertical: 16 }]}>
              Không có khoản chi nào khớp.
            </Text>
          ) : null}

          {[...byDay.entries()].map(([day, exps]) => (
            <View key={day} style={{ gap: 8 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={styles.caps}>{dayLabel(day)}</Text>
                <Text style={styles.caps}>{formatMoney(exps.reduce((s, e) => s + e.amount, 0))}</Text>
              </View>
              <View style={styles.listCard}>
                {exps.map((e, i) => {
                  const mine = splitShares(e).get(t.me);
                  return (
                    <Pressable
                      key={e.id}
                      accessibilityRole="button"
                      onPress={() => t.openEditor({ kind: 'expense', expense: e })}
                      style={({ pressed }) => [
                        styles.expRow,
                        i > 0 && { borderTopWidth: 1, borderTopColor: colors.line },
                        pressed && { backgroundColor: colors.bg },
                      ]}>
                      <CatBubble cat={e.category} size={38} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.expTitle} numberOfLines={1}>
                          {e.title}
                        </Text>
                        <Text style={styles.sub} numberOfLines={1}>
                          {e.spent_at ? `${hhmm(e.spent_at)} · ` : ''}
                          {e.paid_by === t.me ? 'Bạn' : t.memberName(e.paid_by)} trả ·{' '}
                          {e.shares.length === n ? `chia đều ${n}` : `chia ${e.shares.length} người`}
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                          {looksOff(e.amount, estOf(e.activity_id)) ? (
                            <Icon name="alert" size={14} color={palette.sunDark} strokeWidth={2.4} />
                          ) : null}
                          <Text style={styles.expAmt}>{formatMoney(e.amount)}</Text>
                        </View>
                        {mine ? <Text style={styles.sub}>phần bạn {formatMoneyShort(mine)}</Text> : null}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

function Chip({ label, on, onPress, color }: { label: string; on: boolean; onPress: () => void; color?: string }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={[styles.chip, on && { backgroundColor: colors.accent }]}>
      {color ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: on ? '#fff' : color }} /> : null}
      <Text style={{ fontFamily: font.bold, fontSize: 13, color: on ? '#fff' : colors.ink }}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  filterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 28,
    paddingHorizontal: 10,
    borderRadius: 99,
    backgroundColor: colors.ink,
  },
  filterPillText: { fontFamily: font.bold, fontSize: 12, color: '#fff' },
  warn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderRadius: radius.lg,
    backgroundColor: palette.coralLight,
  },
  warnText: { flex: 1, fontFamily: font.semibold, fontSize: 13, lineHeight: 19, color: palette.coralDark },
  warnGo: { fontFamily: font.extrabold, fontSize: 13, color: palette.coralDark },
  cols: { flexDirection: 'row', gap: 24, alignItems: 'flex-start' },
  hero: {
    backgroundColor: palette.purple,
    borderRadius: 28,
    padding: 22,
    gap: 6,
    overflow: 'hidden',
    ...shadow.purple,
  },
  heroLabel: { fontFamily: font.semibold, fontSize: 13, color: 'rgba(255,255,255,0.85)' },
  heroBig: { fontFamily: font.display, fontSize: 40, letterSpacing: -1, color: '#fff' },
  heroSmall: { fontFamily: font.medium, fontSize: 13, lineHeight: 19, color: 'rgba(255,255,255,0.88)' },
  panel: { backgroundColor: '#fff', borderRadius: 24, overflow: 'hidden', ...shadow.card },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14 },
  divider: { borderTopWidth: 1, borderTopColor: colors.line },
  card: {
    backgroundColor: '#fff',
    borderRadius: 18,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    ...shadow.card,
  },
  name: { fontFamily: font.bold, fontSize: 15, color: colors.ink },
  sub: { fontFamily: font.medium, fontSize: 12, color: colors.muted },
  balLabel: { fontFamily: font.semibold, fontSize: 11, color: colors.muted },
  balValue: { fontFamily: font.extrabold, fontSize: 15 },
  transferText: { fontFamily: font.bold, fontSize: 13, color: colors.ink },
  transferAmt: { fontFamily: font.extrabold, fontSize: 15, color: colors.ink },
  done: { backgroundColor: '#DCF7EE', borderRadius: radius.md, padding: 14, alignItems: 'center' },
  doneText: { fontFamily: font.bold, fontSize: 14, color: '#0A5E47' },
  caps: { fontFamily: font.bold, fontSize: 11, letterSpacing: 0.8, color: colors.muted, textTransform: 'uppercase' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 99,
    minHeight: 36,
    paddingHorizontal: 13,
    backgroundColor: '#fff',
    ...shadow.card,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: '#fff',
    ...shadow.card,
  },
  searchInput: { flex: 1, fontFamily: font.medium, fontSize: 14, color: colors.ink, height: 44 },
  listCard: { backgroundColor: '#fff', borderRadius: radius.lg, overflow: 'hidden', ...shadow.card },
  expRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 },
  expTitle: { fontFamily: font.bold, fontSize: 14, color: colors.ink },
  expAmt: { fontFamily: font.extrabold, fontSize: 14, color: colors.ink },
});
