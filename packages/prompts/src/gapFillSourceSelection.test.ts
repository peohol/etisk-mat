import { describe, expect, it } from "vitest";
import {
  GAP_FILL_DIMENSION_GUIDES,
  gapFillSourceSelectionPrompt,
} from "./gapFillSourceSelection";
import { PROMPT_VERSIONS } from "./versions";

const ctx = {
  ingredientId: "ing-mvt-kremflote",
  ingredientName: "Kremfløte",
  dimension: "nutrition",
  category: "meieri",
  adminComment: "Varen heter «kremfløte» i Matvaretabellen.",
  adminSourceUrl: "https://example.invalid/kremflote",
  adminSourceApproved: false,
};

describe("gapFillSourceSelectionPrompt", () => {
  const prompt = gapFillSourceSelectionPrompt(ctx);

  it("inkluderer versjon og GapFillSuggestionResult-utdataform", () => {
    expect(prompt).toContain(PROMPT_VERSIONS.gapFillSourceSelection);
    expect(prompt).toContain("GapFillSuggestionResult");
    expect(prompt).toContain('"suggestion"');
    expect(prompt).toContain('"lookupKey"');
  });

  it("holder LLM til tekst-tolkning og forbyr faktatall (prinsipp 9)", () => {
    expect(prompt).toContain("tekst-tolkning");
    expect(prompt).toContain("IKKE produser tall");
  });

  it("forbyr å crawle admins kilde-lenke (ADR 0051)", () => {
    expect(prompt).toContain("crawl den ikke");
    expect(prompt).toContain("IKKE på et godkjent domene");
  });

  it("ber agenten svare «usikker» (null) ved tvil", () => {
    expect(prompt).toContain("null");
    expect(prompt).toContain("usikker");
  });

  it("gir dimensjons-spesifikk veiledning (kilde + lookupKey)", () => {
    const guide = GAP_FILL_DIMENSION_GUIDES.find((g) => g.value === "nutrition")!;
    expect(prompt).toContain(guide.source);
    expect(prompt).toContain("Matvaretabellen");
  });

  it("tar med ingrediens, dimensjon og admins hint/lenke", () => {
    expect(prompt).toContain("ing-mvt-kremflote");
    expect(prompt).toContain("Kremfløte");
    expect(prompt).toContain("nutrition");
    expect(prompt).toContain("kremfløte» i Matvaretabellen");
    expect(prompt).toContain("https://example.invalid/kremflote");
  });

  it("markerer en godkjent kilde-lenke ulikt en ikke-godkjent", () => {
    const approved = gapFillSourceSelectionPrompt({ ...ctx, adminSourceApproved: true });
    expect(approved).toContain("på et GODKJENT domene");
  });

  it("håndterer en ukjent dimensjon trygt (be om null)", () => {
    const unknown = gapFillSourceSelectionPrompt({ ...ctx, dimension: "taste" });
    expect(unknown).toContain("ukjent dimensjon");
  });

  it("krever norsk bokmål, confidence og needs_review", () => {
    expect(prompt).toContain("norsk bokmål");
    expect(prompt).toContain("confidence");
    expect(prompt).toContain("needs_review");
  });
});
