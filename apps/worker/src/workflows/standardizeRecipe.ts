import type { PlannedWorkflow } from "./types";

export const standardizeRecipeWorkflow: PlannedWorkflow = {
  name: "standardize-recipe",
  description:
    "Tar imot rå oppskriftstekst fra en GODKJENT kilde, standardiserer til norsk bokmål og kanoniske enheter, validerer mot Recipe-skjemaet, og lagrer kun ved gyldig resultat.",
  run: async () => {
    throw new Error(
      "Ikke implementert: krever Inngest- og Supabase-oppsett. Se TODO.md og docs/architecture/overview.md.",
    );
  },
};
