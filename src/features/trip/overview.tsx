import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View, type ViewStyle } from 'react-native';
import Animated, { FadeIn, FadeInDown, LinearTransition } from 'react-native-reanimated';

import { PaperPlane } from '@/components/brand';
import { Glow } from '@/components/surface';
import { Icon, type IconName } from '@/components/icon';
import { Appear, AvatarStack, Button, IconBubble, T } from '@/components/ui';
import { CATEGORIES, CATEGORY_ORDER, ratioBar, ratioTone } from '@/lib/categories';
import { dayShort, dow, todayISO } from '@/lib/dates';
import { daysFromToday, formatDateRange, formatMoney, formatMoneyShort, tripPhase, tripStatusLine } from '@/lib/format';
import { looksOff } from '@/lib/money';
import { colors, font, palette, radius, shadow } from '@/lib/theme';
import type { Category } from '@/lib/types';

import { activitiesOn, useTrip } from './trip-context';
import { Bar, CatBubble, PressCard } from './bits';
import { stayOnNight, tripNights } from './stays';

export function OverviewTab() {
  const t = useTrip();
  const { trip } = t;
  const [open, setOpen] = useState<Category | null>(null);
  const { width } = useWindowDimensions();
  const [boxW, setBoxW] = useState(0);
  // The top bar already shows the avatars on phones.
  const wide = width >= 900;
  // Two columns when the page is wide enough: money on the left, categories on the right.
  const twoCol = boxW >= 900;
  const spentText = formatMoney(t.spentTotal, trip.currency);
  // adjustsFontSizeToFit does nothing on web, so size the big number by hand.
  // Phones stack the hero, so the spent figure gets the full row to itself.
  const narrow = width < 520;
  const bigSize = narrow ? (spentText.length > 11 ? 34 : 40) : 44;
  const phase = tripPhase(trip.start_date, trip.end_date);
  const today = todayISO();

  const eyebrow =
    phase === 'ongoing'
      ? 'Chuyến đi đang diễn ra'
      : phase === 'done'
        ? 'Chuyến đi đã kết thúc'
        : trip.start_date
          ? `Sắp tới · còn ${daysFromToday(trip.start_date)} ngày`
          : 'Đang lên kế hoạch';
  const subParts = [formatDateRange(trip.start_date, trip.end_date), `${t.members.length} người`];
  if (phase === 'ongoing') subParts.push(tripStatusLine(trip.start_date, trip.end_date));

  // Budget summary
  const budget = t.budgetTotal;
  const ratio = budget ? t.spentTotal / budget : 0;
  const remain = budget - t.spentTotal;
  const estTotal = t.activities.reduce((s, a) => s + a.est_cost, 0);

  // Focus day card: today during the trip, else the first day.
  const focusDay = t.days.includes(today) ? today : t.days[0];
  const focusActs = focusDay ? activitiesOn(t.activities, focusDay) : [];
  const focusEst = focusActs.reduce((s, a) => s + a.est_cost, 0);
  const focusSpent = focusDay ? t.expenses.filter((e) => e.spent_on === focusDay).reduce((s, e) => s + e.amount, 0) : 0;
  const nextAct =
    focusDay === today ? focusActs.find((a) => a.start_time && a.start_time.slice(0, 5) >= nowHHMM()) : undefined;

  // Per-category rows
  const cats = CATEGORY_ORDER.filter(
    (k) => t.budgetByCategory[k] > 0 || t.spentByCategory[k] > 0 || t.estByCategory[k] > 0,
  ).map((k) => {
    const spent = t.spentByCategory[k];
    const plan = t.budgetByCategory[k] || t.estByCategory[k];
    const exps = t.expenses.filter((e) => e.category === k);
    let linkedEst = 0;
    let linkedAct = 0;
    const seen = new Set<string>();
    for (const e of exps) {
      if (!e.activity_id) continue;
      linkedAct += e.amount;
      if (!seen.has(e.activity_id)) {
        seen.add(e.activity_id);
        linkedEst += t.activities.find((a) => a.id === e.activity_id)?.est_cost ?? 0;
      }
    }
    return { k, spent, plan, r: plan ? spent / plan : spent > 0 ? 2 : 0, exps, linkedEst, linkedAct };
  });

  // One amount way out of line with its plan is usually a typo; surface it where everyone looks first.
  const estOf = (id: string | null) => (id ? (t.activities.find((a) => a.id === id)?.est_cost ?? 0) : 0);
  const suspect = t.canEdit
    ? [...t.expenses].sort((a, b) => b.amount - a.amount).find((e) => looksOff(e.amount, estOf(e.activity_id)))
    : undefined;
  const insight = buildInsight(cats, t.spentTotal, t.members.length, t.expenses.length, suspect);
  const visited = t.places.filter((p) => p.visited_at).length;

  const people = t.members.map((m) => ({ id: m.user_id, name: m.profile?.display_name ?? '?' }));

  // Before the trip: what is still missing from the plan.
  const prep: { key: string; icon: IconName; text: string; go: () => void }[] = [];
  if (phase === 'planning' && t.canEdit && t.days.length) {
    const freeNights = tripNights(t.days).filter((d) => !stayOnNight(t.stays, d));
    if (freeNights.length) {
      prep.push({
        key: 'stay',
        icon: 'catStay',
        text: `${freeNights.length} đêm chưa có chỗ ở (từ ${dow(freeNights[0])} ${dayShort(freeNights[0])})`,
        go: () => t.openEditor({ kind: 'stay', night: freeNights[0] }),
      });
    }
    const emptyDays = t.days.filter((d) => !t.activities.some((a) => a.day === d));
    if (emptyDays.length) {
      prep.push({
        key: 'plan',
        icon: 'calendar',
        text:
          emptyDays.length === 1
            ? `${dow(emptyDays[0])} ${dayShort(emptyDays[0])} chưa có lịch`
            : `${emptyDays.length} ngày chưa có lịch (${emptyDays.map((d) => dayShort(d)).join(', ')})`,
        go: () => t.showDay(emptyDays[0]),
      });
    }
    const noEst = t.activities.filter((a) => !a.est_cost && a.category !== 'stay').length;
    if (noEst >= 2) {
      prep.push({
        key: 'est',
        icon: 'wallet',
        text: `${noEst} hoạt động chưa có chi phí dự kiến`,
        go: () => t.setTab('calendar'),
      });
    }
  }

  return (
    <View style={{ gap: 18 }} onLayout={(e) => setBoxW(e.nativeEvent.layout.width)}>
      <Appear style={styles.head}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T variant="eyebrow">{eyebrow}</T>
          <T variant="h1" style={{ marginTop: 2 }}>
            {trip.name}
          </T>
          <T variant="eyebrow" style={{ marginTop: 4 }}>
            {subParts.join(' · ')}
          </T>
        </View>
        {wide ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Xem thành viên" onPress={() => t.setTab('members')}>
            <AvatarStack people={people} size={34} ring={colors.bg} max={4} />
          </Pressable>
        ) : null}
      </Appear>

      <View style={twoCol ? styles.cols : { gap: 16 }}>
        <View style={twoCol ? { flex: 1.05, minWidth: 0, gap: 16 } : { gap: 16 }}>
          {/* Budget card */}
          <Appear index={1}>
            <View style={[styles.navy, twoCol && { padding: 26, gap: 18 }]}>
              <Glow />
              <View pointerEvents="none" style={styles.navySun} />
              <PaperPlane size={20} color="#fff" delay={500} style={{ position: 'absolute', right: 70, top: 14 }} />
              <View
                style={
                  narrow
                    ? { gap: 10 }
                    : { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: 8 }
                }>
                <View style={{ flexShrink: 1 }}>
                  <Text style={styles.navyLabel}>Đã chi thực tế</Text>
                  <Text style={[styles.navyBig, { fontSize: bigSize }]} numberOfLines={1} adjustsFontSizeToFit>
                    {spentText}
                  </Text>
                </View>
                <View
                  style={
                    narrow ? { flexDirection: 'row', alignItems: 'baseline', gap: 8 } : { alignItems: 'flex-end' }
                  }>
                  <Text style={styles.navyLabel}>Ngân sách dự kiến</Text>
                  <Text style={styles.navyMid}>{budget ? formatMoney(budget, trip.currency) : 'Chưa đặt'}</Text>
                </View>
              </View>
              {budget ? (
                <>
                  <Bar
                    pct={ratio * 100}
                    color={ratio > 1 ? '#FF8A6E' : ratio > 0.85 ? '#FFC93C' : '#5BE3BC'}
                    track="rgba(255,255,255,0.22)"
                    height={10}
                  />
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                    <Text style={styles.navySmall}>Đã dùng {Math.round(ratio * 100)}% ngân sách</Text>
                    <Text
                      style={[styles.navySmall, { fontFamily: font.bold, color: remain < 0 ? '#FF9C85' : '#5BE3BC' }]}>
                      {remain < 0 ? `Vượt ${formatMoneyShort(-remain)}` : `Còn ${formatMoneyShort(remain)}`}
                    </Text>
                  </View>
                </>
              ) : (
                <View style={{ gap: 10 }}>
                  <Text style={styles.navySmall}>
                    {estTotal
                      ? `Lịch trình đang ước tính ${formatMoney(estTotal, trip.currency)}. Đặt ngân sách theo hạng mục để theo dõi vượt chi.`
                      : 'Đặt ngân sách theo hạng mục để biết khi nào sắp tiêu quá tay.'}
                  </Text>
                  {t.canEdit ? (
                    <Button
                      title="Đặt ngân sách"
                      icon="wallet"
                      kind="light"
                      size="sm"
                      style={{ alignSelf: 'flex-start' }}
                      onPress={() => t.openEditor({ kind: 'budget' })}
                    />
                  ) : null}
                </View>
              )}
            </View>
          </Appear>

          {/* Today / first day */}
          {focusDay ? (
            <Appear index={2}>
              <PressCard onPress={() => t.showDay(focusDay)} style={styles.todayRow} label="Mở lịch ngày này">
                <View style={[styles.dateBox, focusDay !== today && { backgroundColor: '#EEEBFF' }]}>
                  <Text style={[styles.dateDow, focusDay !== today && { color: '#4326D9' }]}>{dow(focusDay)}</Text>
                  <Text style={[styles.dateNum, focusDay !== today && { color: '#4326D9' }]}>
                    {dayShort(focusDay).split('/')[0]}
                  </Text>
                </View>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Text style={styles.rowTitle}>
                    {focusDay === today ? 'Hôm nay' : 'Ngày đầu tiên'} · {focusActs.length} hoạt động
                  </Text>
                  <Text style={styles.rowSub} numberOfLines={1}>
                    {nextAct
                      ? `Tiếp theo ${nextAct.start_time!.slice(0, 5)} · ${nextAct.title}`
                      : `Đã chi ${formatMoneyShort(focusSpent)} / dự kiến ${formatMoneyShort(focusEst)}`}
                  </Text>
                </View>
                <Icon name="chevronRight" size={20} color={colors.muted} />
              </PressCard>
            </Appear>
          ) : null}

          {phase === 'planning' && t.canEdit && t.days.length ? (
            <Appear index={2}>
              <View style={styles.prep}>
                <Text style={styles.prepHead}>
                  {prep.length ? `Còn ${prep.length} việc trước khi đi` : 'Sẵn sàng lên đường'}
                </Text>
                {prep.length ? (
                  prep.map((p) => (
                    <Pressable
                      key={p.key}
                      accessibilityRole="button"
                      onPress={p.go}
                      style={({ hovered, pressed }) => [styles.prepRow, (hovered || pressed) && { opacity: 0.8 }]}>
                      <View style={styles.prepIcon}>
                        <Icon name={p.icon} size={15} color="#4326D9" />
                      </View>
                      <Text style={styles.prepText} numberOfLines={2}>
                        {p.text}
                      </Text>
                      <Icon name="chevronRight" size={16} color={colors.muted} />
                    </Pressable>
                  ))
                ) : (
                  <Text style={styles.rowSub}>Đêm nào cũng có chỗ ngủ, ngày nào cũng có lịch.</Text>
                )}
              </View>
            </Appear>
          ) : null}

          {/* Insight */}
          <Appear index={3} style={{ gap: 10 }}>
            {suspect ? (
              <PressCard
                onPress={() => t.openEditor({ kind: 'expense', expense: suspect })}
                style={[styles.insight, { backgroundColor: palette.coralLight, alignItems: 'center' }]}>
                <Icon name="alert" size={20} color={palette.coralDark} />
                <Text style={[styles.insightText, { color: palette.coralDark }]}>
                  <Text style={{ fontFamily: font.extrabold }}>
                    {suspect.title} · {formatMoneyShort(suspect.amount)}
                  </Text>{' '}
                  lớn bất thường so với dự kiến. Có bấm thừa 000 không?
                </Text>
                <Text style={styles.insightGo}>Xem</Text>
              </PressCard>
            ) : null}
            <View style={styles.insight}>
              <Icon name="bulb" size={20} color="#8A4B00" />
              <Text style={styles.insightText}>{insight}</Text>
            </View>
          </Appear>

          {/* Quick links */}
          <Appear index={4} style={styles.strip}>
            <QuickTile
              icon="calendar"
              color="#C2391C"
              bg="#FFF0EB"
              value={`${t.activities.length}`}
              label="hoạt động"
              onPress={() => t.setTab('calendar')}
            />
            <QuickTile
              icon="mapPin"
              color="#0A7A5C"
              bg="#DCF7EE"
              value={`${visited}/${t.places.length}`}
              label="đã đến"
              onPress={() => t.setTab('map')}
            />
            <QuickTile
              icon="split"
              color="#5B3DF5"
              bg="#EEEBFF"
              value={`${t.expenses.length}`}
              label="khoản chi"
              onPress={() => t.setTab('split')}
            />
          </Appear>
        </View>
        <View style={twoCol ? [{ flex: 1, minWidth: 0, gap: 12 }, STICKY] : { gap: 12 }}>
          {/* By category */}
          <Appear index={5} style={styles.sectionHead}>
            <T variant="h2">Theo hạng mục</T>
            {t.canEdit ? (
              <Pressable accessibilityRole="button" onPress={() => t.openEditor({ kind: 'budget' })} hitSlop={8}>
                <Text style={{ fontFamily: font.bold, fontSize: 13, color: colors.blue }}>Sửa ngân sách</Text>
              </Pressable>
            ) : (
              <T variant="small">Chạm để so sánh</T>
            )}
          </Appear>

          {cats.length === 0 ? (
            <Appear index={6}>
              <View style={styles.emptyCats}>
                <IconBubble name="wallet" />
                <T variant="eyebrow" style={{ textAlign: 'center' }}>
                  Chưa có ngân sách hay khoản chi nào. Thêm hoạt động có chi phí dự kiến, hoặc bấm + để ghi khoản chi.
                </T>
              </View>
            </Appear>
          ) : (
            <Animated.View layout={LinearTransition} style={styles.catPanel}>
              {cats.map((c, i) => {
                const info = CATEGORIES[c.k];
                const isOpen = open === c.k;
                const delta = c.linkedAct - c.linkedEst;
                return (
                  <Appear key={c.k} index={6 + i}>
                    <View style={[styles.catRow, i > 0 && styles.catDivider, isOpen && { backgroundColor: '#FFFBF4' }]}>
                      {/* Only the header toggles: the open part holds its own buttons. */}
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={info.name}
                        accessibilityState={{ expanded: isOpen }}
                        onPress={() => setOpen(isOpen ? null : c.k)}
                        style={({ pressed }) => [{ gap: 10 }, pressed && { opacity: 0.85 }]}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                          <CatBubble cat={c.k} />
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={styles.rowTitle}>{info.name}</Text>
                            <Text style={styles.rowSub}>
                              {formatMoney(c.spent)}
                              {c.plan ? ` / ${formatMoney(c.plan)}` : ''}
                              {!t.budgetByCategory[c.k] && t.estByCategory[c.k] ? ' (theo lịch)' : ''}
                            </Text>
                          </View>
                          {c.plan ? (
                            <Text style={{ fontFamily: font.extrabold, fontSize: 14, color: ratioTone(c.r) }}>
                              {Math.round(c.r * 100)}%
                            </Text>
                          ) : (
                            <View style={styles.noBudget}>
                              <Text style={styles.noBudgetText}>Ngoài ngân sách</Text>
                            </View>
                          )}
                        </View>
                        <Bar
                          pct={c.plan ? c.r * 100 : 100}
                          color={c.plan ? ratioBar(c.r, info.color) : '#D6D3E6'}
                          delay={120 + i * 60}
                        />
                      </Pressable>
                      {isOpen ? (
                        <Animated.View entering={FadeInDown.duration(260)} style={styles.catOpen}>
                          <View style={{ flexDirection: 'row', gap: 8 }}>
                            <View style={styles.cmpBox}>
                              <Text style={styles.cmpLabel}>Dự kiến (các mục đã chi)</Text>
                              <Text style={styles.cmpValue}>{formatMoney(c.linkedEst)}</Text>
                            </View>
                            <View style={styles.cmpBox}>
                              <Text style={styles.cmpLabel}>Thực tế</Text>
                              <Text style={styles.cmpValue}>{formatMoney(c.linkedAct)}</Text>
                            </View>
                          </View>
                          {c.linkedEst || c.linkedAct ? (
                            <Text
                              style={{
                                fontFamily: font.bold,
                                fontSize: 13,
                                color: delta > 0 ? colors.red : colors.green,
                              }}>
                              {delta > 0
                                ? `Vượt dự kiến ${formatMoney(delta)} (${Math.round((delta / (c.linkedEst || 1)) * 100)}%)`
                                : delta < 0
                                  ? `Tiết kiệm ${formatMoney(-delta)} so với dự kiến`
                                  : 'Đúng như dự kiến'}
                            </Text>
                          ) : null}
                          {c.exps.slice(0, 5).map((e) => {
                            const est = e.activity_id
                              ? t.activities.find((a) => a.id === e.activity_id)?.est_cost
                              : undefined;
                            return (
                              <Pressable
                                key={e.id}
                                accessibilityRole="button"
                                onPress={() => t.openEditor({ kind: 'expense', expense: e })}
                                style={styles.cmpRow}>
                                <Text style={styles.cmpRowTitle} numberOfLines={1}>
                                  {e.title}
                                </Text>
                                <Text style={styles.cmpRowAmt}>
                                  {est != null ? `${formatMoneyShort(est)} → ` : ''}
                                  <Text
                                    style={{
                                      fontFamily: font.bold,
                                      color: est != null && e.amount > est ? colors.red : colors.green,
                                    }}>
                                    {formatMoneyShort(e.amount)}
                                  </Text>
                                </Text>
                              </Pressable>
                            );
                          })}
                          {c.exps.length > 0 ? (
                            <Pressable
                              accessibilityRole="button"
                              onPress={() => t.showSpending(c.k)}
                              style={({ hovered }) => [styles.cmpAll, hovered && { opacity: 0.75 }]}>
                              <Text style={styles.cmpAllText}>
                                {c.exps.length > 5 ? `Xem cả ${c.exps.length} khoản` : 'Xem trong Chia tiền'}
                              </Text>
                              <Icon name="chevronRight" size={14} color={colors.blue} />
                            </Pressable>
                          ) : null}
                          {c.exps.length === 0 ? (
                            <Text style={styles.rowSub}>Chưa có khoản chi nào trong hạng mục này.</Text>
                          ) : null}
                        </Animated.View>
                      ) : null}
                    </View>
                  </Appear>
                );
              })}
            </Animated.View>
          )}
        </View>
      </View>
      <Animated.View entering={FadeIn.delay(600)} style={{ height: 4 }} />
    </View>
  );
}

function QuickTile({
  icon,
  color,
  bg,
  value,
  label,
  onPress,
}: {
  icon: IconName;
  color: string;
  bg: string;
  value: string;
  label: string;
  onPress: () => void;
}) {
  // Three tiles side by side leave no room for labels on a phone: stack icon over text there.
  const stacked = useWindowDimensions().width < 520;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${value} ${label}`}
      onPress={onPress}
      style={({ hovered, pressed }) => [
        styles.stripItem,
        stacked && { flexDirection: 'column', alignItems: 'flex-start', gap: 8 },
        (hovered || pressed) && { backgroundColor: bg },
      ]}>
      <IconBubble name={icon} color={color} bg={bg} size={34} />
      <View style={{ minWidth: 0, flexShrink: 1 }}>
        <Text style={{ fontFamily: font.display, fontSize: 22, letterSpacing: -0.4, color: colors.ink }}>{value}</Text>
        <Text style={{ fontFamily: font.medium, fontSize: 12, color: colors.muted }} numberOfLines={1}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

function nowHHMM() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function buildInsight(
  cats: { k: Category; spent: number; plan: number; linkedEst: number; linkedAct: number }[],
  spent: number,
  people: number,
  count: number,
  suspect?: { category: Category; amount: number },
): string {
  if (count === 0)
    return 'Chưa có khoản chi nào. Bấm nút + để ghi khoản đầu tiên, app sẽ tự so với dự kiến và chia tiền.';
  let worst: { name: string; p: number; d: number } | null = null;
  let saved = 0;
  for (const c of cats) {
    const d = c.linkedAct - c.linkedEst;
    if (d < 0) saved += -d;
    if (c.linkedEst > 0 && d > 0 && (!worst || d / c.linkedEst > worst.p)) {
      worst = { name: CATEGORIES[c.k].name, p: d / c.linkedEst, d };
    }
  }
  const avg = people ? ` Trung bình mỗi người đã chi ${formatMoneyShort(Math.round(spent / people))}.` : '';
  const over = cats
    .filter((c) => c.plan && c.spent > c.plan)
    .sort((a, b) => b.spent - b.plan - (a.spent - a.plan))[0];
  if (over) {
    const gap = over.spent - over.plan;
    // Most of the overspend may be one mistyped amount: say so rather than tell people to cut back.
    if (suspect && suspect.category === over.k && suspect.amount >= gap / 2) {
      return `${CATEGORIES[over.k].name} đang vượt ngân sách ${formatMoneyShort(gap)}, phần lớn do khoản bất thường ở trên. Sửa nó trước rồi hẵng tính chuyện tiết kiệm.`;
    }
    return `${CATEGORIES[over.k].name} đã vượt ngân sách ${formatMoneyShort(gap)}. Cân nhắc bớt lại ở các ngày còn lại nhé.${avg}`;
  }
  if (worst) {
    return `${worst.name} đang vượt dự kiến ${Math.round(worst.p * 100)}% (khoảng ${formatMoneyShort(worst.d)}), nhưng vẫn trong ngân sách.${saved ? ` Bù lại, các mục khác tiết kiệm được ${formatMoneyShort(saved)}.` : ''}`;
  }
  return `Mọi khoản đều trong dự kiến${saved ? `, cả nhóm tiết kiệm được ${formatMoneyShort(saved)}` : ''}.${avg}`;
}

/** Keeps the category list in view while the left column scrolls (web only). */
const STICKY = (Platform.OS === 'web' ? { position: 'sticky', top: 16 } : {}) as unknown as ViewStyle;

const styles = StyleSheet.create({
  cols: { flexDirection: 'row', gap: 24, alignItems: 'flex-start' },
  strip: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    borderRadius: 22,
    padding: 6,
    gap: 4,
    ...shadow.card,
  },
  stripItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 16,
  },
  catPanel: { backgroundColor: '#fff', borderRadius: 24, overflow: 'hidden', ...shadow.card },
  cmpAll: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingVertical: 4 },
  cmpAllText: { fontFamily: font.bold, fontSize: 13, color: colors.blue },
  catRow: { paddingHorizontal: 16, paddingVertical: 14, gap: 10 },
  catDivider: { borderTopWidth: 1, borderTopColor: colors.line },
  noBudget: { backgroundColor: '#EFE7DB', borderRadius: 99, paddingHorizontal: 8 },
  noBudgetText: { fontFamily: font.bold, fontSize: 11, lineHeight: 18, color: '#5C5A78' },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  navy: {
    backgroundColor: palette.purple,
    borderRadius: radius.xl,
    padding: 20,
    gap: 14,
    overflow: 'hidden',
    ...shadow.purple,
  },
  navySun: {
    position: 'absolute',
    right: -36,
    top: -36,
    width: 96,
    height: 96,
    borderRadius: 96,
    backgroundColor: palette.sun,
    opacity: 0.28,
  },
  navyLabel: { fontFamily: font.medium, fontSize: 12, color: palette.purpleMist },
  navyBig: { fontFamily: font.display, fontSize: 30, letterSpacing: -0.6, color: '#fff' },
  navyMid: { fontFamily: font.bold, fontSize: 16, color: '#fff' },
  navySmall: { fontFamily: font.medium, fontSize: 13, color: '#E4DEFF', lineHeight: 19 },
  prep: { backgroundColor: '#fff', borderRadius: radius.lg, padding: 16, gap: 10, ...shadow.card },
  prepHead: { fontFamily: font.extrabold, fontSize: 15, color: colors.ink },
  prepRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 2 },
  prepIcon: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: '#EEEBFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  prepText: { flex: 1, fontFamily: font.semibold, fontSize: 13, color: colors.inkSoft, lineHeight: 18 },
  todayRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: radius.lg },
  dateBox: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: '#FFE8E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateDow: { fontFamily: font.bold, fontSize: 10, color: '#C2391C', lineHeight: 12 },
  dateNum: { fontFamily: font.extrabold, fontSize: 18, color: '#C2391C', lineHeight: 22 },
  rowTitle: { fontFamily: font.bold, fontSize: 15, color: colors.ink },
  rowSub: { fontFamily: font.medium, fontSize: 13, color: colors.muted },
  insight: {
    backgroundColor: colors.amberBg,
    borderRadius: radius.md,
    padding: 14,
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
  },
  insightGo: {
    fontFamily: font.extrabold,
    fontSize: 13,
    color: '#fff',
    backgroundColor: palette.coralDark,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 99,
    overflow: 'hidden',
  },
  insightText: { flex: 1, fontFamily: font.medium, fontSize: 13, lineHeight: 19, color: colors.amberInk },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 4 },
  emptyCats: { backgroundColor: '#fff', borderRadius: radius.lg, padding: 20, alignItems: 'center', gap: 10 },
  catOpen: { borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 10, gap: 8 },
  cmpBox: { flex: 1, backgroundColor: colors.bg, borderRadius: 12, padding: 10, gap: 2 },
  cmpLabel: { fontFamily: font.semibold, fontSize: 11, color: colors.muted },
  cmpValue: { fontFamily: font.extrabold, fontSize: 15, color: colors.ink },
  cmpRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, paddingVertical: 3 },
  cmpRowTitle: { flex: 1, fontFamily: font.medium, fontSize: 13, color: '#3B3660' },
  cmpRowAmt: { fontFamily: font.medium, fontSize: 13, color: colors.muted },
});
