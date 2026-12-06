import { useEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, type Region } from 'react-native-maps';

import { Icon } from '@/components/icon';
import { font } from '@/lib/theme';

import { pinColors, type MapPin, type TripMapProps } from './trip-map.types';

/** Native map: Apple Maps on iOS, Google Maps on Android (react-native-maps). Web: trip-map.web.tsx */
export function TripMap({ pins, selectedId, onSelect, pinMode, onPick, fallbackCenter, fitKey, inset }: TripMapProps) {
  const ref = useRef<MapView>(null);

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

  return (
    <MapView
      ref={ref}
      style={StyleSheet.absoluteFill}
      initialRegion={regionFor(fallbackCenter ?? { lat: 16, lng: 106.5, zoom: 5 })}
      showsPointsOfInterests={false}
      onPress={(e) => {
        if (pinMode) onPick(e.nativeEvent.coordinate.latitude, e.nativeEvent.coordinate.longitude);
        else onSelect(null);
      }}>
      {pins.map((p) => (
        <Marker
          key={`${p.id}-${p.id === selectedId}-${!!p.visited_at}-${p.planCount}`}
          coordinate={{ latitude: p.lat, longitude: p.lng }}
          onPress={(e) => {
            e.stopPropagation();
            onSelect(p.id);
          }}
          tracksViewChanges={false}
          title={p.name}>
          <Pin p={p} selected={p.id === selectedId} />
        </Marker>
      ))}
    </MapView>
  );
}

function regionFor(c: { lat: number; lng: number; zoom: number }): Region {
  const delta = 360 / 2 ** c.zoom;
  return { latitude: c.lat, longitude: c.lng, latitudeDelta: delta, longitudeDelta: delta };
}

function Pin({ p, selected }: { p: MapPin; selected: boolean }) {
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
      {p.planCount ? (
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
    backgroundColor: '#12213A',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  badgeText: { color: '#fff', fontFamily: font.extrabold, fontSize: 10 },
});
