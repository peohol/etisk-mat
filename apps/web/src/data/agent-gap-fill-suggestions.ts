import generated from "./agent-gap-fill-suggestions.generated.json";

/**
 * Leser de innebakte agent-«fyll hull»-forslagene (ADR 0147).
 *
 * Agent-håndtrykket (`pnpm agent gap-fill start/submit`) skriver et validert forslag – modellens
 * OPPSLAGSNØKKEL (ren tekst-tolkning) + den DETERMINISTISKE kandidaten (kilde-match/tall fra kode mot en
 * godkjent kilde, aldri modell-produsert, prinsipp 9) – til `data/pipeline/agent/gap-fill/<key>/`, og
 * `sync:gap-fill-suggestions` baker dem inn her. Dette modulen leser bundlet slik at admin-review-UI-et
 * kan VISE forslagene (hvilken ingrediens/dimensjon, admins hint, agentens oppslag, kandidaten). Selve
 * godkjenningen/materialiseringen kjøres deterministisk i worker-steget (`pnpm agent gap-fill approve`,
 * slice 4a) – web skriver aldri kildebelagte fixtures.
 */

/** Den deterministiske kandidaten submit hentet (kilde-match/tall). Formen varierer per dimensjon. */
export interface GapFillAcquisitionView {
  dimension: string;
  source?: string;
  status?: string;
  nokPerKg?: number;
  product?: string;
  match?: { ingredientId?: string; foodId?: string; foodName?: string; category?: string };
  deferredTo?: string;
  message?: string;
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

/** Et forslag beriket for visning: menneskelesbar dimensjon + kandidat-oppsummering + approve-kommando. */
export interface ResolvedGapFillSuggestion extends AgentGapFillEntry {
  dimensionLabel: string;
  candidateSummary: string;
  approveCommand: string;
}

const DIMENSION_LABELS: Record<string, string> = {
  nutrition: "Næring",
  environment: "Miljø",
  welfare: "Dyrevelferd",
  price: "Pris",
};

/** Returnerer de rå, innebakte gap-fill-forslagene. */
export function loadAgentGapFillEntries(): AgentGapFillEntry[] {
  const source = generated as { entries?: AgentGapFillEntry[] };
  return Array.isArray(source.entries) ? source.entries : [];
}

/**
 * Ren, menneskelesbar oppsummering av den deterministiske kandidaten (ærlig per dimensjon): pris gir et
 * kr/kg-TALL, næring/miljø et kilde-MATCH/mapping (tallet materialiseres ved godkjenning), velferd peker
 * til kildedyr-sporet. Ingen I/O – testbar.
 */
export function summarizeAcquisition(acquisition: GapFillAcquisitionView | undefined): string {
  if (!acquisition) return "Ingen deterministisk kandidat lagret.";
  switch (acquisition.dimension) {
    case "nutrition":
      return acquisition.match
        ? `Matvaretabellen-treff: ${
            acquisition.match.foodName ?? acquisition.match.foodId ?? "?"
          } → ${acquisition.match.ingredientId ?? "?"} (næringstallene materialiseres ved godkjenning)`
        : `Ingen entydig Matvaretabellen-treff (${acquisition.status ?? "?"})`;
    case "environment":
      return acquisition.product
        ? `P&N-produkt: «${acquisition.product}» (kg CO₂e materialiseres ved godkjenning)`
        : `Ingen trygg P&N-mapping (${acquisition.status ?? "?"})`;
    case "price":
      return acquisition.nokPerKg !== undefined
        ? `Kandidatpris: ${acquisition.nokPerKg} kr/kg (Kassalapp, best-effort)`
        : `Ingen kandidatpris (${acquisition.status ?? "?"})`;
    case "welfare":
      return "Velferd innhentes via kildedyr-sporet (agent welfare-source, ADR 0138)";
    default:
      return acquisition.message ?? "Kandidat lagret.";
  }
}

/** Beriker de rå forslagene for visning (dimensjons-etikett, kandidat-oppsummering, approve-kommando). */
export function resolveGapFillSuggestions(
  entries: AgentGapFillEntry[],
): ResolvedGapFillSuggestion[] {
  return entries
    .map((entry) => ({
      ...entry,
      dimensionLabel: DIMENSION_LABELS[entry.dimension] ?? entry.dimension,
      candidateSummary: summarizeAcquisition(entry.acquisition),
      approveCommand: `pnpm agent gap-fill approve --ingredient ${entry.ingredientId} --dimension ${entry.dimension}`,
    }))
    .sort((a, b) =>
      a.ingredientId === b.ingredientId
        ? a.dimension.localeCompare(b.dimension)
        : a.ingredientId.localeCompare(b.ingredientId),
    );
}
