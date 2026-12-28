import { z } from "zod";
import {
  diffFasitVersions,
  gapDimensionKey,
  Id,
  IngredientDataBorrow,
  IngredientGapDimension,
  stableJson,
  type FasitBasisDiff,
} from "@etisk-mat/domain";
import { IngredientNutritionSnapshot } from "./dbSnapshot";

/**
 * Ingrediensgrunnlaget fasiten er regnet mot (#884): næring og vekt som bare finnes i databasen (datalån,
 * ADR 0130/0131, og versjonerte Matvaretabellen-rader, ADR 0185), datahullene som er godkjent som «ikke
 * aktuelt» (ADR 0178), og de slettede ingrediensene, som ikke lenger kan låne bort noe (ADR 0174).
 * Live-appen legger dette foran filene; fasittesten gjør det samme med eksporten. Id-ene står som i
 * databasen; id-broen brukes først når grunnlaget leses, som i live-appen.
 * Fil: `docs/scoring/fasit/grunnlag/ingredienser.json`.
 */
const basisFields = {
  dataBorrows: z.array(IngredientDataBorrow),
  nutritionSnapshots: z.array(IngredientNutritionSnapshot),
  notApplicableGaps: z.array(
    z.object({ ingredientId: Id, dimension: IngredientGapDimension }).strict(),
  ),
  deletedIngredientIds: z.array(Id),
};
type FasitIngredientData = z.infer<z.ZodObject<typeof basisFields>>;

/** Nøkkel og versjon for alt i grunnlaget. Nøkkelen sier hva det er, så forskjellene kan leses. */
function versionsOf(data: FasitIngredientData): [key: string, version: string][] {
  return [
    ...data.dataBorrows.map((row): [string, string] => [
      `datalån ${row.ingredientId}`,
      stableJson(row),
    ]),
    // Radene er uforanderlige (nytt valg = ny rad), så id-en er versjonen.
    ...data.nutritionSnapshots.map((row): [string, string] => [
      `Matvaretabellen-rad ${row.ingredientId} (${row.usedFor})`,
      row.id,
    ]),
    ...data.notApplicableGaps.map((gap): [string, string] => [
      `ikke aktuelt ${gapDimensionKey(gap.ingredientId, gap.dimension)}`,
      "",
    ]),
    ...data.deletedIngredientIds.map((id): [string, string] => [`slettet ${id}`, ""]),
  ];
}

export const FasitIngredientBasis = z
  .object({
    /** Når eksporten ble tatt (ISO). */
    exportedAt: z.string().min(1),
    /** Hvor radene kom fra. */
    source: z.string().min(1),
    ...basisFields,
  })
  .strict()
  .superRefine((basis, ctx) => {
    const seen = new Set<string>();
    for (const [key] of versionsOf(basis)) {
      if (seen.has(key)) {
        ctx.addIssue({ code: "custom", message: `«${key}» står to ganger i grunnlaget.` });
      }
      seen.add(key);
    }
  });
export type FasitIngredientBasis = z.infer<typeof FasitIngredientBasis>;

/** Sammenligner grunnlaget i fila med databasen. Tom diff = grunnlaget er gjeldende. */
export function diffFasitIngredientBasis(
  committed: FasitIngredientData | undefined,
  current: FasitIngredientData,
): FasitBasisDiff {
  return diffFasitVersions(
    new Map(committed === undefined ? [] : versionsOf(committed)),
    new Map(versionsOf(current)),
  );
}

/** Bygger et ingrediensgrunnlag, sortert så samme data alltid gir samme fil. */
export function buildFasitIngredientBasis(
  current: FasitIngredientData,
  exportedAt: string,
  source: string,
): FasitIngredientBasis {
  const sorted = <T>(rows: readonly T[], key: (row: T) => string): T[] =>
    [...rows].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
  return FasitIngredientBasis.parse({
    exportedAt,
    source,
    dataBorrows: sorted(current.dataBorrows, (row) => row.ingredientId),
    nutritionSnapshots: sorted(
      current.nutritionSnapshots,
      (row) => `${row.ingredientId} ${row.usedFor}`,
    ),
    notApplicableGaps: sorted(current.notApplicableGaps, (gap) =>
      gapDimensionKey(gap.ingredientId, gap.dimension),
    ),
    deletedIngredientIds: sorted(current.deletedIngredientIds, (id) => id),
  });
}
