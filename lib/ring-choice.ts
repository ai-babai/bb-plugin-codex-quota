import type { QuotaProvider, QuotaWindow } from "../server";
import type { BrandTone } from "./subscription-style";

/** The indicator shows at most four limits and starts with two, so it stays readable at 22 px. */
export const maxRingWindows = 4;
const defaultRingWindows = 2;

export type IndicatorStyle = "ring" | "columns";

/** A limit that can take a sector in the indicator. Its key survives restarts and machine changes. */
export type RingOption = {
  key: string; provider: QuotaProvider; window: QuotaWindow; label: string; remaining: number | null;
  /** The colour this limit wears, and the subscription's own colour it falls back to. */
  tone: BrandTone; brandTone: BrandTone;
};

export function parseRingChoice(value: unknown): string[] | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((key): key is string => typeof key === "string").slice(0, maxRingWindows) : null;
  } catch { return null; }
}

export function indicatorStyle(value: unknown): IndicatorStyle {
  return value === "columns" ? "columns" : "ring";
}

/**
 * The chosen limits in order. Without a choice the indicator stays calm with two limits: the first
 * limit of each subscription comes first, so Codex and Claude both appear before either repeats.
 */
export function chosenKeys(choice: string[] | null, options: readonly RingOption[]) {
  if (choice) return choice;
  const first = (option: RingOption) => options.find(other => other.provider.id === option.provider.id) === option;
  const picked = [...options.filter(first), ...options.filter(option => !first(option))].slice(0, defaultRingWindows);
  return options.filter(option => picked.includes(option)).map(option => option.key);
}

/** The subscription a chosen key belongs to. Keys are `<subscription id>/<window id>`. */
export function keyProvider(key: string, providers: readonly QuotaProvider[]) {
  return providers.find(provider => key.startsWith(`${provider.id}/`));
}
