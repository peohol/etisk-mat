import { AttributeProvenance, EvidenceItem } from "@etisk-mat/domain";
import { resolveSourcedDensity, type SourcedDensity } from "@etisk-mat/density";
import { bestAutoMatch, type MatchableFood } from "./matchFood";
import {
  MATVARETABELLEN_FOODS_ENDPOINT,
  MATVARETABELLEN_LICENSE,
  MATVARETABELLEN_PUBLISHER,
  MATVARETABELLEN_SOURCE_RECORD_ID,
  MATVARETABELLEN_TITLE,
  NUTRITION_CONFIDENCE,
  resolvePortionMassFacts,
} from "./mapFood";
import { matvaretabellenTestSnapshot } from "./snapshot";

/**
 * Resolver for masse-faktatall (tetthet / standardvekt per stk) til en ingrediens (ADR 0082/0083).
 *
 * Prioritet (repo-eier-beslutning 2026-06-15):
 *   1. **Matvaretabellen (primær):** matcher ingrediensnavnet (norsk) mot den godkjente
 *      Matvaretabellen-snapshoten (`bestAutoMatch`); ved et trygt basisvare-treff utledes tetthet
 *      («1 dl = X g») og/eller standardvekt («stk»-porsjon) av porsjonsdataen (`resolvePortionMassFacts`),
 *      med `EvidenceItem` + `AttributeProvenance` belagt mot Matvaretabellen.
 *   2. **FAO/INFOODS (fallback):** når Matvaretabellen mangler tetthet, og navnet finnes i en kuratert
 *      norsk→FAO-alias, hentes tettheten fra FAO-laget (`@etisk-mat/density`).
 *
 * REN logikk – ingen nettverk, ingen lagring. Returnerer `undefined` når ingen godkjent kilde dekker
 * ingrediensen (kaller setter da ingen verdi – «ingen påstand uten kilde»).
 */

/** Masse-faktatall + kildebelegg for en ingrediens. */
export interface ResolvedIngredientMassFacts {
  densityGramPerMl?: number;
  gramPerPiece?: number;
  /** Bevis som underbygger faktatallene (holdes utenfor ingrediensens nærings-`evidenceIds`). */
  evidence: EvidenceItem[];
  /** Attributt-provenance for hvert faktatall (input til masse-/kildegaten). */
  attributeProvenance: AttributeProvenance[];
  /** Hvilken kilde tallene kom fra. */
  source: "matvaretabellen" | "fao";
  /** Matvaren/raden tallene ble utledet fra (sporbarhet). */
  matchedFoodName: string;
}

/** Matvaretabellen-snapshoten som matchbare matvarer (navn → masse-faktatall). */
const MATCHABLE_FOODS: MatchableFood[] = matvaretabellenTestSnapshot.rows.map((row) => ({
  foodId: row.raw.foodId,
  foodName: row.raw.foodName,
}));

/**
 * Kuratert norsk→FAO-alias for fallback når Matvaretabellen mangler tetthet. FAO-radene er
 * engelske, så et automatisk navnesøk er ikke trygt; aliasene legges til manuelt ved behov.
 */
const NORWEGIAN_TO_FAO: Readonly<Record<string, string>> = {
  rapsolje: "Oil, rapeseed (at 20 C)",
  olivenolje: "Oil, vegetable, olive",
  maisolje: "Oil, vegetable, corn",
  kokosolje: "Oil, vegetable, coconut",
  peanøttolje: "Oil, vegetable, peanut",
  soyaolje: "Oil, vegetable, soya",
};

function normalize(name: string): string {
  return name.toLowerCase().normalize("NFC").trim();
}

/** Stabil id-bit fra ingrediens-id-en (kun [a-z0-9_]). */
function idKey(ingredientId: string): string {
  return ingredientId.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

/** `SourceMetadata` for Matvaretabellen-utledede masse-faktatall for en ingrediens. */
function matvaretabellenMassSource(ingredientId: string, foodId: string, retrievedAt: string): unknown {
  return {
    id: `srcm-massfact-${idKey(ingredientId)}`,
    sourceRecordId: MATVARETABELLEN_SOURCE_RECORD_ID,
    sourceType: "database",
    title: MATVARETABELLEN_TITLE,
    url: MATVARETABELLEN_FOODS_ENDPOINT,
    publisher: MATVARETABELLEN_PUBLISHER,
    retrievedAt,
    retrievalMethod: "api",
    reliabilityTier: "high",
    sourceVersion: `nb/foods.json, matvare ${foodId} (uversjonert API)`,
    license: MATVARETABELLEN_LICENSE,
    notes: `Masse-faktatall utledet av porsjonsdata for matvare ${foodId}. Matvaretabellen oppgis som kilde.`,
  };
}

/** Bygger Matvaretabellen-belagte masse-faktatall fra en matchet matvare. */
function fromMatvaretabellen(
  ingredientId: string,
  name: string,
  retrievedAt: string,
): ResolvedIngredientMassFacts | undefined {
  const match = bestAutoMatch(MATCHABLE_FOODS, name);
  if (!match.confident || match.best === null) return undefined;
  const row = matvaretabellenTestSnapshot.rows.find((r) => r.raw.foodId === match.best?.foodId);
  if (row === undefined) return undefined;
  const facts = resolvePortionMassFacts(row.portions);
  if (facts.length === 0) return undefined;

  const source = matvaretabellenMassSource(ingredientId, row.raw.foodId, retrievedAt);
  const evidence: EvidenceItem[] = [];
  const attributeProvenance: AttributeProvenance[] = [];
  const values: { densityGramPerMl?: number; gramPerPiece?: number } = {};

  for (const fact of facts) {
    values[fact.field] = fact.value;
    const key = fact.field === "densityGramPerMl" ? "density" : "grampiece";
    const evidenceId = `ev-massfact-${idKey(ingredientId)}-${key}`;
    const label = fact.field === "densityGramPerMl" ? "Tetthet" : "Standardvekt per stykk";
    evidence.push(
      EvidenceItem.parse({
        id: evidenceId,
        subjectType: "ingredient",
        subjectId: ingredientId,
        claim:
          `${label} ${fact.value} ${fact.attributeUnit} utledet av porsjonsmål ` +
          `(${fact.sourceMeasure}, ${MATVARETABELLEN_TITLE}, matvare ${row.raw.foodId}).`,
        source,
        confidence: NUTRITION_CONFIDENCE,
        retrievedAt,
        notes: "Masse-faktatall for enhetsomregning (ikke et næringstall).",
      }),
    );
    attributeProvenance.push(
      AttributeProvenance.parse({
        id: `attr-massfact-${idKey(ingredientId)}-${key}`,
        subjectType: "ingredient",
        subjectId: ingredientId,
        attribute: fact.field,
        value: fact.value,
        valueUnit: fact.attributeUnit,
        evidenceIds: [evidenceId],
        confidence: NUTRITION_CONFIDENCE,
        createdAt: retrievedAt,
        notes: `Masse-faktatall fra ${MATVARETABELLEN_TITLE} (${fact.sourceMeasure}, matvare ${row.raw.foodId}).`,
      }),
    );
  }

  return {
    ...values,
    evidence,
    attributeProvenance,
    source: "matvaretabellen",
    matchedFoodName: row.raw.foodName,
  };
}

/** FAO-fallback: tetthet fra en kuratert norsk→FAO-alias når Matvaretabellen mangler den. */
function fromFao(ingredientId: string, name: string): ResolvedIngredientMassFacts | undefined {
  const faoFoodName = NORWEGIAN_TO_FAO[normalize(name)];
  if (faoFoodName === undefined) return undefined;
  let sourced: SourcedDensity;
  try {
    sourced = resolveSourcedDensity({ ingredientId, foodName: faoFoodName, label: name });
  } catch {
    return undefined;
  }
  return {
    densityGramPerMl: sourced.densityGramPerMl,
    evidence: [sourced.evidence],
    attributeProvenance: [sourced.attributeProvenance],
    source: "fao",
    matchedFoodName: faoFoodName,
  };
}

/**
 * Resolver masse-faktatall for en ingrediens fra godkjente kilder: Matvaretabellen primær, FAO
 * fallback. Returnerer `undefined` når ingen kilde dekker ingrediensen.
 */
export function resolveIngredientMassFacts(
  ingredientId: string,
  name: string,
  retrievedAt: string,
): ResolvedIngredientMassFacts | undefined {
  return fromMatvaretabellen(ingredientId, name, retrievedAt) ?? fromFao(ingredientId, name);
}
