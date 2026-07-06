import { EvidenceItem } from "@etisk-mat/domain";
import type { EvidenceValueUnit } from "@etisk-mat/domain";

/**
 * Egendefinert miljøkilde for ÉN ingrediens (ADR 0170): admin legger inn miljøtall for hånd fra en oppgitt
 * vitenskapelig kilde, for ingredienser der standard-datasettet (Poore & Nemecek) ikke gir et forsvarlig
 * avtrykk. Tallet skrives av et MENNESKE fra en navngitt kilde (ikke produsert av en språkmodell), så det er
 * et sporbart faktum på lik linje med de kuraterte datasettene (CLAUDE.md-prinsipp 9 + 1).
 *
 * Bevisene materialiseres i `ingredient_admin_evidence` (samme live-lag som «fyll hull»-godkjenninger) og
 * skåres av `environmentScoreV1`. Kilden bærer INGEN `sourceRecordId` (den er ikke et kuratert datasett) –
 * det er nettopp dét skåringen bruker for å la en egendefinert kilde OVERSTYRE P&N for ingrediensen.
 */

/** De miljøindikatorene admin kan legge inn for hånd (de `environmentScoreV1` faktisk leser per kg). */
export type EnvironmentIndicatorKey =
  | "climate"
  | "land"
  | "water"
  | "acidification"
  | "eutrophication"
  | "ecotoxicity";

export interface EnvironmentIndicatorSpec {
  key: EnvironmentIndicatorKey;
  /** Dagligdags norsk etikett. */
  label: string;
  /** Enheten kilden må oppgi tallet i (vises som hjelpetekst ved feltet). */
  unitLabel: string;
  /** Den interne enheten beviset lagres med. */
  valueUnit: EvidenceValueUnit;
}

/**
 * Indikatorene, i visningsrekkefølge. Klima/areal/vann står først (de vanligste tallene i en LCA-artikkel);
 * forsuring/overgjødsling/økotoksisitet er sjeldnere og står under. Vann lagres som rått volum (`l_water`),
 * som er det en artikkel vanligvis oppgir – skåringen bruker det som en (svakere) proxy med et tydelig
 * forbehold når knapphetsvektet vann mangler.
 */
export const MANUAL_ENVIRONMENT_INDICATORS: readonly EnvironmentIndicatorSpec[] = [
  { key: "climate", label: "Klimaavtrykk", unitLabel: "kg CO₂-ekvivalenter per kg", valueUnit: "kg_co2e" },
  { key: "land", label: "Arealbruk", unitLabel: "m² per kg", valueUnit: "m2_land" },
  { key: "water", label: "Vannbruk", unitLabel: "liter per kg", valueUnit: "l_water" },
  {
    key: "acidification",
    label: "Forsuring",
    unitLabel: "g SO₂-ekvivalenter per kg",
    valueUnit: "g_so2e",
  },
  {
    key: "eutrophication",
    label: "Overgjødsling",
    unitLabel: "g PO₄-ekvivalenter per kg",
    valueUnit: "g_po4e",
  },
  {
    key: "ecotoxicity",
    label: "Plantevern / økotoksisitet",
    unitLabel: "CTUe per kg",
    valueUnit: "ctue_ecotox",
  },
];

const SPEC_BY_KEY = new Map(MANUAL_ENVIRONMENT_INDICATORS.map((spec) => [spec.key, spec] as const));
const KEY_BY_UNIT = new Map(
  MANUAL_ENVIRONMENT_INDICATORS.map((spec) => [spec.valueUnit, spec.key] as const),
);

/** En egendefinert miljøkilde slik admin fyller den inn (og slik vi leser den tilbake for redigering). */
export interface ManualEnvironmentSource {
  sourceTitle: string;
  sourceUrl?: string;
  /** Tall per indikator (kun de admin faktisk fylte inn). */
  values: Partial<Record<EnvironmentIndicatorKey, number>>;
}

/**
 * Bygger de kildebelagte miljøbevisene for én egendefinert kilde. Ett bevis per utfylt indikator, per_kg,
 * med deterministiske id-er (idempotent gjen-lagring). Kaster (via Zod) hvis noe er ugyldig.
 */
export function buildManualEnvironmentEvidence(input: {
  ingredientId: string;
  source: ManualEnvironmentSource;
  now: string;
}): EvidenceItem[] {
  const { ingredientId, source, now } = input;
  const title = source.sourceTitle.trim();
  const url = source.sourceUrl?.trim();
  const items: EvidenceItem[] = [];
  for (const spec of MANUAL_ENVIRONMENT_INDICATORS) {
    const value = source.values[spec.key];
    if (value === undefined) continue;
    items.push(
      EvidenceItem.parse({
        id: `ev-manual-env-${ingredientId}-${spec.valueUnit}`,
        subjectType: "ingredient",
        subjectId: ingredientId,
        claim: `${spec.label}: ${value} ${spec.unitLabel} (${title})`,
        dimension: "environment",
        value,
        valueUnit: spec.valueUnit,
        valueBasis: "per_kg",
        source: {
          // Samme kilde-id for alle indikatorer i ÉN kilde, så kildemerket vises ÉN gang (ikke ett per
          // indikator) i skår-forklaringen (`distinctImpactSourceTags` dedupliserer på kilde-id).
          id: `srcm-manual-env-${ingredientId}`,
          sourceType: "scientific_publication",
          title,
          ...(url ? { url } : {}),
          retrievedAt: now,
          retrievalMethod: "manual",
          reliabilityTier: "medium",
        },
        // Manuell enkeltkilde: lavere confidence enn de kuraterte datasettene (0,8), aldri eksempeldata.
        confidence: 0.55,
        retrievedAt: now,
        notes:
          "Admin-innlagt miljøtall fra en oppgitt kilde (enkeltkilde – ikke et standard datasett). " +
          "Overstyrer standard miljødata for denne ingrediensen.",
      }),
    );
  }
  return items;
}

/**
 * Leser en ev. lagret egendefinert miljøkilde tilbake fra ingrediensens admin-bevis (for redigering/visning).
 * En egendefinert kilde kjennetegnes ved at kilden IKKE har en `sourceRecordId` (den er ikke et kuratert
 * datasett som P&N/AGRIBALYSE/DeDuCE). Returnerer `null` når ingrediensen ikke har en egendefinert miljøkilde.
 */
export function currentManualEnvironmentSource(
  adminEvidence: readonly EvidenceItem[],
): ManualEnvironmentSource | null {
  const manual = adminEvidence.filter(
    (ev) =>
      ev.dimension === "environment" &&
      ev.source.sourceRecordId === undefined &&
      ev.value !== undefined &&
      ev.valueUnit !== undefined,
  );
  if (manual.length === 0) return null;
  const values: Partial<Record<EnvironmentIndicatorKey, number>> = {};
  for (const ev of manual) {
    const key = ev.valueUnit ? KEY_BY_UNIT.get(ev.valueUnit) : undefined;
    if (key && SPEC_BY_KEY.has(key) && ev.value !== undefined) values[key] = ev.value;
  }
  if (Object.keys(values).length === 0) return null;
  const first = manual[0]!;
  return {
    sourceTitle: first.source.title,
    ...(first.source.url ? { sourceUrl: first.source.url } : {}),
    values,
  };
}
