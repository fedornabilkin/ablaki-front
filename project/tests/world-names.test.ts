import { describe, expect, it } from 'vitest';
import { editableWorldName, mapNameLines, normalizeWorldName, worldNameError, worldNameLength, WORLD_NAME_MAX_LENGTH } from '../src/entities/world/names';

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
  it('uses two complete lines for current names and safely shortens old names', () => {
    expect(mapNameLines('Очаг')).toEqual(['Очаг']);
    const numbered = mapNameLines('Ремесленная мастерская №90');
    expect(numbered[1]).toMatch(/№90$/);
    expect(numbered.every(line => worldNameLength(line) <= 12)).toBe(true);
    expect(mapNameLines('Ремесленная мастерская')).toEqual(['Ремесленная', 'мастерская']);
    expect(mapNameLines('Я'.repeat(24))).toEqual(['Я'.repeat(12), 'Я'.repeat(12)]);
    expect(mapNameLines('🌲'.repeat(25))).toEqual(['🌲'.repeat(12), '🌲'.repeat(11) + '…']);
  });
});
