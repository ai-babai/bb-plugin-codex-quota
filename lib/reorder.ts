import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";

const holdMs = 280;
const settleMs = 180;
const slop = 6;

type Drag = {
  key: string; pointerId: number; startY: number; dy: number; from: number; to: number;
  tops: number[]; heights: number[]; settling: boolean;
};
type Hold = { key: string; pointerId: number; startY: number; timer: number };

export function moved<T>(items: readonly T[], from: number, to: number) {
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/** Where the dragged row would land: among the others, after every row whose middle it passed. */
function target(drag: Drag) {
  const centre = drag.tops[drag.from] + drag.heights[drag.from] / 2 + drag.dy;
  return drag.tops.filter((top, index) => index !== drag.from && top + drag.heights[index] / 2 < centre).length;
}

/** Rows between the old and the new place step aside by the dragged row's height. */
function shiftOf({ from, to, heights }: Drag, index: number) {
  if (from < to && index > from && index <= to) return -heights[from];
  if (from > to && index >= to && index < from) return heights[from];
  return 0;
}

function sum(values: number[]) {
  return values.reduce((total, value) => total + value, 0);
}

/**
 * Reorders a vertical list by dragging. The row follows the pointer while the others glide aside; on
 * release it settles into its slot before the order changes. A handle starts the drag at once; anywhere
 * else on the row, press and hold. Arrow Up and Arrow Down on the handle move a row by one.
 */
export function useSmoothReorder(keys: readonly string[], onMove: (keys: string[]) => void) {
  const list = useRef<HTMLOListElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const hold = useRef<Hold | null>(null);
  const dragged = useRef(false);
  const settle = useRef<number | undefined>(undefined);
  useEffect(() => () => { window.clearTimeout(settle.current); window.clearTimeout(hold.current?.timer); }, []);
  // Rows let a swipe scroll the card, so a held row has to claim the gesture before the browser pans.
  useEffect(() => {
    const element = list.current;
    const claim = (event: TouchEvent) => { if (dragged.current && event.cancelable) event.preventDefault(); };
    element?.addEventListener("touchmove", claim, { passive: false });
    return () => element?.removeEventListener("touchmove", claim);
  }, []);

  function begin(key: string, pointerId: number, startY: number, row: HTMLElement) {
    const rows = [...list.current!.querySelectorAll<HTMLElement>(":scope > li")];
    const boxes = rows.map(item => item.getBoundingClientRect());
    const from = keys.indexOf(key);
    row.setPointerCapture?.(pointerId);
    dragged.current = true;
    setDrag({ key, pointerId, startY, dy: 0, from, to: from, tops: boxes.map(box => box.top), heights: boxes.map(box => box.height), settling: false });
  }

  function cancelHold() {
    window.clearTimeout(hold.current?.timer);
    hold.current = null;
  }

  function down(event: PointerEvent<HTMLElement>, key: string) {
    if (drag || event.button > 0) return;
    // Touch sends no click after a drag; without this the next tap would be swallowed instead.
    dragged.current = false;
    const row = event.currentTarget;
    if ((event.target as Element).closest("[data-reorder-handle]")) {
      event.preventDefault();
      begin(key, event.pointerId, event.clientY, row);
      return;
    }
    const { pointerId, clientY } = event;
    hold.current = { key, pointerId, startY: clientY, timer: window.setTimeout(() => {
      hold.current = null;
      navigator.vibrate?.(8);
      begin(key, pointerId, clientY, row);
    }, holdMs) };
  }

  function move(event: PointerEvent<HTMLElement>) {
    if (hold.current && Math.abs(event.clientY - hold.current.startY) > slop) cancelHold();
    if (!drag || drag.settling || event.pointerId !== drag.pointerId) return;
    const next = { ...drag, dy: event.clientY - drag.startY };
    setDrag({ ...next, to: target(next) });
  }

  function up(cancelled = false) {
    cancelHold();
    if (!drag || drag.settling) return;
    const { from, heights } = drag;
    const to = cancelled ? from : drag.to;
    const slot = to > from ? sum(heights.slice(from + 1, to + 1)) : -sum(heights.slice(to, from));
    setDrag({ ...drag, dy: slot, settling: true });
    settle.current = window.setTimeout(() => {
      setDrag(null);
      if (to !== from) onMove(moved(keys, from, to));
    }, settleMs);
  }

  /** A press that became a drag must not also tick the checkbox or open the colours. */
  function click(event: MouseEvent<HTMLElement>) {
    if (!dragged.current) return;
    dragged.current = false;
    event.preventDefault();
    event.stopPropagation();
  }

  function rowStyle(index: number): CSSProperties | undefined {
    if (!drag) return undefined;
    const glide = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "none" : "transform 180ms cubic-bezier(.2,.8,.2,1)";
    if (index === drag.from) {
      return { transform: `translateY(${drag.dy}px) scale(${drag.settling ? 1 : 1.02})`, transition: drag.settling ? glide : "none",
        position: "relative", zIndex: 1 };
    }
    return { transform: `translateY(${shiftOf(drag, index)}px)`, transition: glide };
  }

  function step(event: KeyboardEvent<HTMLElement>, index: number) {
    const to = event.key === "ArrowUp" ? index - 1 : event.key === "ArrowDown" ? index + 1 : -1;
    if (to < 0 || to >= keys.length) return;
    event.preventDefault();
    onMove(moved(keys, index, to));
  }

  return {
    list, active: drag?.key ?? null, lifted: drag !== null && !drag.settling,
    rowProps: (key: string, index: number) => ({
      style: rowStyle(index),
      onPointerDown: (event: PointerEvent<HTMLElement>) => down(event, key),
      onPointerMove: move, onPointerUp: () => up(), onPointerCancel: () => up(true), onClickCapture: click,
    }),
    handleKeys: step,
  };
}
