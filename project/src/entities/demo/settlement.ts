import type { WorldScreen } from '@/entities/world/types';

export function settlementId(value: unknown): number | null {
  if (value === undefined) return null;
  if (typeof value !== 'string' || !/^[1-9]\d{0,9}$/.test(value) || Number(value) > 2147483647) {
    throw new Error('Invalid map id');
  }
  return Number(value);
}

// The normal home screen may focus on a room, a house or a campsite.
export function homeSettlement(screen: WorldScreen) {
  const nav = screen.navigation;
  const town = nav?.breadcrumbs.find(node => node.type === 'SETTLEMENT');
  return town && town.id !== nav?.node.id ? town.id : null;
}
