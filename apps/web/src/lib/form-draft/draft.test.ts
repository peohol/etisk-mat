import { describe, expect, it } from "vitest";
import { collectDraft, fieldsToRestore, parseDraft, shouldDiscardDraft } from "./draft";

describe("skjemautkast", () => {
  it("husker bare felt med innhold", () => {
    expect(
      collectDraft([
        ["rawText", "2 egg"],
        ["note", "  "],
      ]),
    ).toEqual({ rawText: "2 egg" });
    expect(collectDraft([["rawText", ""]])).toBeNull();
  });

  it("tåler ødelagt eller fremmed innhold i lageret", () => {
    expect(parseDraft(null)).toBeNull();
    expect(parseDraft("{ikke json")).toBeNull();
    expect(parseDraft("[1,2]")).toBeNull();
    expect(parseDraft('{"rawText":"2 egg","antall":3}')).toEqual({ rawText: "2 egg" });
  });

  it("fyller bare inn tomme felt, aldri over det brukeren har skrevet", () => {
    const current = new Map([
      ["rawText", ""],
      ["note", "nytt notat"],
    ]);
    expect(fieldsToRestore({ rawText: "2 egg", note: "gammelt" }, current)).toEqual([
      ["rawText", "2 egg"],
    ]);
  });

  it("sletter utkastet bare etter bekreftet innsending fra samme fane", () => {
    expect(shouldDiscardDraft(true, true)).toBe(true);
    expect(shouldDiscardDraft(true, false)).toBe(false);
    expect(shouldDiscardDraft(false, true)).toBe(false);
  });
});
