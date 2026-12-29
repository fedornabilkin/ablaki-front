import { describe, expect, it } from 'vitest';
import { itemArt } from '../src/entities/craft/itemArt';

describe('catalog artwork', () => {
  it('uses a distinct tile for each item regardless of its slot, recipe or legacy icon', () => {
    expect(itemArt.size).toBe(58);
    expect(new Set([...itemArt.values()].map(tile => tile.sheet + tile.position)).size).toBe(58);
    expect(itemArt.get('classic-log')).toMatchObject({ sheet: 'materials', position: '0% 0%' });
    expect(itemArt.get('classic-anvil')?.sheet).toBe('workshop');
    expect(itemArt.get('classic-bed')).not.toEqual(itemArt.get('classic-anvil'));
    expect(itemArt.get('world-carrot')?.sheet).toBe('supplies');
    for (const code of ['', '42', 'bed', '__proto__', 'unknown']) expect(itemArt.has(code)).toBe(false);
  });
});
