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

/** Hva som skal skje når redaktøren fjerner en automatisk pris (ren logikk, testbar). */
export type PriceRemovalDecision =
  /** Versjonen redaktøren så, gjelder fortsatt og er agentens: trekk den tilbake. */
  | "retract"
  /** Versjonen redaktøren så, er allerede trukket tilbake (f.eks. et nytt trykk): ingenting å gjøre. */
  | "already_removed"
  /** En annen versjon gjelder nå: redaktøren må laste siden på nytt og se den. */
  | "changed"
  /** Prisen som gjelder, er ikke lagt inn automatisk. */
  | "not_agent";

/**
 * Avgjør fjerning av pris mot versjonen redaktøren faktisk så (`expectedId`), aldri bare «den som
 * gjelder nå». Ellers ville et nytt trykk – eller en agentoppdatering mens siden var åpen – trekke
 * tilbake en annen versjon enn den redaktøren tok stilling til.
 */
export async function decidePriceRemoval(input: {
  current: { id: string; origin: string } | undefined;
  expectedId: string;
  /** Om `expectedId` er trukket tilbake (`null` når raden ikke finnes). Leses bare når nødvendig. */
  expectedRetracted: () => Promise<boolean | null>;
}): Promise<PriceRemovalDecision> {
  const { current, expectedId } = input;
  if (current?.id === expectedId) return current.origin === "agent" ? "retract" : "not_agent";
  return (await input.expectedRetracted()) ? "already_removed" : "changed";
}

/**
 * Resultatet av sjekken før en fjerning. Sjekken gjøres FØR noe endres, så en avvist fjerning aldri
 * avbryter kontrollen av en verdi som blir stående.
 */
export type AgentFillRemovalPlan =
  /** `lookupKey` er valget som fjernes, så neste forsøk vet hva som ble forkastet. */
  | { kind: "remove"; lookupKey: string | null; apply: () => Promise<void> }
  | { kind: "nothing_to_do" }
  | { kind: "refused"; error: string };

export type AgentFillRemovalResult =
  | { ok: true }
  | {
      ok: false;
      error: string;
      /** Satt når verdien ER fjernet, men køen ikke fikk vite det: sendes med i neste forsøk. */
      removed?: RemovedAgentFill;
    };

/** En fylling redaktøren har fjernet, og valget den bygget på. */
export interface RemovedAgentFill {
  lookupKey: string | null;
}

/**
 * Utfører en sjekket fjerning: bare når noe faktisk skal fjernes, avbrytes den ventende kontrollen
 * FØRST og verdien fjernes etterpå. Feiler avbrytingen, er ingenting fjernet (et nytt trykk er trygt).
 * «Ingenting å gjøre» (allerede fjernet) avbryter ingenting – det ble gjort ved første trykk, og en ny
 * fylling har sin egen kontroll.
 */
export async function executeAgentFillRemoval(
  plan: AgentFillRemovalPlan,
  cancelPendingReview: () => Promise<boolean>,
): Promise<AgentFillRemovalResult> {
  if (plan.kind === "refused") return { ok: false, error: plan.error };
  if (plan.kind === "nothing_to_do") return { ok: true };
  if (!(await cancelPendingReview())) {
    return {
      ok: false,
      error: "Systemet er opptatt akkurat nå, så ingenting ble fjernet. Prøv igjen om litt.",
    };
  }
  try {
    await plan.apply();
  } catch {
    return { ok: false, error: "Klarte ikke å fjerne verdien. Prøv igjen." };
  }
  return { ok: true };
}

/** Grunnen neste agent (og kontrollen) får når redaktøren fjernet en verdi. */
export function removalReason(comment: string | undefined): string {
  const note = comment?.trim();
  return note
    ? `Fjernet av redaktør: ${note}`
    : "Fjernet av redaktør uten kommentar. Velg et annet oppslag, eller be om avklaring.";
}
