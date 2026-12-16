const numberFormat = new Intl.NumberFormat('en-US');

export function formatNumber(value: number): string {
  return numberFormat.format(value);
}

export function countCharacters(value: string): number {
  return Array.from(value).length;
}
