import { expect, it } from "vitest";
import { runsOutIn, timeLeftPercent, windowLabel } from "../lib/quota-time";
import type { QuotaWindow } from "../server";

const hour = 3_600_000;
const now = 1_795_000_000_000;

function limit(patch: Partial<QuotaWindow> & { resetsInHours?: number } = {}): QuotaWindow {
  const { resetsInHours = 12, ...window } = patch;
  return { id: "limit", label: "Limit", kind: "daily", remaining: 40, resetsAt: new Date(now + resetsInHours * hour).toISOString(), ...window };
}

it("measures the time left as a share of the limit's own period", () => {
  expect(timeLeftPercent(limit({ kind: "five-hour", resetsInHours: 1 }), now)).toBe(20);
  expect(timeLeftPercent(limit({ kind: "daily", resetsInHours: 6 }), now)).toBe(25);
  expect(timeLeftPercent(limit({ kind: "weekly", resetsInHours: 84 }), now)).toBe(50);
  // A provider clock ahead of ours can put the reset further away than one period.
  expect(timeLeftPercent(limit({ kind: "daily", resetsInHours: 25 }), now)).toBe(100);
  for (const unknown of [limit({ kind: "custom" }), limit({ resetsAt: null }), limit({ resetsAt: "soon" }),
    limit({ resetsInHours: 0 }), limit({ resetsInHours: -1 })]) expect(timeLeftPercent(unknown, now)).toBeNull();
});

it("forecasts when the quota runs out only if that is clearly before the reset", () => {
  // Halfway through the day: 60% went in 12 hours, so the other 40% lasts 8 more.
  expect(runsOutIn(limit({ remaining: 40 }), now)).toBeCloseTo(8 * hour, 0);
  // A quarter of the day left: 80% went in 18 hours, so 20% lasts 4.5 of the remaining 6.
  expect(runsOutIn(limit({ remaining: 20, resetsInHours: 6 }), now)).toBeCloseTo(4.5 * hour, 0);
  // Within 5% of the time left counts as lasting until the reset.
  expect(runsOutIn(limit({ remaining: 48 }), now)).not.toBeNull();
  for (const remaining of [49, 50, 60, 100]) expect(runsOutIn(limit({ remaining }), now), `${remaining}% left`).toBeNull();
  expect(runsOutIn(limit({ remaining: 0 }), now)).toBeNull();
  // The first tenth of a period says too little about the rest.
  expect(runsOutIn(limit({ remaining: 10, resetsInHours: 21.6 }), now)).not.toBeNull();
  expect(runsOutIn(limit({ remaining: 10, resetsInHours: 21.7 }), now)).toBeNull();
  expect(runsOutIn(limit({ kind: "custom" }), now)).toBeNull();
});

it("names a limit by its period, its model and the narrower limits beside it", () => {
  const text = { fiveHour: "5 hours", daily: "Daily", weekly: "Weekly", allModels: "all models" };
  const weekly = limit({ kind: "weekly" });
  const opus = limit({ kind: "weekly", model: "Opus" });
  const session = limit({ kind: "five-hour" });
  const all = [session, weekly, opus];
  expect(all.map(window => windowLabel(window, all, text))).toEqual(["5 hours", "Weekly · all models", "Weekly · Opus"]);
  expect(windowLabel(weekly, [session, weekly], text)).toBe("Weekly");
  expect(windowLabel(limit(), [], text)).toBe("Daily");
  expect(windowLabel(limit({ kind: "custom", label: "Credits" }), [], text)).toBe("Credits");
});
