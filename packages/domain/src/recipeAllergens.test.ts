import { describe, expect, it } from "vitest";
import { recipeDietOf } from "./animalOrigin";
import type { Ingredient, IngredientCategory } from "./ingredient";
import {
  allergenNotesNb,
  isFreshNote,
  mayContainAnyAllergen,
  recipeAllergensOf,
  type RecipeAllergenItem,
} from "./recipeAllergens";

const item = (
  canonicalName: string,
  category: IngredientCategory = "annet",
  extra: Partial<Pick<Ingredient, "allergens" | "animalOrigin">> = {},
): RecipeAllergenItem => ({
  name: canonicalName,
  ingredient: { canonicalName, category, ...extra },
});

/** Hva som varierer, som «allergen, allergen», uten setningene. */
const varyingIn = (...items: RecipeAllergenItem[]) =>
  recipeAllergensOf(items).varying.flatMap(({ allergens }) => allergens);

describe("recipeAllergensOf (#722)", () => {
  it("loff har sikkert gluten, og melk, soya, egg og sesam varierer (Kunnskaps telling)", () => {
    expect(recipeAllergensOf([item("Tomat", "grønnsak"), item("Loff", "korn")])).toEqual({
      certain: ["gluten"],
      varying: [
        {
          name: "loff",
          allergens: ["melk", "soya", "egg", "sesam"],
          text: "Noen typer loff inneholder melk, soya, egg eller sesam. Sjekk pakken.",
        },
      ],
      unknown: [],
    });
  });

  it("det retten uansett inneholder, gjentas ikke som forbehold", () => {
    const { certain, varying } = recipeAllergensOf([item("Loff", "korn"), item("Smør", "meieri")]);
    expect(certain).toEqual(["gluten", "melk"]);
    expect(varying).toMatchObject([{ name: "loff", allergens: ["soya", "egg", "sesam"] }]);
  });

  it.each([
    "Krydderblanding til stekt ris",
    "Grønnsaksbuljong",
    "Plantebasert middagsdeig",
    "Pesto",
    "Fersk pasta",
    "Husets saus",
    "Tacokrydder",
    "Pizzakrydder, kjøpt",
    "Karri",
    "Chilisaus",
    "Falafel",
    "Vegansk burger",
    "Vegetabilsk farse",
  ])("%s har ukjent innhold", (name) => {
    expect(recipeAllergensOf([item(name)]).unknown).toEqual([name.toLowerCase()]);
  });

  it.each<[string, IngredientCategory]>([
    ["Kremfløte", "meieri"],
    ["Pasta", "korn"],
    ["Pitabrød", "korn"],
    ["Italiensk krydder", "krydder_urter"],
    ["Tomatpuré", "grønnsak"],
  ])("%s (%s) får ikke noe forbehold", (name, category) => {
    const { varying, unknown } = recipeAllergensOf([item(name, category)]);
    expect({ varying, unknown }).toEqual({ varying: [], unknown: [] });
  });

  // Kunnskaps funn i #722 (varene bak prisene og vanlige merker) og kontrollens i PR 732.
  it.each<[string, readonly string[], readonly string[]]>([
    ["Fersk mozzarella", ["melk"], []],
    ["Balsamicoeddik", ["sulfitt"], []],
    ["Rødvinseddik", ["sulfitt"], []],
    ["Vineddik", ["sulfitt"], []],
    ["Eplecidereddik", [], ["sulfitt"]],
    ["Sterk chilisaus", [], ["sulfitt", "soya", "sennep", "gluten", "selleri"]],
    ["Søt chilisaus", [], []],
    ["Sriracha", [], ["sulfitt", "soya", "sennep"]],
    ["Dijonsennep", ["sennep", "sulfitt"], []],
    ["Majones", ["egg"], ["sennep"]],
    ["Sitronsaft", [], ["sulfitt"]],
    ["Limesaft", [], ["sulfitt"]],
    ["Sitron", [], []],
    ["Rødvin", [], ["sulfitt"]],
    ["Vin", [], ["sulfitt"]],
    ["Rosiner", [], ["sulfitt"]],
    ["Aprikos, tørket", [], ["sulfitt"]],
    ["Aprikos", [], []],
    ["Soyasaus", ["soya"], ["gluten"]],
    ["Tamari", ["soya"], []],
    ["Tamarindpasta", [], []],
    ["Teriyakisaus", ["soya"], ["gluten"]],
    ["Hoisinsaus", ["soya"], ["sesam", "gluten"]],
    ["Miso", ["soya"], ["gluten"]],
    ["Sjømat (blandet)", [], ["skalldyr", "bløtdyr", "fisk", "egg"]],
    ["Skalldyr", ["skalldyr"], []],
    ["Calamari", ["bløtdyr"], []],
    ["Øl", ["gluten"], []],
    ["Vørterøl", ["gluten"], []],
    ["Panko", ["gluten"], []],
    ["Løkringer", ["gluten"], []],
    ["Eggnudler", ["gluten", "egg"], []],
    ["Blåbæris", ["melk"], []],
    ["Blåbær", [], []],
    ["Udon", ["gluten"], []],
    ["Hummus", ["sesam"], []],
    ["Halva", ["sesam"], []],
    ["Marsipan", ["nøtter"], []],
    ["Nutella", ["soya", "melk", "nøtter"], []],
    ["Brie", ["melk"], []],
    ["Bakepulver", [], ["gluten"]],
    ["Ketchup", [], ["selleri"]],
    ["Tortilla", [], ["gluten"]],
    ["Planteolje", [], []],
  ])("%s: sikkert %j, varierer %j", (name, certain, varying) => {
    // Ikke en av de åpne kategoriene: der ville et navn uten kjent plante i tillegg vært ukjent.
    const only = item(name, "tørrvarer_bakevarer");
    expect([...recipeAllergensOf([only]).certain].sort()).toEqual([...certain].sort());
    expect(varyingIn(only)).toEqual(varying);
    expect(recipeAllergensOf([only]).unknown).toEqual([]);
  });

  it("potetlefse har sikkert gluten, og maislefse ikke", () => {
    expect(recipeAllergensOf([item("Potetlefse")]).certain).toEqual(["gluten"]);
    expect(recipeAllergensOf([item("Maislefse")]).certain).toEqual([]);
  });

  it("plantebasert middagsdeig er ukjent, med soya som sikkert og gluten og egg som mulige", () => {
    const deig = item("Plantebasert middagsdeig");
    expect(recipeAllergensOf([deig]).certain).toEqual(["soya"]);
    expect(varyingIn(deig)).toEqual(["gluten", "egg"]);
  });

  it("nypresset saft har ikke sulfitt", () => {
    expect(["nypresset", "ferskpresset", "saft av ½ lime"].every(isFreshNote)).toBe(true);
    expect([undefined, "½ kopp", "til servering"].some(isFreshNote)).toBe(false);
    expect(varyingIn({ ...item("Limesaft", "frukt"), fresh: true })).toEqual([]);
  });

  it("vegansk loff har verken melk eller egg", () => {
    expect(varyingIn(item("Vegansk loff", "korn"))).toEqual(["soya", "sesam"]);
  });

  it("en eksplisitt allergenvurdering er fasit", () => {
    expect(recipeAllergensOf([item("Loff", "korn", { allergens: ["gluten"] })])).toEqual({
      certain: ["gluten"],
      varying: [],
      unknown: [],
    });
  });

  it("et nytt navn skjuler ikke usikkerheten, og en ukjent ingrediens har ukjent innhold", () => {
    const renamed = {
      ...item("Skiver", "korn"),
      imported: { canonicalName: "Loff", category: "korn" as const },
    };
    expect(recipeAllergensOf([renamed]).varying[0]?.name).toBe("skiver");
    expect(recipeAllergensOf([{ name: "ing-borte" }]).unknown).toEqual(["ing-borte"]);
  });
});

describe("fisk og skalldyr", () => {
  it("lysing gir fisk, og retten skjules for den som unngår fisk", () => {
    const allergens = recipeAllergensOf([item("Lysing", "fisk_skalldyr")]);
    expect(allergens).toEqual({ certain: ["fisk"], varying: [], unknown: [] });
    expect(mayContainAnyAllergen(allergens, ["fisk"])).toBe(true);
  });

  it("et navn vi ikke kjenner, gir ukjent innhold, også når redaktøren har flyttet varen", () => {
    const moved: RecipeAllergenItem = {
      ...item("Vågeblom", "annet"),
      imported: { canonicalName: "Vågeblom", category: "fisk_skalldyr" },
    };
    for (const fish of [item("Vågeblom", "fisk_skalldyr"), moved]) {
      const allergens = recipeAllergensOf([fish]);
      expect(allergens.unknown).toEqual(["vågeblom"]);
      expect(mayContainAnyAllergen(allergens, ["fisk"])).toBe(true);
    }
  });

  it("kjente navn og varer med eget forbehold eller egen vurdering er ikke ukjente", () => {
    for (const known of [
      item("Torsk", "fisk_skalldyr"),
      item("Reker", "fisk_skalldyr"),
      item("Blåskjell", "fisk_skalldyr"),
      item("Sjømat (blandet)", "fisk_skalldyr"),
      item("Vågeblom", "fisk_skalldyr", { allergens: ["fisk"] }),
    ])
      expect(recipeAllergensOf([known]).unknown).toEqual([]);
  });

  it("challah gir gluten og egg, og en rett med den er ikke vegansk", () => {
    const challah = { canonicalName: "Challah", category: "korn" as const };
    expect(recipeAllergensOf([item("Challah", "korn")]).certain).toEqual(["gluten", "egg"]);
    expect(recipeDietOf([challah])).toEqual({ diet: "vegetarisk" });
  });
});

describe("mayContainAnyAllergen", () => {
  const bread = recipeAllergensOf([item("Loff", "korn")]);
  const spice = recipeAllergensOf([item("Krydderblanding til stekt ris")]);

  it("loff er utrygt for melk, soya, egg, sesam og gluten, men ikke for fisk", () => {
    for (const allergen of ["melk", "soya", "egg", "sesam", "gluten"] as const)
      expect(mayContainAnyAllergen(bread, [allergen])).toBe(true);
    expect(mayContainAnyAllergen(bread, ["fisk"])).toBe(false);
  });

  it("ukjent innhold er utrygt for alle, men ingenting skjules uten et valg", () => {
    expect(mayContainAnyAllergen(spice, ["lupin"])).toBe(true);
    expect(mayContainAnyAllergen(spice, [])).toBe(false);
  });
});

describe("allergenNotesNb", () => {
  it("soyasaus og saft på flaske har egne setninger", () => {
    const allergens = recipeAllergensOf([item("Soyasaus"), item("Sitronsaft", "frukt")]);
    expect(allergenNotesNb(allergens).map((note) => note.text)).toEqual([
      "De fleste typer soyasaus inneholder hvete (gluten). Sjekk pakken.",
      "Sitronsaft på flaske kan være tilsatt sulfitt. Ferskpresset er uten. Sjekk pakken.",
    ]);
  });

  it("bruker Kunnskaps tekster", () => {
    const allergens = recipeAllergensOf([
      item("Loff", "korn"),
      item("Krydderblanding til stekt ris"),
    ]);
    expect(allergenNotesNb(allergens)).toEqual([
      {
        label: "Varierer mellom merker",
        text: "Noen typer loff inneholder melk, soya, egg eller sesam. Sjekk pakken.",
      },
      {
        label: "Ukjent innhold",
        text: "Vi vet ikke hvilke allergener krydderblanding til stekt ris inneholder. Sjekk pakken.",
      },
    ]);
  });
});
