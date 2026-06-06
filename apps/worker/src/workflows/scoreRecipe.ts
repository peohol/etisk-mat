import type { PlannedWorkflow } from "./types";

export const scoreRecipeWorkflow: PlannedWorkflow = {
  name: "score-recipe",
  description:
    "Beregner versjonerte, forklarbare oppskriftsskårer fra underliggende ingrediens- og bevisdata (ikke naivt gjennomsnitt), og lagrer skårer med confidence.",
  run: async () => {
    throw new Error(
      "Ikke implementert: krever scoring-aggregering og datalagring. Se TODO.md og docs/scoring/principles.md.",
    );
  },
};
