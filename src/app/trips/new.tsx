import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';

import { DateField } from '@/components/date-field';
import { useFeedback } from '@/components/feedback';
import { Icon } from '@/components/icon';
import { MapArt } from '@/components/illustrations';
import { TopBar } from '@/components/top-bar';
import {
  Appear,
  Badge,
  Banner,
  Button,
  Card,
  ErrorState,
  Field,
  Screen,
  SectionTitle,
  Skeleton,
  T,
} from '@/components/ui';
import { createTrip, getTrip, updateTrip } from '@/lib/api';
import { formatDateRange, formatMoney, friendlyError, parseMoney, tripDays } from '@/lib/format';
import { colors, coverTheme, font, radius, shadow, textOn, tripColors } from '@/lib/theme';

const budgetPresets = [5_000_000, 10_000_000, 20_000_000, 50_000_000];

/** Create a trip, or edit one when ?id=… is given. */
export default function TripForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const editing = Boolean(id);
  const { toast } = useFeedback();

  const [loaded, setLoaded] = useState(!editing);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [destination, setDestination] = useState('');
  const [start, setStart] = useState<string | null>(null);
  const [end, setEnd] = useState<string | null>(null);
  const [budget, setBudget] = useState('');
  const [color, setColor] = useState(tripColors[0]);
  const [nameError, setNameError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!id) return;
    getTrip(id)
      .then((t) => {
        if (!t) throw new Error('Không tìm thấy chuyến đi.');
        setName(t.name);
        setDestination(t.destination ?? '');
        setStart(t.start_date);
        setEnd(t.end_date);
        setBudget(t.budget_total ? t.budget_total.toLocaleString('vi-VN') : '');
        setColor(coverTheme(t.cover_color).main);
        setLoaded(true);
      })
      .catch((e) => {
        setLoadError(friendlyError(e));
        setLoaded(true);
      });
  }, [id]);

  const dateError = start && end && end < start ? 'Ngày về phải sau ngày đi.' : null;
  const days = tripDays(start, end);
  const budgetNum = parseMoney(budget);

  async function submit() {
    setError(null);
    if (!name.trim()) return setNameError('Đặt tên cho chuyến đi nhé.');
    if (dateError) return setError(dateError);
    const input = {
      name: name.trim(),
      destination: destination.trim() || null,
      start_date: start,
      end_date: end,
      budget_total: budgetNum,
      cover_color: color,
    };
    setBusy(true);
    try {
      if (id) {
        await updateTrip(id, input);
        toast('Đã lưu thay đổi');
        router.back();
      } else {
        const trip = await createTrip(input);
        toast('Đã tạo chuyến đi. Mời bạn bè thôi!');
        router.replace({ pathname: '/trips/[id]', params: { id: trip.id } });
      }
    } catch (e) {
      setError(friendlyError(e));
      setBusy(false);
    }
  }

  const title = editing ? 'Sửa chuyến đi' : 'Chuyến đi mới';

  if (!loaded || loadError) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <TopBar title={title} close />
        <View style={{ padding: 20, gap: 16, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
          {loadError ? (
            <ErrorState message={loadError} onRetry={() => router.back()} />
          ) : (
            <>
              <Skeleton height={170} r={radius.xl} />
              <Skeleton height={260} r={radius.lg} />
            </>
          )}
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title={title} close={!editing} />
      <Screen
        footer={
          <Button
            title={editing ? 'Lưu thay đổi' : 'Tạo chuyến đi'}
            icon={editing ? 'check' : 'sparkle'}
            onPress={submit}
            loading={busy}
          />
        }>
        <Appear>
          <Animated.View key={color} entering={FadeIn.duration(250)} style={[styles.cover, { backgroundColor: color }]}>
            <View style={[StyleSheet.absoluteFill, { opacity: 0.5 }]}>
              <MapArt width="100%" height={190} dark pins={false} />
            </View>
            <Badge label={days ? `${days} ngày` : 'Xem trước'} tone="onDark" icon={days ? 'calendar' : 'eye'} />
            <T style={styles.coverTitle} numberOfLines={2}>
              {name.trim() || 'Tên chuyến đi'}
            </T>
            <T style={styles.coverSub}>{[destination.trim() || 'Điểm đến', formatDateRange(start, end)].join(' · ')}</T>
          </Animated.View>
        </Appear>

        <Appear index={1}>
          <Card style={{ gap: 16 }}>
            <SectionTitle title="Thông tin chính" icon="mapPin" />
            <Field
              label="Tên chuyến đi"
              value={name}
              onChangeText={(t) => {
                setName(t);
                setNameError(null);
              }}
              error={nameError}
              placeholder="VD: Đà Lạt cùng hội bạn"
              maxLength={120}
              autoFocus={!editing}
            />
            <Field
              label="Điểm đến"
              icon="mapPin"
              value={destination}
              onChangeText={setDestination}
              placeholder="VD: Đà Lạt, Lâm Đồng"
            />
            <View style={{ gap: 8 }}>
              <T variant="label">Màu bìa</T>
              <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
                {tripColors.map((c) => {
                  const on = c === color;
                  return (
                    <Pressable
                      key={c}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: on }}
                      accessibilityLabel={`Màu bìa ${c}`}
                      onPress={() => setColor(c)}
                      style={[styles.swatch, { backgroundColor: c }, on && styles.swatchOn]}>
                      {on ? (
                        <Animated.View entering={ZoomIn.springify()}>
                          <Icon name="check" size={20} color={textOn(c)} strokeWidth={3} />
                        </Animated.View>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </Card>
        </Appear>

        <Appear index={2}>
          <Card style={{ gap: 16 }}>
            <SectionTitle
              title="Thời gian"
              icon="calendar"
              right={days && days > 0 ? <Badge label={`${days} ngày ${days - 1} đêm`} tone="blue" /> : null}
            />
            <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
              <View style={{ flex: 1, minWidth: 140 }}>
                <DateField label="Ngày đi" value={start} onChange={setStart} />
              </View>
              <View style={{ flex: 1, minWidth: 140 }}>
                <DateField label="Ngày về" value={end} onChange={setEnd} error={dateError} />
              </View>
            </View>
            <T variant="small">Chưa chắc ngày? Cứ để trống, sửa sau được.</T>
          </Card>
        </Appear>

        <Appear index={3}>
          <Card style={{ gap: 16 }}>
            <SectionTitle title="Ngân sách dự kiến" icon="wallet" />
            <Field
              label="Tổng cho cả nhóm (VND)"
              value={budget}
              onChangeText={(t) => {
                const n = parseMoney(t);
                setBudget(n == null ? '' : n.toLocaleString('vi-VN'));
              }}
              keyboardType="number-pad"
              placeholder="VD: 20.000.000"
              right={<T style={{ fontFamily: font.bold, color: colors.muted }}>đ</T>}
            />
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              {budgetPresets.map((v) => {
                const on = budgetNum === v;
                return (
                  <Pressable
                    key={v}
                    accessibilityRole="button"
                    onPress={() => setBudget(v.toLocaleString('vi-VN'))}
                    style={[styles.chip, on && styles.chipOn]}>
                    <T style={{ fontFamily: font.bold, fontSize: 13, color: on ? '#fff' : colors.ink }}>
                      {v / 1_000_000} triệu
                    </T>
                  </Pressable>
                );
              })}
            </View>
            {budgetNum && days && days > 0 ? (
              <Banner tone="blue" icon="sparkle">
                Khoảng {formatMoney(Math.round(budgetNum / days))} mỗi ngày cho cả nhóm. Sau này bạn sẽ chia được theo
                hạng mục: đi lại, chỗ ở, ăn uống, vui chơi.
              </Banner>
            ) : null}
          </Card>
        </Appear>

        {error ? <Banner tone="red">{error}</Banner> : null}
      </Screen>
    </View>
  );
}

const styles = StyleSheet.create({
  cover: {
    borderRadius: radius.xl,
    padding: 20,
    minHeight: 170,
    justifyContent: 'flex-end',
    gap: 6,
    overflow: 'hidden',
    ...shadow.raised,
  },
  coverTitle: { fontFamily: font.extrabold, fontSize: 26, lineHeight: 32, color: '#fff', letterSpacing: -0.5 },
  coverSub: { fontFamily: font.medium, fontSize: 13, color: 'rgba(255,255,255,0.88)' },
  swatch: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  swatchOn: { boxShadow: `0 0 0 3px #fff, 0 0 0 5px ${colors.ink}` },
  chip: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 99,
    borderWidth: 1.5,
    borderColor: colors.border,
    justifyContent: 'center',
    backgroundColor: '#fff',
  },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
});
