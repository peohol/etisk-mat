import { describe, expect, it } from "vitest";
import {
  collectDraft,
  fieldsToRestore,
  parseStoredDraft,
  parseSubmissionId,
  shouldDiscardDraft,
} from "./draft";

const ID_A = "a1b2c3d4-0000-4000-8000-000000000001";
const ID_B = "a1b2c3d4-0000-4000-8000-000000000002";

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
    expect(parseStoredDraft(null)).toBeNull();
    expect(parseStoredDraft("{ikke json")).toBeNull();
    expect(parseStoredDraft('{"rawText":"2 egg"}')).toBeNull();
    expect(parseStoredDraft('{"fields":{"rawText":"2 egg","antall":3},"sentAs":"<x>"}')).toEqual({
      fields: { rawText: "2 egg" },
    });
    expect(
      parseStoredDraft(JSON.stringify({ fields: { rawText: "2 egg" }, sentAs: ID_A })),
    ).toEqual({ fields: { rawText: "2 egg" }, sentAs: ID_A });
  });

  it("godtar bare enkle innsendings-id-er", () => {
    expect(parseSubmissionId(ID_A)).toBe(ID_A);
    expect(parseSubmissionId("kort")).toBeUndefined();
    expect(parseSubmissionId("a1b2c3d4&status=ok")).toBeUndefined();
    expect(parseSubmissionId(undefined)).toBeUndefined();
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

  it("sletter bare utkastet som hører til den bekreftede innsendingen", () => {
    const sent = { fields: { rawText: "2 egg" }, sentAs: ID_A };
    expect(shouldDiscardDraft(sent, ID_A)).toBe(true);
    // Gammel bekreftelse i adressen sletter ikke en ny, ubekreftet innsending.
    expect(shouldDiscardDraft({ ...sent, sentAs: ID_B }, ID_A)).toBe(false);
    // Tekst skrevet etter innsendingen (ingen sentAs) slettes aldri.
    expect(shouldDiscardDraft({ fields: { rawText: "ny" } }, ID_A)).toBe(false);
    expect(shouldDiscardDraft(sent, undefined)).toBe(false);
    expect(shouldDiscardDraft(null, ID_A)).toBe(false);
  });
});
