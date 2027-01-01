import { describe, expect, it } from "vitest";
import { suggestBiodiversityRisk } from "./biodiversityRubric";
import { POORE_NEMECEK_PRODUCT_NAMES } from "./pooreNemecek";

describe("suggestBiodiversityRisk (ADR 0076)", () => {
  it("bruker P&N-produktet som sterkest signal (også når kategori er «annet»)", () => {
    // Potet får kategori «annet» fra matvaregruppe 06; produktet «Potatoes» gir likevel low.
    expect(suggestBiodiversityRisk("potet", "annet", "Potatoes")?.risk).toBe("low");
    expect(suggestBiodiversityRisk("tofu", "annet", "Tofu")?.risk).toBe("very_high");
    expect(suggestBiodiversityRisk("x", "annet", "Palm Oil")?.risk).toBe("very_high");
    expect(suggestBiodiversityRisk("x", "annet", "Coffee")?.risk).toBe("high");
    expect(suggestBiodiversityRisk("x", "annet", "Bovine Meat (beef herd)")?.risk).toBe("high");
    expect(suggestBiodiversityRisk("x", "annet", "Milk")?.risk).toBe("moderate");
    // Et eksplisitt opplistet lav-risiko plante-produkt → low.
    expect(suggestBiodiversityRisk("x", "annet", "Brassicas")?.risk).toBe("low");
  });

  it("gjetter ALDRI «low» for et usikkert/utelatt produkt – det går til review (undefined)", () => {
    // Tropisk vare ingen har vurdert, er bevisst utelatt → review, ikke silent low.
    expect(suggestBiodiversityRisk("maniok", "grønnsak", "Cassava")).toBeUndefined();
    // Et produkt som ikke finnes i snapshotet → review.
    expect(suggestBiodiversityRisk("x", "annet", "Ukjent Produkt")).toBeUndefined();
  });

  it("klassifiserer HVERT P&N-produkt i snapshotet (driver/animalsk/low) eller utelater det bevisst", () => {
    // Vern mot at et nytt P&N-produkt smyger seg inn uklassifisert. De bevisst utelatte (→ review).
    const DELIBERATELY_OMITTED = new Set(["Cassava"]);
    for (const product of POORE_NEMECEK_PRODUCT_NAMES) {
      const suggestion = suggestBiodiversityRisk("", undefined, product);
      if (DELIBERATELY_OMITTED.has(product)) {
        expect(suggestion, `${product} skal være utelatt (review)`).toBeUndefined();
      } else {
        expect(suggestion, `${product} mangler klassifisering`).toBeDefined();
      }
    }
  });

  it("cashew er tropisk med forhøyet risiko, mens andre nøtter er som før (#935)", () => {
    for (const name of ["Cashewnøtter", "cashewnott"]) {
      const suggestion = suggestBiodiversityRisk(name, "nøtter_frø", "Nuts");
      expect(suggestion).toMatchObject({ risk: "high", commodity: "cashewnøtter (tropisk)" });
    }
    for (const name of ["Mandler", "Pekannøtter", "Pinjekjerner"]) {
      expect(suggestBiodiversityRisk(name, "nøtter_frø", "Nuts")?.risk).toBe("low");
    }
  });

  it("banan, rørsukker og avokado følger Kunnskaps vurdering (#805)", () => {
    expect(suggestBiodiversityRisk("banan", "frukt", "Bananas")?.risk).toBe("low");
    expect(suggestBiodiversityRisk("x", "annet", "Cane Sugar")).toMatchObject({
      risk: "moderate",
      source: "poore-nemecek",
    });
    // Kategorien alene ville gitt lav risiko.
    expect(suggestBiodiversityRisk("Avokado", "grønnsak")?.risk).toBe("moderate");
    expect(suggestBiodiversityRisk("avokadoer", "frukt")?.risk).toBe("moderate");
    // Kodens eget P&N-forslag for avokado er en samlekategori med lav risiko.
    expect(suggestBiodiversityRisk("avokado", "frukt", "Other Fruit")?.risk).toBe("moderate");
    expect(suggestBiodiversityRisk("mango", "frukt", "Other Fruit")?.risk).toBe("low");
  });

  it("flagger avskogingsdrivere høyt via nøkkelord (uten produkt)", () => {
    expect(suggestBiodiversityRisk("tofu")?.risk).toBe("very_high");
    expect(suggestBiodiversityRisk("soyabønner")?.risk).toBe("very_high");
    expect(suggestBiodiversityRisk("palmeolje")?.risk).toBe("very_high");
    expect(suggestBiodiversityRisk("mørk sjokolade")?.risk).toBe("high");
    expect(suggestBiodiversityRisk("kaffe")?.risk).toBe("high");
    expect(suggestBiodiversityRisk("oksekjøtt")?.risk).toBe("high");
  });

  it("fanger regelrette BØYNINGER av de korte kjøtt-ordene, men ikke kolliderende ord (ADR 0091)", () => {
    // Tidligere bommet flertall/bestemt form på \b\b-grensa («sauer», «okser», «kuer», «kalver»).
    expect(suggestBiodiversityRisk("sauer")?.risk).toBe("high");
    expect(suggestBiodiversityRisk("okser")?.risk).toBe("high");
    expect(suggestBiodiversityRisk("kuer")?.risk).toBe("high");
    expect(suggestBiodiversityRisk("kalver")?.risk).toBe("high");
    expect(suggestBiodiversityRisk("biffen")?.risk).toBe("high");
    // Avgrenset (ikke for vid): kolliderende ord skal IKKE flagges via kjøtt-stammene. Genitiv-`s`
    // er utelatt nettopp for at «sau» ikke skal sluke «saus» (ADR 0091).
    expect(suggestBiodiversityRisk("saus")).toBeUndefined(); // ikke «sau»
    expect(suggestBiodiversityRisk("lampe")).toBeUndefined(); // ikke «lam»
    expect(suggestBiodiversityRisk("kurv")).toBeUndefined(); // ikke «ku»
  });

  it("setter tempererte plantevekster lavt og animalske moderat", () => {
    expect(suggestBiodiversityRisk("potet", "grønnsak")?.risk).toBe("low");
    expect(suggestBiodiversityRisk("havregryn", "korn")?.risk).toBe("low");
    expect(suggestBiodiversityRisk("olivenolje", "fett_olje")?.risk).toBe("low");
    expect(suggestBiodiversityRisk("melk", "meieri")?.risk).toBe("moderate");
    expect(suggestBiodiversityRisk("egg", "egg")?.risk).toBe("moderate");
  });

  it("nøkkelord vinner over kategori (soya i belgfrukt → very_high, ikke low)", () => {
    expect(suggestBiodiversityRisk("edamame", "belgfrukt")?.risk).toBe("very_high");
    // Vanlig belgfrukt uten avskogingsnøkkelord faller til low.
    expect(suggestBiodiversityRisk("røde linser", "belgfrukt")?.risk).toBe("low");
  });

  it("gir ikke ghee, smør, kokos og margarin lav risiko som temperert planteolje (#1112)", () => {
    for (const name of ["ghee", "smør"]) {
      expect(suggestBiodiversityRisk(name, "meieri")?.risk, name).toBe("moderate");
      expect(suggestBiodiversityRisk(name, "fett_olje"), name).toBeUndefined();
    }
    for (const name of ["kokosolje", "margarin", "frityrolje"]) {
      expect(suggestBiodiversityRisk(name, "fett_olje"), name).toBeUndefined();
    }
    expect(suggestBiodiversityRisk("kokosmel", "nøtter_frø")).toBeUndefined();
    expect(suggestBiodiversityRisk("soyamel", "belgfrukt")?.risk).toBe("very_high");
    expect(suggestBiodiversityRisk("linfrøolje", "fett_olje")?.risk).toBe("low");
  });

  it("returnerer undefined når ingenting passer trygt (→ review)", () => {
    expect(suggestBiodiversityRisk("safran", "krydder_urter")).toBeUndefined();
    expect(suggestBiodiversityRisk("noe ukjent")).toBeUndefined();
  });

  it("bærer med en sporbar vare-streng", () => {
    expect(suggestBiodiversityRisk("potet", "grønnsak")?.commodity).toMatch(/temperert/);
  });
});
