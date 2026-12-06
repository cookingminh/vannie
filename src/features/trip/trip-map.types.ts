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
  /** Search results and dropped points that are not saved yet. */
  previews: MapPreview[];
  previewId: string | null;
  onPreview: (id: string) => void;
  /** Visible area as [west, south, east, north], reported after the map stops moving. */
  onViewChange?: (box: [number, number, number, number]) => void;
  /**
   * The day in focus: its places stand out, the rest fade. `route` is the
   * day's stops in visiting order (numbered and joined by a line); `ids` also
   * holds the night's stay. Null shows every pin as usual.
   */
  highlight?: MapHighlight | null;
  /** A small embedded map (e.g. inside a form): tighter controls. */
  compact?: boolean;
};

export type MapHighlight = { key: string; route: string[]; ids: string[] };

export type MapPreview = {
  id: string;
  lat: number;
  lng: number;
  name: string;
  /** Number shown on the marker (search results); null for a dropped pin. */
  n: number | null;
};

export const pinColors = {
  visited: '#0A7A5C',
  wish: '#FF6B4A',
  preview: '#FF6B4A',
  stay: '#5B3DF5',
  route: '#5B3DF5',
};
