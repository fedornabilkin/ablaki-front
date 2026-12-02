/** Keep the player naming contract in sync with backend domain/WorldName::MAX_LENGTH. */
export const WORLD_NAME_MAX_LENGTH = 24;
export const worldNameLength = (value: string): number => Array.from(value).length;
export const normalizeWorldName = (value: string): string => value.replace(/\p{Zs}+/gu, ' ').replace(/^ +| +$/g, '');
export function worldNameError(value: string): string {
  const name = normalizeWorldName(value);
  if (!name) return '';
  if (worldNameLength(name) > WORLD_NAME_MAX_LENGTH) return 'Название может содержать до 24 символов.';
  return /^[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:[ '’-][\p{L}\p{N}][\p{L}\p{M}\p{N}]*)*$/u.test(name)
    ? '' : 'Используйте буквы и цифры. Между словами допустимы пробел, дефис или апостроф.';
}
export const editableWorldName = (name: string, id: number): string => name.endsWith(' №' + id) ? '' : name;

/** Two compact SVG lines; old names remain available in the title and inspector. */
export function mapNameLines(value: string): string[] {
  const letters = Array.from(value.trim());
  if (letters.length <= 12) return [letters.join('')];
  const first = letters.slice(0, 12).join('');
  const breakAt = first.lastIndexOf(' ');
  const split = breakAt > 0 && letters.length - breakAt - 1 <= 12 ? breakAt : 12;
  const tail = letters.slice(split).join('').trim();
  const lines = [letters.slice(0, split).join('').trim(), tail];
  if (worldNameLength(tail) > 12) {
    const suffix = tail.match(/ №\d+$/u)?.[0] ?? '';
    const prefix = Array.from(tail).slice(0, Math.max(0, 11 - suffix.length)).join('').trimEnd();
    lines[1] = prefix + '…' + suffix;
  }
  return lines;
}
