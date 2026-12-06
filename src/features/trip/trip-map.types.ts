import type { Place } from '@/lib/types';

export type MapPin = Place & { planCount: number };

export type TripMapProps = {
  pins: MapPin[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  pinMode: boolean;
  onPick: (lat: number, lng: number) => void;
  /** Where to look when there are no pins (e.g. the geocoded destination). */
  fallbackCenter: { lat: number; lng: number; zoom: number } | null;
  /** Bump to re-fit the map to all pins. */
  fitKey: number;
  /** Space covered by overlays, so the selected pin is centred in the visible part. */
  inset: { right: number; bottom: number };
};

export const pinColors = {
  visited: '#0B7A66',
  wish: '#E8492F',
  stay: '#6D3FD6',
};
