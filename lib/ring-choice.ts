import type { QuotaProvider, QuotaWindow } from "../server";
import { assignTones, type ColorId } from "./subscription-style";

/**
 * Columns hold up to five limits and the ring four, so each stays readable at 22 px. The indicator
 * starts with two. A choice keeps up to five; the ring shows the first four of them.
 */
export const maxChosen = 5;
const defaultRingWindows = 2;

export type IndicatorStyle = "ring" | "columns";

export function indicatorLimit(style: IndicatorStyle) {
  return style === "columns" ? 5 : 4;
}

/** A limit that can take a sector in the indicator. Its key survives restarts and machine changes. */
export type RingOption = { key: string; provider: QuotaProvider; window: QuotaWindow; label: string; remaining: number | null };

/** A saved JSON list of limit keys, or null when nothing was saved. */
export function parseKeys(value: unknown): string[] | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((key): key is string => typeof key === "string") : null;
  } catch { return null; }
}

export function parseRingChoice(value: unknown): string[] | null {
  return parseKeys(value)?.slice(0, maxChosen) ?? null;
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

/** Colours for the limits shown, in their order, and for every subscription. */
export function indicatorTones(shown: readonly string[], providers: readonly QuotaProvider[], picked: Record<string, ColorId>) {
  const chosen = shown.flatMap(key => {
    const subscription = keyProvider(key, providers);
    return subscription ? [{ key, subscription }] : [];
  });
  return assignTones(chosen, providers, picked);
}
