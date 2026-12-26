import type { EvidenceItem, IngredientWelfareSource } from "@etisk-mat/domain";
import {
  buildAgribalyseEcotoxEvidence,
  buildAgribalyseProductEvidence,
  buildPooreNemecekEvidence,
  buildProductBiodiversityEvidence,
  parseEnvironmentLookupKey,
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
 * Miljøbevisene for agentens valg (`parseEnvironmentLookupKey`): en Poore & Nemecek-kategori med
 * økotoksisitet fra en AGRIBALYSE-rad, eller alt fra AGRIBALYSE når P&N ikke har en forsvarlig kategori
 * (ADR 0107, #683, #801). Avskogingsrisikoen følger av P&N-kategorien. Kaster når oppslaget er ukjent.
 */
export function agentEnvironmentEvidence(
  ingredientId: string,
  label: string,
  lookupKey: string,
  rationale: string,
): EvidenceItem[] {
  const lookup = parseEnvironmentLookupKey(lookupKey);
  if (!lookup) throw new Error(`Ukjent miljøoppslag «${lookupKey}» for ${ingredientId}.`);
  const target = { ingredientId, label };
  const items: EvidenceItem[] = [];
  if (lookup.source === "agribalyse") {
    items.push(...buildAgribalyseProductEvidence(lookup.row, target));
  } else {
    const risk = buildProductBiodiversityEvidence(ingredientId, label, lookup.product);
    items.push(
      ...buildPooreNemecekEvidence({ ...target, product: lookup.product, rationale }),
      ...(risk ? [risk] : []),
      ...(lookup.ecotox ? buildAgribalyseEcotoxEvidence(lookup.ecotox, target) : []),
    );
  }
  return items.map((item) => ({
    ...item,
    notes: `${item.notes ?? ""} ${AGENT_FILL_NOTE_PREFIX}${lookupKey}. ${rationale.trim()}`.trim(),
  }));
}

/** Kilden og raden bak et oppslag, med navn (for oppsummeringer), eller `null` når det er ukjent. */
export function describeEnvironmentLookup(lookupKey: string): string | null {
  const lookup = parseEnvironmentLookupKey(lookupKey);
  if (!lookup) return null;
  const describeRow = ({ product, code }: { product: string; code: string }) =>
    `AGRIBALYSE-raden «${product}» (kode ${code})`;
  if (lookup.source === "agribalyse") return describeRow(lookup.row);
  const category = `Poore & Nemecek-kategorien «${lookup.product}»`;
  return lookup.ecotox
    ? `${category}, med økotoksisitet fra ${describeRow(lookup.ecotox)}`
    : category;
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
  // Kategorinavn kan inneholde punktum og parentes, så nøkkelen leses ut fra koden når den har en.
  const withCode = choice?.match(/^((?:[^+]+\+)?agb:\w+)\. /)?.[1];
  if (withCode && parseEnvironmentLookupKey(withCode)) return withCode;
  return (
    pooreNemecekProducts.find(({ product }) => choice?.startsWith(`${product}. `))?.product ?? null
  );
}

/**
 * Samme fylling: nøyaktig de samme bevisene (id, tall, enhet og agentmerknad). Navnet og den faste teksten
 * foran agentmerknaden kan ha endret seg. Avskogingsrisikoen følger av navnet og rubrikken, ikke av agentens
 * valg, så trinnet sammenlignes ikke, og fyllinger fra før #801 har den ikke.
 */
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
  const agentNote = (item: EvidenceItem) => item.notes?.split(AGENT_FILL_NOTE_PREFIX)[1] ?? "";
  const isRisk = (item: EvidenceItem) => item.valueUnit === "biodiversity_risk";
  const signature = (items: readonly EvidenceItem[]) =>
    items
      .filter((item) => !isRisk(item))
      .map((item) => [item.id, item.value, item.valueUnit, agentNote(item)].join("|"))
      .sort()
      .join("\n");
  const chosen = expected[0] && agentNote(expected[0]);
  return (
    signature(stored) === signature(expected) &&
    stored.filter(isRisk).every((item) => agentNote(item) === chosen)
  );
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
