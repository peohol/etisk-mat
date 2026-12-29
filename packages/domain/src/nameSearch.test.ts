import { describe, expect, it } from "vitest";
import { nameSearchIndex } from "./nameSearch";

describe("søk på navn i en kildetabell", () => {
  const index = nameSearchIndex(
    ["Sauce, hot chile", "Peppers, hot, raw", "Hot sauce", "Œuf, crème"],
    (name) => [name],
    (name) => name,
  );

  it("krever alle ordene og setter hovedleddet først", () => {
    expect(index.search("hot sauce")).toEqual(["Hot sauce", "Sauce, hot chile"]);
    expect(index.search("hot sauce", 1)).toEqual(["Hot sauce"]);
    expect(index.search("hot milk")).toEqual([]);
  });

  it("ser bort fra aksenter, og et tomt søk gir ingenting", () => {
    expect(index.search("oeuf creme")).toEqual(["Œuf, crème"]);
    expect(index.search(" , ")).toEqual([]);
  });
});
