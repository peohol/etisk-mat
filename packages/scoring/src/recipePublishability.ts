import type {
  AttributeProvenance,
  EvidenceItem,
  Ingredient,
  Recipe,
  SourceDimension,
  SourceRecord,
} from "@etisk-mat/domain";
import { assessMassProvenanceCoverage, type MassProvenanceCoverageResult } from "./provenanceCoverage";
import {
  assessEvidenceSourceApproval,
  isSourceRecordPublishable,
  type EvidenceSourceApprovalResult,
} from "./evidenceSourceApproval";

/**
 * Samlet provenance-/kildegate for en oppskrifts faktabaserte output (ADR 0022).
 *
 * Komponerer de to byggesteinene til ETT publiserbarhets-svar:
 * - `assessMassProvenanceCoverage` – har de masse-bestemmende faktatallene provenance (med verdi og
 *   value-konsistens), OG er kilden BAK hver dekkende `AttributeProvenance` godkjent for publisering?
 * - `assessEvidenceSourceApproval` – kommer de publiserte bevisverdiene fra en godkjent kilde for
 *   dimensjonen?
 *
 * `publishable` er TRUE bare når BEGGE er det. Dette er en REN sjekk – ingen håndheving, ingen kasting.
 *
 * Masse-provenance-kildene: en `AttributeProvenance` for f.eks. `densityGramPerMl`/`gramPerPiece`
 * peker på kilder via `sourceIds` (→ `SourceRecord`) og/eller `evidenceIds` (→ `EvidenceItem` →
 * `source.sourceRecordId`). Posten regnes som dekkende bare hvis MINST én slik kilde er publiserbar
 * (`approved` + `allowedUse = full`). Dimensjonen sjekkes IKKE for masse-faktatall (det finnes ingen
 * ren `SourceDimension` for fysiske mål); rettighetene må likevel være avklart. `evidenceById` brukes
 * til å resolve `evidenceIds`.
 *
 * Avgrensning: dette er PROVENANCE-/kildegaten, ikke livssyklusporten. Den endelige
 * publiseringsporten (`status` / `isExampleData`, håndhevet i domeneskjemaet) er SEPARAT og må også
 * passeres. Confidence-terskel sjekkes ikke (ADR 0021). Kalleren oppgir `evidence` (bevisene hvis
 * verdier faktisk publiseres) og `requiredDimension`.
 */

export interface RecipePublishabilityInput {
  recipe: Recipe;
  ingredientsById: ReadonlyMap<string, Ingredient>;
  attributeProvenance: readonly AttributeProvenance[];
  /** Bevisene hvis verdier publiseres (f.eks. næringstallene som inngår i output). */
  evidence: readonly EvidenceItem[];
  /** Oppslag for å resolve `AttributeProvenance.evidenceIds` (kildene bak masse-faktatall). */
  evidenceById: ReadonlyMap<string, EvidenceItem>;
  sourceRecordsById: ReadonlyMap<string, SourceRecord>;
  /** Dimensjonen de publiserte bevisene må være godkjent for (f.eks. "nutrition"). */
  requiredDimension: SourceDimension;
}

export interface RecipePublishabilityResult {
  /** Delresultat: provenance-dekning for masse-faktatall. */
  massProvenance: MassProvenanceCoverageResult;
  /** Delresultat: kildegodkjenning for bevisverdier. */
  sourceApproval: EvidenceSourceApprovalResult;
  /** True bare når BÅDE masse-provenance OG kildegodkjenning er publiserbare. */
  publishable: boolean;
  caveats: string[];
}

/**
 * Vurderer om en oppskrifts faktabaserte output passerer provenance-/kildegaten. Kaster aldri –
 * delresultatene bærer strukturerte årsaker, og `caveats` samler blokkeringene.
 */
export function assessRecipePublishability(
  input: RecipePublishabilityInput,
): RecipePublishabilityResult {
  const { recipe, ingredientsById, attributeProvenance, evidence, evidenceById, sourceRecordsById, requiredDimension } =
    input;

  // En masse-provenance-post er dekkende bare hvis minst én kilde bak den er publiserbar
  // (approved + full). Kilder via sourceIds (→ SourceRecord) eller evidenceIds (→ EvidenceItem →
  // source.sourceRecordId). Dimensjon sjekkes ikke for masse-faktatall (ingen ren SourceDimension).
  const isMassProvenanceAcceptable = (ap: AttributeProvenance): boolean => {
    const viaSource = ap.sourceIds.some((id) => isSourceRecordPublishable(sourceRecordsById.get(id)));
    if (viaSource) return true;
    return ap.evidenceIds.some((evId) => {
      const recordId = evidenceById.get(evId)?.source.sourceRecordId;
      return recordId !== undefined && isSourceRecordPublishable(sourceRecordsById.get(recordId));
    });
  };

  const massProvenance = assessMassProvenanceCoverage({
    recipe,
    ingredientsById,
    attributeProvenance,
    isProvenanceAcceptable: isMassProvenanceAcceptable,
  });
  const sourceApproval = assessEvidenceSourceApproval({ evidence, sourceRecordsById, requiredDimension });
  const publishable = massProvenance.publishable && sourceApproval.publishable;

  const caveats: string[] = [
    publishable
      ? "Provenance-/kildegaten er passert (masse-faktatall dekket og bevisverdier fra godkjent kilde). " +
        "Livssyklusporten (status/isExampleData) er en separat, endelig port."
      : "Provenance-/kildegaten er IKKE passert; se delårsakene under.",
  ];
  if (!massProvenance.publishable) caveats.push(...massProvenance.caveats);
  if (!sourceApproval.publishable) caveats.push(...sourceApproval.caveats);

  return { massProvenance, sourceApproval, publishable, caveats };
}
