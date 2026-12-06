import { useEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, Polyline, type Region } from 'react-native-maps';

import { Icon } from '@/components/icon';
import { font } from '@/lib/theme';

import { pinColors, type MapPin, type TripMapProps } from './trip-map.types';

/** Native map: Apple Maps on iOS, Google Maps on Android (react-native-maps). Web: trip-map.web.tsx */
export function TripMap({
  pins,
  selectedId,
  onSelect,
  pinMode,
  onPick,
  fallbackCenter,
  fitKey,
  inset,
  previews,
  previewId,
  onPreview,
  onViewChange,
  highlight,
}: TripMapProps) {
  const ref = useRef<MapView>(null);
  const lit = highlight ? new Set(highlight.ids) : null;
  const route = (highlight?.route ?? [])
    .map((id) => pins.find((p) => p.id === id))
    .filter((p): p is MapPin => !!p)
    .map((p) => ({ latitude: p.lat, longitude: p.lng }));

  const hlKey = highlight?.key ?? '';
  const hlSeen = useRef(hlKey);
  useEffect(() => {
    if (hlSeen.current === hlKey) return;
    hlSeen.current = hlKey;
    const list = lit ? pins.filter((p) => lit.has(p.id)) : pins;
    if (list.length)
      ref.current?.fitToCoordinates(
        list.map((p) => ({ latitude: p.lat, longitude: p.lng })),
        { edgePadding: { top: 180, right: 60, bottom: 220, left: 60 }, animated: true },
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hlKey]);

  useEffect(() => {
    if (pins.length) {
      ref.current?.fitToCoordinates(
        pins.map((p) => ({ latitude: p.lat, longitude: p.lng })),
        { edgePadding: { top: 160, right: 60, bottom: 220, left: 60 }, animated: true },
      );
    } else if (fallbackCenter) {
      ref.current?.animateToRegion(regionFor(fallbackCenter), 400);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey, fallbackCenter]);

  useEffect(() => {
    const p = pins.find((x) => x.id === selectedId);
    // Roughly centre the pin in the part of the map above the place card.
    const shift = inset.bottom ? 0.009 : 0;
    if (p)
      ref.current?.animateToRegion(
        { latitude: p.lat - shift, longitude: p.lng, latitudeDelta: 0.03, longitudeDelta: 0.03 },
        500,
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  useEffect(() => {
    const p = previews.find((x) => x.id === previewId);
    const shift = inset.bottom ? 0.006 : 0;
    if (p)
      ref.current?.animateToRegion(
        { latitude: p.lat - shift, longitude: p.lng, latitudeDelta: 0.02, longitudeDelta: 0.02 },
        500,
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewId]);

  const previewKey = previews
    .filter((p) => p.n != null)
    .map((p) => p.id)
    .join(',');
  useEffect(() => {
    const list = previews.filter((p) => p.n != null);
    if (list.length)
      ref.current?.fitToCoordinates(
        list.map((p) => ({ latitude: p.lat, longitude: p.lng })),
        { edgePadding: { top: 220, right: 60, bottom: 160, left: 60 }, animated: true },
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewKey]);

  return (
    <MapView
      ref={ref}
      style={StyleSheet.absoluteFill}
      initialRegion={regionFor(fallbackCenter ?? { lat: 16, lng: 106.5, zoom: 5 })}
      showsPointsOfInterests={false}
      onRegionChangeComplete={(r) =>
        onViewChange?.([
          r.longitude - r.longitudeDelta / 2,
          r.latitude - r.latitudeDelta / 2,
          r.longitude + r.longitudeDelta / 2,
          r.latitude + r.latitudeDelta / 2,
        ])
      }
      onPress={(e) => {
        if (pinMode) onPick(e.nativeEvent.coordinate.latitude, e.nativeEvent.coordinate.longitude);
        else onSelect(null);
      }}>
      {route.length > 1 ? (
        <Polyline coordinates={route} strokeColor={pinColors.route} strokeWidth={3} lineDashPattern={[2, 8]} />
      ) : null}
      {pins.map((p) => {
        const sel = p.id === selectedId;
        const dim = !!lit && !lit.has(p.id) && !sel;
        const order = highlight ? highlight.route.indexOf(p.id) + 1 || null : null;
        return (
          <Marker
            key={`${p.id}-${sel}-${!!p.visited_at}-${p.planCount}-${dim}-${order}`}
            coordinate={{ latitude: p.lat, longitude: p.lng }}
            onPress={(e) => {
              e.stopPropagation();
              onSelect(p.id);
            }}
            tracksViewChanges={false}
            zIndex={sel ? 1000 : dim ? 0 : 500}
            opacity={dim ? 0.35 : 1}
            title={p.name}>
            <Pin p={p} selected={sel} order={order} dim={dim} />
          </Marker>
        );
      })}
      {previews.map((p) => {
        const sel = p.id === previewId;
        return (
          <Marker
            key={`pv-${p.id}-${sel}`}
            coordinate={{ latitude: p.lat, longitude: p.lng }}
            onPress={(e) => {
              e.stopPropagation();
              onPreview(p.id);
            }}
            tracksViewChanges={false}
            zIndex={sel ? 3000 : 2000}
            title={p.name}>
            <View
              style={[
                styles.preview,
                sel && { width: 34, height: 34, backgroundColor: pinColors.preview },
                p.n == null && { backgroundColor: pinColors.preview },
              ]}>
              {p.n != null ? (
                <Text style={[styles.previewText, sel && { color: '#fff' }]}>{p.n}</Text>
              ) : (
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#fff' }} />
              )}
            </View>
          </Marker>
        );
      })}
    </MapView>
  );
}

function regionFor(c: { lat: number; lng: number; zoom: number }): Region {
  const delta = 360 / 2 ** c.zoom;
  return { latitude: c.lat, longitude: c.lng, latitudeDelta: delta, longitudeDelta: delta };
}

function Pin({ p, selected, order, dim }: { p: MapPin; selected: boolean; order: number | null; dim: boolean }) {
  const stay = p.kind === 'stay';
  const visited = !!p.visited_at;
  const size = selected ? 40 : 30;
  return (
    <View style={{ width: 46, height: 46, alignItems: 'center', justifyContent: 'center' }}>
      <View
        style={{
          width: size,
          height: size,
          borderRadius: stay ? 10 : size / 2,
          backgroundColor: stay ? pinColors.stay : visited ? pinColors.visited : '#fff',
          borderWidth: 3,
          borderColor: stay || visited ? '#fff' : pinColors.wish,
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        <Icon
          name={stay ? 'catStay' : visited ? 'check' : 'heart'}
          size={14}
          color={stay || visited ? '#fff' : pinColors.wish}
          strokeWidth={3}
        />
      </View>
      {order ? (
        <View style={[styles.badge, { backgroundColor: pinColors.route, minWidth: 20, height: 20, borderRadius: 10 }]}>
          <Text style={styles.badgeText}>{order}</Text>
        </View>
      ) : p.planCount && !dim ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{p.planCount}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    position: 'absolute',
    top: 0,
    right: 0,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#1C1838',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  badgeText: { color: '#fff', fontFamily: font.extrabold, fontSize: 10 },
  preview: {
    width: 26,
    height: 26,
    borderRadius: 17,
    backgroundColor: '#fff',
    borderWidth: 2.5,
    borderColor: pinColors.preview,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewText: { color: pinColors.preview, fontFamily: font.extrabold, fontSize: 12 },
});
