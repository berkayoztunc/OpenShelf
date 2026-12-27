import { fireEvent } from "@testing-library/react";

/** Press, move in two steps, release: what a finger or mouse drag looks like to the page. */
export function drag(el: Element, [x, y]: [number, number], [tx, ty]: [number, number], pointerType = "touch") {
  const p = { pointerId: 1, isPrimary: true, pointerType };
  fireEvent.pointerDown(el, { ...p, clientX: x, clientY: y });
  fireEvent.pointerMove(el, { ...p, clientX: (x + tx) / 2, clientY: (y + ty) / 2 });
  fireEvent.pointerMove(el, { ...p, clientX: tx, clientY: ty });
  fireEvent.pointerUp(el, { ...p, clientX: tx, clientY: ty });
}
