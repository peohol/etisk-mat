import { z } from "zod";

/**
 * Ren parser for SSBs JSON-stat2-svar (PxWebApi på data.ssb.no).
 *
 * Dette er det ENESTE stedet vi tolker JSON-stat2-formatet. Funksjonen er ren (ingen nettverk),
 * så den er fullt testbar mot et lagret svar. JSON-stat2 lagrer verdiene i ÉN flat, rad-major
 * `value`-array indeksert av dimensjonene i `id`-rekkefølge; vi regner ut steglengder (strides) og
 * plukker ut hver (varegruppe × statistikkvariabel)-celle for den valgte måneden.
 *
 * Vi gjør INGEN antakelser om dimensjonsnavnet på varegruppen (det heter `VareTjenesteGrp` i tabell
 * 14700, `Konsumgrp` i den avsluttede 03013): «gruppe»-dimensjonen er den i `id` som verken er
 * tids- (`role.time`) eller metrikk-dimensjonen (`role.metric`).
 */

/** Minimal JSON-stat2-modell – bare feltene vi faktisk leser. `passthrough` beholder resten. */
const JsonStatCategory = z
  .object({
    index: z.record(z.string(), z.number()),
    label: z.record(z.string(), z.string()),
    unit: z
      .record(
        z.string(),
        z.object({ base: z.string().optional(), decimals: z.number().optional() }).passthrough(),
      )
      .optional(),
  })
  .passthrough();

const JsonStatDimension = z
  .object({
    label: z.string().optional(),
    category: JsonStatCategory,
  })
  .passthrough();

export const JsonStatDataset = z
  .object({
    version: z.string().optional(),
    class: z.literal("dataset").optional(),
    label: z.string().optional(),
    source: z.string().optional(),
    updated: z.string().optional(),
    role: z
      .object({
        time: z.array(z.string()).optional(),
        metric: z.array(z.string()).optional(),
        geo: z.array(z.string()).optional(),
      })
      .passthrough(),
    id: z.array(z.string()).min(1),
    size: z.array(z.number().int().positive()).min(1),
    dimension: z.record(z.string(), JsonStatDimension),
    // SSB utelater `value`-celler som mangler og legger dem i `status` (indeks → symbol). For våre
    // aggregerte matvaregrupper er det ingen hull, men vi håndterer det robust uansett.
    value: z.array(z.number().nullable()),
    status: z.record(z.string(), z.string()).optional(),
  })
  .passthrough();
export type JsonStatDataset = z.infer<typeof JsonStatDataset>;

/** Én varegruppe med alle de etterspurte statistikkvariablene for den valgte måneden. */
export interface ParsedGroup {
  /** COICOP/ECOICOP-kode, f.eks. "01.1.2". */
  code: string;
  /** SSBs egen etikett, gjengitt uendret (NLOD: ikke endre det faglige innholdet). */
  label: string;
  /** Verdi per statistikkvariabel-kode (KpiIndMnd, Tolvmanedersendring, ...). `null` = mangler. */
  byContent: Record<string, number | null>;
}

export interface ParsedKpiDataset {
  tableTitle: string | undefined;
  source: string | undefined;
  /** Når SSB sist oppdaterte tabellen (datasettets `updated`). */
  updated: string | undefined;
  /** Den valgte måneden, f.eks. "2026M05" (kode + etikett). */
  period: { code: string; label: string };
  /** Statistikkvariabel-kode → menneskelesbar etikett (f.eks. KpiIndMnd → "Konsumprisindeks (2025=100)"). */
  contentLabels: Record<string, string>;
  groups: ParsedGroup[];
}

/**
 * Tolker et JSON-stat2-datasett til varegruppe-rader for ÉN måned.
 *
 * Krever nøyaktig én tidsperiode (vi spør alltid om siste måned, `top 1`); flere perioder ville gjort
 * «én rad per gruppe» tvetydig. Kaster med en forklarende feil ved uventet struktur.
 */
export function parseKpiDataset(dataset: JsonStatDataset): ParsedKpiDataset {
  const timeId = dataset.role.time?.[0];
  const metricId = dataset.role.metric?.[0];
  if (timeId === undefined || metricId === undefined) {
    throw new Error("JSON-stat2-svaret mangler tids- eller metrikk-rolle (role.time/role.metric).");
  }
  const groupId = dataset.id.find((d) => d !== timeId && d !== metricId);
  if (groupId === undefined) {
    throw new Error(
      "Fant ingen varegruppe-dimensjon (verken tid eller metrikk) i JSON-stat2-svaret.",
    );
  }

  // Steglengder for den rad-major `value`-arrayen: stride[p] = produktet av størrelsene etter p.
  const strides = dataset.size.map((_, p) =>
    dataset.size.slice(p + 1).reduce((product, s) => product * s, 1),
  );
  const posOf = (dimId: string): number => {
    const p = dataset.id.indexOf(dimId);
    if (p === -1) throw new Error(`Dimensjonen «${dimId}» finnes ikke i id-listen.`);
    return p;
  };
  const groupPos = posOf(groupId);
  const metricPos = posOf(metricId);
  const timePos = posOf(timeId);

  const timeIndex = dataset.dimension[timeId]?.category.index ?? {};
  const timeEntries = Object.entries(timeIndex);
  if (timeEntries.length !== 1) {
    throw new Error(
      `Forventet nøyaktig én måned, fikk ${timeEntries.length}. Spør om én periode (top 1).`,
    );
  }
  const [timeCode, timeIdx] = timeEntries[0] as [string, number];
  const timeLabel = dataset.dimension[timeId]?.category.label[timeCode] ?? timeCode;

  const metricCategory = dataset.dimension[metricId]?.category;
  const contentCodes = Object.entries(metricCategory?.index ?? {});
  const contentLabels = metricCategory?.label ?? {};

  const groupCategory = dataset.dimension[groupId]?.category;
  const groupIndex = groupCategory?.index ?? {};
  const groupLabels = groupCategory?.label ?? {};

  // Bevar SSBs egen rekkefølge (etter posisjon), ikke objektnøkkel-rekkefølge.
  const groupCodes = Object.entries(groupIndex).sort((a, b) => a[1] - b[1]);

  const groups: ParsedGroup[] = groupCodes.map(([code, gIdx]) => {
    const byContent: Record<string, number | null> = {};
    for (const [contentCode, cIdx] of contentCodes) {
      const flat =
        gIdx * strides[groupPos]! + cIdx * strides[metricPos]! + timeIdx * strides[timePos]!;
      const status = dataset.status?.[String(flat)];
      byContent[contentCode] = status !== undefined ? null : (dataset.value[flat] ?? null);
    }
    return { code, label: groupLabels[code] ?? code, byContent };
  });

  return {
    tableTitle: dataset.label,
    source: dataset.source,
    updated: dataset.updated,
    period: { code: timeCode, label: timeLabel },
    contentLabels,
    groups,
  };
}
