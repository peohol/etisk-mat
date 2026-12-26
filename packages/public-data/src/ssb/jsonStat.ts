import { z } from "zod";

/**
 * Ren parser for SSBs JSON-stat2-svar (PxWebApi på data.ssb.no).
 *
 * Dette er det ENESTE stedet vi tolker JSON-stat2-formatet. Funksjonen er ren (ingen nettverk),
 * så den er fullt testbar mot et lagret svar. JSON-stat2 lagrer verdiene i ÉN flat, rad-major
 * `value`-array indeksert av dimensjonene i `id`-rekkefølge; vi regner ut steglengder (strides) og
 * plukker ut hver (varegruppe × måned)-celle.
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
    // SSB utelater `value`-celler som mangler og legger dem i `status` (indeks → symbol). Mange
    // undergrupper har hull før 2026.
    value: z.array(z.number().nullable()),
    status: z.record(z.string(), z.string()).optional(),
  })
  .passthrough();
export type JsonStatDataset = z.infer<typeof JsonStatDataset>;

/** Én varegruppe med verdien for hver måned. */
export interface ParsedGroup {
  /** COICOP-kode, f.eks. "01.1.2". */
  code: string;
  /** SSBs egen etikett, gjengitt uendret (NLOD: ikke endre det faglige innholdet). */
  label: string;
  /** Verdien per måned, i samme rekkefølge som `months`. `null` = SSB har ikke tall. */
  values: (number | null)[];
}

export interface ParsedKpiDataset {
  tableTitle: string | undefined;
  /** Når SSB sist oppdaterte tabellen (datasettets `updated`). */
  updated: string | undefined;
  /** Månedene, eldste først, f.eks. "2026M05". */
  months: string[];
  /** Statistikkvariabelens etikett, f.eks. "Konsumprisindeks (2025=100)". */
  contentLabel: string;
  groups: ParsedGroup[];
}

/** Kodene i en dimensjon i SSBs egen rekkefølge, med posisjonen i `value`-arrayen. */
function codesOf(dataset: JsonStatDataset, dimId: string): [string, number][] {
  return Object.entries(dataset.dimension[dimId]?.category.index ?? {}).sort((a, b) => a[1] - b[1]);
}

/**
 * Tolker et JSON-stat2-datasett til én serie per varegruppe. Krever nøyaktig én statistikkvariabel (vi spør
 * bare om indeksen); flere ville gjort serien tvetydig. Kaster med en forklarende feil ved uventet struktur.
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

  // Steglengden til en dimensjon i den rad-major `value`-arrayen: produktet av størrelsene etter den.
  const strideOf = (dimId: string): number => {
    const position = dataset.id.indexOf(dimId);
    if (position === -1) throw new Error(`Dimensjonen «${dimId}» finnes ikke i id-listen.`);
    return dataset.size.slice(position + 1).reduce((product, size) => product * size, 1);
  };
  const groupStride = strideOf(groupId);
  const timeStride = strideOf(timeId);
  const metricStride = strideOf(metricId);

  const metrics = codesOf(dataset, metricId);
  const [metric] = metrics;
  if (metric === undefined || metrics.length !== 1) {
    throw new Error(`Forventet nøyaktig én statistikkvariabel, fikk ${metrics.length}.`);
  }
  const [metricCode, metricIndex] = metric;
  const months = codesOf(dataset, timeId);
  const groupLabels = dataset.dimension[groupId]?.category.label ?? {};

  return {
    tableTitle: dataset.label,
    updated: dataset.updated,
    months: months.map(([code]) => code),
    contentLabel: dataset.dimension[metricId]?.category.label[metricCode] ?? metricCode,
    groups: codesOf(dataset, groupId).map(([code, groupIndex]) => ({
      code,
      label: groupLabels[code] ?? code,
      values: months.map(([, monthIndex]) => {
        const flat =
          groupIndex * groupStride + metricIndex * metricStride + monthIndex * timeStride;
        const missing = dataset.status?.[String(flat)] !== undefined;
        return missing ? null : (dataset.value[flat] ?? null);
      }),
    })),
  };
}
