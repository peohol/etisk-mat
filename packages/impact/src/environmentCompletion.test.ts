import { describe, expect, it } from "vitest";
import { hasClimateValue, hasEnvironmentCoverage } from "@etisk-mat/scoring";
import { ECOTOX_SELECTION } from "./environmentCompletion";
import acquiredEnvironment from "./fixtures/acquired-environment-selection.json";
import {
  isCompleteEnvironmentLookup,
  parseEnvironmentLookupKey,
  pipelineEnvironmentEvidenceByIngredientId,
} from "./index";

/** Tallet for en indikator, eller `undefined`. */
function value(ingredientId: string, unit: string): number | undefined {
  return pipelineEnvironmentEvidenceByIngredientId
    .get(ingredientId)
    ?.find((item) => item.valueUnit === unit)?.value;
}

describe("miljøtallene Poore & Nemecek ikke har (#801)", () => {
  it("økotoksisitet og avskogingsrisiko for ingrediensene i saken", () => {
    // CTUe per kg er lest i «Synthese» i AGRIBALYSE 3.2-regnearket, risikoen i rubrikken (ADR 0044):
    // moderat (soyafôr) er 55 av 100, lav er 80.
    expect(value("ing-mozzarella", "ctue_ecotox")).toBe(55.4);
    expect(value("ing-yoghurt", "ctue_ecotox")).toBe(17.8);
    expect(value("ing-kjernemelk", "ctue_ecotox")).toBe(16.1);
    expect(value("ing-mvt-egg", "ctue_ecotox")).toBe(61.4);
    expect(value("ing-mvt-tomat", "ctue_ecotox")).toBe(11.6);
    for (const id of ["ing-mozzarella", "ing-yoghurt", "ing-kjernemelk", "ing-mvt-egg"]) {
      expect(value(id, "biodiversity_risk"), id).toBe(55);
    }
    expect(value("ing-mvt-tomat", "biodiversity_risk")).toBe(80);
  });

  it("alle med klimatall valgt for hånd har økotoksisitet, så ingen blir et nytt hull", () => {
    // Kjøringene henter klimatall automatisk, men aldri økotoksisitet. En slik ingrediens er et ærlig hull som
    // agentkøen fyller (`hasEnvironmentCoverage`), så den skal ikke stoppe kjøringen.
    const automatic = new Set(acquiredEnvironment.map(({ ingredientId }) => ingredientId));
    const incomplete = [...pipelineEnvironmentEvidenceByIngredientId].filter(
      ([id, items]) =>
        !automatic.has(id) && hasClimateValue(items, id) && !hasEnvironmentCoverage(items, id),
    );
    expect(incomplete.map(([id]) => id)).toEqual([]);
  });

  it("alle med klimatall i koden har avskogingsrisiko", () => {
    // Får en ny vare klimatall uten risiko, feiler testen: legg til en rad i BIO_ROWS, eller be Kunnskap
    // vurdere trinnet og før varen opp her så lenge.
    const missing = [...pipelineEnvironmentEvidenceByIngredientId]
      .filter(([id, items]) => hasClimateValue(items, id) && !value(id, "biodiversity_risk"))
      .map(([id]) => id)
      .sort();
    expect(missing).toEqual([]);
  });

  it("trinnene Kunnskap har avgjort, med kilden de bygger på (#805)", () => {
    // Verdiene er satt etter tabellen i saken: lav 80, moderat 55, ubetydelig 90 (ADR 0044).
    const expected: [string, number, string][] = [
      ["ing-mvt-banan", 80, "src-deduce-deforestation"],
      ["ing-mvt-majones", 80, "src-deduce-deforestation"],
      ["ing-dijonsennep", 80, "src-deduce-deforestation"],
      ["ing-sterk-chilisaus", 80, "src-deduce-deforestation"],
      ["ing-mvt-chilisaus", 80, "src-deduce-deforestation"],
      ["ing-mvt-avokado", 55, "src-deduce-deforestation"],
      ["ing-brunt-sukker", 55, "src-poore-nemecek-2018"],
      ["ing-melasse", 55, "src-poore-nemecek-2018"],
      ["ing-mvt-honning", 90, "src-agribalyse"],
      ["ing-lonnesirup", 90, "src-agribalyse"],
      ["ing-mvt-bakepulver", 90, "src-deduce-deforestation"],
      ["ing-mvt-natron", 90, "src-deduce-deforestation"],
      // Den store piloten (#696).
      ["ing-sesamfro", 55, "src-deduce-deforestation"],
      ["ing-riseddik", 80, "src-deduce-deforestation"],
      ["ing-mvt-rodvinseddik", 80, "src-deduce-deforestation"],
      ["ing-mvt-worcestersaus", 80, "src-deduce-deforestation"],
      ["ing-torket-lok", 80, "src-deduce-deforestation"],
      ["ing-hvitlokssalt", 80, "src-deduce-deforestation"],
      ["ing-mvt-ingefaer-malt", 80, "src-deduce-deforestation"],
      ["ing-sitronpepper", 55, "src-deduce-deforestation"],
      ["ing-garam-masala", 55, "src-deduce-deforestation"],
    ];
    for (const [id, risk, source] of expected) {
      const item = pipelineEnvironmentEvidenceByIngredientId
        .get(id)
        ?.find((candidate) => candidate.valueUnit === "biodiversity_risk");
      expect([id, item?.value, item?.source.sourceRecordId]).toEqual([id, risk, source]);
      expect(item?.confidence, id).toBe(0.3);
      expect(item?.claim, id).not.toContain("temperert");
    }
  });

  it("cashew er tropisk og høyere enn mandler, og rosiner følger druer (#935)", () => {
    // Forhøyet 40, lav 80 (ADR 0044). DeDuCE 2019–2023: cashew 24 363 av 5 484 679 ha per år, druer 2 153.
    const risk = (id: string) =>
      pipelineEnvironmentEvidenceByIngredientId
        .get(id)
        ?.find((candidate) => candidate.valueUnit === "biodiversity_risk");
    expect(risk("ing-mvt-cashewnotter")?.value).toBe(40);
    expect(risk("ing-mvt-cashewnotter")?.claim).toContain("tropisk");
    expect(risk("ing-mvt-cashewnotter")?.claim).not.toContain("temperert");
    expect(risk("ing-mvt-rosiner")?.value).toBe(80);
  });

  it("teriyakisaus følger soyasaus (#696)", () => {
    const risk = (id: string) =>
      pipelineEnvironmentEvidenceByIngredientId
        .get(id)
        ?.find((candidate) => candidate.valueUnit === "biodiversity_risk")?.value;
    expect(risk("ing-mvt-teriyakisaus")).toBe(25); // Svært høy (ADR 0044).
    expect(risk("ing-mvt-teriyakisaus")).toBe(risk("ing-mvt-soyasaus"));
  });

  it("stedfortredere har lavere sikkerhet og sier hvorfor", () => {
    for (const { ingredientId, standIn, rationale } of ECOTOX_SELECTION) {
      const item = pipelineEnvironmentEvidenceByIngredientId
        .get(ingredientId)
        ?.find((candidate) => candidate.valueUnit === "ctue_ecotox");
      if (!item) continue; // Ikke en ingrediens pipelinen bruker.
      expect(item.confidence, ingredientId).toBe(standIn ? 0.5 : 0.7);
      if (standIn) expect(item.notes).toContain(rationale);
    }
  });
});

describe("oppslaget en agent fyller miljøhullet med", () => {
  it("er bare fullstendig når det gir økotoksisitet", () => {
    expect(parseEnvironmentLookupKey("Cheese+agb:19590")).toMatchObject({
      source: "poore-nemecek",
      product: "Cheese",
      ecotox: { code: "19590" },
    });
    expect(isCompleteEnvironmentLookup("Cheese+agb:19590")).toBe(true);
    expect(isCompleteEnvironmentLookup("agb:19590")).toBe(true);
    expect(parseEnvironmentLookupKey("Cheese")).toMatchObject({ product: "Cheese" });
    expect(isCompleteEnvironmentLookup("Cheese")).toBe(false);
  });

  it("avviser ukjente kategorier og koder", () => {
    for (const key of [
      "",
      "+",
      "Ost+agb:19590",
      "Cheese+agb:0",
      "Cheese+Milk",
      "agb:0",
      "+agb:19590",
    ])
      expect(parseEnvironmentLookupKey(key), key).toBeNull();
  });
});
