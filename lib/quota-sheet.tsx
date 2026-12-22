import { Fragment, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Drawer } from "vaul";
import { usePortalScopeProps } from "./portal-scope";

const phoneQuery = "(max-width: 767px) and (pointer: coarse)";

function watchPhone(notify: () => void) {
  const query = window.matchMedia?.(phoneQuery);
  query?.addEventListener("change", notify);
  return () => query?.removeEventListener("change", notify);
}

/** Phones, where BB opens its own cards, such as the context window, as bottom sheets. */
export function useIsPhone() {
  return useSyncExternalStore(watchPhone, () => window.matchMedia?.(phoneQuery).matches ?? false, () => false);
}

type Spot = { left: number; top: number; width: number; height: number; lift: number };

const gap = 8;
/** Under this much room above the indicator the sheet rests on the bottom edge instead. */
const leastRoom = 360;
const keyboardHeight = 80;

/** Where the indicator is, or null while the keyboard is up or the sheet would not fit above it. */
function spotOf(trigger: HTMLElement | null): Spot | null {
  const box = trigger?.getBoundingClientRect();
  const visible = window.visualViewport?.height ?? window.innerHeight;
  if (!box?.width || box.top < leastRoom || window.innerHeight - visible > keyboardHeight) return null;
  return { left: box.left, top: box.top, width: box.width, height: box.height, lift: window.innerHeight - box.top + gap };
}

/** Follows the indicator while the sheet is open: the chat's footer moves as the keyboard leaves. */
function useTriggerSpot(open: boolean) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [spot, setSpot] = useState<Spot | null>(null);
  useEffect(() => {
    if (!open) return;
    let frame = 0;
    const follow = () => {
      const next = spotOf(trigger.current);
      setSpot(current => JSON.stringify(current) === JSON.stringify(next) ? current : next);
      frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [open]);
  return { trigger, spot, measure: () => setSpot(spotOf(trigger.current)) };
}

/**
 * The card as a sheet docked above the indicator, whether the chat or the sidebar opened it. The
 * indicator stays lit in its place, so a second tap on the same spot closes the card. Only the
 * handle drags the sheet, so limits can be reordered inside.
 */
export function QuotaSheet({ label, title, trigger: glyph, triggerClass, children, onPress }: {
  label: string; title: string; trigger: ReactNode; triggerClass: string; children: ReactNode; onPress: () => void;
}) {
  const scope = usePortalScopeProps();
  const [open, setOpen] = useState(false);
  const [visit, setVisit] = useState(0);
  const { trigger, spot, measure } = useTriggerSpot(open);
  const lift = spot?.lift ?? 0;
  return <Drawer.Root open={open} handleOnly onOpenChange={next => {
    // Every visit starts on the limits, even one that interrupts the closing animation.
    if (next) { measure(); setVisit(value => value + 1); }
    setOpen(next);
  }}>
    <Drawer.Trigger ref={trigger} aria-label={label} className={triggerClass} onClick={onPress}>{glyph}</Drawer.Trigger>
    <Drawer.Portal>
      <Drawer.Overlay {...scope} className="fixed inset-0 z-50 bg-black/40" style={{ animationDuration: "220ms" }} />
      {/* A picture of the indicator above the dimmed page. The tap goes through to the overlay, which closes the sheet. */}
      {open && spot && <span {...scope} aria-hidden="true" data-codex-quota-spot=""
        className="pointer-events-none fixed z-50 flex items-center justify-center rounded-full bg-popover ring-1 ring-border"
        style={{ left: spot.left, top: spot.top, width: spot.width, height: spot.height }}>{glyph}</span>}
      {/* Docked, it drops vaul's tail below the sheet, which would swallow the tap on the indicator. */}
      <Drawer.Content {...scope} aria-describedby={undefined} data-codex-quota-sheet=""
        className={`fixed bottom-0 z-50 flex flex-col border border-border bg-popover text-sm text-popover-foreground outline-none [--quota-card-x:1rem] ${spot
          ? "inset-x-2 rounded-xl after:hidden!" : "inset-x-0 rounded-t-xl border-b-0 pb-[env(safe-area-inset-bottom)]"}`}
        style={{ marginBottom: lift, maxHeight: `min(85dvh, calc(100dvh - ${lift}px - 3rem))`, animationDuration: "220ms",
          ["--initial-transform" as string]: `calc(100% + ${lift}px)` }}>
        <Drawer.Handle style={{ width: 40, height: 4, marginBlock: "10px 6px", opacity: 1, backgroundColor: "color-mix(in srgb, currentColor 20%, transparent)" }} />
        <Drawer.Title className="sr-only">{title}</Drawer.Title>
        <Fragment key={visit}>{children}</Fragment>
      </Drawer.Content>
    </Drawer.Portal>
  </Drawer.Root>;
}
