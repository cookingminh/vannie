import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut, SlideInDown, SlideInRight, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useFeedback } from '@/components/feedback';
import { Icon } from '@/components/icon';
import { Button, IconButton } from '@/components/ui';
import { deletePlacePhoto, searchPlaces, setPlaceVisited, uploadPlacePhoto, type GeoResult } from '@/lib/api';
import { CATEGORIES } from '@/lib/categories';
import { dayShort, dow, hhmm, whenLabel } from '@/lib/dates';
import { formatMoney, formatMoneyShort, friendlyError } from '@/lib/format';
import { colors, font, radius, shadow } from '@/lib/theme';
import type { PlacePhoto } from '@/lib/types';

import { useTrip } from './trip-context';
import { TripMap } from './trip-map';
import type { MapPin } from './trip-map.types';

type Filter = 'all' | 'visited' | 'wish' | 'stay' | 'planned';

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'Tất cả' },
  { key: 'visited', label: 'Đã đến' },
  { key: 'wish', label: 'Muốn đến' },
  { key: 'stay', label: 'Chỗ ở' },
  { key: 'planned', label: 'Có kế hoạch' },
];

const geoCache = new Map<string, { lat: number; lng: number; zoom: number } | null>();

export function MapTab() {
  const t = useTrip();
  const { toast } = useFeedback();
  const { width } = useWindowDimensions();
  const [mapH, setMapH] = useState(0);
  const insets = useSafeAreaInsets();
  const wide = width >= 900;
  const [filter, setFilter] = useState<Filter>('all');
  const [pinMode, setPinMode] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(t.focusPlaceId);
  const [fitKey, setFitKey] = useState(0);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GeoResult[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [fallback, setFallback] = useState(geoCache.get(t.trip.id) ?? null);

  // "Show on map" requests from other tabs and sheets.
  const [prevFocus, setPrevFocus] = useState(t.focusPlaceId);
  if (t.focusPlaceId !== prevFocus) {
    setPrevFocus(t.focusPlaceId);
    if (t.focusPlaceId) setSelectedId(t.focusPlaceId);
  }
  const { clearFocus, focusPlaceId } = t;
  useEffect(() => {
    if (focusPlaceId) clearFocus();
  }, [focusPlaceId, clearFocus]);

  // No pins yet: centre on the trip's destination.
  useEffect(() => {
    if (t.places.length || !t.trip.destination || geoCache.has(t.trip.id)) return;
    searchPlaces(t.trip.destination)
      .then((r) => {
        const c = r[0] ? { lat: r[0].lat, lng: r[0].lng, zoom: 12 } : null;
        geoCache.set(t.trip.id, c);
        setFallback(c);
      })
      .catch(() => {});
  }, [t.places.length, t.trip.destination, t.trip.id]);

  const planCount = useMemo(() => {
    const m = new Map<string, number>();
    for (const a of t.activities) if (a.place_id) m.set(a.place_id, (m.get(a.place_id) ?? 0) + 1);
    return m;
  }, [t.activities]);

  const all: MapPin[] = useMemo(
    () => t.places.map((p) => ({ ...p, planCount: planCount.get(p.id) ?? 0 })),
    [t.places, planCount],
  );
  const pins = all.filter((p) =>
    filter === 'all'
      ? true
      : filter === 'visited'
        ? !!p.visited_at
        : filter === 'wish'
          ? p.kind === 'spot' && !p.visited_at
          : filter === 'stay'
            ? p.kind === 'stay'
            : p.planCount > 0,
  );

  const firstFilter = useRef(true);
  useEffect(() => {
    if (firstFilter.current) {
      firstFilter.current = false;
      return;
    }
    setFitKey((k) => k + 1);
  }, [filter]);
  // Fit once the map has its first pins.
  const hadPins = useRef(false);
  useEffect(() => {
    if (!hadPins.current && pins.length) {
      hadPins.current = true;
      setFitKey((k) => k + 1);
    }
  }, [pins.length]);

  const selected = all.find((p) => p.id === selectedId) ?? null;
  const visited = all.filter((p) => p.visited_at).length;
  const stays = all.filter((p) => p.kind === 'stay').length;
  const near = selected ?? all[0] ?? (fallback ? { lat: fallback.lat, lng: fallback.lng } : undefined);

  async function runSearch() {
    if (!query.trim()) return;
    setSearching(true);
    try {
      setResults(await searchPlaces(query.trim(), near ? { lat: near.lat, lng: near.lng } : undefined));
    } catch (e) {
      toast(friendlyError(e), 'error');
    } finally {
      setSearching(false);
    }
  }

  // Phone: keep the map visible above the place card by tucking away search and filters.
  const compactTop = !wide && !!selected;
  const title = `Bản đồ ${(t.trip.destination ?? t.trip.name).split(',')[0]}`;

  return (
    <View style={{ flex: 1, overflow: 'hidden' }} onLayout={(e) => setMapH(e.nativeEvent.layout.height)}>
      <TripMap
        pins={pins}
        selectedId={selectedId}
        onSelect={setSelectedId}
        pinMode={pinMode}
        onPick={(lat, lng) => {
          setPinMode(false);
          t.openEditor({ kind: 'place', lat, lng });
        }}
        fallbackCenter={fallback}
        fitKey={fitKey}
        inset={{
          right: wide && selectedId ? 400 : 0,
          // Phone: the place card covers up to 55% at the bottom, the header card ~80px at the top.
          bottom: !wide && selectedId ? mapH * 0.55 - 80 : 0,
        }}
      />

      {/* Top overlay */}
      <View pointerEvents="box-none" style={[styles.top, wide && { right: 412 }]}>
        <Animated.View entering={FadeInDown.duration(300)} style={styles.headCard}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.headTitle} numberOfLines={1}>
              {title}
            </Text>
            <Text style={styles.headSub}>
              Đã đến {visited}/{all.length} · {stays} chỗ ở
            </Text>
          </View>
          {t.canEdit ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setPinMode((v) => !v);
                setSelectedId(null);
              }}
              style={[styles.pinBtn, pinMode && { backgroundColor: colors.accent }]}>
              <Icon name={pinMode ? 'x' : 'plus'} size={16} color={pinMode ? '#fff' : colors.ink} strokeWidth={2.4} />
              <Text style={[styles.pinBtnText, pinMode && { color: '#fff' }]}>{pinMode ? 'Huỷ' : 'Ghim'}</Text>
            </Pressable>
          ) : null}
        </Animated.View>

        {t.canEdit && !compactTop ? (
          <View style={styles.search}>
            <Icon name="search" size={18} color={colors.muted} />
            <TextInput
              value={query}
              onChangeText={(v) => {
                setQuery(v);
                if (!v) setResults(null);
              }}
              onSubmitEditing={runSearch}
              returnKeyType="search"
              placeholder="Tìm quán, khách sạn, điểm đến để ghim…"
              placeholderTextColor="#8E8BA8"
              accessibilityLabel="Tìm địa điểm"
              style={[styles.searchInput, Platform.OS === 'web' && ({ outlineStyle: 'none' } as object)]}
            />
            {searching ? <ActivityIndicator size="small" color={colors.ink} /> : null}
            {query && !searching ? (
              <Pressable accessibilityLabel="Tìm" onPress={runSearch} style={styles.searchGo}>
                <Icon name="arrowRight" size={16} color="#fff" strokeWidth={2.4} />
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {results ? (
          <Animated.View entering={FadeInDown.duration(200)} style={styles.results}>
            {results.length === 0 ? (
              <Text style={[styles.headSub, { padding: 12 }]}>
                Không thấy kết quả. Thử tên khác hoặc ghim trên bản đồ.
              </Text>
            ) : (
              results.map((r, i) => (
                <Pressable
                  key={`${r.lat},${r.lng},${i}`}
                  accessibilityRole="button"
                  onPress={() => {
                    setResults(null);
                    setQuery('');
                    t.openEditor({ kind: 'place', lat: r.lat, lng: r.lng, name: r.name, address: r.address });
                  }}
                  style={({ pressed }) => [
                    styles.resultRow,
                    i > 0 && styles.resultBorder,
                    pressed && { backgroundColor: colors.bg },
                  ]}>
                  <Icon name="mapPin" size={18} color={colors.accent} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.resultName} numberOfLines={1}>
                      {r.name}
                    </Text>
                    <Text style={styles.headSub} numberOfLines={1}>
                      {r.address}
                    </Text>
                  </View>
                  <Icon name="plus" size={18} color={colors.blue} />
                </Pressable>
              ))
            )}
          </Animated.View>
        ) : null}

        {compactTop ? null : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 6, paddingBottom: 6 }}>
            {FILTERS.map((f) => {
              const on = f.key === filter;
              return (
                <Pressable
                  key={f.key}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  onPress={() => setFilter(f.key)}
                  style={[styles.filter, on && { backgroundColor: colors.accent }]}>
                  <Text style={[styles.filterText, on && { color: '#fff' }]}>{f.label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}
        {pinMode ? (
          <Animated.View entering={ZoomIn} exiting={FadeOut} style={styles.hint}>
            <Text style={styles.hintText}>Chạm vào bản đồ để ghim địa điểm</Text>
          </Animated.View>
        ) : null}
      </View>

      {/* Bottom: selected place, or the list of places */}
      {selected ? (
        <PlaceCard
          key={selected.id}
          pin={selected}
          wide={wide}
          bottomInset={insets.bottom}
          onClose={() => setSelectedId(null)}
        />
      ) : all.length && !pinMode ? (
        <View pointerEvents="box-none" style={[styles.carouselWrap, wide && { right: 0 }]}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 10, paddingHorizontal: 16, paddingBottom: 16 }}>
            {pins.map((p, i) => (
              <Animated.View key={p.id} entering={FadeInDown.delay(i * 30)}>
                <Pressable accessibilityRole="button" onPress={() => setSelectedId(p.id)} style={styles.miniCard}>
                  <View
                    style={[
                      styles.miniIcon,
                      {
                        backgroundColor: p.kind === 'stay' ? '#EEEBFF' : p.visited_at ? '#DCF7EE' : '#FFE8E1',
                      },
                    ]}>
                    <Icon
                      name={p.kind === 'stay' ? 'catStay' : p.visited_at ? 'check' : 'heart'}
                      size={16}
                      color={p.kind === 'stay' ? '#5B3DF5' : p.visited_at ? colors.green : colors.accent}
                      strokeWidth={2.4}
                    />
                  </View>
                  <View style={{ maxWidth: 150 }}>
                    <Text style={styles.resultName} numberOfLines={1}>
                      {p.name}
                    </Text>
                    <Text style={styles.headSub} numberOfLines={1}>
                      {p.planCount
                        ? `${p.planCount} kế hoạch`
                        : p.visited_at
                          ? 'Đã đến'
                          : p.kind === 'stay'
                            ? 'Chỗ ở'
                            : 'Muốn đến'}
                    </Text>
                  </View>
                </Pressable>
              </Animated.View>
            ))}
          </ScrollView>
        </View>
      ) : null}

      {all.length === 0 && !pinMode ? (
        <Animated.View entering={FadeInDown.delay(200)} style={styles.emptyCard}>
          <Text style={styles.resultName}>Chưa có địa điểm nào</Text>
          <Text style={[styles.headSub, { lineHeight: 18 }]}>
            {t.canEdit
              ? 'Tìm tên quán, khách sạn ở ô trên, hoặc bấm “Ghim” rồi chạm vào bản đồ.'
              : 'Các thành viên khác chưa ghim địa điểm nào.'}
          </Text>
        </Animated.View>
      ) : null}
    </View>
  );
}

/* ------------------------------------------------------------------ selected place */

function PlaceCard({
  pin,
  wide,
  bottomInset,
  onClose,
}: {
  pin: MapPin;
  wide: boolean;
  bottomInset: number;
  onClose: () => void;
}) {
  const t = useTrip();
  const { toast } = useFeedback();
  const [uploading, setUploading] = useState(0);
  const [viewer, setViewer] = useState<number | null>(null);
  const plans = t.activities
    .filter((a) => a.place_id === pin.id)
    .sort((a, b) => (a.day + (a.start_time ?? '')).localeCompare(b.day + (b.start_time ?? '')));
  const photos = t.photos.filter((p) => p.place_id === pin.id);
  const planTotal = plans.reduce((s, a) => s + a.est_cost, 0);
  const stay = pin.kind === 'stay';
  const status = pin.visited_at
    ? { text: `${stay ? 'Đã nhận phòng' : 'Đã đến'} · ${whenLabel(pin.visited_at)}`, bg: '#DCF7EE', fg: '#0A5E47' }
    : stay
      ? { text: 'Chỗ ở', bg: '#EEEBFF', fg: '#4B2A9E' }
      : { text: 'Muốn đến', bg: '#FFE8E1', fg: '#A42E14' };

  async function toggleVisited() {
    try {
      await setPlaceVisited(pin.id, pin.visited_at ? null : new Date().toISOString());
      await t.reload();
      toast(pin.visited_at ? 'Đã bỏ đánh dấu' : `Đã đến ${pin.name}!`);
    } catch (e) {
      toast(friendlyError(e), 'error');
    }
  }

  async function addPhotos() {
    if (Platform.OS !== 'web') {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        toast('Cần quyền truy cập ảnh để thêm ảnh.', 'error');
        return;
      }
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: 10,
      quality: 0.8,
    });
    if (res.canceled || !res.assets.length) return;
    setUploading(res.assets.length);
    let ok = 0;
    for (const a of res.assets) {
      try {
        await uploadPlacePhoto(t.trip.id, pin.id, t.me, { uri: a.uri, mimeType: a.mimeType });
        ok++;
      } catch (e) {
        toast(friendlyError(e), 'error');
      }
      setUploading((n) => n - 1);
    }
    setUploading(0);
    await t.reload();
    if (ok) toast(`Đã thêm ${ok} ảnh`);
  }

  const content = (
    <ScrollView
      contentContainerStyle={{ gap: 12, padding: 16, paddingBottom: 16 + (wide ? 0 : bottomInset) }}
      showsVerticalScrollIndicator={false}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
        <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
          <Text style={styles.cardTitle}>{pin.name}</Text>
          <View style={[styles.tag, { backgroundColor: status.bg }]}>
            <Text style={[styles.tagText, { color: status.fg }]}>{status.text}</Text>
          </View>
        </View>
        {t.canEdit ? (
          <IconButton
            icon="edit"
            label="Sửa địa điểm"
            bg={colors.bg}
            size={36}
            onPress={() => t.openEditor({ kind: 'place', place: pin })}
          />
        ) : null}
        <IconButton icon="x" label="Đóng" bg={colors.bg} size={36} onPress={onClose} />
      </View>
      {pin.note || pin.address ? (
        <Text style={styles.note}>
          {pin.note}
          {pin.note && pin.address ? '\n' : ''}
          {pin.address ? `📍 ${pin.address}` : ''}
        </Text>
      ) : null}

      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <Text style={{ fontFamily: font.extrabold, fontSize: 13, color: colors.ink }}>Kế hoạch ở đây</Text>
          {plans.length ? <Text style={styles.headSub}>dự kiến {formatMoney(planTotal)}</Text> : null}
        </View>
        {plans.map((a) => {
          const act = t.actualByActivity.get(a.id);
          const c = CATEGORIES[a.category];
          return (
            <Pressable
              key={a.id}
              accessibilityRole="button"
              onPress={() => t.openEditor({ kind: 'activity', activity: a })}
              style={({ pressed }) => [styles.plan, { backgroundColor: c.bg }, pressed && { opacity: 0.85 }]}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                <Text style={styles.planWhen}>
                  {dow(a.day)} {dayShort(a.day)}
                  {a.start_time ? ` · ${hhmm(a.start_time)}${a.end_time ? `–${hhmm(a.end_time)}` : ''}` : ''}
                </Text>
                <Text
                  style={[
                    styles.planWhen,
                    { color: act != null ? (act > a.est_cost ? colors.red : colors.green) : '#7A5200' },
                  ]}>
                  {act != null
                    ? `Đã chi ${formatMoneyShort(act)}`
                    : a.est_cost
                      ? `Dự kiến ${formatMoneyShort(a.est_cost)}`
                      : 'Không tốn'}
                </Text>
              </View>
              <Text style={{ fontFamily: font.bold, fontSize: 14, color: colors.ink }}>{a.title}</Text>
              {a.note ? (
                <Text style={styles.headSub} numberOfLines={2}>
                  {a.note}
                </Text>
              ) : null}
            </Pressable>
          );
        })}
        {plans.length === 0 ? (
          <View style={styles.emptyPlans}>
            <Text style={[styles.headSub, { textAlign: 'center' }]}>
              Chưa có kế hoạch. Thêm giờ đi, chi phí và định làm gì nhé.
            </Text>
          </View>
        ) : null}
        {t.canEdit ? (
          <Button
            title="Lên kế hoạch ở đây"
            icon="plus"
            onPress={() => t.openEditor({ kind: 'activity', placeId: pin.id })}
          />
        ) : null}
      </View>

      {photos.length ? (
        <View style={styles.photos}>
          {photos.slice(0, 8).map((ph, i) => (
            <Animated.View key={ph.id} entering={ZoomIn.delay(i * 40)} style={styles.photoCell}>
              <Pressable
                accessibilityRole="imagebutton"
                accessibilityLabel={`Ảnh ${i + 1}`}
                onPress={() => setViewer(i)}
                style={{ flex: 1 }}>
                <Image
                  source={ph.url ? { uri: ph.url } : undefined}
                  style={{ flex: 1, borderRadius: 12 }}
                  contentFit="cover"
                  transition={200}
                />
                {i === 7 && photos.length > 8 ? (
                  <View style={styles.more}>
                    <Text style={{ color: '#fff', fontFamily: font.extrabold, fontSize: 15 }}>
                      +{photos.length - 7}
                    </Text>
                  </View>
                ) : null}
              </Pressable>
            </Animated.View>
          ))}
        </View>
      ) : null}

      {t.canEdit ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button
            title={
              pin.visited_at ? (stay ? 'Đã nhận phòng ✓' : 'Đã đến ✓') : stay ? 'Đã nhận phòng' : 'Đánh dấu đã đến'
            }
            kind={pin.visited_at ? 'secondary' : 'dark'}
            size="sm"
            style={{ flex: 1 }}
            onPress={toggleVisited}
          />
          <Button
            title={uploading ? `Đang tải ${uploading}…` : `Thêm ảnh (${photos.length})`}
            icon="camera"
            kind="secondary"
            size="sm"
            style={{ flex: 1 }}
            loading={uploading > 0}
            onPress={addPhotos}
          />
        </View>
      ) : null}
    </ScrollView>
  );

  return (
    <>
      {wide ? (
        <Animated.View entering={SlideInRight.springify().damping(22)} style={styles.sidePanel}>
          {content}
        </Animated.View>
      ) : (
        <Animated.View entering={SlideInDown.springify().damping(22)} style={styles.bottomCard}>
          {content}
        </Animated.View>
      )}
      {viewer != null ? <PhotoViewer photos={photos} index={viewer} setIndex={setViewer} placeName={pin.name} /> : null}
    </>
  );
}

function PhotoViewer({
  photos,
  index,
  setIndex,
  placeName,
}: {
  photos: PlacePhoto[];
  index: number;
  setIndex: (i: number | null) => void;
  placeName: string;
}) {
  const t = useTrip();
  const { toast, confirm } = useFeedback();
  const insets = useSafeAreaInsets();
  const ph = photos[index];
  if (!ph) return null;
  const canDelete = ph.uploaded_by === t.me || t.myRole === 'owner';

  async function remove() {
    const ok = await confirm({
      title: 'Xoá ảnh này?',
      message: 'Ảnh sẽ bị xoá với cả nhóm.',
      confirmLabel: 'Xoá',
      icon: 'trash',
    });
    if (!ok) return;
    try {
      await deletePlacePhoto(ph);
      await t.reload();
      toast('Đã xoá ảnh', 'info');
      setIndex(photos.length > 1 ? Math.max(0, index - 1) : null);
    } catch (e) {
      toast(friendlyError(e), 'error');
    }
  }

  return (
    <Modal transparent visible animationType="fade" onRequestClose={() => setIndex(null)}>
      <View style={[styles.viewer, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}>
        <View style={styles.viewerBar}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: '#fff', fontFamily: font.bold, fontSize: 15 }} numberOfLines={1}>
              {placeName}
            </Text>
            <Text style={{ color: colors.mutedOnDark, fontFamily: font.medium, fontSize: 12 }}>
              {index + 1}/{photos.length}
              {ph.uploaded_by ? ` · ${t.memberName(ph.uploaded_by)}` : ''} · {whenLabel(ph.created_at)}
            </Text>
          </View>
          {canDelete ? (
            <IconButton icon="trash" label="Xoá ảnh" color="#fff" bg="rgba(255,255,255,0.14)" onPress={remove} />
          ) : null}
          <IconButton icon="x" label="Đóng" color="#fff" bg="rgba(255,255,255,0.14)" onPress={() => setIndex(null)} />
        </View>
        <Animated.View key={ph.id} entering={FadeIn.duration(200)} style={{ flex: 1 }}>
          <Image source={ph.url ? { uri: ph.url } : undefined} style={{ flex: 1 }} contentFit="contain" />
        </Animated.View>
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 16 }}>
          <IconButton
            icon="arrowLeft"
            label="Ảnh trước"
            color="#fff"
            bg="rgba(255,255,255,0.14)"
            onPress={() => setIndex((index - 1 + photos.length) % photos.length)}
          />
          <IconButton
            icon="arrowRight"
            label="Ảnh sau"
            color="#fff"
            bg="rgba(255,255,255,0.14)"
            onPress={() => setIndex((index + 1) % photos.length)}
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  top: { position: 'absolute', top: 12, left: 12, right: 12, gap: 8 },
  headCard: {
    backgroundColor: '#fff',
    borderRadius: 18,
    paddingVertical: 12,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    boxShadow: '0 6px 20px rgba(28,24,56,0.12)',
  },
  headTitle: { fontFamily: font.extrabold, fontSize: 16, color: colors.ink },
  headSub: { fontFamily: font.medium, fontSize: 12, color: colors.muted },
  pinBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.bg,
    borderRadius: 12,
    minHeight: 40,
    paddingHorizontal: 12,
  },
  pinBtnText: { fontFamily: font.bold, fontSize: 13, color: colors.ink },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#fff',
    borderRadius: 14,
    paddingLeft: 12,
    paddingRight: 6,
    minHeight: 46,
    boxShadow: '0 4px 14px rgba(28,24,56,0.10)',
  },
  searchInput: { flex: 1, minWidth: 0, height: 44, fontFamily: font.medium, fontSize: 14, color: colors.ink },
  searchGo: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  results: { backgroundColor: '#fff', borderRadius: 14, overflow: 'hidden', ...shadow.raised },
  resultRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12 },
  resultBorder: { borderTopWidth: 1, borderTopColor: colors.line },
  resultName: { fontFamily: font.bold, fontSize: 14, color: colors.ink },
  filter: {
    borderRadius: 99,
    minHeight: 36,
    paddingHorizontal: 13,
    justifyContent: 'center',
    backgroundColor: '#fff',
    boxShadow: '0 2px 8px rgba(28,24,56,0.10)',
  },
  filterText: { fontFamily: font.bold, fontSize: 13, color: colors.ink },
  hint: {
    alignSelf: 'center',
    backgroundColor: colors.ink,
    borderRadius: 99,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  hintText: { color: '#fff', fontFamily: font.semibold, fontSize: 13 },
  carouselWrap: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  miniCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 10,
    paddingRight: 14,
    boxShadow: '0 6px 18px rgba(28,24,56,0.14)',
  },
  miniIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  emptyCard: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 16,
    backgroundColor: '#fff',
    borderRadius: 18,
    padding: 16,
    gap: 4,
    ...shadow.raised,
  },
  bottomCard: {
    position: 'absolute',
    left: 10,
    right: 10,
    bottom: 10,
    maxHeight: '55%',
    backgroundColor: '#fff',
    borderRadius: radius.xl,
    boxShadow: '0 12px 32px rgba(28,24,56,0.22)',
  },
  sidePanel: {
    position: 'absolute',
    top: 12,
    right: 12,
    bottom: 12,
    width: 388,
    backgroundColor: '#fff',
    borderRadius: radius.xl,
    boxShadow: '0 12px 32px rgba(28,24,56,0.22)',
  },
  cardTitle: { fontFamily: font.extrabold, fontSize: 18, color: colors.ink },
  tag: { alignSelf: 'flex-start', borderRadius: 99, paddingHorizontal: 10, paddingVertical: 4 },
  tagText: { fontFamily: font.bold, fontSize: 12 },
  note: { fontFamily: font.medium, fontSize: 13, color: colors.muted, lineHeight: 19 },
  plan: { borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, gap: 2 },
  planWhen: { fontFamily: font.bold, fontSize: 12, color: '#3B3660' },
  emptyPlans: {
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: '#D6D3E6',
    borderRadius: 12,
    padding: 12,
  },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  photoCell: { width: '23.5%', aspectRatio: 1, borderRadius: 12, overflow: 'hidden', backgroundColor: '#E8E6F2' },
  more: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(28,24,56,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
  },
  viewer: { flex: 1, backgroundColor: 'rgba(10,16,30,0.96)', paddingHorizontal: 16, gap: 12 },
  viewerBar: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
