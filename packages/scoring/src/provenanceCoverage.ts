import type { AttributeProvenance, Ingredient, Recipe } from "@etisk-mat/domain";

/**
 * Provenance-dekning for masse-faktatallene en oppskrift hviler på (ADR 0022).
 *
 * Dette er en REN, forklarbar sjekk – ingen håndheving, ingen kasting. Den svarer på spørsmålet
 * «har hvert masse-bestemmende faktatall i oppskriften en `AttributeProvenance`-post?», og utleder
 * et `publishable`-flagg. Skåringsfunksjonene forblir provenance-agnostiske; denne hjelperen er
 * byggesteinen et senere publiseringslag kan bruke til å gate publisering (manglende provenance
 * blokkerer publisering, jf. ADR 0022).
 *
 * Hvilke faktatall en oppskriftslinje krever, avhenger av enhetene (jf. masselaget `mass.ts` og
 * ADR 0006):
 *
 * - kanonisk `g` fra en `g`-visningsmengde → direkte måling, INGEN faktatall.
 * - kanonisk `ml` → `densityGramPerMl` kreves (volum→masse).
 * - `stk`→`g` → enten `gramPerPiece` ELLER en eksplisitt grammasse på linjen (`canonicalQuantity`).
 * - `stk`→`ml` → `densityGramPerMl` PLUSS den eksplisitte stk→volum-mengden (`canonicalQuantity`),
 *   siden `stk`-mengden ikke er deterministisk.
 *
 * Avgrensning (v1): dekker bare MASSE-faktatall (`densityGramPerMl`, `gramPerPiece`, eksplisitt
 * `stk`-`canonicalQuantity`). Dekning av næringsverdier / kildegodkjenning (approved `SourceRecord`)
 * er en separat, senere hjelper. Sjekken er TILSTEDEVÆRELSES-basert: den verifiserer at en post
 * finnes, ikke at `value` stemmer med entiteten eller at confidence er over en terskel (terskler er
 * utsatt, ADR 0021). `publishable` her betyr derfor «alle masse-faktatall er dekket»; et fullt
 * publiseringslag må i tillegg sjekke nærings-/kildedekning.
 */

/**
 * Attributt-sti-konvensjon for en eksplisitt kanonisk mengde på en oppskriftslinje. Linjen
 * identifiseres av sin posisjon (0-basert indeks = `position`, jf. komposittnøkkelen i ADR 0015).
 * Brukes som `AttributeProvenance.attribute` med `subjectType: "recipe"`, `subjectId: recipe.id`.
 */
export function recipeLineCanonicalQuantityAttribute(index: number): string {
  return `ingredients[${index}].canonicalQuantity`;
}

/** En attributt-referanse som ville dekket et faktatall (subjekt + attributtsti). */
export interface AttributeRef {
  subjectType: "ingredient" | "recipe";
  subjectId: string;
  attribute: string;
}

/** Ett masse-bestemmende faktatall som en linje krever provenance for. */
export interface RequiredMassFact {
  /** Hva som må belegges (norsk bokmål, forklarbart). */
  description: string;
  /** Minst én av disse attributt-postene må finnes for at faktatallet regnes som dekket. */
  acceptable: AttributeRef[];
  covered: boolean;
}

/** Provenance-status for masse-grunnlaget til én oppskriftslinje. */
export interface LineMassProvenanceStatus {
  /** Posisjon i `recipe.ingredients` (0-basert). */
  index: number;
  ingredientId: string;
  displayUnit: string;
  canonicalUnit: string;
  /** True hvis ingrediensdata mangler i `ingredientsById` (kan ikke vurderes). */
  unknownIngredient: boolean;
  /** Faktatallene linjen krever (tom for direkte g-måling). */
  requiredFacts: RequiredMassFact[];
  /** True hvis linjen ikke krever provenance, ELLER alle påkrevde faktatall er dekket. */
  covered: boolean;
}

export interface MassProvenanceCoverageInput {
  recipe: Recipe;
  ingredientsById: ReadonlyMap<string, Ingredient>;
  attributeProvenance: readonly AttributeProvenance[];
}

export interface MassProvenanceCoverageResult {
  totalLines: number;
  /** Linjer som krever minst ett masse-faktatall. */
  linesRequiringProvenance: number;
  /** Linjer som er dekket (inkluderer linjer uten krav). */
  coveredLines: number;
  /** Linjer som ikke er dekket – mangler provenance eller ukjent ingrediens (delmengde av `perLine`). */
  uncovered: LineMassProvenanceStatus[];
  perLine: LineMassProvenanceStatus[];
  /** True bare hvis ingen ukjent ingrediens OG alle påkrevde masse-faktatall er dekket. */
  publishable: boolean;
  caveats: string[];
}

/** Kollisjonsfri nøkkel for tilstedeværelses-oppslag av en attributt-post (JSON-tuppel). */
function provenanceKey(subjectType: string, subjectId: string, attribute: string): string {
  return JSON.stringify([subjectType, subjectId, attribute]);
}

/**
 * Vurderer provenance-dekningen for masse-faktatallene i en oppskrift. Kaster aldri – manglende
 * provenance eller ukjent ingrediens gir en udekket linje og en forklarende `caveat`.
 */
export function assessMassProvenanceCoverage(
  input: MassProvenanceCoverageInput,
): MassProvenanceCoverageResult {
  const { recipe, ingredientsById, attributeProvenance } = input;

  const present = new Set<string>();
  for (const ap of attributeProvenance) {
    present.add(provenanceKey(ap.subjectType, ap.subjectId, ap.attribute));
  }
  const refCovered = (ref: AttributeRef): boolean =>
    present.has(provenanceKey(ref.subjectType, ref.subjectId, ref.attribute));

  const perLine: LineMassProvenanceStatus[] = recipe.ingredients.map((line, index) => {
    const ingredient = ingredientsById.get(line.ingredientId);
    if (ingredient === undefined) {
      return {
        index,
        ingredientId: line.ingredientId,
        displayUnit: line.displayUnit,
        canonicalUnit: line.canonicalUnit,
        unknownIngredient: true,
        requiredFacts: [],
        covered: false,
      };
    }

    const requiredFacts: RequiredMassFact[] = [];
    const lineQuantityRef: AttributeRef = {
      subjectType: "recipe",
      subjectId: recipe.id,
      attribute: recipeLineCanonicalQuantityAttribute(index),
    };

    if (line.canonicalUnit === "ml") {
      // Volum → masse krever tetthet.
      requiredFacts.push({
        description: `densityGramPerMl for ingrediens "${ingredient.id}" (ml->g).`,
        acceptable: [{ subjectType: "ingredient", subjectId: ingredient.id, attribute: "densityGramPerMl" }],
        covered: false,
      });
      if (line.displayUnit === "stk") {
        // stk→volum er ikke-deterministisk: selve mengdepåstanden er et faktatall.
        requiredFacts.push({
          description: `Eksplisitt stk->volum-mengde (canonicalQuantity i ml) for linje ${index}.`,
          acceptable: [lineQuantityRef],
          covered: false,
        });
      }
    } else if (line.canonicalUnit === "g" && line.displayUnit === "stk") {
      // stk→g: enten standardvekt per stk (gramPerPiece) eller en eksplisitt grammasse på linjen.
      requiredFacts.push({
        description: `stk->g-grammasse for linje ${index}: gramPerPiece eller eksplisitt canonicalQuantity.`,
        acceptable: [
          { subjectType: "ingredient", subjectId: ingredient.id, attribute: "gramPerPiece" },
          lineQuantityRef,
        ],
        covered: false,
      });
    }
    // kanonisk `g` fra en `g`-visningsmengde: direkte måling, ingen faktatall.

    for (const fact of requiredFacts) {
      fact.covered = fact.acceptable.some(refCovered);
    }
    const covered = requiredFacts.every((fact) => fact.covered);

    return {
      index,
      ingredientId: line.ingredientId,
      displayUnit: line.displayUnit,
      canonicalUnit: line.canonicalUnit,
      unknownIngredient: false,
      requiredFacts,
      covered,
    };
  });

  const linesRequiringProvenance = perLine.filter((l) => l.requiredFacts.length > 0).length;
  const coveredLines = perLine.filter((l) => l.covered).length;
  const uncovered = perLine.filter((l) => !l.covered);
  const publishable = uncovered.length === 0;

  const caveats: string[] = [
    "Provenance-dekning for masse-faktatall (densityGramPerMl/gramPerPiece/eksplisitt stk-canonicalQuantity). " +
      "Tilstedeværelses-basert; verken value-konsistens eller confidence-terskel sjekkes (ADR 0022).",
  ];
  for (const l of uncovered) {
    if (l.unknownIngredient) {
      caveats.push(`Linje ${l.index} ("${l.ingredientId}"): mangler ingrediensdata; kan ikke vurderes.`);
      continue;
    }
    const missing = l.requiredFacts.filter((fact) => !fact.covered).map((fact) => fact.description);
    caveats.push(`Linje ${l.index} ("${l.ingredientId}"): mangler provenance for ${missing.join(" ")}`);
  }
  if (!publishable) {
    caveats.push("Ikke publiserbar: minst ett masse-faktatall mangler provenance.");
  }

  return {
    totalLines: recipe.ingredients.length,
    linesRequiringProvenance,
    coveredLines,
    uncovered,
    perLine,
    publishable,
    caveats,
  };
}
