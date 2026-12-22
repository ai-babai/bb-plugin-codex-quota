import type { ReactNode } from "react";

/**
 * Both sides of the card share one frame: content that scrolls when space runs out, and a row of
 * actions at the bottom that never moves. The bottom edge is the one next to the indicator in the
 * chat and in the sidebar, and the one under the thumb on a phone, so Settings and Back swap in place.
 */
export function CardBody({ children }: { children: ReactNode }) {
  return <div className="grid min-h-0 gap-2.5 overflow-x-hidden overflow-y-auto overscroll-contain px-(--quota-card-x) pt-2 pb-2.5">{children}</div>;
}

export function CardActions({ children }: { children: ReactNode }) {
  return <div data-codex-quota-actions="" className="flex shrink-0 items-center justify-between gap-2 border-t border-border px-[calc(var(--quota-card-x)-0.25rem)] py-1">{children}</div>;
}

/** A quiet text button, like "Show details" in BB's context card, with a full-size touch target. */
export const actionClass = "inline-flex min-h-7 items-center justify-center gap-1.5 rounded px-1.5 text-muted-foreground hover:bg-state-hover hover:text-popover-foreground active:bg-muted active:text-popover-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(any-pointer:coarse)]:min-h-11 [@media(any-pointer:coarse)]:px-2.5";
