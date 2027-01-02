import { describe, expect, it } from "vitest";
import {
  AvailabilityEntry,
  availabilityOfLine,
  availabilityProblems,
  AvailabilityRegister,
  classFromChains,
  requestedProductProblems,
  withAvailabilityEntry,
  type RequestedProduct,
} from "./availability";

const CHECKED = "2027-01-02T12:00:00.000Z";
const seen = (chain: string, lastSeen = "2026-12-20T00:00:00.000Z") => ({
  chain,
  lastSeen,
  product: "Varen 400 g",
});
const OLD = "2023-01-30T00:00:00.000Z";

/* Fasiten er regnet for hånd fra tabellen i #1147 og innspillene fra Kunnskap 2.1.2027. */
describe("klassen butikkene gir", () => {
  it.each([
    ["to kjeder, én lavpris", [seen("BUNNPRIS"), seen("MENY_NO")], "common"],
    [
      "KIWI har hatt den, og to selger den nå",
      [seen("KIWI", OLD), seen("MENY_NO"), seen("SPAR_NO")],
      "common",
    ],
    ["bare fullt utvalg", [seen("MENY_NO"), seen("SPAR_NO")], "larger_stores"],
    ["Oda og MENY", [seen("ODA_NO"), seen("MENY_NO")], "larger_stores"],
    ["bare Oda, som ikke leverer i hele landet", [seen("ODA_NO")], "unknown"],
    ["MENY har sluttet med den", [seen("MENY_NO", "2025-07-01T00:00:00.000Z")], "unknown"],
    ["bare gamle treff hos Coop", [seen("COOP_NO", OLD)], "unknown"],
    ["bare spesialbutikk", [seen("FUDI"), seen("EUROPRIS_NO")], "unknown"],
    ["ingen treff", [], "unknown"],
  ])("%s", (_name, chains, expected) => {
    expect(classFromChains(chains, CHECKED)).toBe(expected);
  });
});

const entry = (ingredientId: string, fields: object = {}) =>
  AvailabilityEntry.parse({
    ingredientId,
    class: "common",
    basis: { checkedAt: CHECKED, chains: [seen("BUNNPRIS"), seen("MENY_NO")] },
    confidence: 0.8,
    ...fields,
  });
const NOTE = "Selges bare hos FUDI, som er en spesialbutikk på nett.";

describe("registeret", () => {
  it("krever en begrunnelse når klassen ikke følger av butikkene", () => {
    const basis = { checkedAt: CHECKED, chains: [] };
    const parse = (fields: object) =>
      AvailabilityEntry.safeParse({ ...entry("ing-x"), basis, ...fields }).success;
    expect(parse({ class: "common" })).toBe(false);
    expect(parse({ class: "specialty", basis: { ...basis, note: NOTE } })).toBe(true);
    // Ett tomt søk dokumenterer ingenting.
    expect(parse({ class: "hard_to_find", basis: { ...basis, note: NOTE } })).toBe(false);
    const searched = { searchTerms: ["jack", "monterey jack"], controlSearch: "cheddar" };
    expect(parse({ class: "hard_to_find", basis: { ...basis, ...searched, note: NOTE } })).toBe(
      true,
    );
    expect(parse({ class: "unknown" })).toBe(true);
  });

  it("har én post per vare og variant, og bytter ut den som finnes", () => {
    const register = withAvailabilityEntry(
      { entries: [entry("ing-b"), entry("ing-a")] },
      {
        ...entry("ing-b"),
        confidence: 0.5,
      },
    );
    expect(
      register.entries.map(({ ingredientId, confidence }) => [ingredientId, confidence]),
    ).toEqual([
      ["ing-a", 0.8],
      ["ing-b", 0.5],
    ]);
    expect(
      AvailabilityRegister.safeParse({ entries: [entry("ing-a"), entry("ing-a")] }).success,
    ).toBe(false);
  });
});

const register: AvailabilityRegister = {
  entries: [
    entry("ing-bonner"),
    entry("ing-bonner", {
      variant: {
        name: "tørkede kidneybønner",
        terms: ["dry kidney beans"],
        conditions: ["tørket"],
      },
      class: "specialty",
      basis: { checkedAt: CHECKED, note: NOTE },
      alternative: {
        ingredientId: "ing-brune-bonner",
        text: "tørkede brune bønner",
        reason: "Samme størrelse og koketid, og like melne.",
      },
    }),
    entry("ing-ost"),
    entry("ing-ost", {
      variant: { name: "Monterey Jack", terms: ["monterey jack", "jack cheese"] },
      class: "hard_to_find",
      basis: {
        checkedAt: CHECKED,
        searchTerms: ["monterey jack", "jack ost"],
        controlSearch: "cheddar",
        note: "Ingen treff. Cheddar ga 95 varer samme dag.",
      },
    }),
    entry("ing-okra", { class: "larger_stores", basis: { checkedAt: CHECKED, note: NOTE } }),
    entry("ing-vin", { class: "unknown", basis: { checkedAt: CHECKED } }),
    entry("ing-sherry", {
      class: "vinmonopolet",
      basis: {
        checkedAt: CHECKED,
        searchTerms: ["sherry", "tørr sherry"],
        note: "Selges på Vinmonopolet.",
      },
    }),
  ],
};

describe("linjene i oppskriften", () => {
  it("bruker formen varen står i", () => {
    const line = (condition?: string) =>
      availabilityOfLine({ ingredientId: "ing-bonner", condition }, register)?.class;
    expect(line("tørket")).toBe("specialty");
    expect(line("hermetisert")).toBe("common");
    expect(line()).toBe("common");
  });

  it("stopper det som ikke er lett å få, og sier forskjell på det og en vare som ikke er vurdert", () => {
    const problems = availabilityProblems(
      [
        { ingredientId: "ing-bonner", name: "Bønner", condition: "tørket" },
        { ingredientId: "ing-ukjent", name: "Ukjent vare" },
        { ingredientId: "ing-vin", name: "Hvitvin" },
        { ingredientId: "ing-ukjent-pynt", name: "Pynt", optional: true },
        { ingredientId: "ing-okra", name: "Okra" },
      ],
      register,
    );
    expect(problems).toHaveLength(3);
    expect(problems[0]).toContain("Forslag: tørkede brune bønner");
    expect(problems[1]).toBe("«Ukjent vare» er ikke vurdert.");
    expect(problems[2]).toBe("«Hvitvin» er ikke vurdert.");
  });

  it("godtar en vare fra Vinmonopolet, men bare når den er vurdert og begrunnet", () => {
    expect(
      availabilityProblems([{ ingredientId: "ing-sherry", name: "Sherry" }], register),
    ).toEqual([]);
    const withoutNote = {
      ingredientId: "ing-sherry",
      class: "vinmonopolet",
      basis: { checkedAt: CHECKED },
      confidence: 0.9,
    };
    expect(AvailabilityEntry.safeParse(withoutNote).success).toBe(false);
  });
});

describe("varene kilden uttrykkelig ber om (osteomeletten)", () => {
  const product = (name: string, nameNb: string, role: RequestedProduct["role"] = "essential") => ({
    line: `1/2 cup ${name}`,
    name,
    nameNb,
    role,
  });
  const check = (...products: RequestedProduct[]) =>
    requestedProductProblems(
      products,
      register,
      new Map([
        ["ing-okra", "Okra"],
        ["ing-ost", "Ost"],
      ]),
    );

  it("lar ikke en sort gjemme seg bak den vanlige varen", () => {
    expect(check(product("shredded Monterey Jack cheese", "Monterey Jack-ost"))).toEqual([
      "«Monterey Jack-ost» er svært vanskelig å få i Norge, så retten må tilpasses eller forkastes.",
    ]);
    // «Ost» er vurdert, men det sier ingenting om denne.
    expect(check(product("Pepper Jack", "Pepper Jack-ost"))).toEqual([
      "«Pepper Jack-ost» er ikke vurdert.",
    ]);
  });

  it("godtar vin og sherry kilden ber om", () => {
    expect(check(product("dry sherry", "tørr sherry"))).toEqual([]);
  });

  it("finner varen også på ordene den er slått opp med", () => {
    const rice = entry("ing-naturris", {
      basis: {
        checkedAt: CHECKED,
        searchTerms: ["brun ris"],
        chains: [seen("BUNNPRIS"), seen("MENY_NO")],
      },
    });
    const names = new Map([["ing-naturris", "Naturris"]]);
    const check = (name: string) =>
      requestedProductProblems([product(name, name)], { entries: [rice] }, names);
    expect(check("Brun ris")).toEqual([]);
    expect(check("Rød ris")).toEqual(["«Rød ris» er ikke vurdert."]);
  });

  it("stopper ikke et eksempel, en anbefaling eller en vare som er å få", () => {
    expect(
      check(
        product("Monterey Jack", "Monterey Jack", "example"),
        product("Monterey Jack", "Monterey Jack", "recommended"),
        product("fresh okra", "okra"),
      ),
    ).toEqual([]);
  });
});
