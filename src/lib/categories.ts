import type { IconName } from '@/components/icon';

import { palette } from './theme';
import type { Category } from './types';

export type CategoryInfo = { key: Category; name: string; color: string; bg: string; icon: IconName };

// "Hè rực rỡ" category colours (Brand page): text/icon colour and soft background.
export const CATEGORIES: Record<Category, CategoryInfo> = {
  go: { key: 'go', name: 'Đi lại', color: '#0B63B0', bg: '#E2F2FF', icon: 'catGo' },
  stay: { key: 'stay', name: 'Chỗ ở', color: '#4326D9', bg: '#EEEBFF', icon: 'catStay' },
  eat: { key: 'eat', name: 'Ăn uống', color: '#C2391C', bg: '#FFE8E1', icon: 'catEat' },
  play: { key: 'play', name: 'Vui chơi', color: '#0A7A5C', bg: '#DCF7EE', icon: 'catPlay' },
  shop: { key: 'shop', name: 'Mua sắm', color: '#8A5C00', bg: '#FFF5D6', icon: 'catShop' },
  other: { key: 'other', name: 'Khác', color: '#5C5A78', bg: '#EFE7DB', icon: 'catOther' },
};

/** Brighter category colours for fills (the CATEGORIES colours are tuned for text). */
export const CATEGORY_VIVID: Record<Category, string> = {
  go: palette.sky,
  stay: palette.purple,
  eat: palette.coral,
  play: palette.mint,
  shop: palette.sun,
  other: '#9C99B5',
};

export const CATEGORY_ORDER: Category[] = ['go', 'stay', 'eat', 'play', 'shop', 'other'];

/** Traffic-light colour for a spent/planned ratio. */
export function ratioTone(r: number): string {
  if (r > 1) return '#C2391C';
  if (r > 0.85) return '#7A5200';
  return '#0A7A5C';
}

export function ratioBar(r: number, base: string): string {
  if (r > 1) return '#FF6B4A';
  if (r > 0.85) return '#FFC93C';
  return base;
}

// Words people actually type when logging on the go, without diacritics so "ca phe" matches too.
const HINTS: [Category, string[]][] = [
  ['go', ['taxi', 'grab', 'xang', 'xe', 've may bay', 'bay ', 'tau', 'bus', 'gui xe', 'phi cau', 'be ', 'xanh sm', 'thue xe']],
  ['stay', ['phong', 'khach san', 'homestay', 'resort', 'hostel', 'villa', 'airbnb', 'nha nghi']],
  [
    'eat',
    ['an', 'com', 'pho', 'bun', 'banh', 'che', 'ca phe', 'cafe', 'coffee', 'tra', 'nuoc', 'kem', 'lau', 'nuong',
      'bia', 'sua', 'quan', 'xoi', 'mi ', 'hai san', 'oc', 'snack', 'trai cay', 'nhau'],
  ],
  ['play', ['ve ', 'tour', 'vao cong', 'cong vien', 'thac', 'karaoke', 'massage', 'spa', 'bar', 'show', 'tro choi', 'cap treo', 'thue do']],
  ['shop', ['mua', 'qua', 'dac san', 'cho ', 'sieu thi', 'ao', 'non', 'dep', 'luu niem', 'my pham']],
];

/** Lower case without Vietnamese diacritics, for forgiving search. */
export const foldVi = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd');

/** Best guess of a category from what was bought, or null when nothing fits. */
export function guessCategory(title: string): Category | null {
  const t = ` ${foldVi(title).replace(/[^a-z0-9]+/g, ' ').trim()} `;
  if (t.trim().length < 2) return null;
  for (const [cat, words] of HINTS) if (words.some((w) => t.includes(` ${w.trim()} `))) return cat;
  return null;
}
