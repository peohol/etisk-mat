import type { PlannedWorkflow } from "./types";

export const buildIngredientWorkflow: PlannedWorkflow = {
  name: "build-ingredient",
  description:
    "Trekker ut og normaliserer ingredienser, knytter EvidenceItem-er med kilde, og validerer mot Ingredient-skjemaet før lagring.",
  run: async () => {
    throw new Error(
      "Ikke implementert: krever Inngest- og Supabase-oppsett. Se TODO.md og docs/architecture/overview.md.",
    );
  },
};
