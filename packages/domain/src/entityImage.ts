import { z } from "zod";
import { Id, IsoDateTime } from "./common";

// Bilder for oppskrifter og ingredienser (ADR 0150).
//
// Selve bildefilen bor i Supabase Storage (bucket `entity-images`, offentlig lesing); denne modellen
// er METADATA-raden som knytter et bilde til en entitet. Nøkles på fixture-id (`recipe-eggerore`,
// `ing-mvt-egg`) – samme overleggs-mønster som recipe_overrides («DB vinner»).
// Ett bilde per entitet i v1 (hero-bildet); gallerier kan komme senere.
//
// Standardformat (ADR 0150): 3:2 liggende, maks 1536×1024 px, JPEG. Manuell opplasting beskjæres/
// nedskaleres i nettleseren; KI-genererte bilder (OpenAI `gpt-image-1`) leveres naturlig i 1536×1024.
// Skjemaet HÅNDHEVER ikke formatet (eldre/avvikende bilder skal fortsatt kunne vises), men opplastings- og
// genereringsstiene produserer det.

/** Hvilken entitetstype bildet tilhører. */
export const EntityImageType = z.enum(["recipe", "ingredient"]);
export type EntityImageType = z.infer<typeof EntityImageType>;

/**
 * Hvor bildet kommer fra. Manuell opplasting (admin) eller KI-generering (agent, ADR 0150).
 * Et KI-generert bilde MÅ være sporbart til agent-kjøringen (`provenanceRunId`) og publiseres aldri
 * uten admin-godkjenning (godkjenningen ER selve upsert-en av denne raden).
 */
export const EntityImageSource = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("manual_upload"),
    /** E-post til admin som lastet opp (settes fra økten, aldri fra klienten). */
    uploadedBy: z.string().min(1).optional(),
  }),
  z.object({
    kind: z.literal("ai_generated"),
    /** Bildeforslaget bildet kom fra (`EntityImageCandidate`), eller kjøringen (`image_generation`). */
    provenanceRunId: Id,
  }),
]);
export type EntityImageSource = z.infer<typeof EntityImageSource>;

/** Metadata for ett bilde knyttet til én entitet (oppskrift/ingrediens). */
export const EntityImage = z.object({
  entityType: EntityImageType,
  /** Fixture-id (`recipe-…` / `ing-…`) – samme nøkkel som de øvrige admin-overleggene. */
  entityId: Id,
  /** Sti i Storage-bucketen `entity-images` (f.eks. `recipe/recipe-eggerore/<uuid>.jpg`). */
  storagePath: z.string().min(1),
  /** Kort bildebeskrivelse (alt-tekst) for skjermlesere. Valgfri; visningen faller tilbake til navnet. */
  altText: z.string().min(1).max(500).optional(),
  /** Piksler. Lagres så visningen kan reservere riktig plass uten å laste bildet først. */
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  source: EntityImageSource,
});
export type EntityImage = z.infer<typeof EntityImage>;

/** En lagret bilderad (med DB-tidsstempler). */
export const StoredEntityImage = EntityImage.extend({
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type StoredEntityImage = z.infer<typeof StoredEntityImage>;
