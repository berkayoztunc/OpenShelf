import { useRef, type DragEvent, type MouseEvent, type PointerEvent } from "react";

/** Finger travel before a gesture counts as a drag, and the share of the width that turns the page. */
const SLOP = 8;
const COMMIT = 0.2;

/**
 * Horizontal drag that follows the finger. Spread the handlers on a frame with `touch-pan-y` (vertical scrolling stays native).
 * While dragging, the frame carries `data-dragging` and the CSS variable `--dx` (px); the slides inside use both.
 * A drag never ends in a click, so whole-slide links are safe inside.
 */
export function useSwipe({ index, count, loop = false, touchOnly = false, onIndex, onStart }: { index: number; count: number; loop?: boolean; touchOnly?: boolean; onIndex: (i: number) => void; onStart?: () => void }) {
  const from = useRef<{ x: number; y: number; at: number; id: number; drag: boolean } | null>(null);
  const swallowClick = useRef(false);
  const release = (el: HTMLElement) => { from.current = null; delete el.dataset.dragging; el.style.removeProperty("--dx"); };
  return {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      swallowClick.current = false;
      if (count < 2 || !e.isPrimary || e.button > 0 || (touchOnly && e.pointerType === "mouse") || (e.target as Element).closest("button")) return;
      from.current = { x: e.clientX, y: e.clientY, at: e.timeStamp, id: e.pointerId, drag: false };
      onStart?.();
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const s = from.current; if (!s || s.id !== e.pointerId) return;
      const el = e.currentTarget; const dx = e.clientX - s.x;
      if (!s.drag) {
        if (Math.abs(e.clientY - s.y) > Math.max(SLOP, Math.abs(dx))) { from.current = null; return; }
        if (Math.abs(dx) < SLOP) return;
        s.drag = true; el.dataset.dragging = ""; el.setPointerCapture?.(e.pointerId);
      }
      const end = !loop && ((dx > 0 && index === 0) || (dx < 0 && index === count - 1));
      el.style.setProperty("--dx", `${end ? dx / 4 : dx}px`);
    },
    onPointerUp: (e: PointerEvent<HTMLElement>) => {
      const s = from.current; if (!s || s.id !== e.pointerId) return;
      release(e.currentTarget);
      if (!s.drag) return;
      swallowClick.current = true; setTimeout(() => { swallowClick.current = false; }, 80);
      const dx = e.clientX - s.x; const flick = Math.abs(dx) > 24 && e.timeStamp - s.at < 300;
      if (!flick && Math.abs(dx) < e.currentTarget.clientWidth * COMMIT) return;
      const to = index + (dx < 0 ? 1 : -1);
      if (loop) onIndex((to + count) % count); else if (to >= 0 && to < count) onIndex(to);
    },
    onPointerCancel: (e: PointerEvent<HTMLElement>) => { if (from.current) release(e.currentTarget); },
    // mouse left the frame before the drag began: the release happens elsewhere
    onPointerLeave: () => { if (from.current && !from.current.drag) from.current = null; },
    onClickCapture: (e: MouseEvent) => { if (swallowClick.current) { e.preventDefault(); e.stopPropagation(); swallowClick.current = false; } },
    onDragStart: (e: DragEvent) => e.preventDefault(),
  };
}
