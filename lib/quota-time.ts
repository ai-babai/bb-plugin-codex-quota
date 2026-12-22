import type { QuotaWindow } from "../server";

const STALE_AFTER_MS = 90 * 60 * 1000;

export function formatCountdown(milliseconds: number, text: { day: string; hour: string; minute: string }): string {
  const days = Math.floor(milliseconds / 86_400_000);
  if (days > 0) {
    const hours = Math.floor(milliseconds / 3_600_000) % 24;
    return hours ? `${days}\u00a0${text.day} ${hours}\u00a0${text.hour}` : `${days}\u00a0${text.day}`;
  }
  const minutes = Math.ceil(Math.max(0, milliseconds) / 60_000);
  const hours = Math.floor(minutes / 60);
  return [hours ? `${hours}\u00a0${text.hour}` : "", `${minutes % 60}\u00a0${text.minute}`].filter(Boolean).join(" ");
}

export function isFresh(observedAt: number | null, now: number): boolean {
  if (observedAt === null) return false;
  const age = now - observedAt;
  return Number.isFinite(age) && age >= -60_000 && age < STALE_AFTER_MS;
}

const standardWindows = {
  "five-hour": { label: "fiveHour", hours: 5 },
  daily: { label: "daily", hours: 24 },
  weekly: { label: "weekly", hours: 168 },
} as const;

type WindowText = { fiveHour: string; daily: string; weekly: string; allModels: string };

/**
 * Standard periods use the reader's language. A model-specific limit names its model, and the
 * general limit of the same period then says it covers all models, as Claude's weekly limits do.
 */
export function windowLabel(window: QuotaWindow, siblings: readonly QuotaWindow[], text: WindowText) {
  const standard = window.kind === "custom" ? undefined : standardWindows[window.kind];
  const base = standard ? text[standard.label] : window.label;
  if (window.model) return `${base} · ${window.model}`;
  const narrower = siblings.some(other => other !== window && other.kind === window.kind && other.model);
  return narrower ? `${base} · ${text.allModels}` : base;
}

function windowHours(window: QuotaWindow) {
  return window.kind === "custom" ? undefined : standardWindows[window.kind].hours;
}

/** How early in a window, as a share of its length, the pace says too little about the rest of it. */
const earlyShare = 0.1;
/** Running out this little before the reset, as a share of the time left, is as good as lasting until it. */
const closeShare = 0.05;

/**
 * Milliseconds until the quota runs out at the window's average pace so far. Null when it lasts about
 * until the reset, is already spent, or the window is too young or unknown to tell.
 */
export function runsOutIn(window: QuotaWindow, now: number) {
  const timeLeft = timeLeftPercent(window, now);
  if (timeLeft === null || timeLeft > 100 * (1 - earlyShare)) return null;
  const until = Date.parse(window.resetsAt!) - now;
  const left = window.remaining / (100 - window.remaining) * until * (100 - timeLeft) / timeLeft;
  return left > 0 && left < until * (1 - closeShare) ? left : null;
}

/** Share of the window's time still ahead, 0 to 100, or null when the period or reset is unknown. */
export function timeLeftPercent(window: QuotaWindow, now: number) {
  const hours = windowHours(window);
  const until = window.resetsAt ? Date.parse(window.resetsAt) - now : NaN;
  if (hours === undefined || !(until > 0)) return null;
  return Math.min(100, until / (hours * 3_600_000) * 100);
}
