// Old catalogues used the same placeholder for unrelated definitions.
// Descriptions never determine category, permissions or inventory identity.
export function itemDescription(value: unknown): string {
  if (typeof value !== 'string' || value.length > 10000) return '';
  const text = value.trim();
  return /^(материал( или изделие мастерской)?|изделие мастерской)\.?$/iu.test(text) ? '' : text;
}

export function descriptionField(value: unknown) {
  const description = itemDescription(value);
  return description ? { description } : {};
}
