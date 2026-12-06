import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { useFeedback } from '@/components/feedback';
import { Icon } from '@/components/icon';
import { Button, Segmented } from '@/components/ui';
import { reversePlace, savePlace, searchPlaces, type GeoResult } from '@/lib/api';
import { friendlyError } from '@/lib/format';
import { colors, font, palette, radius } from '@/lib/theme';
import type { PlaceKind } from '@/lib/types';

import { SmallLabel } from './bits';
import { useTrip } from './trip-context';
import { TripMap } from './trip-map';
import type { MapPin, MapPreview } from './trip-map.types';

type Draft = { lat: number; lng: number; name: string; address: string; kind: PlaceKind; looking: boolean };

/**
 * "Where?" for an activity: tap a pin on the trip's map, search for a place,
 * or drop a new pin, name it and save it to the trip in one go.
 */
export function PlacePicker({
  value,
  onChange,
  readOnly,
}: {
  value: string | null;
  onChange: (id: string | null) => void;
  readOnly?: boolean;
}) {
  const t = useTrip();
  const { toast } = useFeedback();
  const [pinMode, setPinMode] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GeoResult[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [fallback, setFallback] = useState<{ lat: number; lng: number; zoom: number } | null>(null);
  const seq = useRef(0);
  const selected = t.places.find((p) => p.id === value) ?? null;

  const pins: MapPin[] = useMemo(() => t.places.map((p) => ({ ...p, planCount: 0 })), [t.places]);

  // No pins yet: start on the trip's destination.
  useEffect(() => {
    if (t.places.length || !t.trip.destination) return;
    searchPlaces(t.trip.destination, {})
      .then((r) => r[0] && setFallback({ lat: r[0].lat, lng: r[0].lng, zoom: 12 }))
      .catch(() => {});
  }, [t.places.length, t.trip.destination]);

  // Search as you type.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    const id = setTimeout(async () => {
      const n = ++seq.current;
      setSearching(true);
      try {
        const near = selected ?? t.places[0] ?? fallback ?? undefined;
        const r = await searchPlaces(q, { near: near ? { lat: near.lat, lng: near.lng } : undefined });
        if (n === seq.current) setResults(r.slice(0, 6));
      } catch (e) {
        if (n === seq.current) toast(friendlyError(e), 'error');
      } finally {
        if (n === seq.current) setSearching(false);
      }
    }, 500);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  function startDraft(lat: number, lng: number, name = '', address = '', kind: PlaceKind = 'spot') {
    setPinMode(false);
    setDraft({ lat, lng, name, address, kind, looking: !name });
    if (!name)
      reversePlace(lat, lng).then((r) =>
        setDraft((d) =>
          d && d.lat === lat && d.lng === lng
            ? { ...d, looking: false, name: d.name || r?.name || '', address: r?.address ?? '' }
            : d,
        ),
      );
  }

  async function saveDraft() {
    if (!draft) return;
    const name = draft.name.trim();
    if (!name) return toast('Đặt tên cho địa điểm nhé.', 'error');
    setSaving(true);
    try {
      const id = await savePlace(t.trip.id, null, {
        name,
        kind: draft.kind,
        lat: draft.lat,
        lng: draft.lng,
        address: draft.address || null,
        note: null,
      });
      await t.reload();
      onChange(id);
      setDraft(null);
      setResults(null);
      setQuery('');
      toast(`Đã thêm “${name}” vào bản đồ`);
    } catch (e) {
      toast(friendlyError(e), 'error');
    } finally {
      setSaving(false);
    }
  }

  const previews: MapPreview[] = [
    ...(results ?? []).map((r, i) => ({ id: r.id, lat: r.lat, lng: r.lng, name: r.name, n: i + 1 })),
    ...(draft ? [{ id: 'draft', lat: draft.lat, lng: draft.lng, name: draft.name || 'Điểm mới', n: null }] : []),
  ];

  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <SmallLabel>Ở đâu?</SmallLabel>
        </View>
        {selected ? (
          <View style={styles.chosen}>
            <Icon name={selected.kind === 'stay' ? 'catStay' : 'mapPin'} size={13} color="#fff" strokeWidth={2.4} />
            <Text style={styles.chosenText} numberOfLines={1}>
              {selected.name}
            </Text>
            {!readOnly ? (
              <Pressable accessibilityLabel="Bỏ địa điểm" hitSlop={8} onPress={() => onChange(null)}>
                <Icon name="x" size={13} color="#fff" strokeWidth={2.8} />
              </Pressable>
            ) : null}
          </View>
        ) : (
          <Text style={styles.hint}>Chưa gắn địa điểm</Text>
        )}
      </View>

      {!readOnly ? (
        <View style={styles.search}>
          <Icon name="search" size={16} color={colors.muted} />
          <TextInput
            value={query}
            onChangeText={(v) => {
              setQuery(v);
              if (!v.trim()) setResults(null);
            }}
            placeholder="Tìm quán, điểm đến… hoặc chạm pin trên bản đồ"
            placeholderTextColor="#8E8BA8"
            accessibilityLabel="Tìm địa điểm"
            style={[styles.searchInput, Platform.OS === 'web' && ({ outlineStyle: 'none' } as object)]}
          />
          {searching ? <ActivityIndicator size="small" color={colors.accent} /> : null}
        </View>
      ) : null}

      <View style={styles.mapBox}>
        <TripMap
          pins={pins}
          selectedId={value}
          onSelect={(id) => {
            if (readOnly || !id) return;
            onChange(id);
            setDraft(null);
          }}
          pinMode={pinMode}
          onPick={(lat, lng) => startDraft(lat, lng)}
          previews={previews}
          previewId={draft ? 'draft' : null}
          onPreview={(id) => {
            const r = results?.find((x) => x.id === id);
            if (r) startDraft(r.lat, r.lng, r.name, r.address, r.kind);
          }}
          fallbackCenter={fallback}
          fitKey={pins.length ? 1 : 0}
          inset={{ right: 0, bottom: 0 }}
          compact
        />
        {!readOnly ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setPinMode((v) => !v);
              setDraft(null);
            }}
            style={[styles.pinBtn, pinMode && { backgroundColor: palette.coral }]}>
            <Icon name={pinMode ? 'x' : 'mapPin'} size={14} color={pinMode ? '#fff' : colors.ink} strokeWidth={2.4} />
            <Text style={[styles.pinBtnText, pinMode && { color: '#fff' }]}>
              {pinMode ? 'Chạm lên bản đồ…' : 'Ghim điểm mới'}
            </Text>
          </Pressable>
        ) : null}
      </View>

      {results && results.length && !draft ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {results.map((r, i) => (
            <Pressable
              key={r.id}
              accessibilityRole="button"
              onPress={() => startDraft(r.lat, r.lng, r.name, r.address, r.kind)}
              style={styles.result}>
              <View style={styles.resultNum}>
                <Text style={styles.resultNumText}>{i + 1}</Text>
              </View>
              <Text style={styles.resultText} numberOfLines={1}>
                {r.name}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}

      {draft ? (
        <Animated.View entering={FadeInDown.duration(200)} style={styles.draft}>
          <Text style={styles.draftHead}>Thêm điểm này vào bản đồ của chuyến</Text>
          <TextInput
            value={draft.name}
            onChangeText={(v) => setDraft({ ...draft, name: v })}
            placeholder={draft.looking ? 'Đang tìm tên chỗ này…' : 'Tên địa điểm'}
            placeholderTextColor="#8E8BA8"
            accessibilityLabel="Tên địa điểm"
            style={[styles.draftInput, Platform.OS === 'web' && ({ outlineStyle: 'none' } as object)]}
          />
          {draft.address ? (
            <Text style={styles.hint} numberOfLines={2}>
              {draft.address}
            </Text>
          ) : null}
          <Segmented
            value={draft.kind}
            onChange={(k) => setDraft({ ...draft, kind: k })}
            options={[
              { value: 'spot', label: 'Muốn đến', icon: 'heart' },
              { value: 'stay', label: 'Chỗ ở', icon: 'catStay' },
            ]}
          />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button title="Huỷ" kind="secondary" size="sm" onPress={() => setDraft(null)} />
            <Button
              title="Lưu ghim và chọn"
              icon="check"
              size="sm"
              loading={saving}
              onPress={saveDraft}
              style={{ flex: 1 }}
            />
          </View>
        </Animated.View>
      ) : null}

      {t.places.length && !draft ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {t.places.map((p) => {
            const on = p.id === value;
            return (
              <Pressable
                key={p.id}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                onPress={() => !readOnly && onChange(on ? null : p.id)}
                style={[styles.placeBtn, on && { backgroundColor: colors.accent, borderColor: colors.accent }]}>
                <Icon name={p.kind === 'stay' ? 'catStay' : 'mapPin'} size={13} color={on ? '#fff' : colors.muted} />
                <Text style={[styles.placeBtnText, on && { color: '#fff' }]}>{p.name}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  chosen: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '65%',
    backgroundColor: colors.accent,
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  chosenText: { fontFamily: font.bold, fontSize: 12, color: '#fff', flexShrink: 1 },
  hint: { fontFamily: font.medium, fontSize: 12, color: colors.muted },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    paddingHorizontal: 12,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    borderColor: '#DCD9EA',
    backgroundColor: '#fff',
  },
  searchInput: { flex: 1, fontFamily: font.medium, fontSize: 14, color: colors.ink },
  mapBox: {
    height: 230,
    borderRadius: 18,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#E4EDE0',
  },
  pinBtn: {
    position: 'absolute',
    top: 10,
    left: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 99,
    backgroundColor: '#fff',
    boxShadow: '0 4px 12px rgba(28,24,56,0.18)',
    zIndex: 1000,
  },
  pinBtnText: { fontFamily: font.bold, fontSize: 12, color: colors.ink },
  result: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: 220,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 99,
    backgroundColor: palette.coralLight,
  },
  resultNum: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: palette.coral,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultNumText: { fontFamily: font.extrabold, fontSize: 10, color: '#fff' },
  resultText: { fontFamily: font.bold, fontSize: 12, color: palette.coralDark, flexShrink: 1 },
  draft: { gap: 8, backgroundColor: palette.coralLight, borderRadius: 16, padding: 12 },
  draftHead: { fontFamily: font.extrabold, fontSize: 13, color: palette.coralDark },
  draftInput: {
    height: 44,
    paddingHorizontal: 12,
    borderRadius: radius.sm,
    backgroundColor: '#fff',
    fontFamily: font.bold,
    fontSize: 14,
    color: colors.ink,
  },
  placeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 7,
    paddingHorizontal: 11,
    borderRadius: 99,
    borderWidth: 1.5,
    borderColor: '#DCD9EA',
    backgroundColor: '#fff',
  },
  placeBtnText: { fontFamily: font.bold, fontSize: 12, color: colors.inkSoft },
});
