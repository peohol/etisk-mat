/** Områdene der redaktøren kan fjerne en automatisk verdi fra ingredienssiden (ADR 0177, trinn A). */
export type RemovableAgentFillDimension = "environment" | "price";

/** Dagligdags tekst per område, delt av modulen og siden. */
export const AGENT_FILL_REMOVAL_TEXT: Record<
  RemovableAgentFillDimension,
  { explanation: string; button: string; confirm: string }
> = {
  environment: {
    explanation:
      "Disse klima- og miljøtallene la systemet inn selv fra en godkjent kilde, og en uavhengig kontroll sjekker valget. Er du uenig, kan du fjerne dem.",
    button: "Fjern de automatiske tallene",
    confirm: "Fjern tallene",
  },
  price: {
    explanation:
      "Denne prisen la systemet inn selv fra butikkpriser, og en uavhengig kontroll sjekker valget. Er du uenig, kan du fjerne den. Da gjelder forrige pris igjen, hvis det finnes en.",
    button: "Fjern den automatiske prisen",
    confirm: "Fjern prisen",
  },
};

export function isRemovableAgentFillDimension(
  dimension: string,
): dimension is RemovableAgentFillDimension {
  return Object.hasOwn(AGENT_FILL_REMOVAL_TEXT, dimension);
}

/** Anker på ingredienssiden for modulen der redaktøren kan fjerne en automatisk verdi. */
export function agentFillRemovalAnchor(dimension: RemovableAgentFillDimension): string {
  return `automatisk-${dimension}`;
}
