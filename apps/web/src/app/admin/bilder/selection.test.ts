import { describe, expect, it } from "vitest";
import { defaultSelection, toggleSelection } from "./selection";

const card = (id: string, subjectKey: string, current: unknown = null) => ({
  id,
  subjectKey,
  current,
});

describe("valg av bildeforslag", () => {
  const cards = [card("ny", "gulrot"), card("gammel", "gulrot"), card("løk", "løk", { url: "x" })];

  it("velger det nyeste forslaget, men ikke det som erstatter et bilde i bruk", () => {
    expect([...defaultSelection(cards)]).toEqual(["ny"]);
  });

  it("bytter forslag innen samme motiv og lar andre motiver være", () => {
    const withOnion = toggleSelection(defaultSelection(cards), cards[2]!, cards);
    expect([...toggleSelection(withOnion, cards[1]!, cards)].sort()).toEqual(["gammel", "løk"]);
  });

  it("fjerner et valg med et nytt trykk", () => {
    expect(toggleSelection(new Set(["ny"]), cards[0]!, cards).size).toBe(0);
  });
});
