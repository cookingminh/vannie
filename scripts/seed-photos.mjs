// Uploads generated demo photos for visited places in the LOCAL demo data.
// Runs after `supabase db reset` (see `npm run db:reset`). Signs in as the demo users,
// so it goes through the same storage + RLS rules as the app.
import { createClient } from '@supabase/supabase-js';
import { deflateSync } from 'node:zlib';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? 'http://127.0.0.1:55321';
const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
if (!key) throw new Error('Missing EXPO_PUBLIC_SUPABASE_ANON_KEY');
if (!/127\.0\.0\.1|localhost/.test(url)) throw new Error('Only runs against a local Supabase');

// ------------------------------------------------------------------ tiny PNG encoder
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};
function png(w, h, pixel) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const [r, g, b] = pixel(x, y);
      const o = y * (w * 3 + 1) + 1 + x * 3;
      raw[o] = r;
      raw[o + 1] = g;
      raw[o + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ------------------------------------------------------------------ landscape "photos"
const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const palettes = [
  { skyTop: '#F7B267', skyBottom: '#FCE3C0', sun: '#FFF4D6', far: '#7A8FB3', near: '#3E5C76', water: '#9CC3E0' }, // sunset
  { skyTop: '#7FB3E8', skyBottom: '#DCEBFA', sun: '#FFFFFF', far: '#8DB596', near: '#3F7D58', water: '#76B1D8' }, // pine hills
  { skyTop: '#C9D6E8', skyBottom: '#F2F5FA', sun: '#FFFFFF', far: '#A3B7A0', near: '#5E8C61', water: '#B7D3E6' }, // misty morning
  { skyTop: '#2B3A67', skyBottom: '#E56B6F', sun: '#FFD6A5', far: '#4A4E69', near: '#22223B', water: '#6D597A' }, // dusk
  { skyTop: '#5DA9E9', skyBottom: '#BFE3F8', sun: '#FFFBE6', far: '#E9C46A', near: '#2A9D8F', water: '#48B5C4' }, // beach
  { skyTop: '#B5838D', skyBottom: '#FFCDB2', sun: '#FFF1E6', far: '#6D6875', near: '#3D405B', water: '#E5989B' }, // lantern town
];

function photo(seed) {
  const p = palettes[seed % palettes.length];
  const [skyTop, skyBottom, sun, far, near, water] = [p.skyTop, p.skyBottom, p.sun, p.far, p.near, p.water].map(hex);
  const w = 640;
  const h = 480;
  const sunX = 140 + ((seed * 97) % 360);
  const sunY = 120 + ((seed * 53) % 80);
  const phase = seed * 1.7;
  const lake = seed % 2 === 0;
  return png(w, h, (x, y) => {
    const farY = 250 + 28 * Math.sin(x / 70 + phase) + 14 * Math.sin(x / 23 + phase * 2);
    const nearY = 330 + 34 * Math.sin(x / 95 + phase * 0.5) + 10 * Math.sin(x / 31);
    if (lake && y > 400) return mix(water, [255, 255, 255], 0.12 * Math.sin(y / 3 + x / 40) + 0.12);
    if (y > nearY) return mix(near, [0, 0, 0], Math.min(0.35, (y - nearY) / 500));
    if (y > farY) return mix(far, skyBottom, 0.15);
    const d = Math.hypot(x - sunX, y - sunY);
    if (d < 38) return sun;
    const glow = Math.max(0, 1 - d / 160) * 0.35;
    return mix(mix(skyTop, skyBottom, y / farY), sun, glow);
  });
}

// ------------------------------------------------------------------ upload
const people = {
  minh: 'minh@demo.test',
  lan: 'lan@demo.test',
  huy: 'huy@demo.test',
};
const place = (n) => `c0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const DALAT = 'a0000000-0000-4000-8000-000000000001';
const HOIAN = 'a0000000-0000-4000-8000-000000000003';

// [trip, place, how many, uploaded by]
const plan = [
  [DALAT, place(1), 3, 'minh'],
  [DALAT, place(2), 5, 'lan'],
  [DALAT, place(3), 4, 'huy'],
  [DALAT, place(4), 6, 'minh'],
  [DALAT, place(9), 2, 'lan'],
  [HOIAN, place(31), 4, 'minh'],
  [HOIAN, place(32), 2, 'huy'],
  [HOIAN, place(33), 3, 'huy'],
  [HOIAN, place(34), 2, 'huy'],
  [HOIAN, place(35), 2, 'minh'],
];

const clients = {};
async function as(who) {
  if (clients[who]) return clients[who];
  const c = createClient(url, key, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email: people[who], password: 'demo1234' });
  if (error) throw error;
  return (clients[who] = c);
}

let seed = 0;
let count = 0;
for (const [trip, placeId, n, who] of plan) {
  const c = await as(who);
  for (let i = 0; i < n; i++) {
    const path = `${trip}/${placeId}/demo-${i + 1}.png`;
    const { error: upErr } = await c.storage
      .from('trip-photos')
      .upload(path, photo(seed++), { contentType: 'image/png', upsert: true });
    if (upErr) throw new Error(`${path}: ${upErr.message}`);
    const { error } = await c.from('place_photos').insert({ trip_id: trip, place_id: placeId, path });
    if (error && !/duplicate/i.test(error.message)) throw new Error(`${path}: ${error.message}`);
    count++;
  }
}
console.log(`Uploaded ${count} demo photos`);
