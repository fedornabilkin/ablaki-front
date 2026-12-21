import { describe, expect, it } from 'vitest';
import { editableWorldName, normalizeWorldName, worldNameError, worldNameLength, WORLD_NAME_MAX_LENGTH } from '../src/entities/world/names';

describe('player world names', () => {
  it('counts Unicode code points consistently with PHP and rejects the next character', () => {
    expect(WORLD_NAME_MAX_LENGTH).toBe(24);
    for (const letter of ['Я', 'a', '𐐀', '2']) {
      expect(worldNameError(`  ${letter.repeat(24)}  `)).toBe('');
      expect(worldNameError(letter.repeat(25))).toBeTruthy();
      expect(worldNameLength(letter.repeat(24))).toBe(24);
    }
    expect(worldNameError('a\u0301'.repeat(12))).toBe('');
    expect(worldNameError('a\u0301'.repeat(13))).toBeTruthy();
  });
  it('normalizes spaces, allows blank and checks word separators', () => {
    expect(normalizeWorldName('  Двор\u00a0  номер-2 ')).toBe('Двор номер-2');
    for (const name of ['', ' \u00a0 ', "Дом О'Брайена", 'Л’Этуаль', 'Сад-2']) {
      expect(worldNameError(name)).toBe('');
    }
    for (const name of ['Дом\n', '\tДом', 'А\u200bБ', 'А\u202eБ', '\u0301А', 'А  - Б', 'А--Б', '-А', "А'", '🌲', '<дом>', 'Склад №2']) {
      expect(worldNameError(name)).toBeTruthy();
    }
    expect(editableWorldName('Шахта №87', 87)).toBe('');
    expect(editableWorldName('Шахта', 87)).toBe('Шахта');
  });
});
