import type { QuotaWindow } from "../server";
import type { getQuotaFormat } from "./format";
import { runsOutIn, timeLeftPercent, windowLabel } from "./quota-time";

// Every window uses the same full-width, right-anchored track, so bars compare
// directly and deplete from left to right.
const trackClass = "flex h-2 w-full justify-end overflow-hidden rounded-full bg-muted-foreground/20";

export type QuotaFormat = ReturnType<typeof getQuotaFormat>;

/** One line: the countdown leads, the reset moment follows in a quieter, shorter form. */
function ResetTime({ date, until, now, format }: { date: string; until: number; now: number; format: QuotaFormat }) {
  const { text, formatReset, formatFullDate, formatCountdown } = format;
  const full = formatFullDate(date);
  return <div className="flex flex-wrap items-baseline justify-between gap-x-3 leading-4 tabular-nums">
    {until > 0
      ? <span><span className="text-muted-foreground">{text.resetsIn}</span> <span className="font-medium">{formatCountdown(until)}</span></span>
      : <span className="text-muted-foreground">{text.waiting}</span>}
    <time className="ml-auto text-muted-foreground" dateTime={date}
      title={full} aria-label={full}>{formatReset(date, now)}</time>
  </div>;
}

function QuotaBar({ label, remaining, remainingLabel, tone, timeLeft }: {
  label: string; remaining: number; remainingLabel: string; tone: string; timeLeft: number | null;
}) {
  return <div className="relative">
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100}
      aria-valuenow={remaining} aria-valuetext={remainingLabel} className={trackClass}>
      <div className={`h-full rounded-full ${tone}`} style={{ width: `${remaining}%` }} />
    </div>
    {/* Even-pace marker: a fill reaching past it means quota outlasts the window. A popover-coloured
        cut on both sides keeps it legible on any fill and on the empty track; clamping keeps it whole
        beside the rounded ends. */}
    {timeLeft !== null && <span aria-hidden="true" data-codex-quota-pace=""
      className="pointer-events-none absolute -inset-y-[3px] w-0.5 -translate-x-1/2 rounded-full bg-popover-foreground ring-2 ring-popover"
      style={{ left: `clamp(4px, ${100 - timeLeft}%, calc(100% - 4px))` }} />}
  </div>;
}

/** The number reads first; the unit and any staleness note stay secondary. */
function RemainingAmount({ amount, used, current, text }: {
  amount: string; used: string; current: boolean; text: QuotaFormat["text"];
}) {
  return <span className="tabular-nums" data-codex-quota-remaining="" title={used}>
    <span className={`text-sm leading-none font-semibold ${current ? "" : "text-muted-foreground"}`}>{amount}</span>
    <span className="text-muted-foreground"> {text.remaining}{current ? "" : ` · ${text.stale}`}</span>
  </span>;
}

function WindowRow({ window, siblings, fresh, now, format, tone }: {
  window: QuotaWindow; siblings: readonly QuotaWindow[]; fresh: boolean; now: number; format: QuotaFormat; tone: string;
}) {
  const { text, percent } = format;
  const label = windowLabel(window, siblings, text);
  const until = window.resetsAt ? Date.parse(window.resetsAt) - now : NaN;
  const current = fresh && (Number.isNaN(until) || until > 0);
  // The subscription's colour carries the bar; only a nearly spent limit turns red.
  const fill = !current ? "bg-muted-foreground" : window.remaining <= 10 ? "bg-destructive" : tone;
  const amount = `${percent.format(window.remaining)}%`;
  const runsOut = current ? runsOutIn(window, now) : null;
  return <div className="grid gap-2">
    <div className="flex flex-wrap items-baseline justify-between gap-x-2 leading-4">
      <span className="min-w-0 wrap-anywhere">{label}</span>
      <RemainingAmount amount={amount} used={`${percent.format(100 - window.remaining)}% ${text.used}`} current={current} text={text} />
    </div>
    <QuotaBar label={`${label}: ${text.remaining}`} remaining={window.remaining} remainingLabel={`${amount} ${text.remaining}`}
      tone={fill} timeLeft={timeLeftPercent(window, now)} />
    {window.resetsAt && Number.isFinite(until) && <ResetTime date={window.resetsAt} until={until} now={now} format={format} />}
    {/* The band in words, only when the quota will not last until the reset. */}
    {runsOut !== null && <p className="-mt-1 leading-4 text-warning-text tabular-nums">{text.runsOut} {format.formatCountdown(runsOut)}</p>}
  </div>;
}

/**
 * Each bar wears its limit's colour, so the card doubles as the indicator's legend. Names come from
 * every limit of the subscription, so one stays "all models" even when the model limit is hidden.
 */
export function QuotaWindowList({ windows, siblings = windows, fresh, now, format, tone }: {
  windows: readonly QuotaWindow[]; siblings?: readonly QuotaWindow[]; fresh: boolean; now: number; format: QuotaFormat;
  tone: (window: QuotaWindow) => string;
}) {
  return <div className="grid gap-3.5">{windows.map(window =>
    <WindowRow key={window.id} window={window} siblings={siblings} fresh={fresh} now={now} format={format} tone={tone(window)} />)}</div>;
}
