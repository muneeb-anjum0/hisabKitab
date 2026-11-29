import { afterEach, describe, expect, it, vi } from "vitest";
import { applyThemePreference, readThemePreference } from "./themePreference";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("account appearance", () => {
  it("keeps each account choice separate and clears the active theme on sign-out", () => {
    const values = new Map();
    vi.stubGlobal("localStorage", {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
    });
    const documentElement = { dataset: {}, style: {} };
    vi.stubGlobal("document", { documentElement });

    applyThemePreference("alice", true);
    expect(readThemePreference("alice")).toBe(true);
    expect(readThemePreference("bob")).toBe(false);
    expect(documentElement.dataset.theme).toBe("dark");

    applyThemePreference("bob", false);
    expect(documentElement.dataset.theme).toBe("light");
    expect(readThemePreference("alice")).toBe(true);

    applyThemePreference(null, false);
    expect(documentElement.dataset.theme).toBe("light");
  });
});
