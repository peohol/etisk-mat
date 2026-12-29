import { describe, expect, it } from "vitest";
import { animalOriginOf, isPartlyAnimal, isWelfareRelevant, recipeDietOf } from "./animalOrigin";
import type { AnimalOrigin, IngredientCategory } from "./ingredient";
import { applyIngredientDisplayOverride } from "./ingredientDisplayOverride";
import { Ingredient } from "./ingredient";

const TS = "2026-12-26T00:00:00.000Z";
function ingredient(
  canonicalName: string,
  category: IngredientCategory = "annet",
  extra: Partial<Ingredient> = {},
): Ingredient {
  return Ingredient.parse({
    id: "ing-test",
    slug: "test",
    canonicalName,
    category,
    createdAt: TS,
    updatedAt: TS,
    ...extra,
  });
}

// Fasit skrevet for hånd ut fra hva varene lages av, ikke lest ut av koden.
describe("animalOriginOf", () => {
  it.each<[string, IngredientCategory, AnimalOrigin]>([
    // Egg, melk og honning utenfor de animalske kategoriene
    ["Honning", "tørrvarer_bakevarer", "vegetarian"],
    ["Majones", "sauser_smakstilsetninger", "vegetarian"],
    ["Aioli", "sauser_smakstilsetninger", "vegetarian"],
    ["Tartarsaus", "sauser_smakstilsetninger", "vegetarian"],
    ["Eggnudler", "korn", "vegetarian"],
    ["Smør", "fett_olje", "vegetarian"],
    ["Crème fraîche", "annet", "vegetarian"],
    ["Marengs", "annet", "vegetarian"],
    ["Kviteseidsmør", "fett_olje", "vegetarian"],
    ["Laktosefri melk", "annet", "vegetarian"],
    // Kjøtt, fisk og slakteprodukter
    ["Gelatin, plater/pulver", "annet", "non_vegetarian"],
    ["Pancetta", "annet", "non_vegetarian"],
    ["Foie gras", "annet", "non_vegetarian"],
    ["Lakserogn", "annet", "non_vegetarian"],
    ["Bonitoflak", "annet", "non_vegetarian"],
    ["Smult", "fett_olje", "non_vegetarian"],
    ["Fiskesaus", "sauser_smakstilsetninger", "non_vegetarian"],
    ["Østerssaus", "sauser_smakstilsetninger", "non_vegetarian"],
    ["Worcestersaus", "sauser_smakstilsetninger", "non_vegetarian"],
    ["Ansjospasta", "sauser_smakstilsetninger", "non_vegetarian"],
    ["Kyllingbuljong", "sauser_smakstilsetninger", "non_vegetarian"],
    ["Oksekraft", "sauser_smakstilsetninger", "non_vegetarian"],
    ["Tran, Møllers", "annet", "non_vegetarian"],
    // Varierer mellom merker
    ["Pesto, grønn, kjøpt", "sauser_smakstilsetninger", "uncertain"],
    ["Buljongpulver", "sauser_smakstilsetninger", "uncertain"],
    ["Margarin, myk", "fett_olje", "uncertain"],
    ["Mørk sjokolade", "annet", "uncertain"],
    // Navn regelen ikke kjenner, i kategoriene der sammensatte varer havner (#714)
    ["Husets saus", "sauser_smakstilsetninger", "uncertain"],
    ["Chilisaus", "sauser_smakstilsetninger", "uncertain"],
    ["Sterk chilisaus", "sauser_smakstilsetninger", "none"],
    ["Søt chilisaus", "sauser_smakstilsetninger", "none"],
    ["Aspik", "annet", "uncertain"],
    ["Hjerte i biter", "annet", "uncertain"],
    ["Potetgrateng", "annet", "uncertain"],
    ["Tomatsaus", "sauser_smakstilsetninger", "uncertain"],
    ["Krydderblanding til stekt ris", "krydder_urter", "uncertain"],
    ["Pasta, fersk", "korn", "uncertain"],
    ["Pasta, naturell, fersk, rå", "korn", "uncertain"],
    ["Fersk tagliatelle", "korn", "uncertain"],
    ["Lasagneplater, ferske", "korn", "uncertain"],
    ["Granola, hjemmelaget", "korn", "uncertain"],
    ["Kornblanding, müsli med bær", "korn", "uncertain"],
    ["Naan", "korn", "uncertain"],
    ["Potetmos, potetstappe, hjemmelaget", "grønnsak", "uncertain"],
    ["Nøttepålegg, Nugatti", "annet", "uncertain"],
    ["Cæsarsalat", "annet", "uncertain"],
    ["Panna cotta", "annet", "uncertain"],
    ["Cappucino, enkel", "annet", "uncertain"],
    ["Muffins, med sitron", "annet", "uncertain"],
    // Varen vi regner med er uten, men noen merker har melk eller egg
    ["Loff", "korn", "varies"],
    ["Grovbrød", "korn", "varies"],
    ["Griljermel", "annet", "varies"],
    // Kontrollert av Kunnskap i #714
    ["Pitabrød", "korn", "none"],
    ["Makaroni, tørr", "korn", "none"],
    ["Pizzabunn, uten fyll", "korn", "none"],
    ["Grøtris", "korn", "none"],
    ["Fersk basilikum", "krydder_urter", "none"],
    ["Fersken", "frukt", "none"],
    ["Grønnsakspostei", "annet", "none"],
    ["Pasta, tørr", "korn", "none"],
    ["Lasagneplater, tørre", "korn", "none"],
    ["Vaniljeekstrakt", "sauser_smakstilsetninger", "none"],
    // Planter med et animalsk ord i navnet
    ["Honningmelon", "frukt", "none"],
    ["Peanøttsmør", "annet", "none"],
    ["Kakaosmør", "fett_olje", "none"],
    ["Kokosmelk", "annet", "none"],
    ["Mandelpålegg", "annet", "none"],
    ["Østerssopp", "grønnsak", "none"],
    ["Tranebær, tørket", "frukt", "none"],
    ["Bifftomat", "grønnsak", "none"],
    ["Grønnsaksbuljong", "sauser_smakstilsetninger", "none"],
    ["Kyllingkrydder", "krydder_urter", "none"],
    ["Nudler, hvete, uten egg, tørr", "korn", "none"],
    ["Vegansk majones", "sauser_smakstilsetninger", "none"],
    ["Plantebasert middagsdeig", "annet", "none"],
    ["Soyasaus", "sauser_smakstilsetninger", "none"],
    ["Pak choi", "grønnsak", "none"],
    ["Tamarindpasta", "sauser_smakstilsetninger", "none"],
    ["Hermetiske tomater", "annet", "none"],
    ["Sukker", "tørrvarer_bakevarer", "none"],
  ])("%s (%s) → %s", (name, category, expected) => {
    expect(animalOriginOf(ingredient(name, category))).toBe(expected);
  });

  it("en animalsk kategori vinner alltid, uansett navn og vurdering", () => {
    expect(animalOriginOf(ingredient("Gulost", "meieri", { animalOrigin: "none" }))).toBe(
      "vegetarian",
    );
    expect(animalOriginOf(ingredient("Plantefars", "kjøtt"))).toBe("non_vegetarian");
  });

  it("en eksplisitt vurdering, kosthold og allergener teller foran navnet", () => {
    expect(animalOriginOf(ingredient("Pesto", "annet", { animalOrigin: "none" }))).toBe("none");
    const diet = { vegansk: false, vegetarisk: true, glutenfri: true };
    expect(animalOriginOf(ingredient("Kjeks", "annet", { diet }))).toBe("vegetarian");
    expect(animalOriginOf(ingredient("Husets saus", "annet", { allergens: ["fisk"] }))).toBe(
      "non_vegetarian",
    );
    // Uten egg er ikke det samme som uten noe animalsk.
    expect(animalOriginOf(ingredient("Majones uten egg", "annet", { allergens: [] }))).toBe(
      "uncertain",
    );
  });

  it("en ukjent vare i «annet» blir kjent når kategorien rettes til grønnsak", () => {
    const draft = ingredient("Pak choi", "annet");
    expect(animalOriginOf(draft)).toBe("uncertain");
    const corrected = applyIngredientDisplayOverride(draft, {
      ingredientId: "ing-test",
      category: "grønnsak",
    });
    expect(animalOriginOf(corrected)).toBe("none");
  });

  it("et nytt visningsnavn skjuler ikke at varen er animalsk", () => {
    const shown = applyIngredientDisplayOverride(ingredient("Majones"), {
      ingredientId: "ing-test",
      displayName: "Hvit saus til salat",
      category: "sauser_smakstilsetninger",
    });
    expect(shown.canonicalName).toBe("Hvit saus til salat");
    expect(animalOriginOf(shown)).toBe("vegetarian");
  });
});

describe("recipeDietOf og isWelfareRelevant", () => {
  const tomato = ingredient("Tomat", "grønnsak");
  const loff = ingredient("Loff", "korn");

  it("bare planter er vegansk", () => {
    expect(recipeDietOf([tomato, ingredient("Olivenolje", "fett_olje")])).toEqual({
      diet: "vegansk",
    });
    expect(isWelfareRelevant(tomato)).toBe(false);
  });

  it.each(["Honning", "Majones"])("planter og %s er vegetarisk, ikke vegansk", (name) => {
    expect(recipeDietOf([tomato, ingredient(name)])).toEqual({ diet: "vegetarisk" });
    expect(isWelfareRelevant(ingredient(name))).toBe(true);
  });

  it("kjøtt, fisk og gelatin gir verken kostmerke eller forbehold", () => {
    expect(recipeDietOf([tomato, ingredient("Gelatin")])).toEqual({});
    expect(recipeDietOf([loff, ingredient("Laks", "fisk_skalldyr"), ingredient("Pesto")])).toEqual(
      {},
    );
  });

  it("en vare som varierer, gir vegetarisk med forbehold og ikke noe velferdshull", () => {
    expect(recipeDietOf([tomato, loff])).toEqual({
      diet: "vegetarisk",
      condition: "Vegansk hvis loff er uten melk og egg",
    });
    expect(isWelfareRelevant(loff)).toBe(false);
  });

  it("forbeholdet sier ikke mer enn nødvendig når retten uansett har egg eller melk", () => {
    expect(recipeDietOf([loff, ingredient("Egg", "egg")])).toEqual({ diet: "vegetarisk" });
  });

  it("en vare med ukjent innhold gir bare et forbehold, og er et velferdshull", () => {
    expect(recipeDietOf([tomato, ingredient("Pesto")])).toEqual({
      condition: "Vegansk hvis pesto er uten animalske ingredienser",
    });
    expect(recipeDietOf([loff, ingredient("Pesto"), ingredient("Pesto")])).toEqual({
      condition: "Vegansk hvis loff og pesto er uten animalske ingredienser",
    });
    expect(recipeDietOf([ingredient("Honning"), ingredient("Pesto")])).toEqual({
      condition: "Vegetarisk hvis pesto er uten kjøtt og fisk",
    });
    expect(isWelfareRelevant(ingredient("Pesto"))).toBe(true);
  });

  it.each<[string, IngredientCategory, boolean]>([
    // Noe animalsk blandet med noe annet
    ["Challah", "korn", true],
    ["Majones", "sauser_smakstilsetninger", true],
    ["Pesto", "sauser_smakstilsetninger", true],
    ["Honningsennep", "sauser_smakstilsetninger", true],
    // Animalsk tvers igjennom
    ["Honning", "tørrvarer_bakevarer", false],
    ["Gelatin", "tørrvarer_bakevarer", false],
    ["Svinesmult", "fett_olje", false],
    ["Kyllingkraft", "sauser_smakstilsetninger", false],
    ["Egg", "egg", false],
    // Ikke animalsk, eller regnet uten
    ["Tomat", "grønnsak", false],
    ["Loff", "korn", false],
  ])("%s (%s) er delvis animalsk: %s (#928)", (name, category, expected) => {
    expect(isPartlyAnimal(ingredient(name, category))).toBe(expected);
  });

  it("ost som alltid lages med animalsk løpe, gir forbehold, men samme opphav som annen ost (#880)", () => {
    const parmesan = ingredient("Parmesan", "meieri");
    const gulost = ingredient("Gulost", "meieri");
    expect(recipeDietOf([tomato, ingredient("Egg", "egg"), parmesan, gulost])).toEqual({
      condition: "Vegetarisk hvis parmesan er uten animalsk løpe",
    });
    expect(recipeDietOf([tomato, gulost])).toEqual({ diet: "vegetarisk" });
    // Dyrevelferden og skårene bygger på opphavet, som er uendret.
    expect(animalOriginOf(parmesan)).toBe(animalOriginOf(gulost));
    expect(recipeDietOf([parmesan, ingredient("Pesto")])).toEqual({
      condition: "Vegetarisk hvis pesto er uten kjøtt og fisk, og parmesan er uten animalsk løpe",
    });
    expect(recipeDietOf([parmesan, ingredient("Bacon", "kjøtt")])).toEqual({});
    expect(recipeDietOf([tomato, ingredient("Vegansk parmesan")])).toEqual({ diet: "vegansk" });
  });

  it.each(["Parmigiano Reggiano", "Grana Padano", "Pecorino Romano", "Gorgonzola"])(
    "%s har animalsk løpe etter produktforskriften",
    (name) => expect(recipeDietOf([ingredient(name, "meieri")]).diet).toBeUndefined(),
  );

  it("ingen ingredienser gir ikke noe kostmerke", () => {
    expect(recipeDietOf([])).toEqual({});
  });
});
