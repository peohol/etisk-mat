import {
  AttributeProvenance,
  EvidenceItem,
  massValueOf,
  type GramPerPieceBySize,
  type VariantWeight,
} from "@etisk-mat/domain";
import { bestAutoMatch, type MatchableFood } from "./matchFood";
import {
  MATVARETABELLEN_FOODS_ENDPOINT,
  MATVARETABELLEN_LICENSE,
  MATVARETABELLEN_PUBLISHER,
  MATVARETABELLEN_SOURCE_RECORD_ID,
  MATVARETABELLEN_TITLE,
} from "./sourceInfo";
import {
  NORWEGIAN_TO_FAO,
  faoSourcedDensityFor,
  massFactDescriptor,
  portionWeightsOf,
  resolvePortionMassFacts,
  resolveSpoonDensityFact,
} from "./mapFood";
import { NUTRITION_CONFIDENCE } from "./nutritionTable";
import { reserveMassFactsFor, withReserveWeights } from "./reserveWeights";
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
 *   3. **Reservekildene:** USDA fyller inn vekter begge mangler (`withReserveWeights`, ADR 20261231-d6v7).
 *
 * REN logikk – ingen nettverk, ingen lagring. Returnerer `undefined` når ingen godkjent kilde dekker
 * ingrediensen (kaller setter da ingen verdi – «ingen påstand uten kilde»).
 */

/** Masse-faktatall + kildebelegg for en ingrediens. */
export interface ResolvedIngredientMassFacts {
  densityGramPerMl?: number;
  gramPerPiece?: number;
  /** Kildens vekt for små og store stykker (#918). */
  gramPerPieceBySize?: GramPerPieceBySize;
  /** Varianter som veier noe annet (bakepotet, makaroni). */
  variantWeights?: VariantWeight[];
  /** Kildebelagte standardvekter per telt delenhet (ADR 0123), nøklet på delenhet-etiketten. */
  gramPerCountedUnit?: Record<string, number>;
  /** Bevis som underbygger faktatallene (holdes utenfor ingrediensens nærings-`evidenceIds`). */
  evidence: EvidenceItem[];
  /** Attributt-provenance for hvert faktatall (input til masse-/kildegaten). */
  attributeProvenance: AttributeProvenance[];
  /** Hvilken kilde tallene kom fra. */
  source: "matvaretabellen" | "fao" | "usda";
  /** Matvaren/raden tallene ble utledet fra (sporbarhet). */
  matchedFoodName: string;
}

/** Matvaretabellen-snapshoten som matchbare matvarer (navn → masse-faktatall). */
const MATCHABLE_FOODS: MatchableFood[] = matvaretabellenTestSnapshot.rows.map((row) => ({
  foodId: row.raw.foodId,
  foodName: row.raw.foodName,
}));

function normalize(name: string): string {
  return name.toLowerCase().normalize("NFC").trim();
}

/** Stabil id-bit fra ingrediens-id-en (kun [a-z0-9_]). */
function idKey(ingredientId: string): string {
  return ingredientId
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/** `SourceMetadata` for Matvaretabellen-utledede masse-faktatall for en ingrediens. */
function matvaretabellenMassSource(
  ingredientId: string,
  foodId: string,
  retrievedAt: string,
): unknown {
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
  // Skje-utledet tetthet (ADR 0126): samme fallback som korpus-byggingen (`mapRow`). Legg bare til
  // skje-tettheten når matvaren mangler dl-tetthet OG ikke dekkes av FAO-aliasen, slik at
  // `?? fromFao` fortsatt gir FAO forrang for de varene den dekker (bakepulver, hvitløkspulver, …).
  // FAO-aliaset sjekkes mot BÅDE input-navnet OG den MATCHEDE radens navn (Codex P2): `bestAutoMatch`
  // folder diakritiske tegn (ø→o), så et input som «hvitlokspulver» matcher raden «Hvitløkspulver»,
  // men det eksakte alias-oppslaget på det foldede input-navnet bommer (nøkkelen har ø). Radens
  // foodName bærer korrekte tegn, så vi unngår å gi en FAO-dekket vare feil skje-tetthet (0,8 vs 0,32).
  const hasDlDensity = facts.some((f) => f.field === "densityGramPerMl");
  const hasFaoAlias =
    NORWEGIAN_TO_FAO[normalize(name)] !== undefined ||
    NORWEGIAN_TO_FAO[normalize(row.raw.foodName)] !== undefined;
  if (!hasDlDensity && !hasFaoAlias) {
    const spoon = resolveSpoonDensityFact(row.portions);
    if (spoon) facts.push(spoon);
  }
  if (facts.length === 0) return undefined;

  const source = matvaretabellenMassSource(ingredientId, row.raw.foodId, retrievedAt);
  const evidence: EvidenceItem[] = [];
  const attributeProvenance: AttributeProvenance[] = [];
  for (const fact of facts) {
    const desc = massFactDescriptor(fact);
    const evidenceId = `ev-massfact-${idKey(ingredientId)}-${desc.key}`;
    evidence.push(
      EvidenceItem.parse({
        id: evidenceId,
        subjectType: "ingredient",
        subjectId: ingredientId,
        claim:
          `${desc.label} ${fact.value} ${fact.attributeUnit} utledet av porsjonsmål ` +
          `(${fact.sourceMeasure}, ${MATVARETABELLEN_TITLE}, matvare ${row.raw.foodId}).`,
        source,
        confidence: NUTRITION_CONFIDENCE,
        retrievedAt,
        notes: "Masse-faktatall for enhetsomregning (ikke et næringstall).",
      }),
    );
    attributeProvenance.push(
      AttributeProvenance.parse({
        id: `attr-massfact-${idKey(ingredientId)}-${desc.key}`,
        subjectType: "ingredient",
        subjectId: ingredientId,
        attribute: desc.attribute,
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
    ...portionWeightsOf(facts),
    evidence,
    attributeProvenance,
    source: "matvaretabellen",
    matchedFoodName: row.raw.foodName,
  };
}

/**
 * Gram av varen på én brødskive, fra Matvaretabellens porsjonsmål «pr brødskive» (smør: 5 g). `undefined`
 * når tabellen ikke har målet for varen.
 */
export function gramPerBreadSliceFor(name: string): number | undefined {
  const match = bestAutoMatch(MATCHABLE_FOODS, name);
  if (!match.confident) return undefined;
  const row = matvaretabellenTestSnapshot.rows.find((r) => r.raw.foodId === match.best?.foodId);
  return row?.portions?.find(
    (p) => p.portionName.trim().toLowerCase() === "pr brødskive" && p.unit === "g",
  )?.quantity;
}

/** FAO-fallback: tetthet fra en kuratert norsk→FAO-alias når Matvaretabellen mangler den. */
function fromFao(ingredientId: string, name: string): ResolvedIngredientMassFacts | undefined {
  const sourced = faoSourcedDensityFor(name, ingredientId);
  if (sourced === undefined) return undefined;
  return {
    densityGramPerMl: sourced.densityGramPerMl,
    evidence: [sourced.evidence],
    attributeProvenance: [sourced.attributeProvenance],
    source: "fao",
    matchedFoodName: sourced.row.foodName,
  };
}

/**
 * Masse-faktatall for en ingrediens fra hovedkildene: Matvaretabellen primær, FAO
 * fallback. Returnerer `undefined` når ingen kilde dekker ingrediensen.
 *
 * FAO-tetthet FLETTES inn når Matvaretabellen-treffet har masse-fakta (f.eks. `gramPerPiece`) MEN
 * ingen tetthet, og navnet har et FAO-alias (Codex P2, ADR 0127). Dette speiler korpus-byggingen
 * (`mapRow`), der hel-vare-vekt (stk) og FAO-tetthet sameksisterer – f.eks. jalapeño (14 g/stk +
 * 0,5 g/ml). Uten fletting stoppet `fromMatvaretabellen(...) ?? fromFao(...)` på stk-faktumet, så en
 * ikke-korpus/live jalapeño-rad ikke kunne veie ml-mengder og kildekortet ikke kunne attribuere
 * FAO-tettheten. Matvaretabellens egen tetthet (dl) har fortsatt forrang (da flettes ingenting).
 */
function fromPrimarySources(
  ingredientId: string,
  name: string,
  retrievedAt: string,
): ResolvedIngredientMassFacts | undefined {
  const mvt = fromMatvaretabellen(ingredientId, name, retrievedAt);
  if (mvt === undefined) return fromFao(ingredientId, name);
  if (mvt.densityGramPerMl !== undefined) return mvt;
  const fao = fromFao(ingredientId, name);
  if (fao?.densityGramPerMl === undefined) return mvt;
  return {
    ...mvt,
    densityGramPerMl: fao.densityGramPerMl,
    evidence: [...mvt.evidence, ...fao.evidence],
    attributeProvenance: [...mvt.attributeProvenance, ...fao.attributeProvenance],
  };
}

/** Vektene fra Matvaretabellen og FAO, og fra reservekildene der begge mangler dem. `undefined` uten kilde. */
export function resolveIngredientMassFacts(
  ingredientId: string,
  name: string,
  retrievedAt: string,
): ResolvedIngredientMassFacts | undefined {
  const primary = fromPrimarySources(ingredientId, name, retrievedAt);
  const missing = reserveMassFactsFor(name, ingredientId).filter(
    ({ attribute }) => primary === undefined || massValueOf(primary, attribute) === undefined,
  );
  const [first] = missing;
  if (first === undefined)
    return primary && withReserveWeights<ResolvedIngredientMassFacts>(name, primary);
  return withReserveWeights<ResolvedIngredientMassFacts>(name, {
    // Vektene selv legges inn av `withReserveWeights`.
    ...(primary ?? { source: "usda" as const, matchedFoodName: first.matchedFoodName }),
    evidence: [...(primary?.evidence ?? []), ...missing.map(({ evidence }) => evidence)],
    attributeProvenance: [
      ...(primary?.attributeProvenance ?? []),
      ...missing.map(({ attributeProvenance }) => attributeProvenance),
    ],
  });
}
