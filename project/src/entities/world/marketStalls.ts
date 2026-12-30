import type { MapPoint } from './coordinates';

// Stable catalogue keys. The emblem is recognisable even without the awning colour.
export const stalls = [
  { code: 'classic-wood', name: 'Деревообработка', roof: '#36804b', icon: 'classic-log' },
  { code: 'classic-stone', name: 'Камень', roof: '#767b81', icon: 'classic-stone' },
  { code: 'world-cultivation', name: 'Продукты', roof: '#bb4828', icon: 'world-carrot' },
  { code: 'classic-alchemy', name: 'Алхимия', roof: '#8445a0', icon: 'classic-potion' },
  { code: 'classic-metal', name: 'Металл', roof: '#b97327', icon: 'classic-ingot' },
  { code: 'classic-textile', name: 'Ткачество', roof: '#3276ad', icon: 'classic-cloth' },
];
export type Stall = typeof stalls[number];

// Deal one of each before repeating, in fixed row order across the four quadrants.
export function marketSites(free: (p: MapPoint) => boolean) {
  const sites = new Map<string, Stall>();
  for (const y of [-2, -1, 1, 2]) for (const x of [-2, -1, 1, 2]) {
    if (free({ x, y })) sites.set(x + ',' + y, stalls[sites.size % stalls.length]);
  }
  return sites;
}
