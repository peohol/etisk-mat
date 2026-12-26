import type { EvidenceItem, IngredientWelfareSource } from "@etisk-mat/domain";
import {
  agribalyseProductForLookupKey,
  buildAgribalyseProductEvidence,
  buildPooreNemecekEvidence,
  pooreNemecekProducts,
} from "@etisk-mat/impact";

/**
 * Hvordan en agentfylling ser ut når den er lagret (ADR 0177, tillegg om «fyll hull»), og hvordan vi
 * kjenner den igjen. Ren logikk uten server-avhengigheter, så den kan enhetstestes. En underkjent fylling
 * fjernes bare når det som er lagret fortsatt er nøyaktig den – aldri data en redaktør har lagt inn eller endret.
 */

/** Merker agentvalget i bevisene, så det kan spores og kjennes igjen. */
export const AGENT_FILL_NOTE_PREFIX = "Valgt av agent: ";

/**
 * Miljøbevisene for agentens valg: en Poore & Nemecek-kategori, eller en AGRIBALYSE-rad («agb:<kode>»)
 * når P&N ikke har en forsvarlig kategori (ADR 0107, #683). Kaster når oppslaget er ukjent.
 */
export function agentEnvironmentEvidence(
  ingredientId: string,
  label: string,
  lookupKey: string,
  rationale: string,
): EvidenceItem[] {
  const agribalyse = agribalyseProductForLookupKey(lookupKey);
  const items = agribalyse
    ? buildAgribalyseProductEvidence(agribalyse, { ingredientId, label })
    : buildPooreNemecekEvidence({ ingredientId, product: lookupKey, label, rationale });
  return items.map((item) => ({
    ...item,
    notes: `${item.notes ?? ""} ${AGENT_FILL_NOTE_PREFIX}${lookupKey}. ${rationale.trim()}`.trim(),
  }));
}

/** Kilden og raden bak et oppslag, med navn (for oppsummeringer), eller `null` når det er ukjent. */
export function describeEnvironmentLookup(lookupKey: string): string | null {
  const agribalyse = agribalyseProductForLookupKey(lookupKey);
  if (agribalyse) return `AGRIBALYSE-raden «${agribalyse.product}» (kode ${agribalyse.code})`;
  return pooreNemecekProducts.some(({ product }) => product === lookupKey)
    ? `Poore & Nemecek-kategorien «${lookupKey}»`
    : null;
}

/**
 * Er klimatallene som er lagret for ingrediensen en agentfylling? Sant bare når det finnes bevis og ALLE
 * bærer agentmerknaden, så en redaktør aldri fjerner data et menneske har lagt inn via denne veien.
 */
export function isAgentEnvironmentFill(stored: readonly EvidenceItem[]): boolean {
  return (
    stored.length > 0 && stored.every((item) => (item.notes ?? "").includes(AGENT_FILL_NOTE_PREFIX))
  );
}

/** Oppslaget agenten valgte, lest fra agentmerknaden. `null` når bevisene ikke er en agentfylling. */
export function agentEnvironmentLookupKey(stored: readonly EvidenceItem[]): string | null {
  const choice = stored[0]?.notes?.split(AGENT_FILL_NOTE_PREFIX)[1];
  const agribalyseKey = choice?.match(/^(agb:\w+)\. /)?.[1];
  if (agribalyseKey && agribalyseProductForLookupKey(agribalyseKey)) return agribalyseKey;
  return (
    pooreNemecekProducts.find(({ product }) => choice?.startsWith(`${product}. `))?.product ?? null
  );
}

/** Samme fylling: nøyaktig de samme bevisene (id, tall, enhet og agentmerknad). Navnet kan ha endret seg. */
export function isSameAgentEnvironmentFill(
  stored: readonly EvidenceItem[],
  ingredientId: string,
  lookupKey: string,
  rationale: string,
): boolean {
  let expected: EvidenceItem[];
  try {
    expected = agentEnvironmentEvidence(ingredientId, "", lookupKey, rationale);
  } catch {
    return false;
  }
  const signature = (items: readonly EvidenceItem[]) =>
    items
      .map((item) => [item.id, item.value, item.valueUnit, item.notes ?? ""].join("|"))
      .sort()
      .join("\n");
  return stored.length === expected.length && signature(stored) === signature(expected);
}

/** Fast merknad på et kildedyr som er satt som stedfortreder for importert meieri (ADR 0190 pkt. 7). */
export const FOREIGN_DAIRY_PROXY_NOTE =
  "Stedfortreder: importert meieri av kumelk vurdert som norsk melkeku etter regel fra redaksjonen.";

/** Begrunnelsen slik den lagres når kildedyret er en stedfortreder for importert meieri. */
export function withForeignDairyProxyNote(rationale: string): string {
  return `${FOREIGN_DAIRY_PROXY_NOTE} ${rationale.trim()}`;
}

/**
 * Samme kildedyr og samme begrunnelse som agenten leverte. Begrunnelsen kan være lagret med den faste
 * stedfortreder-merknaden foran (importert meieri), så begge variantene kjennes igjen.
 */
export function isSameAgentWelfareFill(
  stored: Pick<IngredientWelfareSource, "sourceAnimal" | "rationale"> | undefined,
  sourceAnimal: string,
  rationale: string,
): boolean {
  if (stored === undefined || stored.sourceAnimal !== sourceAnimal) return false;
  const storedRationale = stored.rationale.trim();
  return (
    storedRationale === rationale.trim() || storedRationale === withForeignDairyProxyNote(rationale)
  );
}
