import { describe, expect, it } from "vitest";
import { safeNextPath } from "./safe-next";

describe("safeNextPath", () => {
  it("godtar interne stier med én ledende skråstrek", () => {
    expect(safeNextPath("/favoritter")).toBe("/favoritter");
    expect(safeNextPath("/handleliste?x=1")).toBe("/handleliste?x=1");
  });

  it("faller tilbake ved tomt/manglende mål", () => {
    expect(safeNextPath(undefined)).toBe("/konto");
    expect(safeNextPath(null)).toBe("/konto");
    expect(safeNextPath("")).toBe("/konto");
  });

  it("avviser åpne redirects (eksterne og protokoll-relative URL-er)", () => {
    expect(safeNextPath("//evil.com")).toBe("/konto");
    expect(safeNextPath("https://evil.com")).toBe("/konto");
    expect(safeNextPath("javascript:alert(1)")).toBe("/konto");
    expect(safeNextPath("favoritter")).toBe("/konto");
  });

  it("avviser backslash-baserte omgåelser (nettleseren normaliserer \\ til /)", () => {
    expect(safeNextPath("/\\evil.com")).toBe("/konto");
    expect(safeNextPath("\\\\evil.com")).toBe("/konto");
    expect(safeNextPath("/foo\\bar")).toBe("/konto");
  });

  it("respekterer en egendefinert fallback", () => {
    expect(safeNextPath(undefined, "/")).toBe("/");
  });
});
