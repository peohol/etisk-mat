import { z } from "zod";
import { EvidenceItem } from "@etisk-mat/domain";
import type { SourceMetadata } from "@etisk-mat/domain";
import snapshotJson from "./fixtures/agribalyse-lca-fallback.json";

/**
 * AGRIBALYSE v3.2 som SEKUNDÆRKILDE-fallback for miljøskår (ADR 0107).
 *
 * Hovedkilden for miljø er Poore & Nemecek (`pooreNemecek.ts`). P&N har grove produktkategorier og
 * mangler en forsvarlig kategori for en del korpus-ingredienser (avokado, oliven, paprika,
 * krydderpulver, eddik m.m.) – de fikk derfor INGEN miljøskår. Dette laget gir dem et kildebelagt
 * fallback fra AGRIBALYSE for de tre indikatorene som har ENHETER direkte forenlige med
 * `environment@1.1.0`:
 *   - Klimagass (kg CO2e/kg)            → `kg_co2e`
 *   - Knapphetsvektet vann (m³ depriv.) → `l_water_scarcity` (×1000: m³ → liter)
 *   - Ferskvanns-økotoksisitet (CTUe/kg) → `ctue_ecotox`
 * Arealbruk (Pt), forsuring (mol H+) og eutrofiering (kg P/N) bruker EF-enheter som IKKE matcher
 * formelens `m2_land`/`g_so2e`/`g_po4e`, og utelates bevisst (ærlig hull, ikke feil enhet).
 *
 * Verdiene kommer fra ÉN verifisert kilde: det committede snapshotet
 * `fixtures/agribalyse-lca-fallback.json`, uttrukket av `scripts/extract-agribalyse-fallback.py`.
 * Ingen nettverk/runtime-avhengighet. Sekundærkilde + proxy-produkt → lavere confidence enn P&N.
 */

const TS = "2026-06-10T00:00:00.000Z";

/** Lavere enn P&N (0.8) og AGRIBALYSE-økotoksisitet (0.7): sekundærkilde + proxy-produkt + fransk kontekst. */
const FALLBACK_CONFIDENCE = 0.5;

/** Én AGRIBALYSE-produktrad med de tre indikatorene vi bruker (rå kildenheter). */
export const AgribalyseLcaProduct = z.object({
  product: z.string().min(1),
  /** kg CO2e per kg produkt (klima, EF 3.1 «Changement climatique»). */
  kgCo2ePerKg: z.number(),
  /** CTUe per kg produkt (ferskvanns-økotoksisitet, EF 3.1). */
  ctuePerKg: z.number(),
  /** m³ deprived per kg produkt (knapphetsvektet vann, AWARE). ×1000 → liter i bevisbygget. */
  m3WaterScarcityPerKg: z.number(),
});
export type AgribalyseLcaProduct = z.infer<typeof AgribalyseLcaProduct>;

const AgribalyseLcaSnapshot = z.object({
  _meta: z
    .object({
      sourceRecordId: z.literal("src-agribalyse"),
      sheet: z.string().min(1),
      contentHash: z.string().regex(/^sha256:[0-9a-f]{64}$/),
    })
    .passthrough(),
  products: z.array(AgribalyseLcaProduct).min(1),
});

const SNAPSHOT = AgribalyseLcaSnapshot.parse(snapshotJson);

/** Oppslag AGRIBALYSE-produktnavn → verdier. */
const PRODUCT_BY_NAME = new Map(SNAPSHOT.products.map((p) => [p.product, p] as const));

/** Gyldige AGRIBALYSE-produktnavn i fallback-snapshotet. */
export const AGRIBALYSE_FALLBACK_PRODUCT_NAMES: readonly string[] = SNAPSHOT.products.map(
  (p) => p.product,
);

/** Felles kildemetadata for AGRIBALYSE-fallback (peker på den godkjente SourceRecord-en). */
function agribalyseFallbackSource(id: string): SourceMetadata {
  return {
    id,
    sourceRecordId: "src-agribalyse",
    sourceType: "database",
    title: "Source ADEME, données AGRIBALYSE v3.2",
    url: "https://doc.agribalyse.fr/documentation-en/agribalyse-data/data-access",
    publishedAt: "2025-08-01",
    retrievedAt: TS,
    retrievalMethod: "manual",
    sourceVersion:
      "AGRIBALYSE v3.2, ark «Synthese», EF 3.1 – klima/vann/økotoksisitet (sekundærkilde-fallback)",
    reliabilityTier: "medium",
    license:
      "Etalab Open License (kommersiell bruk tillatt med attribusjon «Source ADEME, données AGRIBALYSE v3.2»). Transkribert manuelt fra sources/agribalyse/.",
  };
}

const VERIFY_FALLBACK =
  "Sekundærkilde-fallback (ADR 0107): AGRIBALYSE v3.2 «Synthese» (EF 3.1) brukt fordi Poore & Nemecek " +
  "mangler en forsvarlig produktkategori for varen. Fransk/EU produksjonskontekst + proxy-produkt – " +
  "lavere confidence; norsk overførbarhet vurderes per vare.";

/**
 * Mapping fra en ingrediens til et AGRIBALYSE-produkt (fallback). `label` er den norske
 * visningsteksten i claim-ene; `product` er nøkkelen inn i snapshotet; `rationale` begrunner
 * proxy-valget (særlig der produktet ikke er et 1:1-treff, f.eks. chilisaus → harissa).
 */
export interface AgribalyseFallbackSelection {
  readonly ingredientId: string;
  readonly product: string;
  readonly label: string;
  readonly rationale?: string;
}

/** Skjema for én auto-hentet fallback-mapping – validerer `acquired-agribalyse-fallback.json` (ADR 0107). */
export const AgribalyseFallbackSelectionSchema = z.object({
  ingredientId: z.string().min(1),
  product: z.string().min(1),
  label: z.string().min(1),
  rationale: z.string().min(1).optional(),
});

/**
 * Bygger fallback-miljøbevisene (klima, knapphetsvektet vann, økotoksisitet) for én ingrediens fra
 * dens AGRIBALYSE-produkt. Kaster hvis produktet ikke finnes i snapshotet (samme kvalitetsgate som P&N).
 */
export function buildAgribalyseFallbackEvidence(
  selection: AgribalyseFallbackSelection,
): EvidenceItem[] {
  const product = PRODUCT_BY_NAME.get(selection.product);
  if (product === undefined) {
    throw new Error(
      `Ukjent AGRIBALYSE-fallback-produkt «${selection.product}» for ${selection.ingredientId}. ` +
        "Må være et av produktene i agribalyse-lca-fallback.json (kjør extract-agribalyse-fallback.py).",
    );
  }
  const { ingredientId, label } = selection;
  const proxyNote = selection.rationale ? ` ${selection.rationale}` : "";
  const rows: [string, "kg_co2e" | "l_water_scarcity" | "ctue_ecotox", number, string][] = [
    ["co2e", "kg_co2e", product.kgCo2ePerKg, `${product.kgCo2ePerKg} kg CO2e per kg (klima)`],
    [
      "watersc",
      "l_water_scarcity",
      // AWARE m³ deprived → liter (×1000), samme enhet som P&N-vannet formelen forventer.
      product.m3WaterScarcityPerKg * 1000,
      `${product.m3WaterScarcityPerKg} m³-ekv per kg (knapphetsvektet vann, AWARE)`,
    ],
    [
      "ecotox",
      "ctue_ecotox",
      product.ctuePerKg,
      `${product.ctuePerKg} CTUe per kg (ferskvanns-økotoksisitet)`,
    ],
  ];
  return rows.map(([key, unit, value, valueLabel]) =>
    EvidenceItem.parse({
      id: `ev-agb-fb-${key}-${ingredientId}`,
      subjectType: "ingredient",
      subjectId: ingredientId,
      claim: `${label} (AGRIBALYSE «${product.product}»): ${valueLabel}.${proxyNote}`,
      dimension: "environment",
      value,
      valueUnit: unit,
      valueBasis: "per_kg",
      source: agribalyseFallbackSource(`srcm-agb-fb-${key}-${ingredientId}`),
      confidence: FALLBACK_CONFIDENCE,
      retrievedAt: TS,
      notes: VERIFY_FALLBACK,
    }),
  );
}
