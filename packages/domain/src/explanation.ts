import { z } from "zod";
import { SubjectType } from "./common";

/**
 * Forklaring av en vurdering/skår for en ingrediens eller oppskrift, i to varianter
 * (jf. produktlogikken: hvert objekt skal ha en forklaring, ikke bare et tall):
 *
 * - `shortText`: kort forklaring i klart språk for vanlige brukere.
 * - `technicalText`: detaljforklaring i teknisk språk (kilder, delskårer, usikkerhet).
 *
 * Publiserings-gaten (`evaluatePublication`) krever at BEGGE finnes før noe publiseres.
 * Genereres av forklarings-agenten (run-type `explanation_generation`) og valideres her før lagring.
 */
export const Explanation = z.object({
  subjectType: SubjectType,
  /** Kort forklaring i klart språk (norsk bokmål). Skal kunne leses uten fagkunnskap. */
  shortText: z.string().min(1),
  /** Teknisk forklaring: kildebruk, delskårer/vekter, usikkerhet og forbehold (norsk bokmål). */
  technicalText: z.string().min(1),
  /** Forbehold/begrensninger som bør vises sammen med forklaringen. */
  caveats: z.array(z.string().min(1)).default([]),
});
export type Explanation = z.infer<typeof Explanation>;

/**
 * Bygger et `Explanation`-skjema bundet til et FORVENTET subjekt. Håndheves på validering (ikke bare
 * i prompten): et ellers gyldig svar med feil `subjectType` (f.eks. `recipe` når det ble bedt om en
 * ingrediensforklaring) avvises, slik at en feilklassifisert forklaring aldri når lagring/publisering.
 */
export function explanationSchemaFor(expectedSubjectType: SubjectType) {
  return Explanation.refine((e) => e.subjectType === expectedSubjectType, {
    message: `subjectType må være '${expectedSubjectType}' (forklaringen ble bestilt for dette subjektet).`,
    path: ["subjectType"],
  });
}
