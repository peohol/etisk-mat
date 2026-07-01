import generated from "./agent-gap-fill-suggestions.generated.json";

/**
 * Leser de innebakte «fyll hull»-forslagene (ADR 0147) og gjør dem om til en ENKEL, dagligdags
 * visningsmodell for admin-flaten (CLAUDE.md: ikke-teknisk admin, ingen sjargong). Ingen interne
 * begreper lekker ut i UI-et – kun «pris», «klima- og miljøtall», ingrediensnavn og en tydelig verdi.
 *
 * Selve tallet i et forslag er alltid deterministisk hentet av kode mot en godkjent kilde (prinsipp 9);
 * admin gjør bare selve godkjenningen (som materialiserer verdien live, se `admin/gap-fill/actions.ts`).
 */

/** Den deterministiske kandidaten et forslag hentet (formen varierer per dimensjon). */
export interface GapFillAcquisitionView {
  dimension: string;
  status?: string;
  nokPerKg?: number;
  productName?: string;
  product?: string;
}

/** Ett bundlet gap-fill-forslag, slik det ble bakt inn fra agent-kjøringen. */
export interface AgentGapFillEntry {
  key: string;
  ingredientId: string;
  ingredientName: string;
  dimension: string;
  lookupKey: string;
  confidence: number;
  rationale: string;
  provenanceRunId: string;
  acquisition?: GapFillAcquisitionView;
  category?: string;
  adminComment?: string;
  adminSourceUrl?: string;
  adminSourceApproved?: boolean;
}

/** Én rad admin ser: hvilken ingrediens/hva som mangler, i klartekst, med den foreslåtte verdien. */
export interface GapFillReviewItem {
  ingredientId: string;
  ingredientName: string;
  /** Kun dimensjoner admin faktisk kan godkjenne herfra (pris/miljø). */
  dimension: "price" | "environment";
  /** «Pris» / «Klima- og miljøtall» – dagligdags etikett. */
  what: string;
  /** «‹Ingefær› mangler pris.» */
  problem: string;
  /** Klartekst-beskrivelse av den foreslåtte verdien. */
  found: string;
  /** Admins egen notat, om noe (vises som «Din merknad»). */
  adminNote?: string;
}

/** Returnerer de rå, innebakte forslagene. */
export function loadAgentGapFillEntries(): AgentGapFillEntry[] {
  const source = generated as { entries?: AgentGapFillEntry[] };
  return Array.isArray(source.entries) ? source.entries : [];
}

/** Stabil nøkkel for et hull (ingrediens + dimensjon). */
export function gapKey(ingredientId: string, dimension: string): string {
  return `${ingredientId}::${dimension}`;
}

/**
 * Bygger den ENKLE review-lista: kun forslag admin kan godkjenne herfra (pris/miljø), som ikke allerede
 * er lagt inn (`approvedKeys`) eller skjult (`dismissedKeys`). Ren funksjon – testbar uten I/O.
 */
export function buildGapFillReviewItems(
  entries: readonly AgentGapFillEntry[],
  approvedKeys: ReadonlySet<string> = new Set(),
  dismissedKeys: ReadonlySet<string> = new Set(),
): GapFillReviewItem[] {
  const items: GapFillReviewItem[] = [];
  for (const entry of entries) {
    const key = gapKey(entry.ingredientId, entry.dimension);
    if (approvedKeys.has(key) || dismissedKeys.has(key)) continue;

    if (entry.dimension === "price") {
      const nokPerKg = entry.acquisition?.nokPerKg;
      if (nokPerKg === undefined) continue;
      items.push({
        ingredientId: entry.ingredientId,
        ingredientName: entry.ingredientName,
        dimension: "price",
        what: "Pris",
        problem: `«${entry.ingredientName}» mangler pris.`,
        found: `Foreslått pris fra butikkdata: ${nokPerKg} kr/kg.`,
        ...(entry.adminComment ? { adminNote: entry.adminComment } : {}),
      });
    } else if (entry.dimension === "environment") {
      if (!entry.acquisition?.product) continue;
      items.push({
        ingredientId: entry.ingredientId,
        ingredientName: entry.ingredientName,
        dimension: "environment",
        what: "Klima- og miljøtall",
        problem: `«${entry.ingredientName}» mangler klima- og miljøtall.`,
        found: "Foreslåtte klima- og miljøtall for denne råvaren (utslipp, arealbruk og vannbruk).",
        ...(entry.adminComment ? { adminNote: entry.adminComment } : {}),
      });
    }
    // Andre dimensjoner (næring/dyrevelferd) håndteres i egne flater – ikke vist her.
  }
  return items.sort((a, b) => a.ingredientName.localeCompare(b.ingredientName, "nb"));
}
