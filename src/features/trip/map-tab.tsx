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
  View,
} from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut, SlideInDown, SlideInRight, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useFeedback } from '@/components/feedback';
import { Icon, type IconName } from '@/components/icon';
import { Button, IconButton } from '@/components/ui';
import {
  deletePlacePhoto,
  reversePlace,
  savePlace,
  searchPlaces,
  setPlaceVisited,
  uploadPlacePhoto,
  type GeoResult,
} from '@/lib/api';
import { distanceM, formatDistance } from '@/lib/geo';
import { CATEGORIES } from '@/lib/categories';
import { dayShort, dow, hhmm, whenLabel } from '@/lib/dates';
import { formatMoney, formatMoneyShort, friendlyError } from '@/lib/format';
import { colors, font, radius, shadow } from '@/lib/theme';
import type { PlacePhoto } from '@/lib/types';

import { activitiesOn, useTrip } from './trip-context';
import { TripMap } from './trip-map';
import type { MapHighlight, MapPin, MapPreview } from './trip-map.types';

type Filter = 'all' | 'visited' | 'wish' | 'stay' | 'planned';

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'Tất cả' },
  { key: 'visited', label: 'Đã đến' },
  { key: 'wish', label: 'Muốn đến' },
  { key: 'stay', label: 'Chỗ ở' },
  { key: 'planned', label: 'Có kế hoạch' },
];

const EXPLORE: { label: string; q: string; icon: IconName }[] = [
  { label: 'Quán ăn', q: 'restaurant', icon: 'catEat' },
  { label: 'Cà phê', q: 'cafe', icon: 'coffee' },
  { label: 'Khách sạn', q: 'hotel', icon: 'catStay' },
  { label: 'Tham quan', q: 'attraction', icon: 'camera2' },
  { label: 'Chợ', q: 'market', icon: 'catShop' },
];

/** Within this distance a search result counts as a place that is already pinned. */
const SAME_PLACE_M = 80;

const geoCache = new Map<string, { lat: number; lng: number; zoom: number } | null>();

export function MapTab({ onCollapse }: { onCollapse?: () => void } = {}) {
  const t = useTrip();
  const { toast } = useFeedback();
  const [box, setBox] = useState({ w: 0, h: 0 });
  const mapH = box.h;
  const insets = useSafeAreaInsets();
  // Based on the map's own width: next to the plan it is narrower than the window.
  const wide = box.w >= 860;
  const [filter, setFilter] = useState<Filter>('all');
  const [pinMode, setPinMode] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(t.focusPlaceId);
  const [fitKey, setFitKey] = useState(0);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GeoResult[] | null>(null);
  const [resultsLabel, setResultsLabel] = useState('');
  const [listOpen, setListOpen] = useState(false);
  const [draft, setDraft] = useState<GeoResult | null>(null);
  const [searching, setSearching] = useState(false);
  const view = useRef<[number, number, number, number] | null>(null);
  const searchSeq = useRef(0);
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
    searchPlaces(t.trip.destination, {})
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

  // The day picked on the calendar: its stops in order plus where we sleep that night.
  const focusDay = t.focusDay && t.days.includes(t.focusDay) ? t.focusDay : null;
  const highlight: MapHighlight | null = useMemo(() => {
    if (!focusDay) return null;
    const acts = activitiesOn(t.activities, focusDay);
    const ordered = [...acts.filter((a) => a.start_time), ...acts.filter((a) => !a.start_time)];
    const route: string[] = [];
    for (const a of ordered) if (a.place_id && route[route.length - 1] !== a.place_id) route.push(a.place_id);
    const isStay = (id: string | null) => !!id && t.places.some((p) => p.id === id && p.kind === 'stay');
    // Tonight's bed: a stay used that day, else the last one used before it, else every stay.
    const lastStay = [...t.activities]
      .filter((a) => a.day <= focusDay && isStay(a.place_id))
      .sort((a, b) => (a.day + (a.start_time ?? '')).localeCompare(b.day + (b.start_time ?? '')))
      .pop();
    const stays = lastStay ? [lastStay.place_id!] : t.places.filter((p) => p.kind === 'stay').map((p) => p.id);
    return { key: focusDay, route, ids: [...new Set([...route, ...stays])] };
  }, [focusDay, t.activities, t.places]);
  const dayIndex = focusDay ? t.days.indexOf(focusDay) : -1;
  const stopCount = highlight ? highlight.route.length : 0;

  const selected = all.find((p) => p.id === selectedId) ?? null;
  const [savedId, setSavedId] = useState<string | null>(null);
  const visited = all.filter((p) => p.visited_at).length;
  const stays = all.filter((p) => p.kind === 'stay').length;
  const near = selected ?? all[0] ?? (fallback ? { lat: fallback.lat, lng: fallback.lng } : undefined);

  // Where distances are measured from: the first place to stay, else the trip's centre.
  const home = all.find((p) => p.kind === 'stay') ?? null;
  const ref = home ?? near ?? null;

  async function runSearch(q: string, explore?: { label: string }) {
    const seq = ++searchSeq.current;
    setSearching(true);
    setListOpen(true);
    try {
      const box = view.current ?? undefined;
      const r = await searchPlaces(q, {
        near: near ? { lat: near.lat, lng: near.lng } : undefined,
        box,
        // Keyword searches ("cafe") only make sense inside the area on screen.
        bounded: !!explore && !!box,
      });
      if (seq !== searchSeq.current) return;
      // "Cafes here": nearest first. Name searches keep the search engine's relevance order.
      setResults(explore && ref ? [...r].sort((a, b) => distanceM(ref, a) - distanceM(ref, b)) : r);
      setResultsLabel(explore ? `${explore.label} trong khu vực này` : `Kết quả cho “${q}”`);
      setDraft(null);
      setSelectedId(null);
    } catch (e) {
      if (seq === searchSeq.current) toast(friendlyError(e), 'error');
    } finally {
      if (seq === searchSeq.current) setSearching(false);
    }
  }

  // Search as you type.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    const id = setTimeout(() => runSearch(q), 550);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  function clearSearch() {
    searchSeq.current++;
    setQuery('');
    setResults(null);
    setDraft(null);
    setListOpen(false);
    setSearching(false);
  }

  function pickResult(r: GeoResult) {
    setDraft(r);
    setSelectedId(null);
    setListOpen(false);
  }

  function dropPin(lat: number, lng: number) {
    setPinMode(false);
    setSelectedId(null);
    setListOpen(false);
    const d: GeoResult = { id: 'drop', name: 'Điểm bạn chọn', address: '', lat, lng, type: '', kind: 'spot' };
    setDraft(d);
    reversePlace(lat, lng).then((r) =>
      setDraft((cur) =>
        cur && cur.id === 'drop' && cur.lat === lat && cur.lng === lng
          ? { ...cur, name: r?.name ?? 'Điểm bạn chọn', address: r?.address ?? '' }
          : cur,
      ),
    );
  }

  const existingNear = (g: { lat: number; lng: number }) => all.find((p) => distanceM(p, g) <= SAME_PLACE_M) ?? null;

  const previews: MapPreview[] = [
    ...(results ?? []).map((r, i) => ({ id: r.id, lat: r.lat, lng: r.lng, name: r.name, n: i + 1 })),
    ...(draft?.id === 'drop' ? [{ id: 'drop', lat: draft.lat, lng: draft.lng, name: draft.name, n: null }] : []),
  ];

  // Phone: keep the map visible above the place card by tucking away search and filters.
  const compactTop = !wide && (!!selected || !!draft);
  const title = `Bản đồ ${(t.trip.destination ?? t.trip.name).split(',')[0]}`;

  return (
    <View
      style={{ flex: 1, overflow: 'hidden' }}
      onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      <TripMap
        highlight={highlight}
        pins={pins}
        selectedId={selectedId}
        onSelect={(id) => {
          setSelectedId(id);
          setDraft(null);
          setListOpen(false);
        }}
        pinMode={pinMode}
        onPick={dropPin}
        previews={previews}
        previewId={draft?.id ?? null}
        onPreview={(id) => {
          const r = results?.find((x) => x.id === id);
          if (r) pickResult(r);
        }}
        onViewChange={(b) => {
          view.current = b;
        }}
        fallbackCenter={fallback}
        fitKey={fitKey}
        inset={{
          right: wide && (selectedId || draft) ? 400 : 0,
          // Phone: the place card covers up to 55% at the bottom, the header card ~80px at the top.
          bottom: !wide && selectedId ? mapH * 0.55 - 80 : !wide && draft ? mapH * 0.4 - 80 : 0,
        }}
      />

      {/* Top overlay */}
      <View pointerEvents="box-none" style={[styles.top, wide && { right: undefined, width: 420 }]}>
        <Animated.View entering={FadeInDown.duration(300)} style={styles.headCard}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.headTitle} numberOfLines={1}>
              {title}
            </Text>
            <Text style={styles.headSub} numberOfLines={1}>
              {focusDay
                ? `Ngày ${dayIndex + 1} · ${dow(focusDay)} ${dayShort(focusDay)} · ${stopCount} điểm dừng`
                : `Đã đến ${visited}/${all.length} · ${stays} chỗ ở`}
            </Text>
          </View>
          {t.canEdit ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setPinMode((v) => !v);
                setSelectedId(null);
                setDraft(null);
                setListOpen(false);
              }}
              style={[styles.pinBtn, pinMode && { backgroundColor: colors.accent }]}>
              <Icon name={pinMode ? 'x' : 'plus'} size={16} color={pinMode ? '#fff' : colors.ink} strokeWidth={2.4} />
              <Text style={[styles.pinBtnText, pinMode && { color: '#fff' }]}>{pinMode ? 'Huỷ' : 'Ghim'}</Text>
            </Pressable>
          ) : null}
          {onCollapse ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Thu gọn bản đồ"
              onPress={onCollapse}
              style={({ hovered }) => [styles.foldBtn, hovered && { backgroundColor: '#EFEAE2' }]}>
              <Icon name="chevronRight" size={18} color={colors.ink} strokeWidth={2.4} />
            </Pressable>
          ) : null}
        </Animated.View>

        {t.days.length && !compactTop && !(listOpen && t.canEdit) ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 6, paddingRight: 8 }}>
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ selected: !focusDay }}
              onPress={() => t.setFocusDay(null)}
              style={[styles.dayChip, !focusDay && styles.dayChipOn]}>
              <Icon name="mapPin" size={13} color={!focusDay ? '#fff' : colors.inkSoft} strokeWidth={2.4} />
              <Text style={[styles.dayChipText, !focusDay && { color: '#fff' }]}>Mọi ngày</Text>
            </Pressable>
            {t.days.map((d, i) => {
              const on = d === focusDay;
              return (
                <Pressable
                  key={d}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`Ngày ${i + 1}, ${dayShort(d)}`}
                  onPress={() => {
                    t.setFocusDay(on ? null : d);
                    setSelectedId(null);
                  }}
                  style={[styles.dayChip, on && styles.dayChipOn]}>
                  <Text style={[styles.dayChipText, on && { color: '#fff' }]}>Ngày {i + 1}</Text>
                  <Text style={[styles.dayChipSub, on && { color: '#E4DEFF' }]}>{dayShort(d)}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        {t.canEdit && !compactTop ? (
          <View style={[styles.search, listOpen && styles.searchOpen]}>
            <Icon name="search" size={18} color={listOpen ? colors.accent : colors.muted} />
            <TextInput
              value={query}
              onChangeText={(v) => {
                setQuery(v);
                setListOpen(true);
                if (!v.trim()) {
                  setResults(null);
                  setDraft(null);
                }
              }}
              onFocus={() => setListOpen(true)}
              onSubmitEditing={() => query.trim() && runSearch(query.trim())}
              returnKeyType="search"
              placeholder="Tìm quán, khách sạn, điểm đến…"
              placeholderTextColor="#8E8BA8"
              accessibilityLabel="Tìm địa điểm"
              style={[styles.searchInput, Platform.OS === 'web' && ({ outlineStyle: 'none' } as object)]}
            />
            {searching ? <ActivityIndicator size="small" color={colors.accent} /> : null}
            {(query || results) && !searching ? (
              <Pressable accessibilityLabel="Xoá tìm kiếm" onPress={clearSearch} hitSlop={8} style={styles.searchClear}>
                <Icon name="x" size={14} color={colors.muted} strokeWidth={2.6} />
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {t.canEdit && listOpen && !compactTop ? (
          <Animated.View entering={FadeInDown.duration(180)} style={styles.results}>
            {!results && !query.trim() ? (
              <View style={{ padding: 12, gap: 10 }}>
                <Text style={styles.resultsHead}>Khám phá trong khu vực đang xem</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {EXPLORE.map((e) => (
                    <Pressable
                      key={e.q}
                      accessibilityRole="button"
                      onPress={() => runSearch(e.q, e)}
                      style={({ pressed }) => [styles.exploreChip, pressed && { backgroundColor: '#E4DEFF' }]}>
                      <Icon name={e.icon} size={15} color={colors.accent} />
                      <Text style={styles.exploreText}>{e.label}</Text>
                    </Pressable>
                  ))}
                </View>
                <Text style={[styles.headSub, { lineHeight: 18 }]}>
                  Hoặc gõ tên chỗ cần tìm. Mẹo: bấm “Ghim” rồi chạm lên bản đồ để thả ghim ở bất kỳ đâu.
                </Text>
              </View>
            ) : results ? (
              <>
                <View style={styles.resultsTop}>
                  <Text style={styles.resultsHead} numberOfLines={1}>
                    {resultsLabel}
                  </Text>
                  <Pressable accessibilityRole="button" onPress={() => setListOpen(false)} hitSlop={8}>
                    <Text style={styles.resultsHide}>{results.length ? 'Xem trên bản đồ' : 'Đóng'}</Text>
                  </Pressable>
                </View>
                {results.length === 0 ? (
                  <Text style={[styles.headSub, { paddingHorizontal: 12, paddingBottom: 12, lineHeight: 18 }]}>
                    Không thấy kết quả. Thử tên khác, kéo bản đồ sang khu khác, hoặc bấm “Ghim” để tự thả ghim.
                  </Text>
                ) : (
                  <ScrollView style={{ maxHeight: wide ? 360 : 300 }} keyboardShouldPersistTaps="handled">
                    {results.map((r, i) => {
                      const ex = existingNear(r);
                      return (
                        <Pressable
                          key={r.id}
                          accessibilityRole="button"
                          onPress={() => pickResult(r)}
                          style={({ pressed }) => [
                            styles.resultRow,
                            styles.resultBorder,
                            pressed && { backgroundColor: colors.bg },
                          ]}>
                          <View style={styles.resultNum}>
                            <Text style={styles.resultNumText}>{i + 1}</Text>
                          </View>
                          <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                            <Text style={styles.resultName} numberOfLines={1}>
                              {r.name}
                            </Text>
                            <Text style={styles.headSub} numberOfLines={1}>
                              {[
                                r.type,
                                ref
                                  ? `cách ${home ? home.name : 'trung tâm'} ${formatDistance(distanceM(ref, r))}`
                                  : null,
                              ]
                                .filter(Boolean)
                                .join(' · ') || r.address}
                            </Text>
                          </View>
                          {ex ? (
                            <View style={styles.pinnedTag}>
                              <Icon name="check" size={12} color={colors.green} strokeWidth={3} />
                              <Text style={styles.pinnedText}>Đã ghim</Text>
                            </View>
                          ) : (
                            <Icon name="chevronRight" size={18} color={colors.muted} />
                          )}
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                )}
              </>
            ) : (
              <Text style={[styles.headSub, { padding: 12 }]}>Đang tìm…</Text>
            )}
          </Animated.View>
        ) : null}

        {listOpen && t.canEdit && !compactTop ? null : results && results.length && !draft && !compactTop ? (
          <Pressable accessibilityRole="button" onPress={() => setListOpen(true)} style={styles.resultsPill}>
            <Icon name="list" size={14} color={colors.accent} />
            <Text style={styles.resultsPillText}>{results.length} kết quả · xem danh sách</Text>
          </Pressable>
        ) : null}

        {compactTop || (listOpen && t.canEdit) ? null : (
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

      {/* Bottom: unsaved place, selected place, or the list of places */}
      {draft ? (
        <DraftCard
          key={draft.id + draft.name}
          draft={draft}
          wide={wide}
          bottomInset={insets.bottom}
          existing={existingNear(draft)}
          from={ref ? { name: home ? home.name : 'trung tâm', m: distanceM(ref, draft) } : null}
          onClose={() => setDraft(null)}
          onShowExisting={(id) => {
            setDraft(null);
            setSelectedId(id);
          }}
          onSaved={(id) => {
            clearSearch();
            setSelectedId(id);
            setSavedId(id);
          }}
        />
      ) : selected ? (
        <PlaceCard
          key={selected.id}
          pin={selected}
          wide={wide}
          bottomInset={insets.bottom}
          justSaved={savedId === selected.id}
          onClose={() => {
            setSelectedId(null);
            setSavedId(null);
          }}
        />
      ) : all.length && !pinMode && !(listOpen && t.canEdit) ? (
        <View pointerEvents="box-none" style={[styles.carouselWrap, wide && { right: 0 }]}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 10, paddingHorizontal: 16, paddingBottom: 16, paddingTop: 8 }}>
            {(highlight
              ? [
                  ...highlight.ids.map((id) => pins.find((p) => p.id === id)).filter((p): p is MapPin => !!p),
                  ...pins.filter((p) => !highlight.ids.includes(p.id)),
                ]
              : pins
            ).map((p, i) => (
              <Animated.View key={p.id} entering={FadeInDown.delay(i * 30)}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setSelectedId(p.id)}
                  style={[styles.miniCard, highlight && !highlight.ids.includes(p.id) && { opacity: 0.55 }]}>
                  {highlight && highlight.route.includes(p.id) ? (
                    <View style={styles.miniOrder}>
                      <Text style={styles.miniOrderText}>{highlight.route.indexOf(p.id) + 1}</Text>
                    </View>
                  ) : null}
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

/* ------------------------------------------------------------------ unsaved place */

function DraftCard({
  draft,
  wide,
  bottomInset,
  existing,
  from,
  onClose,
  onShowExisting,
  onSaved,
}: {
  draft: GeoResult;
  wide: boolean;
  bottomInset: number;
  existing: MapPin | null;
  from: { name: string; m: number } | null;
  onClose: () => void;
  onShowExisting: (id: string) => void;
  onSaved: (id: string) => void;
}) {
  const t = useTrip();
  const { toast } = useFeedback();
  const [saving, setSaving] = useState<null | 'spot' | 'stay'>(null);
  const dropped = draft.id === 'drop';

  async function pin(kind: 'spot' | 'stay') {
    setSaving(kind);
    try {
      const id = await savePlace(t.trip.id, null, {
        name: draft.name,
        kind,
        lat: draft.lat,
        lng: draft.lng,
        address: draft.address || null,
        note: null,
      });
      await t.reload();
      toast(kind === 'stay' ? `Đã thêm chỗ ở “${draft.name}”` : `Đã ghim “${draft.name}”`);
      onSaved(id);
    } catch (e) {
      toast(friendlyError(e), 'error');
      setSaving(null);
    }
  }

  const content = (
    <View style={{ gap: 12, padding: 16, paddingBottom: 16 + (wide ? 0 : bottomInset) }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
        <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
          <View style={[styles.tag, { backgroundColor: '#FFE8E1' }]}>
            <Icon name={dropped ? 'mapPin' : 'search'} size={12} color="#A42E14" strokeWidth={2.6} />
            <Text style={[styles.tagText, { color: '#A42E14' }]}>
              {dropped ? 'Điểm bạn chọn' : draft.type || 'Kết quả tìm kiếm'}
            </Text>
          </View>
          <Text style={styles.cardTitle} numberOfLines={2}>
            {draft.name}
          </Text>
          {draft.address ? (
            <Text style={styles.headSub} numberOfLines={2}>
              {draft.address}
            </Text>
          ) : dropped ? (
            <Text style={styles.headSub}>Đang tìm địa chỉ…</Text>
          ) : null}
          {from ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Icon name="route" size={14} color={colors.accent} />
              <Text style={[styles.headSub, { color: colors.ink, fontFamily: font.semibold }]}>
                Cách {from.name} {formatDistance(from.m)}
              </Text>
            </View>
          ) : null}
        </View>
        <IconButton icon="x" label="Đóng" size={36} bg={colors.bg} onPress={onClose} />
      </View>

      {existing ? (
        <View style={styles.existing}>
          <Icon name="check" size={16} color={colors.green} strokeWidth={2.8} />
          <Text style={[styles.headSub, { flex: 1, color: '#0A5E47' }]}>
            Đã có trên bản đồ: <Text style={{ fontFamily: font.bold }}>{existing.name}</Text>
          </Text>
          <Button title="Xem" size="sm" kind="secondary" onPress={() => onShowExisting(existing.id)} />
        </View>
      ) : t.canEdit ? (
        <>
          <Text style={styles.cardLabel}>Ghim vào chuyến đi như…</Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {(
              [
                ['spot', 'Muốn đến', 'heart', '#FFE8E1', '#C2391C'],
                ['stay', 'Chỗ ở', 'catStay', '#EEEBFF', '#4326D9'],
              ] as const
            ).map(([k, label, icon, bg, fg]) => {
              const suggested = draft.kind === k;
              return (
                <Pressable
                  key={k}
                  accessibilityRole="button"
                  accessibilityLabel={`Ghim là ${label}`}
                  disabled={!!saving}
                  onPress={() => pin(k)}
                  style={({ pressed }) => [
                    styles.pinChoice,
                    { backgroundColor: bg, borderColor: suggested ? fg : 'transparent' },
                    pressed && { transform: [{ scale: 0.97 }] },
                  ]}>
                  {saving === k ? (
                    <ActivityIndicator color={fg} />
                  ) : (
                    <Icon name={icon} size={20} color={fg} strokeWidth={2.4} />
                  )}
                  <Text style={[styles.pinChoiceText, { color: fg }]}>{label}</Text>
                  {suggested ? <Text style={[styles.pinChoiceHint, { color: fg }]}>Gợi ý</Text> : null}
                </Pressable>
              );
            })}
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              t.openEditor({
                kind: 'place',
                lat: draft.lat,
                lng: draft.lng,
                name: draft.name,
                address: draft.address,
                placeKind: draft.kind,
              })
            }
            style={{ alignSelf: 'center', paddingVertical: 4 }}>
            <Text style={styles.linkText}>Sửa tên, thêm ghi chú trước khi ghim</Text>
          </Pressable>
        </>
      ) : (
        <Text style={styles.headSub}>Bạn đang ở chế độ chỉ xem nên không ghim được.</Text>
      )}
    </View>
  );

  return wide ? (
    <Animated.View entering={SlideInRight.springify().damping(22)} style={styles.sidePanel}>
      {content}
    </Animated.View>
  ) : (
    <Animated.View entering={SlideInDown.springify().damping(22)} style={styles.bottomCard}>
      {content}
    </Animated.View>
  );
}

/* ------------------------------------------------------------------ selected place */

function PlaceCard({
  pin,
  wide,
  bottomInset,
  justSaved,
  onClose,
}: {
  pin: MapPin;
  wide: boolean;
  bottomInset: number;
  justSaved?: boolean;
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
  const focusIdx = t.focusDay ? t.days.indexOf(t.focusDay) : -1;
  const addLabel = focusIdx >= 0 ? `Thêm vào lịch Ngày ${focusIdx + 1}` : 'Thêm vào lịch trình';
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
      {justSaved ? (
        <View style={styles.saved}>
          <Icon name="check" size={16} color={colors.green} strokeWidth={3} />
          <Text style={[styles.headSub, { flex: 1, color: '#0A5E47', fontFamily: font.semibold }]}>
            Đã thêm vào bản đồ của chuyến. Xếp nó vào lịch trình luôn nhé?
          </Text>
        </View>
      ) : null}
      {t.canEdit ? (
        <Button
          title={addLabel}
          icon="calendar"
          kind="coral"
          onPress={() => t.openEditor({ kind: 'activity', placeId: pin.id, day: t.focusDay ?? undefined })}
        />
      ) : null}
      {pin.note || pin.address ? (
        <Text style={styles.note}>
          {pin.note}
          {pin.note && pin.address ? '\n' : ''}
          {pin.address ? `📍 ${pin.address}` : ''}
        </Text>
      ) : null}

      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <Text style={{ fontFamily: font.extrabold, fontSize: 13, color: colors.ink }}>Trong lịch trình</Text>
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
              Chưa có trong lịch trình. Bấm “{addLabel}” để chọn ngày giờ.
            </Text>
          </View>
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
  foldBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F6F2EC',
  },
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
  searchOpen: { boxShadow: '0 0 0 2px #5B3DF5, 0 6px 18px rgba(28,24,56,0.12)' },
  searchClear: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  results: { backgroundColor: '#fff', borderRadius: 16, overflow: 'hidden', ...shadow.raised },
  resultsTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 8,
  },
  resultsHead: { fontFamily: font.extrabold, fontSize: 12, color: colors.muted, letterSpacing: 0.3, flexShrink: 1 },
  resultsHide: { fontFamily: font.bold, fontSize: 13, color: colors.accent },
  resultNum: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: '#FF6B4A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultNumText: { fontFamily: font.extrabold, fontSize: 12, color: '#FF6B4A' },
  pinnedTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#DCF7EE',
    borderRadius: 99,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  pinnedText: { fontFamily: font.bold, fontSize: 11, color: '#0A5E47' },
  exploreChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EEEBFF',
    borderRadius: 99,
    paddingHorizontal: 12,
    minHeight: 36,
  },
  exploreText: { fontFamily: font.bold, fontSize: 13, color: '#4326D9' },
  resultsPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#fff',
    borderRadius: 99,
    paddingHorizontal: 12,
    minHeight: 34,
    boxShadow: '0 4px 14px rgba(28,24,56,0.10)',
  },
  resultsPillText: { fontFamily: font.bold, fontSize: 12, color: colors.ink },
  existing: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#DCF7EE',
    borderRadius: 14,
    padding: 10,
  },
  cardLabel: { fontFamily: font.bold, fontSize: 13, color: colors.muted },
  linkText: { fontFamily: font.bold, fontSize: 13, color: colors.accent },
  pinChoice: {
    flex: 1,
    borderRadius: 18,
    borderWidth: 2,
    paddingVertical: 14,
    alignItems: 'center',
    gap: 4,
  },
  pinChoiceText: { fontFamily: font.extrabold, fontSize: 14 },
  pinChoiceHint: { fontFamily: font.semibold, fontSize: 11, opacity: 0.8 },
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
  dayChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 34,
    paddingHorizontal: 11,
    borderRadius: 99,
    backgroundColor: '#fff',
    ...shadow.card,
  },
  dayChipOn: { backgroundColor: '#5B3DF5', boxShadow: '0 6px 14px rgba(91,61,245,0.35)' },
  dayChipText: { fontFamily: font.extrabold, fontSize: 12, color: colors.ink },
  dayChipSub: { fontFamily: font.semibold, fontSize: 11, color: colors.muted },
  miniOrder: {
    position: 'absolute',
    top: -6,
    left: -6,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#5B3DF5',
    borderWidth: 2,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  miniOrderText: { fontFamily: font.extrabold, fontSize: 10, color: '#fff' },
  saved: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#DCF7EE',
    borderRadius: 14,
    padding: 10,
  },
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
    maxHeight: '96%',
    width: 388,
    overflow: 'hidden',
    backgroundColor: '#fff',
    borderRadius: radius.xl,
    boxShadow: '0 12px 32px rgba(28,24,56,0.22)',
  },
  cardTitle: { fontFamily: font.extrabold, fontSize: 18, color: colors.ink },
  tag: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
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
