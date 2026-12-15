import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PopupSettings } from "@openshelf/shared";

const cfg = vi.hoisted(() => ({ popup: null as unknown, locale: "tr" }));
vi.mock("../store/ConfigContext", () => ({ useConfig: () => ({ config: { popup: cfg.popup, general: { storeName: "Test" } } }) }));
vi.mock("../i18n", () => ({ useI18n: () => ({ t: (k: string, v?: Record<string, unknown>) => (v ? `${k}:${v.age}` : k), locale: cfg.locale }) }));
const { PopupController, AGE_KEY, ageConfirmed } = await import("../components/PopupController");

const gate = (o: object = {}) => PopupSettings.parse({ ageGate: true, ...o });
afterEach(() => { cleanup(); localStorage.clear(); sessionStorage.clear(); cfg.locale = "tr"; document.body.style.overflow = ""; });

describe("PopupSettings", () => {
  it("defaults to off, 18+, 30 days; rejects unsafe exit links", () => {
    expect(PopupSettings.parse({})).toMatchObject({ ageGate: false, minAge: 18, rememberDays: 30, exitUrl: "" });
    expect(PopupSettings.safeParse({ exitUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(PopupSettings.safeParse({ exitUrl: "https://example.com" }).success).toBe(true);
  });
});

describe("PopupController", () => {
  it("renders nothing when the gate is off", () => {
    cfg.popup = null; render(<PopupController />);
    expect(screen.queryByTestId("age-gate")).toBeNull();
  });

  it("blocks the page until the visitor confirms, then remembers the answer", () => {
    cfg.popup = gate();
    render(<PopupController />);
    expect(screen.getByRole("dialog").getAttribute("aria-modal")).toBe("true");
    expect(screen.getByText("agegate.title:18")).toBeTruthy();
    expect(document.body.style.overflow).toBe("hidden");
    fireEvent.click(screen.getByText("agegate.yes:18"));
    expect(screen.queryByTestId("age-gate")).toBeNull();
    expect(document.body.style.overflow).toBe("");
    expect(ageConfirmed(gate())).toBe(true);
    cleanup(); render(<PopupController />);
    expect(screen.queryByTestId("age-gate")).toBeNull();
  });

  it("uses custom texts per language with {age} filled in", () => {
    cfg.popup = gate({ minAge: 21, title: "{age} yaş sınırı", titleEn: "Over {age} only" });
    render(<PopupController />);
    expect(screen.getByText("21 yaş sınırı")).toBeTruthy();
    cleanup(); cfg.locale = "en"; render(<PopupController />);
    expect(screen.getByText("Over 21 only")).toBeTruthy();
  });

  it("asks again after the remember window, for a higher age, and keeps 0 days to the session", () => {
    const day = 86_400_000;
    localStorage.setItem(AGE_KEY, JSON.stringify({ at: Date.now() - 31 * day, age: 18 }));
    expect(ageConfirmed(gate())).toBe(false);
    localStorage.setItem(AGE_KEY, JSON.stringify({ at: Date.now(), age: 18 }));
    expect(ageConfirmed(gate({ minAge: 21 }))).toBe(false);
    expect(ageConfirmed(gate({ rememberDays: 0 }))).toBe(false);
    sessionStorage.setItem(AGE_KEY, JSON.stringify({ at: 0, age: 18 }));
    expect(ageConfirmed(gate({ rememberDays: 0 }))).toBe(true);
  });
});
