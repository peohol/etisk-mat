import { z } from "zod";
import { EvidenceItem, foldDiacritics } from "@etisk-mat/domain";
import type { SourceMetadata } from "@etisk-mat/domain";
import acquiredAgribalyseFallbackJson from "./fixtures/acquired-agribalyse-fallback.json";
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
 * `fixtures/agribalyse-lca-fallback.json`, uttrukket av `scripts/extract-agribalyse-fallback.py`. Det
 * inneholder alle råvare- og ingrediensradene, og en rad velges på to måter: kuratert i koden (under)
 * eller av en agent med oppslaget `agb:<kode>` (#683). Tallene bygges likt.
 * Ingen nettverk/runtime-avhengighet. Sekundærkilde + proxy-produkt → lavere confidence enn P&N.
 */

const TS = "2026-06-10T00:00:00.000Z";

/** Lavere enn P&N (0.8) og AGRIBALYSE-økotoksisitet (0.7): sekundærkilde + proxy-produkt + fransk kontekst. */
const FALLBACK_CONFIDENCE = 0.5;

/** Én AGRIBALYSE-produktrad med de tre indikatorene vi bruker (rå kildenheter). */
export const AgribalyseLcaProduct = z.object({
  /** «Code AGB», unik per rad. */
  code: z.string().regex(/^[0-9A-Za-z_]+$/),
  /** Fransk produktnavn. */
  product: z.string().min(1),
  /** Engelsk navn («LCI Name»). */
  productEn: z.string().min(1),
  /** AGRIBALYSE-varegruppen (fransk). */
  group: z.string().min(1),
  /** Kildens egen datakvalitet (DQR): 1 er best, 5 er dårligst. */
  dqr: z.number(),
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

const PRODUCT_BY_CODE = new Map(SNAPSHOT.products.map((p) => [p.code, p] as const));

/** Oppslag på fransk produktnavn. Navn som står på flere rader er tvetydige og må velges med kode. */
const PRODUCT_BY_NAME = new Map<string, AgribalyseLcaProduct>();
{
  const ambiguous = new Set<string>();
  for (const product of SNAPSHOT.products) {
    if (PRODUCT_BY_NAME.has(product.product)) ambiguous.add(product.product);
    PRODUCT_BY_NAME.set(product.product, product);
  }
  for (const name of ambiguous) PRODUCT_BY_NAME.delete(name);
}

/** Oppslagsnøkkelen for en AGRIBALYSE-rad: «agb:<kode>», f.eks. «agb:31034». */
const AGRIBALYSE_LOOKUP_PREFIX = "agb:";

export function agribalyseLookupKey(product: Pick<AgribalyseLcaProduct, "code">): string {
  return `${AGRIBALYSE_LOOKUP_PREFIX}${product.code}`;
}

/** Raden en oppslagsnøkkel «agb:<kode>» peker på, eller `undefined` når den ikke finnes. */
export function agribalyseProductForLookupKey(lookupKey: string): AgribalyseLcaProduct | undefined {
  return lookupKey.startsWith(AGRIBALYSE_LOOKUP_PREFIX)
    ? PRODUCT_BY_CODE.get(lookupKey.slice(AGRIBALYSE_LOOKUP_PREFIX.length))
    : undefined;
}

function searchWords(text: string): string[] {
  return foldDiacritics(text.toLowerCase().normalize("NFC").replaceAll("œ", "oe"))
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 0);
}

const SEARCH_INDEX = SNAPSHOT.products.map((product) => ({
  product,
  // Hovedleddet står før første komma («Honey, …»); treff der veier tyngst.
  heads: [product.product, product.productEn].map((name) => searchWords(name.split(",")[0] ?? "")),
  words: searchWords(`${product.product} ${product.productEn}`),
}));

/**
 * Søk i AGRIBALYSE-radene på franske og engelske navn. Alle søkeordene må finnes i navnet (som starten på
 * et ord). Rangert: navn som er nettopp søkeordene først, så hele ord, så korte navn. Bare et
 * søkeresultat; om raden passer ingrediensen, er en faglig vurdering.
 */
export function searchAgribalyseProducts(query: string, limit = 20): AgribalyseLcaProduct[] {
  const wanted = searchWords(query);
  if (wanted.length === 0) return [];
  return SEARCH_INDEX.filter(({ words }) =>
    wanted.every((word) => words.some((candidate) => candidate.startsWith(word))),
  )
    .map(({ product, heads, words }) => ({
      product,
      exactHead: heads.some((head) => head.join(" ") === wanted.join(" ")) ? 1 : 0,
      wholeWords: wanted.filter((word) => words.includes(word)).length,
      length: words.length,
    }))
    .sort(
      (a, b) =>
        b.exactHead - a.exactHead ||
        b.wholeWords - a.wholeWords ||
        a.length - b.length ||
        a.product.code.localeCompare(b.product.code),
    )
    .slice(0, limit)
    .map(({ product }) => product);
}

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

const VERIFY_ECOTOX_ROW =
  "Økotoksisitet fra AGRIBALYSE v3.2 «Synthese» (EF 3.1), fordi Poore & Nemecek ikke har dette tallet. " +
  "Fransk/EU produksjonskontekst; norsk overførbarhet vurderes per vare.";

/**
 * Bare økotoksisiteten fra en AGRIBALYSE-rad, til en ingrediens med klimatall fra Poore & Nemecek (#801).
 */
export function buildAgribalyseEcotoxEvidence(
  product: AgribalyseLcaProduct,
  target: Pick<AgribalyseFallbackSelection, "ingredientId" | "label">,
): EvidenceItem[] {
  return buildAgribalyseProductEvidence(product, target)
    .filter((item) => item.valueUnit === "ctue_ecotox")
    .map((item) => ({ ...item, notes: VERIFY_ECOTOX_ROW }));
}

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

// Korpus-ingredienser som Poore & Nemecek (hovedkilden) IKKE har en forsvarlig produktkategori for,
// får et kildebelagt fallback fra AGRIBALYSE (klima + knapphetsvektet vann + økotoksisitet). Uten
// dette sto bl.a. avokado, oliven og paprika HELT uten miljøskår. `rationale` begrunner proxy-valg
// der produktet ikke er et 1:1-treff (chilisaus → harissa, oliven → fylte grønne oliven osv.).
const AGRIBALYSE_FALLBACK_SELECTION: readonly AgribalyseFallbackSelection[] = [
  { ingredientId: "ing-mvt-avokado", product: "Avocat, pulpe, cru", label: "Avokado" },
  {
    ingredientId: "ing-mvt-paprika",
    product: "Poivron, vert, jaune ou rouge, cru",
    label: "Paprika",
  },
  {
    ingredientId: "ing-mvt-jalape-o",
    product: "Piment, cru",
    label: "Jalapeño",
    rationale: "Proxy: generisk frisk chili/paprika (AGRIBALYSE «Piment, cru»).",
  },
  {
    ingredientId: "ing-mvt-koriander",
    product: "Coriandre, fraiche",
    label: "Koriander",
    rationale: "Frisk koriander (urt), ikke frø.",
  },
  {
    ingredientId: "ing-mvt-oliven",
    product: "Olives vertes, fourrées ou farcies (anchois, poivrons, etc.)",
    label: "Oliven",
    rationale: "Proxy: eneste rene oliven-matvare i AGRIBALYSE (fylte grønne oliven).",
  },
  { ingredientId: "ing-mvt-sukker", product: "Sucre blanc", label: "Sukker" },
  { ingredientId: "ing-mvt-eplecidereddik", product: "Vinaigre de cidre", label: "Eplesidereddik" },
  {
    ingredientId: "ing-mvt-balsamicoeddik",
    product: "Vinaigre balsamique",
    label: "Balsamicoeddik",
    rationale: "AGRIBALYSE har egen rad for balsamicoeddik (kode 11091), fasitfunn #622.",
  },
  {
    ingredientId: "ing-vineddik",
    product: "Vinaigre",
    label: "Vineddik",
    rationale:
      "AGRIBALYSE «Vinaigre» (kode 11018) er vineddik/eddik, fasitfunn #622. Næring lånes fortsatt " +
      "fra eplesidereddik.",
  },
  { ingredientId: "ing-mvt-hvitlokspulver", product: "Ail séché, poudre", label: "Hvitløkspulver" },
  {
    ingredientId: "ing-mvt-bakepulver",
    product: "Levure chimique ou Poudre à lever",
    label: "Bakepulver",
  },
  { ingredientId: "ing-mvt-natron", product: "Bicarbonate de soude", label: "Natron" },
  { ingredientId: "ing-mvt-majones", product: "Mayonnaise (70% MG min.)", label: "Majones" },
  {
    ingredientId: "ing-mvt-chilisaus",
    product: "Harissa (sauce condimentaire)",
    label: "Søt chilisaus",
    rationale: "Proxy: harissa er nærmeste chilibaserte saus-kondiment i AGRIBALYSE.",
  },
];

/** Auto-hentede fallback-mappinger lagt til av miljø-fallback-agenten (ADR 0107). Validert ved innlasting. */
export const ACQUIRED_AGRIBALYSE_FALLBACK_SELECTION: readonly AgribalyseFallbackSelection[] = z
  .array(AgribalyseFallbackSelectionSchema)
  .parse(acquiredAgribalyseFallbackJson);

/** Alle AGRIBALYSE-fallback-mappinger (kuratert + auto-hentet). */
export const ALL_AGRIBALYSE_FALLBACK_SELECTION: readonly AgribalyseFallbackSelection[] = [
  ...AGRIBALYSE_FALLBACK_SELECTION,
  ...ACQUIRED_AGRIBALYSE_FALLBACK_SELECTION,
];

const FALLBACK_INGREDIENT_IDS: ReadonlySet<string> = new Set(
  ALL_AGRIBALYSE_FALLBACK_SELECTION.map((selection) => selection.ingredientId),
);

/** Er miljø alt dekket av AGRIBALYSE-fallback? Da skal ingrediensen ikke også få en P&N-mapping (ADR 0107). */
export function hasAgribalyseFallback(ingredientId: string): boolean {
  return FALLBACK_INGREDIENT_IDS.has(ingredientId);
}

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
        "Må være et entydig produktnavn i agribalyse-lca-fallback.json (kjør extract-agribalyse-fallback.py).",
    );
  }
  return buildAgribalyseProductEvidence(product, selection);
}

/** De tre miljøbevisene for en ingrediens fra én AGRIBALYSE-rad (samme for kuraterte valg og agentvalg). */
export function buildAgribalyseProductEvidence(
  product: AgribalyseLcaProduct,
  target: Pick<AgribalyseFallbackSelection, "ingredientId" | "label" | "rationale">,
): EvidenceItem[] {
  const { ingredientId, label } = target;
  const proxyNote = target.rationale ? ` ${target.rationale}` : "";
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
