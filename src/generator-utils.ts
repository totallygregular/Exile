export const priceKey = (unit: string, item: string) =>
  JSON.stringify([unit, item]);
export function amount(s?: string) {
  return s?.trim() &&
    Number.isSafeInteger(Number(s)) &&
    Number(s) >= 0 &&
    Number(s) <= 9e12
    ? Number(s)
    : null;
}
export function keywords(text: string) {
  return text
    .toLowerCase()
    .split(/[+,]/)
    .map((x) => x.trim())
    .filter(Boolean);
}
export const normal = (s: string) =>
  s.trim().toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ");
export const plain = (s: string) =>
  s.replace(/\[([^\]|]*\|)?([^\]]+)\]/g, "$2");
