import { expect, it } from 'vitest';
import { describeAttention, workPercent } from '../src/entities/world/mapSignals';
import { objectArt, court } from '../src/entities/world/mapArt';
import { buildingFact } from '../src/entities/world/activityRegistry';
import type { WorldNode } from '../src/entities/world/types';

it('keeps task progress separate from durability and leaves completed plates clear', () => {
  const node = { status: 'active', type: 'BUILDING',
    details: { condition: 82, max_condition: 100, repair_active: true, work_progress: 30 } } as WorldNode;
  expect(workPercent(node)).toBe(30);
  delete node.details.work_progress;
  expect(workPercent(node)).toBeUndefined();
  node.details.repair_active = false;
  expect(workPercent(node)).toBeUndefined();
  node.status = 'paused';
  expect(workPercent(node)).toBe(82);
  expect(describeAttention({ id: 1, own: ['sold', 'repair', 'harvest', 'full'], below: true }).split(' · ')).toHaveLength(5);
  node.details.map_kind = 'mini-storage';
  expect(objectArt(node)).toBe(court[0]);
});

it('shares the completion fact between history, live updates and old v1 entries', () => {
  const type = 'world.construction.finished';
  const fact = buildingFact({ type, version: 1 })!;
  expect(buildingFact({ type })).toBe(fact);
  expect(fact.describe('«Мастерская»', true)).toContain('«Мастерская»');
  expect(fact.refresh).toBe('visible-object');
  expect(buildingFact({ type, version: 2 })).toBeUndefined();
  expect(buildingFact({ type: 'world.map.buy' })).toBeUndefined();
});
