import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { DateField } from '@/components/date-field';
import { Banner, Button, Card, Field, Loading, Screen, T } from '@/components/ui';
import { createTrip, getTrip, updateTrip } from '@/lib/api';
import { formatDateRange, friendlyError, parseMoney, tripDays } from '@/lib/format';
import { colors, tripColors } from '@/lib/theme';

/** Tạo chuyến đi mới, hoặc sửa nếu có ?id=… */
export default function TripForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const editing = Boolean(id);

  const [loaded, setLoaded] = useState(!editing);
  const [name, setName] = useState('');
  const [destination, setDestination] = useState('');
  const [start, setStart] = useState<string | null>(null);
  const [end, setEnd] = useState<string | null>(null);
  const [budget, setBudget] = useState('');
  const [color, setColor] = useState(tripColors[0]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!id) return;
    getTrip(id)
      .then((t) => {
        if (!t) throw new Error('Không tìm thấy chuyến đi');
        setName(t.name);
        setDestination(t.destination ?? '');
        setStart(t.start_date);
        setEnd(t.end_date);
        setBudget(t.budget_total ? t.budget_total.toLocaleString('vi-VN') : '');
        setColor(t.cover_color);
        setLoaded(true);
      })
      .catch((e) => {
        setError(friendlyError(e));
        setLoaded(true);
      });
  }, [id]);

  const dateError = start && end && end < start ? 'Ngày về phải sau ngày đi' : null;
  const days = tripDays(start, end);

  async function submit() {
    setError(null);
    if (!name.trim()) return setError('Đặt tên cho chuyến đi nhé.');
    if (dateError) return setError(dateError);
    const input = {
      name: name.trim(),
      destination: destination.trim() || null,
      start_date: start,
      end_date: end,
      budget_total: parseMoney(budget),
      cover_color: color,
    };
    setBusy(true);
    try {
      if (id) {
        await updateTrip(id, input);
        router.back();
      } else {
        const trip = await createTrip(input);
        router.replace({ pathname: '/trips/[id]', params: { id: trip.id } });
      }
    } catch (e) {
      setError(friendlyError(e));
      setBusy(false);
    }
  }

  if (!loaded) return <Loading />;

  return (
    <Screen>
      <Stack.Screen options={{ title: editing ? 'Sửa chuyến đi' : 'Chuyến đi mới' }} />

      <View
        style={{
          backgroundColor: color,
          borderRadius: 24,
          padding: 20,
          minHeight: 120,
          justifyContent: 'flex-end',
        }}>
        <T
          style={{
            fontFamily: 'BeVietnamPro_800ExtraBold',
            fontSize: 24,
            color: '#fff',
          }}>
          {name.trim() || 'Tên chuyến đi'}
        </T>
        <T
          style={{
            fontFamily: 'BeVietnamPro_500Medium',
            fontSize: 13,
            color: 'rgba(255,255,255,.85)',
          }}>
          {[destination.trim(), formatDateRange(start, end), days ? `${days} ngày` : null].filter(Boolean).join(' · ')}
        </T>
      </View>

      <Card style={{ gap: 14 }}>
        <Field
          label="Tên chuyến đi"
          value={name}
          onChangeText={setName}
          placeholder="VD: Đà Lạt cùng hội bạn"
          maxLength={120}
        />
        <Field label="Điểm đến" value={destination} onChangeText={setDestination} placeholder="VD: Đà Lạt, Lâm Đồng" />
        <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
          <View style={{ flex: 1, minWidth: 140 }}>
            <DateField label="Ngày đi" value={start} onChange={setStart} />
          </View>
          <View style={{ flex: 1, minWidth: 140 }}>
            <DateField label="Ngày về" value={end} onChange={setEnd} error={dateError} />
          </View>
        </View>
        <Field
          label="Ngân sách dự kiến (VND)"
          value={budget}
          onChangeText={(t) => {
            const n = parseMoney(t);
            setBudget(n == null ? '' : n.toLocaleString('vi-VN'));
          }}
          keyboardType="number-pad"
          placeholder="VD: 20.000.000"
          hint="Tổng cho cả nhóm. Sau này sẽ chia theo hạng mục (đi lại, chỗ ở, ăn uống…)."
        />
        <View style={{ gap: 8 }}>
          <T variant="label">Màu bìa</T>
          <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
            {tripColors.map((c) => (
              <Pressable
                key={c}
                accessibilityRole="radio"
                accessibilityState={{ selected: c === color }}
                accessibilityLabel={`Màu ${c}`}
                onPress={() => setColor(c)}
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 14,
                  backgroundColor: c,
                  borderWidth: 3,
                  borderColor: c === color ? colors.accent : 'transparent',
                }}
              />
            ))}
          </View>
        </View>
        {error ? <Banner tone="red">{error}</Banner> : null}
        <Button title={editing ? 'Lưu thay đổi' : 'Tạo chuyến đi'} onPress={submit} loading={busy} />
      </Card>
    </Screen>
  );
}
