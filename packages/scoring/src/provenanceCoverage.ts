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
 * - `stk`→`g` (hele varer) → enten `gramPerPiece` ELLER en eksplisitt grammasse på linjen (`canonicalQuantity`).
 * - `stk`→`g` for en telt DELENHET (`countedUnit`, f.eks. «fedd», ADR 0099) → KUN den eksplisitte
 *   grammassen på linjen. `gramPerPiece` gjelder den hele varen og brukes IKKE av masselaget her, så
 *   gaten godtar den heller ikke (ellers ville hel-vare-provenance dekket en uvurdert delenhet-masse).
 * - `stk`→`ml` → `densityGramPerMl` PLUSS den eksplisitte stk→volum-mengden (`canonicalQuantity`),
 *   siden `stk`-mengden ikke er deterministisk.
 *
 * Et faktatall regnes som dekket bare når den underliggende verdien finnes (mass-laget kan ikke regne
 * uten – f.eks. `ingredient.densityGramPerMl` for en `ml`-linje) OG det finnes en
 * `AttributeProvenance`-post for attributtet. En provenance-post uten at verdien er satt gir ikke
 * beregnbar masse, og regnes derfor ikke som dekkende (unngår falsk positiv publiserbarhet). Hvis
 * provenance-posten selv bærer en `value`, må den dessuten stemme med entitetsverdien (innenfor en
 * liten toleranse) – ellers regnes faktatallet som udekket (value-konsistens).
 *
 * Avgrensning (v1): dekker bare MASSE-faktatall (`densityGramPerMl`, `gramPerPiece`, eksplisitt
 * `stk`-`canonicalQuantity`). Dekning av næringsverdier / kildegodkjenning (approved `SourceRecord`)
 * er en separat, senere hjelper. Confidence-terskel sjekkes ikke (terskler er utsatt, ADR 0021).
 * `publishable` her betyr «alle masse-faktatall er dekket»; et fullt publiseringslag må i tillegg
 * sjekke nærings-/kildedekning.
 */

/**
 * Attributt-sti-konvensjon for en eksplisitt kanonisk mengde på en oppskriftslinje. Linjen
 * identifiseres av sin posisjon (0-basert indeks = `position`, jf. komposittnøkkelen i ADR 0015).
 * Brukes som `AttributeProvenance.attribute` med `subjectType: "recipe"`, `subjectId: recipe.id`.
 */
export function recipeLineCanonicalQuantityAttribute(index: number): string {
  return `ingredients[${index}].canonicalQuantity`;
}

/** En attributt-referanse (subjekt + attributtsti). */
export interface AttributeRef {
  subjectType: "ingredient" | "recipe";
  subjectId: string;
  attribute: string;
}

/** En måte å belegge et faktatall: en attributt-post som må finnes, og om verdien faktisk er satt. */
export interface AcceptableProvenance extends AttributeRef {
  /**
   * Om verdien mass-laget faktisk leser er til stede. En `AttributeProvenance`-post uten at selve
   * verdien finnes (f.eks. for `densityGramPerMl` mens `ingredient.densityGramPerMl` er undefined)
   * gir ikke beregnbar masse, og regnes derfor ikke som dekkende.
   */
  valuePresent: boolean;
  /**
   * Entitets-/linjeverdien mass-laget bruker (når den finnes). Hvis en matchende
   * `AttributeProvenance` selv bærer en `value`, må den stemme med denne (value-konsistens),
   * ellers regnes faktatallet som udekket.
   */
  expectedValue?: number;
}

/** Ett masse-bestemmende faktatall som en linje krever provenance for. */
export interface RequiredMassFact {
  /** Hva som må belegges (norsk bokmål, forklarbart). */
  description: string;
  /** Minst én av disse må ha verdien satt OG en `AttributeProvenance`-post for at faktatallet er dekket. */
  acceptable: AcceptableProvenance[];
  covered: boolean;
}

/** Provenance-status for masse-grunnlaget til én oppskriftslinje. */
export interface LineMassProvenanceStatus {
  /** Posisjon i `recipe.ingredients` (0-basert). */
  index: number;
  ingredientId: string;
  /** Visningsenhet, eller undefined for en linje med uspesifisert mengde (ADR 0054). */
  displayUnit: string | undefined;
  /** Kanonisk enhet (g/ml), eller undefined for en telt `stk`-linje uten kanonisk masse (ADR 0029). */
  canonicalUnit: string | undefined;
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
  /**
   * Valgfri ekstra betingelse en matchende `AttributeProvenance` må oppfylle for å regnes som
   * dekkende – f.eks. at kilden BAK posten er godkjent for publisering. Default: alltid sann (kun
   * rad-eksistens + verdi-tilstedeværelse + value-konsistens kreves).
   */
  isProvenanceAcceptable?: (provenance: AttributeProvenance) => boolean;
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

/** Kollisjonsfri nøkkel for oppslag av en attributt-post (JSON-tuppel). */
function provenanceKey(subjectType: string, subjectId: string, attribute: string): string {
  return JSON.stringify([subjectType, subjectId, attribute]);
}

/** Relativ/absolutt toleranse for value-konsistens (robust for både små og store tall). */
const VALUE_TOLERANCE = 1e-6;

/** Er en provenance-verdi konsistent med entitetsverdien (innenfor toleranse)? */
function valuesMatch(provenanceValue: number, expected: number | undefined): boolean {
  if (expected === undefined) return true; // ingenting å sammenligne mot
  return Math.abs(provenanceValue - expected) <= VALUE_TOLERANCE * Math.max(1, Math.abs(expected));
}

/**
 * Vurderer provenance-dekningen for masse-faktatallene i en oppskrift. Kaster aldri – manglende
 * provenance eller ukjent ingrediens gir en udekket linje og en forklarende `caveat`.
 */
export function assessMassProvenanceCoverage(
  input: MassProvenanceCoverageInput,
): MassProvenanceCoverageResult {
  const { recipe, ingredientsById, attributeProvenance } = input;
  const isAcceptable = input.isProvenanceAcceptable ?? (() => true);

  const byKey = new Map<string, AttributeProvenance[]>();
  for (const ap of attributeProvenance) {
    const key = provenanceKey(ap.subjectType, ap.subjectId, ap.attribute);
    const list = byKey.get(key) ?? [];
    list.push(ap);
    byKey.set(key, list);
  }
  // Dekket når verdien finnes, en provenance-post finnes, posten er value-konsistent (hvis den bærer
  // en `value`), OG den oppfyller en eventuell ekstra betingelse (f.eks. godkjent kilde bak posten).
  const sourceCovers = (a: AcceptableProvenance): boolean => {
    if (!a.valuePresent) return false;
    const matches = byKey.get(provenanceKey(a.subjectType, a.subjectId, a.attribute));
    if (matches === undefined) return false;
    return matches.some(
      (ap) =>
        (ap.value === undefined || valuesMatch(ap.value, a.expectedValue)) && isAcceptable(ap),
    );
  };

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
    // Den eksplisitte linje-mengden (canonicalQuantity). For en telt `stk`-linje uten kanonisk masse
    // (ADR 0029) er den undefined – men da treffer ingen av masse-grenene under, så `lineQuantitySource`
    // forblir ubrukt og linjen krever ingen masse-faktatall.
    const lineQuantitySource: AcceptableProvenance = {
      subjectType: "recipe",
      subjectId: recipe.id,
      attribute: recipeLineCanonicalQuantityAttribute(index),
      valuePresent: line.canonicalQuantity !== undefined,
      expectedValue: line.canonicalQuantity,
    };

    if (line.canonicalUnit === "ml") {
      // Volum → masse krever tetthet; verdien mass-laget leser er `ingredient.densityGramPerMl`.
      requiredFacts.push({
        description: `densityGramPerMl for ingrediens "${ingredient.id}" (ml->g).`,
        acceptable: [
          {
            subjectType: "ingredient",
            subjectId: ingredient.id,
            attribute: "densityGramPerMl",
            valuePresent: ingredient.densityGramPerMl !== undefined,
            expectedValue: ingredient.densityGramPerMl,
          },
        ],
        covered: false,
      });
      if (line.displayUnit === "stk") {
        // stk→volum er ikke-deterministisk: selve mengdepåstanden er et faktatall.
        requiredFacts.push({
          description: `Eksplisitt stk->volum-mengde (canonicalQuantity i ml) for linje ${index}.`,
          acceptable: [lineQuantitySource],
          covered: false,
        });
      }
    } else if (line.displayUnit === "stk" && line.countedUnit !== undefined) {
      // Telt delenhet (ADR 0099/0123). Gaten må SPEILE masselagets forrang, ikke bare `canonicalUnit`
      // (Codex P2): den utledede delenhet-stien har `canonicalQuantity`/`canonicalUnit` undefined.
      if (line.canonicalQuantity !== undefined) {
        // Eksplisitt grammasse på linjen VINNER i masselaget – krev provenance for nettopp den. Godta
        // IKKE `gramPerCountedUnit` her: standardvekten kan være en annen masse enn den eksplisitte
        // (f.eks. «1 fedd» med canonicalQuantity 2 mot en 3 g standardvekt) (Codex P2).
        requiredFacts.push({
          description: `stk->g eksplisitt grammasse for telt delenhet (${line.countedUnit}) på linje ${index}.`,
          acceptable: [lineQuantitySource],
          covered: false,
        });
      } else if (ingredient.gramPerCountedUnit?.[line.countedUnit] !== undefined) {
        // Masselaget utleder massen fra den KILDEBELAGTE delenhet-standardvekten – krev provenance for den.
        requiredFacts.push({
          description: `stk->g delenhet-standardvekt (gramPerCountedUnit[${line.countedUnit}]) for linje ${index}.`,
          acceptable: [
            {
              subjectType: "ingredient",
              subjectId: ingredient.id,
              attribute: `gramPerCountedUnit.${line.countedUnit}`,
              valuePresent: true,
              expectedValue: ingredient.gramPerCountedUnit[line.countedUnit],
            },
          ],
          covered: false,
        });
      }
      // Ellers: verken delenhet-standardvekt eller eksplisitt masse → masselaget gir INGEN massebidrag
      // (ADR 0099), så linjen krever ingen masse-faktatall (samme som ADR 0029 stk-uten-masse).
    } else if (line.canonicalUnit === "g" && line.displayUnit === "stk") {
      // Hele stykker (countedUnit === undefined): standardvekt per stk (gramPerPiece) eller eksplisitt grammasse.
      requiredFacts.push({
        description: `stk->g-grammasse for linje ${index}: gramPerPiece eller eksplisitt canonicalQuantity.`,
        acceptable: [
          {
            subjectType: "ingredient",
            subjectId: ingredient.id,
            attribute: "gramPerPiece",
            valuePresent: ingredient.gramPerPiece !== undefined,
            expectedValue: ingredient.gramPerPiece,
          },
          lineQuantitySource,
        ],
        covered: false,
      });
    }
    // kanonisk `g` fra en `g`-visningsmengde: direkte måling, ingen faktatall.

    for (const fact of requiredFacts) {
      fact.covered = fact.acceptable.some(sourceCovers);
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
      "Krever at verdien finnes OG har en AttributeProvenance-post (value-konsistens når posten bærer en value); confidence-terskel sjekkes ikke (ADR 0022).",
  ];
  for (const l of uncovered) {
    if (l.unknownIngredient) {
      caveats.push(
        `Linje ${l.index} ("${l.ingredientId}"): mangler ingrediensdata; kan ikke vurderes.`,
      );
      continue;
    }
    const missing = l.requiredFacts.filter((fact) => !fact.covered).map((fact) => fact.description);
    caveats.push(
      `Linje ${l.index} ("${l.ingredientId}"): mangler provenance for ${missing.join(" ")}`,
    );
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
