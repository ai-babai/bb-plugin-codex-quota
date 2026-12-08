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

type Subscription = { id: string; brand: string };

/**
 * Colours in the indicator. A picked colour stays. Every other subscription in the indicator takes
 * its own colour when it is free, otherwise the first palette colour nobody there wears yet, so a
 * newly connected subscription never repeats one already shown. Limits wear their subscription's
 * colour unless picked. Subscriptions outside the indicator get a colour the same way without
 * claiming it.
 */
export function assignTones(chosen: readonly { key: string; subscription: Subscription }[],
  subscriptions: readonly Subscription[], picked: Record<string, ColorId>) {
  const used = new Set(chosen.flatMap(({ key }) => picked[key] ? [picked[key]] : []));
  const own = new Map<string, ColorId>();
  const free = (brand: string) => {
    const preferred = brandColors[brand];
    return preferred && !used.has(preferred) ? preferred : colorIds.find(id => !used.has(id)) ?? preferred ?? colorIds[0];
  };
  for (const { key, subscription } of chosen) {
    if (own.has(subscription.id) || picked[key]) continue;
    const id = free(subscription.brand);
    own.set(subscription.id, id);
    used.add(id);
  }
  for (const subscription of subscriptions) if (!own.has(subscription.id)) own.set(subscription.id, free(subscription.brand));
  return {
    subscription: (id: string) => tone(own.get(id) ?? colorIds[0]),
    limit: (key: string, subscriptionId: string) => tone(picked[key] ?? own.get(subscriptionId) ?? colorIds[0]),
  };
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
