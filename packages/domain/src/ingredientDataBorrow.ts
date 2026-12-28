import { canonicalizeIngredientRows, type IngredientIdentity } from "./ingredientIdentity";
import { z } from "zod";
import { Id } from "./common";
import type { EvidenceItem } from "./evidence";
import { standInEdibleFraction } from "./edibleWeight";
import { buildBorrowedNutritionEvidence, NutritionMatch } from "./enteredEvidence";

/**
 * Deklarativt datalån mellom ingredienser (ADR 0130).
 *
 * En ingrediens som mangler egen NÆRING og/eller TETTHET i Matvaretabellen (f.eks. limesaft, som ikke
 * har en egen oppføring) kan LÅNE disse fra en lignende ingrediens som finnes i korpuset (f.eks.
 * sitronsaft). Lånet er DEKLARATIVT og gjelder i ALLE oppskrifter – det defineres én gang per
 * (låntaker → utlåner), ikke hardkodes per oppskrift. Dermed er systemet dynamisk og skalerbart.
 *
 * Avgrensning (repo-eier-beslutning): KUN næring og tetthet kan lånes. Miljø og dyrevelferd overføres
 * IKKE på samme måte (en analog råvare har ikke nødvendigvis samme miljø-/velferdsprofil), så de er
 * bevisst utelatt her.
 *
 * Sporbarhet: utlåneren MÅ finnes som en ekte ingrediens i korpuset (håndheves der registeret bor), så
 * brukeren kan følge lenken til kilden. Lånte næringsbevis bygges med {@link buildBorrowedNutritionEvidence}
 * (ADR 0115): de beholder utlånerens kilde, får «lånt»-merking og lavere confidence med mindre det er
 * samme matvare (`nutritionMatch`).
 */
export const IngredientDataBorrow = z
  .object({
    /** Låntakeren – ingrediensen som mangler data (kan være et pipeline-utkast, f.eks. `ing-limesaft`). */
    ingredientId: Id,
    /** Utlåner for NÆRING (en korpus-ingrediens). Utelatt hvis bare tetthet lånes. */
    nutritionFromId: Id.optional(),
    /** Er utlåneren samme matvare eller en stedfortreder? Utelatt = stedfortreder (lavere confidence). */
    nutritionMatch: NutritionMatch.optional(),
    /** Utlåner for TETTHET (en korpus-ingrediens). Utelatt hvis bare næring lånes. */
    densityFromId: Id.optional(),
    /** Kildebelagt begrunnelse for at analogien er forsvarlig (vises/loggføres for sporbarhet). */
    rationale: z.string().min(1),
  })
  .superRefine((borrow, ctx) => {
    if (borrow.nutritionFromId === undefined && borrow.densityFromId === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Et datalån må oppgi minst én av nutritionFromId/densityFromId.",
      });
    }
    if (
      borrow.nutritionFromId === borrow.ingredientId ||
      borrow.densityFromId === borrow.ingredientId
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "En ingrediens kan ikke låne data fra seg selv.",
      });
    }
  });
export type IngredientDataBorrow = z.infer<typeof IngredientDataBorrow>;

/**
 * Union-er kode-seedede lån med lån fra en redigerbar kilde (DB), der KILDEN VINNER per låntaker (ADR
 * 0131: «DB vinner, seed som fallback»). Et seed-lån for en låntaker DB også har, faller bort; seed-lån
 * for låntakere DB ikke har, beholdes som fallback. Ren funksjon – delt av web og worker.
 */
export function unionIngredientDataBorrows(
  seed: readonly IngredientDataBorrow[],
  fromDb: readonly IngredientDataBorrow[],
): IngredientDataBorrow[] {
  const byId = new Map<string, IngredientDataBorrow>();
  for (const borrow of seed) byId.set(borrow.ingredientId, borrow);
  for (const borrow of fromDb) byId.set(borrow.ingredientId, borrow);
  return [...byId.values()];
}

/** Lagrede lån med både låntakeren og utlånerne på den ene ingrediens-id-en (#608). */
export function canonicalizeDataBorrows(
  borrows: readonly IngredientDataBorrow[],
  identity: Pick<IngredientIdentity, "canonicalId">,
): IngredientDataBorrow[] {
  return canonicalizeIngredientRows(borrows, identity).map((borrow) => ({
    ...borrow,
    ...(borrow.nutritionFromId !== undefined
      ? { nutritionFromId: identity.canonicalId(borrow.nutritionFromId) }
      : {}),
    ...(borrow.densityFromId !== undefined
      ? { densityFromId: identity.canonicalId(borrow.densityFromId) }
      : {}),
  }));
}

/**
 * Fjern lånedeler som peker på en UTLÅNER som ikke lenger finnes (ADR 0174).
 *
 * Når admin sletter en ingrediens som andre låner nærings-/tetthetsdata fra, skal låntakerne IKKE bli
 * hengende igjen på en død kilde (en «lånt fra X»-lenke til en ingrediens som er borte). I stedet skal
 * de stå igjen med et HULL som fanges av mangler-systemet på helt vanlig måte. Denne rene funksjonen
 * beskjærer et sett lån mot settet av slettede ingrediens-id-er: en nærings- eller tetthetsdel hvis
 * utlåner er i `deletedLenderIds` strykes, og forsvinner begge delene faller HELE lånet bort (låntakeren
 * mister lånet fullstendig). Delt av web og worker, så beskjæringen er lik overalt.
 */
export function dropBorrowsFromDeletedLenders(
  borrows: readonly IngredientDataBorrow[],
  deletedLenderIds: ReadonlySet<string>,
): IngredientDataBorrow[] {
  if (deletedLenderIds.size === 0) return [...borrows];
  const kept: IngredientDataBorrow[] = [];
  for (const borrow of borrows) {
    const nutritionFromId =
      borrow.nutritionFromId !== undefined && deletedLenderIds.has(borrow.nutritionFromId)
        ? undefined
        : borrow.nutritionFromId;
    const densityFromId =
      borrow.densityFromId !== undefined && deletedLenderIds.has(borrow.densityFromId)
        ? undefined
        : borrow.densityFromId;
    if (nutritionFromId === undefined && densityFromId === undefined) {
      // Begge utlånerne er borte – lånet faller helt bort, og låntakeren står igjen med hull.
      continue;
    }
    if (nutritionFromId === borrow.nutritionFromId && densityFromId === borrow.densityFromId) {
      kept.push(borrow);
    } else {
      kept.push({ ...borrow, nutritionFromId, densityFromId });
    }
  }
  return kept;
}

/** Utlånernes data, slått opp på ingrediens-id, som lånet bygges fra. */
export interface DataBorrowContext {
  /** Utlånernes næringsbevis (utlåner-id → bevis). */
  lenderEvidenceById: ReadonlyMap<string, readonly EvidenceItem[]>;
  /** Utlånernes tetthet (utlåner-id → g/ml, eller `undefined` om utlåneren selv mangler den). */
  lenderDensityById: ReadonlyMap<string, number | undefined>;
  /** Utlånernes spiselige andel. Følger næringslånet (issue #645), se `standInEdibleFraction`. */
  lenderEdibleFractionById?: ReadonlyMap<string, number | undefined>;
  /** Tidsstempel (`retrievedAt`) for de genererte lånte bevisene. */
  now: string;
}

/** Lånt tetthet for én låntaker: verdien og hvem den ble lånt fra (for kildelenke). */
export interface BorrowedDensity {
  value: number;
  fromId: string;
}

/** Resultatet av å utvide datalån til konkrete lånte bevis/tetthet, nøklet på LÅNTAKER-id. */
export interface ExpandedDataBorrows {
  /** Lånte næringsbevis per låntaker (union-es inn i bevis-oppslaget der det konsumeres). */
  borrowedEvidenceByIngredientId: Map<string, EvidenceItem[]>;
  /** Lånt tetthet per låntaker (brukes når låntakeren selv mangler tetthet). */
  borrowedDensityByIngredientId: Map<string, BorrowedDensity>;
  /** Spiselig andel per låntaker, fra ingrediensen næringen er lånt fra. */
  borrowedEdibleFractionByIngredientId: Map<string, number>;
}

/**
 * Utvider en liste datalån til konkrete lånte bevis + tetthet, slått opp på låntaker-id. Ren funksjon:
 * tar utlånernes data inn (ingen henting), så den kan kjøres likt i web-visningen og worker-skåringen
 * (dynamisk overalt, ikke bare i web-bundlet). Lån uten brukbar utlåner-data hoppes trygt over.
 */
export function expandIngredientDataBorrows(
  borrows: readonly IngredientDataBorrow[],
  ctx: DataBorrowContext,
): ExpandedDataBorrows {
  const borrowedEvidenceByIngredientId = new Map<string, EvidenceItem[]>();
  const borrowedDensityByIngredientId = new Map<string, BorrowedDensity>();
  const borrowedEdibleFractionByIngredientId = new Map<string, number>();
  for (const borrow of borrows) {
    if (borrow.nutritionFromId !== undefined) {
      const lenderEvidence = ctx.lenderEvidenceById.get(borrow.nutritionFromId) ?? [];
      const borrowed = buildBorrowedNutritionEvidence(lenderEvidence, {
        targetIngredientId: borrow.ingredientId,
        sourceIngredientId: borrow.nutritionFromId,
        now: ctx.now,
        ...(borrow.nutritionMatch !== undefined ? { match: borrow.nutritionMatch } : {}),
      });
      if (borrowed.length > 0) {
        borrowedEvidenceByIngredientId.set(borrow.ingredientId, borrowed);
      }
      const lenderFraction = ctx.lenderEdibleFractionById?.get(borrow.nutritionFromId);
      const edibleFraction =
        borrow.nutritionMatch === "same_food"
          ? lenderFraction
          : standInEdibleFraction(lenderFraction);
      if (edibleFraction !== undefined) {
        borrowedEdibleFractionByIngredientId.set(borrow.ingredientId, edibleFraction);
      }
    }
    if (borrow.densityFromId !== undefined) {
      const density = ctx.lenderDensityById.get(borrow.densityFromId);
      if (density !== undefined && Number.isFinite(density) && density > 0) {
        borrowedDensityByIngredientId.set(borrow.ingredientId, {
          value: density,
          fromId: borrow.densityFromId,
        });
      }
    }
  }
  return {
    borrowedEvidenceByIngredientId,
    borrowedDensityByIngredientId,
    borrowedEdibleFractionByIngredientId,
  };
}
