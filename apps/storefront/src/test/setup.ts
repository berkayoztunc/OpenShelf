import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";
afterEach(() => cleanup());

// jsdom has no PointerEvent; without it fireEvent.pointer* carries no coordinates.
if (typeof window !== "undefined" && !window.PointerEvent) {
  class PointerEventStub extends MouseEvent {
    pointerId: number; pointerType: string; isPrimary: boolean;
    constructor(type: string, init: PointerEventInit = {}) { super(type, init); this.pointerId = init.pointerId ?? 0; this.pointerType = init.pointerType ?? ""; this.isPrimary = init.isPrimary ?? false; }
  }
  window.PointerEvent = PointerEventStub as unknown as typeof PointerEvent;
}
