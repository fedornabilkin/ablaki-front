import { expect, it } from 'vitest';
import { figureAt, figurePose, readFigures, type Figure } from '../src/entities/world/figures';

const trip: Figure = { at: [75, 0, 0], legs: [[71, -500, 3000, 0, 0, -2.5, 0], [75, 3000, 6500, 2.5, 0, 0, 0]] };

it('resumes at server time and changes local frame exactly once at the common border', () => {
  expect(readFigures({ figures: [trip] })).toEqual([trip]);
  expect(figureAt(trip, 900)).toEqual([71, -1, 0]);
  expect(figureAt(trip, 3000)).toEqual([75, 2.5, 0]);
  expect(figureAt(trip, 5100)).toEqual([75, 1, 0]);
  expect(figureAt(trip, 6500)).toEqual(trip.at);
  expect(figureAt(trip, 1e6)).toEqual(trip.at);
});

it('uses actual unequal map coordinates and bends without straightening the server route', () => {
  const other: Figure = { at: [77, -3, 1], legs: [
    [71, 0, 1000, 1, 0, 2, 0], [71, 1000, 1800, 2, 0, 2.5, .4], [77, 1800, 3000, -2.5, .4, -3, 1],
  ] };
  expect(readFigures({ figures: [other] })).toHaveLength(1);
  expect(figureAt(other, 1000)).toEqual([71, 2, 0]);
  expect(figureAt(other, 2400)).toEqual([77, -2.75, .7]);
});

it('ignores legacy screens, gaps, malformed paths and mismatched arrivals', () => {
  expect(readFigures({ items: [] })).toEqual([]);
  const still = { at: [77, -3, 1] };
  expect(readFigures({ figures: [still, null, { ...trip, at: [71, 0, 0] },
    { ...trip, legs: [trip.legs![0], [75, 3100, 6000, 2.5, 0, 0, 0]] },
    { at: [12, 1, Infinity] }, { ...trip, legs: [] }] })).toEqual([still]);
});

it('alternates steps, turns at the bend and settles without animating a stopped or reduced-motion figure', () => {
  const row: Figure = { at: [71, -1, 1], legs: [[71, 0, 1000, 0, 0, -1, 0], [71, 1000, 2000, -1, 0, -1, 1]] };
  const first = figurePose(row, 190, false)!;
  expect(first.left).not.toEqual(first.right);
  expect(first.left).toContain('3.60 ');
  expect(figurePose(row, 570, false)?.left).toContain('-3.60 ');
  expect(first.body).toContain('scale(-1 ');
  expect(figurePose(row, 1000, false)?.body).toContain('scale(1 ');
  expect(figurePose(row, 1000, true)).toBeUndefined();
  expect(figurePose(row, 2000, false)).toBeUndefined();
  expect(figurePose({ at: row.at }, 50, false)).toBeUndefined();
});
