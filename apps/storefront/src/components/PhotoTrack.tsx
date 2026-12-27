import type { ReactNode } from "react";

/** Photos side by side, moved by `index` and by the finger (`--dx`, see useSwipe). The parent frame needs `group/swipe` and `overflow-hidden`. Only photos up to `loadTo` are in the page. */
export function PhotoTrack({ index, count, loadTo, render }: { index: number; count: number; loadTo: number; render: (i: number) => ReactNode }) {
  return (
    <div data-testid="photo-track" className="absolute inset-0 transition-transform duration-300 ease-out group-data-[dragging]/swipe:transition-none" style={{ transform: `translateX(calc(${-index * 100}% + var(--dx, 0px)))` }}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="absolute inset-0 overflow-hidden" style={{ transform: `translateX(${i * 100}%)` }}>{i <= loadTo && render(i)}</div>
      ))}
    </div>
  );
}
