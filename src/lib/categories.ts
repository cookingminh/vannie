import type { IconName } from '@/components/icon';

import type { Category } from './types';

export type CategoryInfo = { key: Category; name: string; color: string; bg: string; icon: IconName };

// Colours from the mockup.
export const CATEGORIES: Record<Category, CategoryInfo> = {
  go: { key: 'go', name: 'Đi lại', color: '#1F4FD8', bg: '#E3ECFD', icon: 'catGo' },
  stay: { key: 'stay', name: 'Chỗ ở', color: '#6D3FD6', bg: '#ECE5FB', icon: 'catStay' },
  eat: { key: 'eat', name: 'Ăn uống', color: '#C2410C', bg: '#FDE8DC', icon: 'catEat' },
  play: { key: 'play', name: 'Vui chơi', color: '#0B7A66', bg: '#DDF5EC', icon: 'catPlay' },
  shop: { key: 'shop', name: 'Mua sắm', color: '#B8326F', bg: '#FBE3EE', icon: 'catShop' },
  other: { key: 'other', name: 'Khác', color: '#5B6577', bg: '#EDF0F5', icon: 'catOther' },
};

export const CATEGORY_ORDER: Category[] = ['go', 'stay', 'eat', 'play', 'shop', 'other'];

/** Traffic-light colour for a spent/planned ratio. */
export function ratioTone(r: number): string {
  if (r > 1) return '#C2281C';
  if (r > 0.85) return '#B45309';
  return '#0B7A66';
}

export function ratioBar(r: number, base: string): string {
  if (r > 1) return '#E0452C';
  if (r > 0.85) return '#E59A1A';
  return base;
}
