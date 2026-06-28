import { AttributeProvenance, EvidenceItem } from "@etisk-mat/domain";
import type { SourceMetadata } from "@etisk-mat/domain";

// Kildebelagte tettheter for de eksempel-ingrediensene som måles i volum (ts/ss/ml) og derfor
// trenger `densityGramPerMl` for å bli til masse.
//
// Prioritet (repo-eier-beslutning 2026-06-15, ADR 0082/0083): **Matvaretabellen er primær**
// tetthetskilde for norske varer den dekker – tetthet utledes entydig av «1 dl = X g»-porsjonen
// (1 dl = 100 ml ⇒ g/ml = X/100), samme måte som `mapFood.ts`. **FAO/INFOODS** (`@etisk-mat/density`)
// er fallback for varer Matvaretabellen ikke dekker. Verdiene under er FAKTA fra Matvaretabellen
// (godkjent for `density`), ikke oppdiktet; hver post bærer verdi + `EvidenceItem` + `AttributeProvenance`.

const TS = "2026-06-15T00:00:00.000Z";

/** En eksempel-ingrediens kartlagt mot en Matvaretabellen-matvare med «dl»-porsjon. */
interface MatvaretabellenDensityMapping {
  readonly ingredientId: string;
  /** Matvaretabellen-matvarekode (sporbarhet). */
  readonly foodId: string;
  readonly label: string;
  /** «1 dl = X g» fra Matvaretabellens porsjonsdata. */
  readonly gramPerDeciliter: number;
}

const MATVARETABELLEN_DENSITY: readonly MatvaretabellenDensityMapping[] = [
  // Rapsolje måles i ss/ts (volum) i eksempeloppskriftene. Matvaretabellen (matvare 08.235): 1 dl = 90 g.
  { ingredientId: "ing-rapsolje", foodId: "08.235", label: "Rapsolje", gramPerDeciliter: 90 },
];

/** Kildemetadata for en Matvaretabellen-utledet tetthet (peker på den godkjente SourceRecord-en). */
function matvaretabellenDensitySource(id: string, foodId: string): SourceMetadata {
  return {
    id,
    sourceRecordId: "src-matvaretabellen",
    sourceType: "database",
    title: "Matvaretabellen",
    url: "https://www.matvaretabellen.no/api/",
    publisher: "Mattilsynet, Helsedirektoratet og Universitetet i Oslo",
    retrievedAt: TS,
    retrievalMethod: "manual",
    reliabilityTier: "high",
    sourceVersion: `Matvare ${foodId}, porsjon «1 dl»`,
    license: "Bruk tillatt med kildeangivelse (matvaretabellen.no/api); mellomlagring tillatt.",
  };
}

/** En kildebelagt tetthet for en ingrediens: verdi + bevis + attributt-provenance. */
export interface SourcedDensity {
  densityGramPerMl: number;
  evidence: EvidenceItem;
  attributeProvenance: AttributeProvenance;
}

function buildMatvaretabellenDensity(m: MatvaretabellenDensityMapping): SourcedDensity {
  const value = Number((m.gramPerDeciliter / 100).toFixed(4)); // 1 dl = 100 ml
  const source = matvaretabellenDensitySource(`srcm-density-${m.ingredientId}`, m.foodId);
  const evidence = EvidenceItem.parse({
    id: `ev-density-${m.ingredientId}`,
    subjectType: "ingredient",
    subjectId: m.ingredientId,
    claim:
      `${m.label}: tetthet ${value} g/ml utledet av porsjonsmål ` +
      `(1 dl = ${m.gramPerDeciliter} g, Matvaretabellen, matvare ${m.foodId}).`,
    value,
    valueUnit: "g_per_ml",
    valueBasis: "absolute",
    source,
    confidence: 0.9,
    retrievedAt: TS,
    notes:
      "Masse-faktatall for enhetsomregning (ikke et næringstall). Matvaretabellen er primær " +
      "tetthetskilde; FAO/INFOODS (@etisk-mat/density) er fallback.",
  });
  const attributeProvenance = AttributeProvenance.parse({
    id: `ap-density-${m.ingredientId}`,
    subjectType: "ingredient",
    subjectId: m.ingredientId,
    attribute: "densityGramPerMl",
    value,
    valueUnit: "g/ml",
    evidenceIds: [evidence.id],
    confidence: 0.9,
    createdAt: TS,
    notes: `Tetthet fra Matvaretabellen (1 dl = ${m.gramPerDeciliter} g, matvare ${m.foodId}).`,
  });
  return { densityGramPerMl: value, evidence, attributeProvenance };
}

/** Kildebelagte tettheter for eksempel-ingrediensene (verdi + bevis + attributt-provenance). */
export const exampleSourcedDensities: readonly SourcedDensity[] = MATVARETABELLEN_DENSITY.map(
  buildMatvaretabellenDensity,
);

const BY_INGREDIENT = new Map(
  exampleSourcedDensities.map((d) => [d.attributeProvenance.subjectId, d] as const),
);

/** Slår opp en ingrediens' kildebelagte tetthet, eller `undefined` hvis ingen er kartlagt. */
export function densityForIngredient(ingredientId: string): SourcedDensity | undefined {
  return BY_INGREDIENT.get(ingredientId);
}

/** Alle tetthetsbevisene (for å koble til `Ingredient.evidenceIds` / vise kilde). */
export const exampleDensityEvidence: readonly EvidenceItem[] = exampleSourcedDensities.map(
  (d) => d.evidence,
);

/** Alle tetthets-attributtprovenansene (input til masse-/kildegaten). */
export const exampleDensityAttributeProvenance: readonly AttributeProvenance[] =
  exampleSourcedDensities.map((d) => d.attributeProvenance);
