import './leaflet.css';

import L from 'leaflet';
import { useEffect, useRef } from 'react';
import { View } from 'react-native';

import { pinColors, type MapPin, type MapPreview, type TripMapProps } from './trip-map.types';

const ICONS = {
  check:
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg>',
  heart:
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="#FF6B4A"><path d="M12 21s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.6-7 10-7 10z"/></svg>',
  bed: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 19V6M3 14h18v5M21 19v-5a3 3 0 0 0-3-3h-7v3M7 11h.01"/></svg>',
};

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function pinHtml(p: MapPin, selected: boolean, index: number, pop: boolean, dim: boolean, order: number | null) {
  const stay = p.kind === 'stay';
  const visited = !!p.visited_at;
  const size = selected ? 40 : 30;
  const bg = stay ? pinColors.stay : visited ? pinColors.visited : '#fff';
  const bd = stay || visited ? '#fff' : pinColors.wish;
  const radius = stay ? '10px' : '50%';
  const icon = stay ? ICONS.bed : visited ? ICONS.check : ICONS.heart;
  const badge = order
    ? `<span style="position:absolute;top:-2px;right:-2px;min-width:20px;height:20px;border-radius:99px;background:${pinColors.route};border:2px solid #fff;color:#fff;font:800 11px/16px system-ui;text-align:center;padding:0 3px;box-sizing:border-box;box-shadow:0 2px 6px rgba(91,61,245,.4)">${order}</span>`
    : p.planCount && !dim
      ? `<span style="position:absolute;top:0;right:0;min-width:16px;height:16px;border-radius:99px;background:#1C1838;color:#fff;font:800 10px/16px system-ui;text-align:center;padding:0 3px;box-sizing:border-box">${p.planCount}</span>`
      : '';
  const label = selected
    ? `<span style="position:absolute;top:46px;left:50%;transform:translateX(-50%);white-space:nowrap;background:#1C1838;color:#fff;font:700 12px system-ui;padding:4px 9px;border-radius:99px;box-shadow:0 4px 12px rgba(28,24,56,.25)">${escapeHtml(p.name)}</span>`
    : '';
  const pulse = selected ? 'animation:vpulse 1.6s infinite;' : '';
  const anim = pop ? `animation:vpop .45s ${index * 0.04}s both;` : '';
  const fade = dim ? 'opacity:.32;filter:grayscale(.85);transform:scale(.82);' : '';
  return `<div class="vpin" style="position:relative;width:44px;height:44px;display:flex;align-items:center;justify-content:center;transition:opacity .3s,filter .3s,transform .3s;${anim}${fade}">
    <div style="width:${size}px;height:${size}px;border-radius:${radius};background:${bg};border:3px solid ${bd};box-sizing:border-box;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 10px rgba(28,24,56,.28);transition:width .25s,height .25s;${pulse}">${icon}</div>${badge}${label}</div>`;
}

function previewHtml(p: MapPreview, selected: boolean) {
  const c = pinColors.preview;
  const label = selected
    ? `<span style="position:absolute;top:40px;left:50%;transform:translateX(-50%);white-space:nowrap;background:${c};color:#fff;font:700 12px system-ui;padding:4px 9px;border-radius:99px;box-shadow:0 4px 12px rgba(255,107,74,.35)">${escapeHtml(p.name)}</span>`
    : '';
  if (p.n == null) {
    // Dropped pin: a teardrop marker standing on the point.
    return `<div style="position:relative;width:44px;height:44px;animation:vdrop .45s cubic-bezier(.2,.9,.3,1.3) both">
      <svg width="34" height="42" viewBox="0 0 34 42" style="position:absolute;left:5px;top:-20px;filter:drop-shadow(0 4px 6px rgba(28,24,56,.3))"><path d="M17 41C17 41 32 26 32 16A15 15 0 0 0 2 16C2 26 17 41 17 41Z" fill="${c}" stroke="#fff" stroke-width="3"/><circle cx="17" cy="16" r="5" fill="#fff"/></svg>
      <span style="position:absolute;left:18px;top:19px;width:8px;height:8px;border-radius:50%;background:rgba(28,24,56,.25)"></span>${label}</div>`;
  }
  const size = selected ? 34 : 26;
  return `<div style="position:relative;width:44px;height:44px;display:flex;align-items:center;justify-content:center;animation:vpop .35s both">
    <div style="width:${size}px;height:${size}px;border-radius:50%;background:${selected ? c : '#fff'};border:2.5px solid ${c};box-sizing:border-box;display:flex;align-items:center;justify-content:center;color:${selected ? '#fff' : c};font:800 12px system-ui;box-shadow:0 3px 8px rgba(28,24,56,.22);transition:all .2s">${p.n}</div>${label}</div>`;
}

/*
 * Base map. The standard OpenStreetMap tiles draw another country's claims
 * (labels and boundaries) over Hoàng Sa and Trường Sa. So:
 * - Esri's street map is the base everywhere: it has no such claims.
 * - OSM (Vietnamese street names, better local detail) is laid on top only
 *   from zoom 8 and only outside the South China Sea.
 * - Our own labels name both archipelagos as Vietnam's.
 */
const OSM_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ESRI_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}';
/** Everything but a box over the South China Sea (about 4°N–19.5°N, 109.8°E–118.5°E). */
const OSM_AREAS: [[number, number], [number, number]][] = [
  [
    [-85, -180],
    [85, 109.8],
  ],
  [
    [19.5, -180],
    [85, 180],
  ],
  [
    [-85, 118.5],
    [85, 180],
  ],
  [
    [-85, -180],
    [4, 180],
  ],
];
const VN_ISLANDS: { name: string; at: [number, number] }[] = [
  { name: 'Quần đảo Hoàng Sa (Việt Nam)', at: [16.45, 112.1] },
  { name: 'Quần đảo Trường Sa (Việt Nam)', at: [9.9, 114.3] },
];

function addBaseLayers(map: L.Map) {
  L.tileLayer(ESRI_URL, {
    maxZoom: 19,
    maxNativeZoom: 18,
    className: 'vannie-tiles',
    attribution: 'Tiles © Esri',
  }).addTo(map);
  OSM_AREAS.forEach((bounds, i) =>
    L.tileLayer(OSM_URL, {
      minZoom: 8,
      maxZoom: 19,
      bounds,
      className: 'vannie-tiles',
      attribution: i === 0 ? '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' : undefined,
    }).addTo(map),
  );
  const labels = L.layerGroup(
    VN_ISLANDS.map((x) =>
      L.marker(x.at, {
        interactive: false,
        keyboard: false,
        icon: L.divIcon({
          className: '',
          iconSize: [0, 0],
          html: `<span class="vannie-island">${escapeHtml(x.name)}</span>`,
        }),
      }),
    ),
  );
  const sync = () => {
    const z = map.getZoom();
    if (z >= 4 && z <= 12) labels.addTo(map);
    else labels.remove();
  };
  map.on('zoomend', sync);
  sync();
}

const STYLE_ID = 'vannie-map-style';
function ensureStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const s = document.createElement('style');
  s.id = STYLE_ID;
  s.textContent = `
  @keyframes vdrop { from { transform: translateY(-24px); opacity: 0 } to { transform: none; opacity: 1 } }
  @keyframes vpop { from { transform: scale(.3); opacity: 0 } to { transform: scale(1); opacity: 1 } }
  @keyframes vpulse { 0% { box-shadow: 0 0 0 0 rgba(232,73,47,.45) } 70% { box-shadow: 0 0 0 14px rgba(232,73,47,0) } 100% { box-shadow: 0 0 0 0 rgba(232,73,47,0) } }
  .vannie-map .leaflet-div-icon { background: none; border: 0; }
  .vannie-map .vannie-island { position: absolute; transform: translate(-50%, -50%); white-space: nowrap; font: 700 12px system-ui; color: #0B63B0; text-shadow: 0 0 3px #fff, 0 0 3px #fff, 0 0 3px #fff; pointer-events: none; }
  .vannie-map .vannie-tiles { filter: saturate(0.7) brightness(1.04) contrast(0.95); }
  .vannie-map .leaflet-bottom.leaflet-right { margin-bottom: 84px; }
  .vannie-map.compact .leaflet-bottom.leaflet-right { margin-bottom: 0; }
  .vannie-map.compact .leaflet-control-zoom { display: none; }
  .vannie-map.pinmode, .vannie-map.pinmode .leaflet-interactive { cursor: crosshair !important; }
  .vannie-map .leaflet-control-attribution { font-size: 10px; border-radius: 8px 0 0 0; }
  .vannie-map .leaflet-control-zoom { border: 0 !important; box-shadow: 0 6px 20px rgba(28,24,56,.15) !important; border-radius: 12px !important; overflow: hidden; }
  .vannie-map .leaflet-control-zoom a { width: 36px !important; height: 36px !important; line-height: 36px !important; color: #1C1838 !important; }
  `;
  document.head.appendChild(s);
}

/** Web map: Leaflet with OpenStreetMap tiles, softened to match the app's palette. */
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
  compact,
}: TripMapProps) {
  const hostRef = useRef<HTMLElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const previewLayerRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const drawn = useRef(false);
  const cb = useRef({ onSelect, onPick, pinMode, onPreview, onViewChange });
  useEffect(() => {
    cb.current = { onSelect, onPick, pinMode, onPreview, onViewChange };
  });

  // Create the map once.
  useEffect(() => {
    const el = hostRef.current;
    if (!el || mapRef.current) return;
    ensureStyles();
    el.classList.add('vannie-map');
    const map = L.map(el, { zoomControl: false, attributionControl: true }).setView([16, 106.5], 5);
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    addBaseLayers(map);
    map.on('click', (e: L.LeafletMouseEvent) => {
      if (cb.current.pinMode) cb.current.onPick(e.latlng.lat, e.latlng.lng);
      else cb.current.onSelect(null);
    });
    routeLayerRef.current = L.layerGroup().addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    previewLayerRef.current = L.layerGroup().addTo(map);
    map.on('moveend', () => {
      const b = map.getBounds();
      cb.current.onViewChange?.([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]);
    });
    mapRef.current = map;
    // Skip resizes while detached: Leaflet throws if it measures a map that is going away.
    const ro = new ResizeObserver(() => {
      if (mapRef.current === map && el.isConnected && el.clientWidth > 0) map.invalidateSize();
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      // Stop any fly/zoom animation first, or its next frame runs against a removed map.
      map.stop();
      map.off();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const el = hostRef.current;
    el?.classList.toggle('pinmode', pinMode);
  }, [pinMode]);

  useEffect(() => {
    hostRef.current?.classList.toggle('compact', !!compact);
  }, [compact]);

  // Draw pins.
  useEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;
    layer.clearLayers();
    // Pop the pins in only the first time; later redraws (selection, focus) stay still.
    const pop = !drawn.current && pins.length > 0;
    if (pins.length) drawn.current = true;
    const lit = highlight ? new Set(highlight.ids) : null;
    pins.forEach((p, i) => {
      const sel = p.id === selectedId;
      const dim = !!lit && !lit.has(p.id) && !sel;
      const order = highlight ? highlight.route.indexOf(p.id) + 1 || null : null;
      const m = L.marker([p.lat, p.lng], {
        icon: L.divIcon({
          html: pinHtml(p, sel, i, pop, dim, order),
          className: '',
          iconSize: [44, 44],
          iconAnchor: [22, 22],
        }),
        zIndexOffset: sel ? 1000 : dim ? -500 : lit ? 500 : p.kind === 'stay' ? 100 : 0,
        keyboard: true,
        title: p.name,
      });
      m.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        cb.current.onSelect(p.id);
      });
      m.addTo(layer);
    });
  }, [pins, selectedId, highlight]);

  // The focused day's route: a dashed line through its stops in order.
  useEffect(() => {
    const layer = routeLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!highlight) return;
    const pts = highlight.route
      .map((id) => pins.find((p) => p.id === id))
      .filter((p): p is MapPin => !!p)
      .map((p) => [p.lat, p.lng] as [number, number]);
    if (pts.length < 2) return;
    L.polyline(pts, { color: '#fff', weight: 7, opacity: 0.9, interactive: false }).addTo(layer);
    L.polyline(pts, {
      color: pinColors.route,
      weight: 3.5,
      opacity: 0.9,
      dashArray: '2 9',
      lineCap: 'round',
      interactive: false,
    }).addTo(layer);
  }, [pins, highlight]);

  // Frame the focused day; going back to "all days" frames every pin again.
  const hlKey = highlight?.key ?? '';
  const hlSeen = useRef(hlKey);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || hlSeen.current === hlKey) return;
    hlSeen.current = hlKey;
    const set = highlight ? new Set(highlight.ids) : null;
    const list = set ? pins.filter((p) => set.has(p.id)) : pins;
    if (!list.length) return;
    const b = L.latLngBounds(list.map((p) => [p.lat, p.lng] as [number, number]));
    map.flyToBounds(b, {
      paddingTopLeft: [70, 150],
      paddingBottomRight: [70 + inset.right, 90 + inset.bottom],
      maxZoom: 15,
      duration: 0.7,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hlKey]);

  // Draw unsaved previews (search results, dropped pin) above the saved pins.
  useEffect(() => {
    const layer = previewLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    previews.forEach((p) => {
      const sel = p.id === previewId;
      const m = L.marker([p.lat, p.lng], {
        icon: L.divIcon({ html: previewHtml(p, sel), className: '', iconSize: [44, 44], iconAnchor: [22, 22] }),
        zIndexOffset: sel ? 3000 : 2000,
        keyboard: true,
        title: p.name,
      });
      m.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        cb.current.onPreview(p.id);
      });
      m.addTo(layer);
    });
  }, [previews, previewId]);

  // Show all search results at once when a new set arrives.
  const previewKey = previews
    .filter((p) => p.n != null)
    .map((p) => p.id)
    .join(',');
  useEffect(() => {
    const map = mapRef.current;
    const list = previews.filter((p) => p.n != null);
    if (!map || !list.length) return;
    const b = L.latLngBounds(list.map((p) => [p.lat, p.lng] as [number, number]));
    map.fitBounds(b, { paddingTopLeft: [60, 200], paddingBottomRight: [60 + inset.right, 120], maxZoom: 16 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewKey]);

  // Fly to the chosen preview.
  useEffect(() => {
    const map = mapRef.current;
    const p = previews.find((x) => x.id === previewId);
    if (!map || !p) return;
    const z = Math.max(map.getZoom(), 15);
    const pt = map.project([p.lat, p.lng], z).add([inset.right / 2, inset.bottom / 2]);
    map.flyTo(map.unproject(pt, z), z, { duration: 0.6 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewId]);

  // Fit to all pins (first load, filter changes, explicit refit).
  const fitted = useRef(false);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (pins.length) {
      const b = L.latLngBounds(pins.map((p) => [p.lat, p.lng] as [number, number]));
      map.fitBounds(b, { padding: [70, 70], maxZoom: 15, animate: fitted.current });
      fitted.current = true;
    } else if (fallbackCenter) {
      map.setView([fallbackCenter.lat, fallbackCenter.lng], fallbackCenter.zoom);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey, fallbackCenter]);

  // Fly to the selected pin.
  useEffect(() => {
    const map = mapRef.current;
    const p = pins.find((x) => x.id === selectedId);
    if (!map || !p) return;
    const z = Math.max(map.getZoom(), 14);
    // Shift the target so the pin lands in the middle of the part not covered by the place card.
    const pt = map.project([p.lat, p.lng], z).add([inset.right / 2, inset.bottom / 2]);
    map.flyTo(map.unproject(pt, z), z, { duration: 0.6 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  return (
    <View
      ref={hostRef as never}
      style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#E4EDE0' }}
    />
  );
}
