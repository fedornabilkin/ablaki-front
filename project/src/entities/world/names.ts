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
