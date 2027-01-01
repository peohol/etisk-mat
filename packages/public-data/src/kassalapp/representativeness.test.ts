import { describe, expect, it } from "vitest";
import type { KassalappProduct } from "./api";
import { nonRepresentativeFlags } from "./representativeness";

const offer = (name: string, more: Partial<KassalappProduct> = {}): KassalappProduct => ({
  name,
  ...more,
});
const category = (...names: string[]) => names.map((name) => ({ name }));
const labels = (...names: string[]) => names.map((name) => ({ name }));

describe("flagg på varer som ikke er vanlige hverdagsvarer (#641)", () => {
  it.each([
    ["merket", offer("Potetstaver m/ostesmak 12g Kiddylicious", { brand: "Kiddylicious" })],
    ["merket i navnet", offer("Hipp Stjernepasta")],
    ["hylla hos Kassalapp", offer("Potetstaver 12 g", { category: category("Barneprodukter") })],
    [
      "hylla i nettadressen",
      offer("Kalvegryte 190g", {
        url: "https://meny.no/Varer/barneprodukter/barnemat/kalvegryte-4062300281363",
      }),
    ],
    ["alderen", offer("Ris og kylling m/karri 6mnd 185g")],
    [
      "alderen til den som spiser, også på en annen hylle",
      offer("Gulrotpinner Fra 7 mnd, 20 g", { category: category("Snacks") }),
    ],
  ])("barnemat kjennes igjen på %s", (_, product) => {
    expect(nonRepresentativeFlags([product])).toContain("barnemat");
  });

  it.each([
    offer("Hvetemel 1kg", { brand: "ÄNGLAMARK" }),
    offer("Änglamark Hodekål"),
    offer("GO ECO LINSER 380 g"),
    offer("Eplecidereddik Økol.330ml"),
    offer("Peanøttsmør Crunchy 340g", {
      labels: labels("debio"),
      ingredients: "Økologiske peanøtter",
    }),
  ])("$name er økologisk", (product) => {
    expect(nonRepresentativeFlags([product])).toContain("økologisk");
  });

  it.each([
    offer("Babyspinat 65g Grønn&Frisk", { category: category("Frukt & grønt", "Salater") }),
    offer("Babyspinat", {
      url: "https://meny.no/Varer/frukt-gront/salater/babyspinat-7023026089418",
    }),
    offer("Snackstomater 200g"),
    offer("Gulrot Snacks 200g", { category: category("Frukt & grønt") }),
    offer("Babymais 1/2boks", {
      url: "https://engrosnett.no/hermetiske-produkter/babymais-1/babymais-1/2boks",
    }),
    offer("Parmesan Revet 12mnd 60g", { category: category("Ost") }),
    offer("Spekeskinke 12mnd 70g", { url: "https://meny.no/Varer/palegg-frokost/spekemat/tind-1" }),
    offer("Coop Grøtris 1kg"),
    offer("Coop Kremost Naturell 200g"),
    offer("Sukker Økonomipakke 2kg"),
    // Kassalapp har satt økologimerkene på vanlige varer.
    offer("Babybel Mini 120 g", { labels: labels("debio", "euroleaf") }),
  ])("$name er en vanlig vare", (product) => {
    expect(nonRepresentativeFlags([product])).toEqual([]);
  });

  it("det holder at én butikk sier hva varen er", () => {
    expect(
      nonRepresentativeFlags([
        offer("PASTA M/KYLLING 190 g"),
        offer("Pasta m/Kylling 190g", { category: category("Barneprodukter", "Barnemat") }),
      ]),
    ).toEqual(["barnemat"]);
  });
});
