import { z } from "zod";
import { AttributeProvenance, EvidenceItem } from "@etisk-mat/domain";
import type { SourceMetadata } from "@etisk-mat/domain";
import snapshotJson from "./fixtures/fao-infoods-density.json";

/**
 * FAO/INFOODS Density Database – kildebelagt tetthetslag (ADR 0082/0083).
 *
 * Verdiene kommer fra ÉN kilde: det committede, hashede snapshotet
 * `fixtures/fao-infoods-density.json`, trukket ut av `scripts/extract-density.py` fra den
 * repo-eier-konverterte `sources/food_density_table.csv` (FAO/INFOODS Density Database v2.0, 2012).
 * Tetthet er fysiske FAKTATALL som gjengis med kildehenvisning (ADR 0082); ingen prosa/figurer,
 * ingen nettverk/runtime-avhengighet.
 *
 * Laget gjør to ting:
 *  1. Slår opp en FAO-rad på matvarenavn (`findFaoDensityRows`/`findFaoDensityRow`).
 *  2. Bygger en kildebelagt tetthet for en ingrediens (`resolveSourcedDensity`): selve verdien
 *     (`densityGramPerMl`) PLUSS et `EvidenceItem` og en `AttributeProvenance` som peker på den
 *     godkjente kilden `src-fao-infoods-density`. Resultatet passerer masse-/kildegaten
 *     (`assessRecipePublishability`) fordi kilden er godkjent for `density`-dimensjonen.
 */

const TS = "2026-06-15T00:00:00.000Z";

/** Én rad i FAO-snapshotet: matvarenavn + tetthet og/eller spesifikk vekt (enkeltverdi eller intervall). */
export const FaoDensityRow = z.object({
  /** Eksakt matvarenavn/-beskrivelse fra FAO-tabellen (nøkkel for oppslag). */
  foodName: z.string().min(1),
  /** FAO-seksjonen raden står under (sporbarhet/kontekst). */
  category: z.string().min(1).optional(),
  /** Tetthet i g/ml (enkeltverdi). */
  densityGramPerMl: z.number().positive().optional(),
  /** Tetthetsintervall [min, max] i g/ml når tabellen oppgir et spenn. */
  densityRange: z.tuple([z.number().positive(), z.number().positive()]).optional(),
  /** Spesifikk vekt (enkeltverdi); for matvarer ≈ tetthet i g/ml. */
  specificGravity: z.number().positive().optional(),
  /** Spesifikk-vekt-intervall [min, max]. */
  specificGravityRange: z.tuple([z.number().positive(), z.number().positive()]).optional(),
});
export type FaoDensityRow = z.infer<typeof FaoDensityRow>;

const FaoDensitySnapshot = z.object({
  _meta: z
    .object({
      sourceRecordId: z.literal("src-fao-infoods-density"),
      version: z.string().min(1),
      rowCount: z.number().int().nonnegative(),
      contentHash: z.string().regex(/^sha256:[0-9a-f]{64}$/),
    })
    .passthrough(),
  rows: z.array(FaoDensityRow).min(1),
});

const SNAPSHOT = FaoDensitySnapshot.parse(snapshotJson);

/** Alle radene i FAO-snapshotet (lesefelt). */
export const faoDensityRows: readonly FaoDensityRow[] = SNAPSHOT.rows;

/** FAO-databaseversjonen snapshotet er trukket fra. */
export const FAO_DENSITY_VERSION: string = SNAPSHOT._meta.version;

/** Normaliser et matvarenavn for robust oppslag (trim + små bokstaver + kollapset mellomrom). */
function normalizeName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

const ROWS_BY_NAME = new Map<string, FaoDensityRow[]>();
for (const row of SNAPSHOT.rows) {
  const key = normalizeName(row.foodName);
  const list = ROWS_BY_NAME.get(key) ?? [];
  list.push(row);
  ROWS_BY_NAME.set(key, list);
}

/** Alle FAO-rader som matcher et matvarenavn (samme navn kan finnes i flere seksjoner). */
export function findFaoDensityRows(foodName: string): readonly FaoDensityRow[] {
  return ROWS_BY_NAME.get(normalizeName(foodName)) ?? [];
}

/** Den entydige FAO-raden for et matvarenavn, eller `undefined` hvis 0 eller flere enn én matcher. */
export function findFaoDensityRow(foodName: string): FaoDensityRow | undefined {
  const matches = ROWS_BY_NAME.get(normalizeName(foodName));
  return matches !== undefined && matches.length === 1 ? matches[0] : undefined;
}

/** Hva en tetthetsverdi er utledet fra. */
export type DensityBasis = "density_g_per_ml" | "specific_gravity";

/** En tetthetsverdi (g/ml) utledet fra en FAO-rad, med hvilket grunnlag den hviler på. */
export interface ResolvedDensityValue {
  gramPerMl: number;
  basis: DensityBasis;
}

/**
 * Utled en enkelt tetthet (g/ml) fra en FAO-rad. Foretrekker den direkte `densityGramPerMl`; faller
 * ellers tilbake på `specificGravity` (for matvarer ≈ tetthet i g/ml). Returnerer `undefined` når
 * raden bare har intervaller (ingen entydig enkeltverdi å gjengi).
 */
export function resolveRowDensity(row: FaoDensityRow): ResolvedDensityValue | undefined {
  if (row.densityGramPerMl !== undefined) {
    return { gramPerMl: row.densityGramPerMl, basis: "density_g_per_ml" };
  }
  if (row.specificGravity !== undefined) {
    return { gramPerMl: row.specificGravity, basis: "specific_gravity" };
  }
  return undefined;
}

/** Felles kildemetadata for en FAO-tetthetsrad (peker på den godkjente SourceRecord-en). */
export function faoDensitySource(id: string, foodName: string): SourceMetadata {
  return {
    id,
    sourceRecordId: "src-fao-infoods-density",
    sourceType: "database",
    title: "FAO/INFOODS Density Database",
    url: "https://www.fao.org/infoods/infoods/tables-and-databases/faoinfoods-databases/en/",
    publisher: "FAO/INFOODS",
    publishedAt: "2012-01-01",
    retrievedAt: TS,
    retrievalMethod: "manual",
    reliabilityTier: "high",
    sourceVersion: `Density Database ${FAO_DENSITY_VERSION}, rad «${foodName}»`,
    license:
      "© FAO 2012, ikke-kommersiell. Tetthet er fysisk faktatall, gjengitt med kildehenvisning til FAO/INFOODS.",
  };
}

/** Et valg som knytter en ingrediens til en FAO-tetthetsrad. */
export interface DensitySelection {
  readonly ingredientId: string;
  /** Eksakt FAO-radnavn (`foodName`) – nøkkel inn i snapshotet. */
  readonly foodName: string;
  /** Norsk visningsetikett for claim-teksten. Default = `foodName`. */
  readonly label?: string;
  /** Begrunnelse for valget/proxy-mappingen (sporbarhet). */
  readonly rationale?: string;
  /**
   * Confidence i [0, 1] etter rubrikken (kildekvalitet × dekning × samsvar). Default 0.9 for en
   * direkte g/ml-verdi, 0.8 når verdien hviler på spesifikk vekt (≈-antakelsen).
   */
  readonly confidence?: number;
}

/** En kildebelagt tetthet for en ingrediens: verdi + bevis + attributt-provenance. */
export interface SourcedDensity {
  /** Verdien som skal settes på `Ingredient.densityGramPerMl`. */
  densityGramPerMl: number;
  /** Hva verdien hviler på (direkte tetthet eller spesifikk vekt). */
  basis: DensityBasis;
  /** FAO-raden verdien er hentet fra. */
  row: FaoDensityRow;
  /** Bevis som underbygger tettheten (kobles via `Ingredient.evidenceIds`). */
  evidence: EvidenceItem;
  /** Attributt-provenance for `densityGramPerMl` (mategate-input til `assessRecipePublishability`). */
  attributeProvenance: AttributeProvenance;
}

/**
 * Bygg en kildebelagt tetthet for en ingrediens fra en FAO-rad. Kaster når radnavnet ikke finnes,
 * er tvetydig (samme navn i flere seksjoner med ulik verdi), eller bare har intervaller.
 *
 * Bevis og attributt-provenance får deterministiske id-er fra `ingredientId`, og peker begge på den
 * godkjente kilden `src-fao-infoods-density`. Resultatet er det laget en oppskrift trenger for at en
 * `ml`-linje med denne ingrediensen skal passere masse-/kildegaten.
 */
export function resolveSourcedDensity(selection: DensitySelection): SourcedDensity {
  const { ingredientId, foodName } = selection;
  const matches = findFaoDensityRows(foodName);
  if (matches.length === 0) {
    throw new Error(
      `Fant ingen FAO-tetthetsrad for «${foodName}» (ingrediens ${ingredientId}). ` +
        "Bruk et eksakt foodName fra fao-infoods-density.json.",
    );
  }
  const resolved = matches.map((row) => ({ row, value: resolveRowDensity(row) }));
  const usable = resolved.filter((r) => r.value !== undefined);
  if (usable.length === 0) {
    throw new Error(
      `FAO-raden «${foodName}» har ingen entydig tetthetsverdi (kun intervall) for ${ingredientId}.`,
    );
  }
  const values = new Set(usable.map((r) => r.value?.gramPerMl));
  if (values.size > 1) {
    throw new Error(
      `FAO-navnet «${foodName}» er tvetydig (flere rader med ulik tetthet) for ${ingredientId}. ` +
        "Velg en mer spesifikk matvarebeskrivelse.",
    );
  }
  const first = usable[0];
  // usable er ikke-tom (sjekket over), og value er definert (filtrert på det).
  if (first === undefined || first.value === undefined) {
    throw new Error(`Uventet: ingen brukbar FAO-rad for «${foodName}».`);
  }
  const { row, value } = first;

  const label = selection.label ?? row.foodName;
  const confidence = selection.confidence ?? (value.basis === "density_g_per_ml" ? 0.9 : 0.8);
  const basisNote =
    value.basis === "density_g_per_ml"
      ? "Direkte tetthet (g/ml) fra FAO/INFOODS Density Database 2.0 (2012)."
      : "Utledet fra spesifikk vekt i FAO/INFOODS Density Database 2.0 (2012); for matvarer ≈ tetthet i g/ml.";
  const rationaleNote = selection.rationale !== undefined ? ` ${selection.rationale}` : "";

  const source = faoDensitySource(`srcm-density-${ingredientId}`, row.foodName);
  const evidence = EvidenceItem.parse({
    id: `ev-density-${ingredientId}`,
    subjectType: "ingredient",
    subjectId: ingredientId,
    claim: `${label}: tetthet ${value.gramPerMl} g/ml (FAO/INFOODS, «${row.foodName}»)`,
    value: value.gramPerMl,
    valueUnit: "g_per_ml",
    valueBasis: "absolute",
    source,
    confidence,
    retrievedAt: TS,
    notes: `${basisNote}${rationaleNote}`,
  });

  const attributeProvenance = AttributeProvenance.parse({
    id: `ap-density-${ingredientId}`,
    subjectType: "ingredient",
    subjectId: ingredientId,
    attribute: "densityGramPerMl",
    value: value.gramPerMl,
    valueUnit: "g/ml",
    evidenceIds: [evidence.id],
    confidence,
    createdAt: TS,
    notes: `${basisNote}${rationaleNote}`,
  });

  return {
    densityGramPerMl: value.gramPerMl,
    basis: value.basis,
    row,
    evidence,
    attributeProvenance,
  };
}
