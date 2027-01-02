// Bygger den redigerte ingredienslista for et admin-overlegg (RecipeOverride, ADR 0132) fra admins
// mengde-/enhetsendringer og linjefjerninger. Rent og testbart; ingen I/O. Gjenbruker domenets
// `displayToCanonical` så den kanoniske mengden ALLTID stemmer med visningsmengden (RecipeIngredient-
// invarianten) – admin jobber kun med visningstall, omregningen er deterministisk.
//
// Slice 4a: mengde/enhet (g/ml/ts/ss/stk) + fjerning. Slice 4b utvider med TILLEGG av en kjent
// ingrediens (umiddelbart – ny linje bygges deterministisk og legges til på slutten så posisjonene
// bevares). Utstyr og stegtekst er agent-sporet (klassifiseres, men persisteres ikke i overlegget).

import {
  RecipeIngredient,
  displayToCanonical,
  gramPerPieceFor,
  measuredFormToKeep,
  minimumOfRange,
  weightFactsOfLine,
  type DisplayUnit,
  type GramPerPieceBySize,
  type VariantWeight,
} from "@etisk-mat/domain";

/** Alle visningsenheter, i fast rekkefølge. */
export const ALL_DISPLAY_UNITS: readonly DisplayUnit[] = ["g", "ml", "ts", "ss", "stk"];

/** Ingrediensdata mengdeomregningen kan trenge, fra korpuset (tetthet/standardvekt/delenhet-vekt). */
export interface IngredientEditFacts {
  /** Tetthet (g/ml) – kreves for å regne volum (ml/ts/ss) om til MASSE. */
  densityGramPerMl?: number;
  /** Standardvekt per hel stk (g). */
  gramPerPiece?: number;
  /** Kildens vekt for små og store stykker (#918). */
  gramPerPieceBySize?: GramPerPieceBySize;
  /** Varianter som veier noe annet (bakepotet, makaroni). */
  variantWeights?: VariantWeight[];
  /** Kildebelagte delenhet-vekter (g per fedd/skive/båt, ADR 0099/0123), nøklet på delenhet. */
  gramPerCountedUnit?: Record<string, number>;
}

/** Har originallinja en eksplisitt kanonisk MASSE vi kan skalere proporsjonalt? */
function hasScalableExplicitMass(line: RecipeIngredient): boolean {
  return (
    line.canonicalQuantity !== undefined &&
    line.canonicalUnit !== undefined &&
    line.displayQuantity !== undefined &&
    line.displayQuantity > 0
  );
}

/**
 * Kan den deterministiske masse-/skåringslaget regne enheten om til MASSE for DENNE linja (uten ny
 * dataimport)? `g` alltid; `ml/ts/ss` krever tetthet (volum→masse); `stk` krever standardvekt – delenhet-
 * vekt for en delenhet-linje (countedUnit), ellers hel-vare-vekt – ELLER en skalerbar eksplisitt masse.
 * Uoppløselige enheter sendes til agent-sporet (klassifikatoren), ikke lagret som et stille hull.
 */
export function isUnitUsableForLine(
  unit: DisplayUnit,
  facts: IngredientEditFacts,
  original: RecipeIngredient,
): boolean {
  switch (unit) {
    case "g":
      return true;
    case "ml":
    case "ts":
    case "ss":
      // Avgjørelsen om hvor mye av vekten som spises (#868), gjelder gram og ville gått tapt.
      return facts.densityGramPerMl !== undefined && original.edibleWeight === undefined;
    case "stk":
      if (original.countedUnit !== undefined) {
        return (
          facts.gramPerCountedUnit?.[original.countedUnit] !== undefined ||
          hasScalableExplicitMass(original)
        );
      }
      return facts.gramPerPiece !== undefined || hasScalableExplicitMass(original);
  }
}

/** Visningsenhetene admin kan VELGE for en linje – kun de som er oppløsbare til masse (Codex P2). */
export function resolvableUnitsForLine(
  facts: IngredientEditFacts,
  original: RecipeIngredient,
): DisplayUnit[] {
  return ALL_DISPLAY_UNITS.filter((unit) => isUnitUsableForLine(unit, facts, original));
}

/**
 * Kan enheten regnes om til MASSE for en HELT NY linje (slice 4b)? Speiler `isUnitUsableForLine`, men uten
 * fallback til en eksisterende eksplisitt masse (en ny linje har ingen original å skalere): `g` alltid;
 * `ml/ts/ss` krever tetthet; `stk` krever standardvekt – delenhet-vekt når `countedUnit` er satt, ellers
 * hel-vare-vekt. En uoppløselig enhet sendes til agent-sporet av klassifikatoren, ikke lagret som et
 * stille hull.
 */
export function isUnitUsableForNewLine(
  unit: DisplayUnit,
  facts: IngredientEditFacts,
  countedUnit?: string,
): boolean {
  switch (unit) {
    case "g":
      return true;
    case "ml":
    case "ts":
    case "ss":
      return facts.densityGramPerMl !== undefined;
    case "stk":
      return countedUnit !== undefined
        ? facts.gramPerCountedUnit?.[countedUnit] !== undefined
        : facts.gramPerPiece !== undefined;
  }
}

/** Visningsenhetene admin kan VELGE for en NY linje (hele stykker) – kun de som er oppløsbare til masse. */
export function resolvableUnitsForNewLine(facts: IngredientEditFacts): DisplayUnit[] {
  return ALL_DISPLAY_UNITS.filter((unit) => isUnitUsableForNewLine(unit, facts));
}

/** En ny ingredienslinje admin legger til (slice 4b), identifisert med en kanonisk korpus-id. */
export interface AddedIngredientLine {
  ingredientId: string;
  displayQuantity: number;
  displayUnit: DisplayUnit;
  countedUnit?: string;
  note?: string;
}

/**
 * Bygger ÉN ny `RecipeIngredient` fra admins tillegg + korpusfakta. Kanonisk MASSE regnes deterministisk:
 * g/ml/ts/ss via `displayToCanonical`; `stk` via delenhet-vekt (behold `countedUnit`-etiketten, ADR 0099)
 * eller hel-vare-vekt. Kalleren gater på `isUnitUsableForNewLine` FØR dette, så en uoppløselig enhet aldri
 * når hit (den ville gitt en `stk`-linje uten masse, som er tillatt men her sendt til agent-sporet).
 */
export function buildAddedIngredientLine(
  add: AddedIngredientLine,
  facts: IngredientEditFacts = {},
): RecipeIngredient {
  let canonicalQuantity: number | undefined;
  let canonicalUnit: "g" | "ml" | undefined;
  const gramPerPiece = gramPerPieceFor(add, facts);

  if (add.displayUnit !== "stk") {
    const canonical = displayToCanonical(add.displayQuantity, add.displayUnit);
    canonicalQuantity = canonical.quantity;
    canonicalUnit = canonical.unit;
  } else if (add.countedUnit !== undefined) {
    const perCountedUnit = facts.gramPerCountedUnit?.[add.countedUnit];
    if (perCountedUnit !== undefined) {
      canonicalQuantity = add.displayQuantity * perCountedUnit;
      canonicalUnit = "g";
    }
  } else if (gramPerPiece !== undefined) {
    canonicalQuantity = add.displayQuantity * gramPerPiece;
    canonicalUnit = "g";
  }

  return RecipeIngredient.parse({
    ingredientId: add.ingredientId,
    displayQuantity: add.displayQuantity,
    displayUnit: add.displayUnit,
    ...(add.countedUnit !== undefined ? { countedUnit: add.countedUnit } : {}),
    ...(canonicalQuantity !== undefined ? { canonicalQuantity, canonicalUnit } : {}),
    ...(add.note ? { note: add.note } : {}),
  });
}

/** Er mengden den samme, bare i en annen enhet? Volum og masse sammenlignes via tettheten når den er kjent. */
function isSameAmount(
  original: RecipeIngredient,
  edited: { quantity: number; unit: "g" | "ml" },
  densityGramPerMl: number | undefined,
): boolean {
  const { canonicalQuantity, canonicalUnit } = original;
  if (canonicalQuantity === undefined || canonicalUnit === undefined) return false;
  if (canonicalUnit !== edited.unit && densityGramPerMl === undefined) return false;
  const comparable = (quantity: number, unit: "g" | "ml") =>
    canonicalUnit !== edited.unit && unit === "ml" ? quantity * densityGramPerMl! : quantity;
  const before = comparable(canonicalQuantity, canonicalUnit);
  const after = comparable(edited.quantity, edited.unit);
  // Rom for avrunding når admin skriver inn det omregnede tallet selv.
  return Math.abs(after - before) <= before * 0.02;
}

/**
 * Bygger ÉN redigert `RecipeIngredient` fra originalen + admins mengde/enhet. Den kanoniske MASSEN regnes
 * deterministisk: g/ml/ts/ss via `displayToCanonical`; `stk` via delenhet-vekt (delenhet-linje, beholder
 * `countedUnit`-etiketten – ADR 0099), hel-vare-vekt, eller proporsjonal skalering av en eksisterende
 * eksplisitt masse. Ikke-mengde-felt (form/condition/pynt/seksjon/underoppskrift) bevares. Kalleren
 * gater på `isUnitUsableForLine` FØR dette, så en uoppløselig enhet aldri når hit.
 */
export function buildEditedIngredientLine(
  original: RecipeIngredient,
  edit: { displayQuantity: number; displayUnit: DisplayUnit; note?: string },
  facts: IngredientEditFacts = {},
): RecipeIngredient {
  let canonicalQuantity: number | undefined;
  let canonicalUnit: "g" | "ml" | undefined;
  let countedUnit: string | undefined;
  const gramPerPiece = gramPerPieceFor({ ...original, ...edit, note: edit.note }, facts);
  // Er vekten med bein eller skall (#868), gjelder det også den nye vekten, men ikke en vekt regnet ut fra
  // Matvaretabellens stykkvekt.
  let keepsEdibleWeight = edit.displayUnit === "g";

  if (edit.displayUnit !== "stk") {
    const canonical = displayToCanonical(edit.displayQuantity, edit.displayUnit);
    canonicalQuantity = canonical.quantity;
    canonicalUnit = canonical.unit;
  } else if (original.countedUnit !== undefined) {
    // Delenhet-linje (f.eks. «fedd»): behold etiketten, bruk delenhet-vekten (ALDRI hel-vare-vekt).
    countedUnit = original.countedUnit;
    const perCountedUnit = facts.gramPerCountedUnit?.[original.countedUnit];
    if (perCountedUnit !== undefined) {
      canonicalQuantity = edit.displayQuantity * perCountedUnit;
      canonicalUnit = "g";
    } else if (hasScalableExplicitMass(original)) {
      canonicalQuantity =
        original.canonicalQuantity! * (edit.displayQuantity / original.displayQuantity!);
      canonicalUnit = original.canonicalUnit;
      keepsEdibleWeight = canonicalUnit === "g";
    }
  } else if (gramPerPiece !== undefined) {
    canonicalQuantity = edit.displayQuantity * gramPerPiece;
    canonicalUnit = "g";
  } else if (hasScalableExplicitMass(original)) {
    canonicalQuantity =
      original.canonicalQuantity! * (edit.displayQuantity / original.displayQuantity!);
    canonicalUnit = original.canonicalUnit;
    keepsEdibleWeight = canonicalUnit === "g";
  }
  // `stk` uten oppløselig masse: ingen kanonisk mengde (telt vare, ADR 0029) – men kalleren har gatet
  // bort dette via isUnitUsableForLine, så det skjer i praksis ikke for en «umiddelbar» redigering.

  // En ren enhetsomregning beholder kildens intervall («1–2 ss» → «15–30 ml»); en ny mengde er redaktørens
  // eget valg og har ikke noe intervall (#616).
  const keepsRange =
    original.displayQuantityMin !== undefined &&
    original.displayQuantity !== undefined &&
    ((edit.displayUnit === original.displayUnit &&
      edit.displayQuantity === original.displayQuantity) ||
      (canonicalQuantity !== undefined &&
        canonicalUnit !== undefined &&
        isSameAmount(
          original,
          { quantity: canonicalQuantity, unit: canonicalUnit },
          weightFactsOfLine(original, facts).densityGramPerMl,
        )));

  return RecipeIngredient.parse({
    ingredientId: original.ingredientId,
    displayQuantity: edit.displayQuantity,
    ...(keepsRange
      ? {
          displayQuantityMin: minimumOfRange(edit.displayQuantity, {
            low: original.displayQuantityMin!,
            high: original.displayQuantity!,
          }),
        }
      : {}),
    displayUnit: edit.displayUnit,
    ...(countedUnit !== undefined ? { countedUnit } : {}),
    ...(canonicalQuantity !== undefined ? { canonicalQuantity, canonicalUnit } : {}),
    ...(edit.note ? { note: edit.note } : {}),
    // Bevar ikke-mengde-feltene (mengdeendring rører dem ikke).
    ...(original.form !== undefined ? { form: original.form } : {}),
    ...(original.condition !== undefined ? { condition: original.condition } : {}),
    ...(original.isGarnish !== undefined ? { isGarnish: original.isGarnish } : {}),
    ...(original.section !== undefined ? { section: original.section } : {}),
    ...(original.subRecipeId !== undefined ? { subRecipeId: original.subRecipeId } : {}),
    // Rollen i paneringen (#869) følger linjen. Hvor mye som fester seg, regnes ut på nytt av den nye mengden.
    ...(original.coating !== undefined ? { coating: original.coating } : {}),
    // Helles kokevannet av (#1121), gjelder det også den nye mengden.
    ...(original.cookingWater !== undefined ? { cookingWater: original.cookingWater } : {}),
    // Kildens ordlyd gjelder den gamle mengden og følger ikke med. Var den målt kokt eller tørr, er den nye det også.
    ...measuredFormToKeep(original),
    ...(keepsEdibleWeight && original.edibleWeight !== undefined
      ? { edibleWeight: original.edibleWeight }
      : {}),
  });
}

/** En linjes redigeringstilstand i et helt sett: enten fjernet, endret mengde, eller uendret. */
export interface LineEditState {
  /** Fjern linja helt. */
  removed?: boolean;
  /** Ny mengde/enhet (utelatt ⇒ behold originalens mengde). */
  quantity?: { displayQuantity: number; displayUnit: DisplayUnit; note?: string };
}

/**
 * Bygger hele den redigerte ingredienslista fra originalene + per-linje-tilstand. Fjernede linjer
 * droppes; mengde-endrede bygges om (kanonisk re-regnet); uendrede beholdes. Rekkefølgen bevares for de
 * gjenværende. Ren funksjon. `factsByIngredientId` gir omregningsfakta per ingrediens.
 *
 * VIKTIG: `original` skal være den GJELDENDE (ev. allerede overlagte) ingredienslista, slik at en ny
 * redigering bygger OPPÅ tidligere lagrede endringer i stedet for å overskrive dem (Codex P2).
 *
 * Nye linjer (slice 4b) legges til på SLUTTEN, etter de gjenværende originalene. Det bevarer de
 * eksisterende posisjonene (og dermed de posisjonsbaserte steg-refsene, jf.
 * `overridePreservesIngredientPositions`) så lenge ingen linje er fjernet.
 */
export function buildOverrideIngredients(
  original: readonly RecipeIngredient[],
  editsByPosition: ReadonlyMap<number, LineEditState>,
  factsByIngredientId: ReadonlyMap<string, IngredientEditFacts>,
  additions: readonly AddedIngredientLine[] = [],
): RecipeIngredient[] {
  const result: RecipeIngredient[] = [];
  original.forEach((line, position) => {
    const edit = editsByPosition.get(position);
    if (edit?.removed) return;
    if (edit?.quantity) {
      result.push(
        buildEditedIngredientLine(
          line,
          edit.quantity,
          factsByIngredientId.get(line.ingredientId) ?? {},
        ),
      );
    } else {
      result.push(line);
    }
  });
  for (const add of additions) {
    result.push(buildAddedIngredientLine(add, factsByIngredientId.get(add.ingredientId) ?? {}));
  }
  return result;
}
