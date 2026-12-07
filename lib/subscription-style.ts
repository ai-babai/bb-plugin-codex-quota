/**
 * Five predefined colours a limit can wear. Checked with the dataviz palette validator against white
 * and #1f1e1d: every pair stays apart for normal vision (ΔE ≥ 15) and clears colour-blind separation
 * at the floor that position and labels back up. No green. Text classes set `currentColor` for SVG;
 * background classes fill bars and swatches.
 */
export const palette = {
  terracotta: { text: "text-[#c96442] dark:text-[#d65a3a]", bg: "bg-[#c96442] dark:bg-[#d65a3a]" },
  blue: { text: "text-[#2f6db5] dark:text-[#4a6ccf]", bg: "bg-[#2f6db5] dark:bg-[#4a6ccf]" },
  gold: { text: "text-[#d4a020] dark:text-[#c19824]", bg: "bg-[#d4a020] dark:bg-[#c19824]" },
  plum: { text: "text-[#b23f86] dark:text-[#bb4aa0]", bg: "bg-[#b23f86] dark:bg-[#bb4aa0]" },
  sky: { text: "text-[#56aee0] dark:text-[#22a4d0]", bg: "bg-[#56aee0] dark:bg-[#22a4d0]" },
} as const;
export type ColorId = keyof typeof palette;
export type BrandTone = { id: ColorId; text: string; bg: string };
export const colorIds = Object.keys(palette) as ColorId[];

export function tone(id: ColorId): BrandTone {
  return { id, ...palette[id] };
}

export function isColorId(value: unknown): value is ColorId {
  return typeof value === "string" && value in palette;
}

const brandColors: Record<string, ColorId> = { codex: "blue", "claude-code": "terracotta" };
const spare: ColorId[] = ["gold", "plum", "sky"];

/** Each provider family starts in its own colour; families without one take the spare colours in order. */
export function brandTones(brandsInOrder: readonly string[]) {
  let next = 0;
  const assigned = new Map<string, BrandTone>();
  for (const brand of brandsInOrder) {
    if (assigned.has(brand)) continue;
    assigned.set(brand, tone(brandColors[brand] ?? spare[next++ % spare.length]));
  }
  return assigned;
}

/** Colours the user picked per limit, keyed like the ring choice. Unknown entries are ignored. */
export function parseColors(value: unknown): Record<string, ColorId> {
  if (typeof value !== "string" || !value.trim()) return {};
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return Object.fromEntries(Object.entries(parsed).filter(([, id]) => isColorId(id))) as Record<string, ColorId>;
  } catch { return {}; }
}
