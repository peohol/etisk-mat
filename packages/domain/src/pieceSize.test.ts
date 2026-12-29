import { describe, expect, it } from "vitest";
import { gramPerPieceFor } from "./pieceSize";

// Matvaretabellens mål for potet (06.004): stk (liten) 30 g, stk (middels) 55 g, stk (stor) 100 g.
const potet = { gramPerPiece: 55, gramPerPieceBySize: { liten: 30, stor: 100 } };
const source = (line: string, displayQuantity = 2) =>
  gramPerPieceFor({ sourceLines: [line], displayQuantity }, potet);
const note = (text: string) => gramPerPieceFor({ note: text, displayQuantity: 2 }, potet);

describe("gramPerPieceFor (#918)", () => {
  it.each([
    ["2 large baking potatoes", 100],
    ["Two large potatoes, peeled", 100],
    ["2 store bakepoteter", 100],
    ["2 potatoes, large", 100],
    ["2 potatoes (large)", 100],
    ["2 extra large potatoes", 100],
    ["1–2 large potatoes", 100],
    ["2 small potatoes", 30],
    ["2 små poteter i store terninger", 30],
    ["2 large (or 4 small) potatoes", 100],
  ])("bruker kildens vekt for størrelsen: %s", (line, grams) => {
    expect(source(line)).toBe(grams);
  });

  it.each([
    "2 potatoes",
    "2 medium potatoes",
    "2 middels store poteter",
    "2 medium-large potatoes",
    "2 small to medium potatoes",
    "2 potatoes, cut into large chunks",
    "2 potatoes, large dice",
    "2 potatoes in a large pot",
    "2 large bags potatoes",
    "large potatoes",
  ])("bruker standardvekten: %s", (line) => {
    expect(source(line)).toBe(55);
  });

  it("bruker ikke størrelsen på et annet antall enn linjens", () => {
    expect(source("2 large or 4 potatoes", 4)).toBe(55);
    expect(source("2 large potatoes", 3)).toBe(100);
  });

  it.each([
    ["store bakepoteter", 100],
    ["skrelt, store", 100],
    ["små", 30],
    ["liten, eller 2 små italienske", 30],
    ["middels store, uten frø", 55],
    ["små til middels", 55],
    ["i store terninger", 55],
    ["små tern", 55],
    ["i små staver", 55],
    ["store biter", 55],
    ["til en stor gryte", 55],
    ["lite modne", 55],
  ])("leser notatet: %s", (text, grams) => {
    expect(note(text)).toBe(grams);
  });

  it("lar notatet gå foran kildelinjen", () => {
    const line = { note: "middels", sourceLines: ["2 large potatoes"], displayQuantity: 2 };
    expect(gramPerPieceFor(line, potet)).toBe(55);
  });

  it("er som før når kilden ikke har målet, og finner ikke på en vekt", () => {
    expect(gramPerPieceFor({ note: "liten" }, { gramPerPiece: 160 })).toBe(160);
    expect(gramPerPieceFor({ note: "liten" }, { gramPerPieceBySize: { stor: 100 } })).toBe(
      undefined,
    );
    expect(gramPerPieceFor({ note: "liten" }, undefined)).toBeUndefined();
  });
});
