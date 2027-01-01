import { z } from "zod";
import {
  EvidenceItem,
  Ingredient,
  WelfareSourceAnimal,
  unionIngredientWelfareSources,
} from "@etisk-mat/domain";
import type { IngredientWelfareSource, SourceMetadata } from "@etisk-mat/domain";
import { animalCalorieShareEvidence, COMPOSITE_FOODS } from "@etisk-mat/matvaretabellen";
import {
  SEA_PHASE_MORTALITY_PCT_2025,
  SOURCE_ANIMAL_WELFARE,
  mapDeforestationRisk,
  type DeforestationRisk,
  type WqUnit,
} from "@etisk-mat/scoring";
import acquiredWelfareJson from "./fixtures/acquired-welfare-selection.json";
import acquiredWelfareSourcesJson from "./fixtures/acquired-welfare-sources.json";
import {
  buildPooreNemecekEvidence,
  pooreNemecekSource,
  PooreNemecekSelectionSchema,
  type PooreNemecekSelection,
} from "./pooreNemecek";
import acquiredEnvironmentJson from "./fixtures/acquired-environment-selection.json";
import {
  BiodiversitySelectionSchema,
  suggestBiodiversityRisk,
  type BiodiversitySuggestion,
} from "./biodiversityRubric";
import { AGENT_FILLED_PRODUCTS, ECOTOX_SELECTION } from "./environmentCompletion";
import acquiredBiodiversityJson from "./fixtures/acquired-biodiversity-selection.json";
import {
  agribalyseProductForLookupKey,
  ALL_AGRIBALYSE_FALLBACK_SELECTION,
  buildAgribalyseFallbackEvidence,
} from "./agribalyseFallback";

// Lite, KILDEBELAGT utvalg av miljø- (Poore & Nemecek 2018) og dyrevelferdstall
// (Veterinærinstituttets Fiskehelserapport 2025). Kildene er menneskelig godkjent (se
// docs/source-policy/reviews/). Tallene er transkribert MANUELT fra de opplastede originalfilene i
// `sources/` (se `sources/README.md`) – ingen API/crawling.
//
// Miljø (P&N): verdiene leses fra det verifiserte snapshotet (fixtures/poore-nemecek-retail-weight.json,
// uttrukket av scripts/extract-poore-nemecek.py fra datasett S2 «Results - Retail Weight», Mean).
// Innhentingen for en ingrediens er en MAPPING ingrediens → P&N-produktkategori (ADR 0074): kuratert
// (POORE_NEMECEK_SELECTION) + auto-hentet (acquired-environment-selection.json). Velferd: avledet av
// Fiskehelserapporten 2025 (s. 7–8). wq_*-avbildningen er fortsatt FORELØPIG/konservativ.
//
// Delt pakke (ADR 0069): både web-appen og pipelinen (worker) bruker disse kildebelagte bevisene, så
// de bor her i stedet for i apps/web. Web re-eksporterer for bakoverkompatibilitet.

const TS = "2026-06-10T00:00:00.000Z";

/** Felles kildemetadata for Veterinærinstituttets Fiskehelserapport. */
function fiskehelseSource(id: string): SourceMetadata {
  return {
    id,
    sourceRecordId: "src-veterinaerinstituttet-fiskehelse",
    sourceType: "scientific_publication",
    title: "Veterinærinstituttet – Fiskehelserapporten 2025",
    url: "https://www.vetinst.no/rapporter-og-publikasjoner/rapporter/2025/fiskehelserapporten-2025",
    publishedAt: "2025-01-01",
    retrievedAt: TS,
    retrievalMethod: "manual",
    sourceVersion: "Fiskehelserapporten 2025, s. 7–8",
    reliabilityTier: "high",
    license:
      "Faktatall (dødelighet/velferdshendelser) gjengitt med sporbar sitering (rapport + årgang + side).",
  };
}

// --- Poore & Nemecek miljømapping (ingrediens → produktkategori, ADR 0074) ---

/**
 * Kuratert mapping: demo-ingrediensene (Matvaretabellen-ids) + oppdrettslaks → P&N-produktkategori.
 * `label` beholdes for sporbar/lesbar claim-tekst; verdiene hentes fra det verifiserte snapshotet.
 */
export const POORE_NEMECEK_SELECTION: readonly PooreNemecekSelection[] = [
  {
    ingredientId: "ing-mvt-rode-linser",
    product: "Other Pulses",
    label: "Belgvekster/linser (Other Pulses)",
  },
  {
    ingredientId: "ing-mvt-gulrot",
    product: "Root Vegetables",
    label: "Rotgrønnsaker (Root Vegetables)",
  },
  { ingredientId: "ing-mvt-tofu", product: "Tofu", label: "Tofu" },
  { ingredientId: "ing-mvt-rapsolje", product: "Rapeseed Oil", label: "Rapsolje (Rapeseed Oil)" },
  {
    ingredientId: "ing-oppdrettslaks",
    product: "Fish (farmed)",
    label: "Oppdrettsfisk (Fish, farmed)",
  },
  // Rødløk (ing-rodlok, ADR 0130): egen ingrediens som deler løks miljøprofil – samme P&N-produkt
  // «Onions & Leeks» som løk selv er mappet til (klima/areal/vann/forsuring/eutrofiering).
  { ingredientId: "ing-rodlok", product: "Onions & Leeks", label: "Rødløk (Onions & Leeks)" },
  // Vannmelon: P&N har ingen egen melon-kategori; «Other Fruit» er den forsvarlige samlekategorien
  // for frukt uten egen rad (ADR 0074). Kreves for at «Gresk salat» skal ha full miljødekning.
  { ingredientId: "ing-mvt-vannmelon", product: "Other Fruit", label: "Vannmelon (Other Fruit)" },
];

/** Auto-hentede mappinger lagt til av miljø-innhentingsagenten (ADR 0074). Validert ved innlasting. */
export const ACQUIRED_POORE_NEMECEK_SELECTION: readonly PooreNemecekSelection[] = z
  .array(PooreNemecekSelectionSchema)
  .parse(acquiredEnvironmentJson);

/** Alle P&N-mappinger som feeder pipelinen (Matvaretabellen-ids + oppdrettslaks): kuratert + auto-hentet. */
const ALL_POORE_NEMECEK_SELECTION: readonly PooreNemecekSelection[] = [
  ...POORE_NEMECEK_SELECTION,
  ...ACQUIRED_POORE_NEMECEK_SELECTION,
];

// Data-integritetsinvariant (jf. matvaretabellen): ingen ingrediens kan ha to P&N-mappinger.
(() => {
  const seen = new Set<string>();
  for (const s of ALL_POORE_NEMECEK_SELECTION) {
    if (seen.has(s.ingredientId)) {
      throw new Error(`Duplikat P&N-mapping for ${s.ingredientId} (ADR 0074).`);
    }
    seen.add(s.ingredientId);
  }
})();

/** Miljøbevis (per kg) fra Poore & Nemecek for demo-ingrediensene (Matvaretabellen-ids) + oppdrettslaks. */
export const pooreNemecekEnvironmentEvidence: EvidenceItem[] =
  ALL_POORE_NEMECEK_SELECTION.flatMap(buildPooreNemecekEvidence);

/** Miljøbevis (P&N) per ingrediens-id (Matvaretabellen-ids) – for pipelinens skåringssteg (ADR 0069). */
export const pooreNemecekEnvironmentEvidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]> =
  new Map(
    ALL_POORE_NEMECEK_SELECTION.map((s) => [s.ingredientId, buildPooreNemecekEvidence(s)] as const),
  );

/**
 * P&N-PRODUKTET per ingrediens-id (kuratert + auto-hentet). Brukes av acquire-gaps til å tråde det
 * kjente produktet videre til biodiversitets-rubrikken når en ingrediens alt har miljømapping men
 * mangler biodiversitet (ellers ville bio falt tilbake på kategori og kunne feil-tiere, ADR 0076).
 */
export const pooreNemecekProductByIngredientId: ReadonlyMap<string, string> = new Map(
  ALL_POORE_NEMECEK_SELECTION.map((s) => [s.ingredientId, s.product] as const),
);

// Samme P&N-snitt avbildet på EKSEMPEL-ingrediensenes ids (apps/web/src/data/ingredients.ts), slik at
// eksempel-oppskriftene også får reelle miljøskårer. Havre = «Oatmeal», egg = «Eggs».
export const EXAMPLE_POORE_NEMECEK_SELECTION: readonly PooreNemecekSelection[] = [
  { ingredientId: "ing-havregryn", product: "Oatmeal", label: "Havregryn (Oatmeal)" },
  {
    ingredientId: "ing-gulrot",
    product: "Root Vegetables",
    label: "Rotgrønnsaker (Root Vegetables)",
  },
  {
    ingredientId: "ing-rode-linser",
    product: "Other Pulses",
    label: "Belgvekster/linser (Other Pulses)",
  },
  { ingredientId: "ing-rapsolje", product: "Rapeseed Oil", label: "Rapsolje (Rapeseed Oil)" },
  { ingredientId: "ing-egg", product: "Eggs", label: "Egg (Eggs)" },
];

/** Miljøbevis per eksempel-ingrediens-id (for eksempel-oppskriftene). */
export const exampleEnvironmentEvidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]> =
  new Map(
    EXAMPLE_POORE_NEMECEK_SELECTION.map(
      (s) => [s.ingredientId, buildPooreNemecekEvidence(s)] as const,
    ),
  );

/** Kildemetadata (Poore & Nemecek) for attribution i visningen. */
export const pooreNemecekSourceMeta = pooreNemecekSource("srcm-pn-attribution");

/** Felles kildemetadata for AGRIBALYSE (peker på den godkjente SourceRecord-en). */
function agribalyseSource(id: string): SourceMetadata {
  return {
    id,
    sourceRecordId: "src-agribalyse",
    sourceType: "database",
    title: "Source ADEME, données AGRIBALYSE v3.2",
    url: "https://doc.agribalyse.fr/documentation-en/agribalyse-data/data-access",
    publishedAt: "2025-08-01",
    retrievedAt: TS,
    retrievalMethod: "manual",
    sourceVersion: "AGRIBALYSE v3.2, ark «Synthese», EF 3.1 – Écotoxicité eau douce (CTUe/kg)",
    reliabilityTier: "medium",
    license:
      "Etalab Open License (kommersiell bruk tillatt med attribusjon «Source ADEME, données AGRIBALYSE v3.2»). Transkribert manuelt fra sources/agribalyse/.",
  };
}

const VERIFY_ECOTOX =
  "Ferskvanns-økotoksisitet (CTUe/kg, EF 3.1) fra AGRIBALYSE v3.2 «Synthese» (rå vare). Fransk/EU " +
  "produksjonskontekst – norsk overførbarhet må vurderes per vare.";

interface EcotoxRow {
  ingredientId: string;
  /** Ferskvanns-økotoksisitet (CTUe per kg produkt). */
  ctuePerKg: number;
  /** AGRIBALYSE-radnavn (fransk) for sporbarhet. */
  agbName: string;
  /** Hvorfor raden er valgt, når den ikke er samme vare. */
  rationale?: string;
  /** Raden er en annen, lignende vare. */
  standIn?: boolean;
}

// Verifiserte CTUe/kg fra AGRIBALYSE v3.2 «Synthese» (rå varianter). Demo-ids (Matvaretabellen) +
// eksempel-ids speiler samme vare. Radnavnet er oppgitt for sporbarhet.
const ECOTOX_ROWS: EcotoxRow[] = [
  { ingredientId: "ing-mvt-rode-linser", ctuePerKg: 139, agbName: "Lentille, sèche" },
  { ingredientId: "ing-mvt-gulrot", ctuePerKg: 18.2, agbName: "Carotte, crue" },
  { ingredientId: "ing-mvt-tofu", ctuePerKg: 6.34, agbName: "Tofu, nature" },
  { ingredientId: "ing-mvt-rapsolje", ctuePerKg: 47.2, agbName: "Huile de colza" },
  { ingredientId: "ing-oppdrettslaks", ctuePerKg: 102, agbName: "Saumon, cru, élevage" },
  { ingredientId: "ing-havregryn", ctuePerKg: 12.5, agbName: "Flocon d'avoine" },
  { ingredientId: "ing-gulrot", ctuePerKg: 18.2, agbName: "Carotte, crue" },
  { ingredientId: "ing-rode-linser", ctuePerKg: 139, agbName: "Lentille, sèche" },
  { ingredientId: "ing-rapsolje", ctuePerKg: 47.2, agbName: "Huile de colza" },
  { ingredientId: "ing-egg", ctuePerKg: 61.4, agbName: "Oeuf, cru" },
  // Korpus-utvidelse (ADR 0074-oppfølging): økotoksisitet for resten av Matvaretabellen-korpuset.
  // Verifisert mot AGRIBALYSE v3.2 «Synthese» (CTUe/kg, EF 3.1) – se scripts/verify-agribalyse-ecotox.py.
  { ingredientId: "ing-mvt-havregryn", ctuePerKg: 12.5, agbName: "Flocon d'avoine" },
  { ingredientId: "ing-mvt-lok", ctuePerKg: 5.57, agbName: "Oignon, cru" },
  // Rødløk (ing-rodlok, ADR 0130-oppfølging): egen ingrediens som deler løks miljøprofil – samme
  // AGRIBALYSE-rad («Oignon, cru»), da rødløk er samme tempererte løkkultur.
  { ingredientId: "ing-rodlok", ctuePerKg: 5.57, agbName: "Oignon, cru" },
  { ingredientId: "ing-mvt-hvitlok", ctuePerKg: 5.05, agbName: "Ail, cru" },
  {
    ingredientId: "ing-mvt-hermetiske-tomater",
    ctuePerKg: 9.76,
    agbName: "Tomate, pelée, appertisée, égouttée",
  },
  { ingredientId: "ing-mvt-tomatpure", ctuePerKg: 17.0, agbName: "Tomate, concentré, appertisé" },
  { ingredientId: "ing-mvt-olivenolje", ctuePerKg: 72.4, agbName: "Huile d'olive vierge extra" },
  {
    ingredientId: "ing-mvt-hvetemel",
    ctuePerKg: 13.4,
    agbName: "Farine de blé tendre ou froment T65",
  },
  { ingredientId: "ing-mvt-melk", ctuePerKg: 14.4, agbName: "Lait demi-écrémé, UHT" },
  { ingredientId: "ing-mvt-parmesan", ctuePerKg: 73.4, agbName: "Parmesan" },
  { ingredientId: "ing-mvt-gulost", ctuePerKg: 72.1, agbName: "Gouda" },
  {
    ingredientId: "ing-mvt-lasagneplater",
    ctuePerKg: 14.1,
    agbName: "Pâtes sèches standard, crues",
  },
  {
    ingredientId: "ing-mvt-plantebasert-middagsdeig",
    ctuePerKg: 42.7,
    agbName: "Escalope végétale ou steak à base de soja",
  },
  { ingredientId: "ing-mvt-miso", ctuePerKg: 19.0, agbName: "Miso" },
  { ingredientId: "ing-mvt-squash", ctuePerKg: 4.58, agbName: "Courgette, pulpe et peau, crue" },
  { ingredientId: "ing-mvt-potet", ctuePerKg: 5.71, agbName: "Pomme de terre, sans peau, crue" },
  ...ECOTOX_SELECTION.map(({ ingredientId, code, rationale, standIn }) => {
    const product = agribalyseProductForLookupKey(`agb:${code}`);
    if (!product) throw new Error(`Ukjent AGRIBALYSE-kode ${code} for ${ingredientId} (#801).`);
    return {
      ingredientId,
      ctuePerKg: product.ctuePerKg,
      agbName: product.product,
      rationale,
      standIn,
    };
  }),
];

function buildEcotoxEvidence(row: EcotoxRow): EvidenceItem {
  return EvidenceItem.parse({
    id: `ev-agb-ecotox-${row.ingredientId}`,
    subjectType: "ingredient",
    subjectId: row.ingredientId,
    claim: `${row.agbName}: ${row.ctuePerKg} CTUe per kg (ferskvanns-økotoksisitet, AGRIBALYSE v3.2)`,
    dimension: "environment",
    value: row.ctuePerKg,
    valueUnit: "ctue_ecotox",
    valueBasis: "per_kg",
    source: agribalyseSource(`srcm-agb-ecotox-${row.ingredientId}`),
    confidence: row.standIn ? 0.5 : 0.7,
    retrievedAt: TS,
    notes: [VERIFY_ECOTOX, row.standIn && "Stedfortreder.", row.rationale]
      .filter(Boolean)
      .join(" "),
  });
}

/** Økotoksisitetsbevis (CTUe/kg) per ingrediens-id, fra AGRIBALYSE v3.2. */
export const agribalyseEcotoxEvidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]> = new Map(
  ECOTOX_ROWS.map((row) => [row.ingredientId, [buildEcotoxEvidence(row)]] as const),
);

/** Alle AGRIBALYSE-økotoksisitetsbevis (flat), for aggregering i faktaskårene. */
export const agribalyseEcotoxEvidence: EvidenceItem[] = ECOTOX_ROWS.map(buildEcotoxEvidence);

/** Felles kildemetadata for DeDuCE (peker på den godkjente SourceRecord-en). */
function deduceSource(id: string): SourceMetadata {
  return {
    id,
    sourceRecordId: "src-deduce-deforestation",
    sourceType: "scientific_publication",
    title: "Singh & Persson (2026), DeDuCE (Zenodo 18953516)",
    url: "https://zenodo.org/records/18953516",
    publishedAt: "2026-01-01",
    retrievedAt: TS,
    retrievalMethod: "manual",
    sourceVersion: "DeDuCE v2.1 – avskogingsattribusjon per vare (risikorangering)",
    reliabilityTier: "medium",
    license: "CC BY 4.0. Risikorangering avledet fra DeDuCE; transkribert fra sources/zenodo/.",
  };
}

const VERIFY_BIO =
  "Avskogings-RISIKOFLAGG (ikke per-kg) avledet fra DeDuCE-rangeringen av varedrevet avskoging. " +
  "Foreløpig/konservativ tier; lav confidence.";

const VERIFY_BIO_OTHER =
  "Avskogings-RISIKOFLAGG (ikke per-kg) etter den vedtatte rubrikken. DeDuCE gir ikke grunnlag alene, så " +
  "trinnet bygger på arealbruksendring i en annen kilde og på hvordan varen lages. Foreløpig; lav confidence.";

interface BioRow {
  ingredientId: string;
  risk: DeforestationRisk;
  /** Råvaren risikoen knyttes til (for sporbarhet). */
  commodity: string;
  /** Grunnlaget, når det ikke er DeDuCE-rangeringen alene (se `BiodiversitySuggestion`). */
  rationale?: string;
  source?: BiodiversitySuggestion["source"];
}

/** Trinnet rubrikken gir for en vare den kjenner. Kaster når regelen er borte. */
function ruleFor(name: string, pooreNemecekProduct?: string): BiodiversitySuggestion {
  const suggestion = suggestBiodiversityRisk(name, undefined, pooreNemecekProduct);
  if (!suggestion) throw new Error(`Avskogingsrubrikken har ingen regel for «${name}».`);
  return suggestion;
}

// Avskogings-risikotier per ingrediens (vare→risiko fra DeDuCE-rangeringen). Animalske produkter med
// soyafôr får «moderate» (indirekte risiko som datasettets fysiske modell ikke fanger direkte).
const BIO_ROWS: BioRow[] = [
  { ingredientId: "ing-mvt-tofu", risk: "very_high", commodity: "soya" },
  { ingredientId: "ing-mvt-rode-linser", risk: "low", commodity: "belgvekster (temperert)" },
  { ingredientId: "ing-mvt-gulrot", risk: "low", commodity: "rotgrønnsaker" },
  { ingredientId: "ing-mvt-rapsolje", risk: "low", commodity: "raps" },
  {
    ingredientId: "ing-oppdrettslaks",
    risk: "moderate",
    commodity: "oppdrettsfisk (soyafôr, indirekte)",
  },
  { ingredientId: "ing-havregryn", risk: "low", commodity: "havre" },
  { ingredientId: "ing-gulrot", risk: "low", commodity: "rotgrønnsaker" },
  { ingredientId: "ing-rode-linser", risk: "low", commodity: "belgvekster (temperert)" },
  { ingredientId: "ing-rapsolje", risk: "low", commodity: "raps" },
  { ingredientId: "ing-egg", risk: "moderate", commodity: "egg (soyafôr, indirekte)" },
  // Korpus-utvidelse (ADR 0074-oppfølging): avskogings-/biodiversitetsrisiko for resten av korpuset.
  // Temperert plantedyrking → low; meieri (storfe m/ soyafôr, indirekte) → moderate; soya → very_high.
  { ingredientId: "ing-mvt-havregryn", risk: "low", commodity: "havre (temperert)" },
  { ingredientId: "ing-mvt-lok", risk: "low", commodity: "løk (temperert)" },
  // Rødløk (ing-rodlok): samme tempererte løkkultur som løk → samme lave biodiversitetsrisiko.
  { ingredientId: "ing-rodlok", risk: "low", commodity: "rødløk (temperert)" },
  { ingredientId: "ing-mvt-hvitlok", risk: "low", commodity: "hvitløk (temperert)" },
  { ingredientId: "ing-mvt-hermetiske-tomater", risk: "low", commodity: "tomat (temperert)" },
  { ingredientId: "ing-mvt-tomatpure", risk: "low", commodity: "tomat (temperert)" },
  { ingredientId: "ing-mvt-olivenolje", risk: "low", commodity: "oliven (middelhav)" },
  { ingredientId: "ing-mvt-hvetemel", risk: "low", commodity: "hvete (temperert)" },
  { ingredientId: "ing-mvt-melk", risk: "moderate", commodity: "melk (storfe, soyafôr indirekte)" },
  {
    ingredientId: "ing-mvt-parmesan",
    risk: "moderate",
    commodity: "ost (storfe, soyafôr indirekte)",
  },
  {
    ingredientId: "ing-mvt-gulost",
    risk: "moderate",
    commodity: "ost (storfe, soyafôr indirekte)",
  },
  { ingredientId: "ing-mvt-lasagneplater", risk: "low", commodity: "hvete (pasta, temperert)" },
  { ingredientId: "ing-mvt-plantebasert-middagsdeig", risk: "very_high", commodity: "soya" },
  { ingredientId: "ing-mvt-miso", risk: "very_high", commodity: "soya" },
  { ingredientId: "ing-mvt-squash", risk: "low", commodity: "squash (temperert)" },
  { ingredientId: "ing-mvt-potet", risk: "low", commodity: "potet (temperert)" },
  // Ingredienser med klimatall fra AGRIBALYSE (ADR 0107), der råvaren har samme risiko som P&N-produktet
  // rubrikken alt klassifiserer: Olive Oil, Other Vegetables, Onions & Leeks, Beet Sugar, Apples og Wine (#801).
  { ingredientId: "ing-mvt-oliven", risk: "low", commodity: "oliven (middelhav)" },
  { ingredientId: "ing-mvt-paprika", risk: "low", commodity: "paprika (temperert)" },
  { ingredientId: "ing-mvt-jalape-o", risk: "low", commodity: "chili (grønnsak)" },
  { ingredientId: "ing-mvt-koriander", risk: "low", commodity: "koriander (fersk urt)" },
  { ingredientId: "ing-mvt-hvitlokspulver", risk: "low", commodity: "hvitløk (temperert)" },
  { ingredientId: "ing-mvt-sukker", risk: "low", commodity: "sukkerbete (temperert)" },
  { ingredientId: "ing-mvt-eplecidereddik", risk: "low", commodity: "epler (temperert)" },
  { ingredientId: "ing-vineddik", risk: "low", commodity: "druer (temperert)" },
  { ingredientId: "ing-mvt-balsamicoeddik", risk: "low", commodity: "druer (temperert)" },
  // Vurdert av Kunnskap og kontrollert uavhengig (#805). Banan følger av P&N-produktet i rubrikken.
  { ingredientId: "ing-mvt-avokado", ...ruleFor("avokado") },
  { ingredientId: "ing-brunt-sukker", ...ruleFor("brunt sukker", "Cane Sugar") },
  // Melasse er siste rest av sukkerrøret, og teriyakisaus er mest soyasaus og sukker (#696).
  { ingredientId: "ing-melasse", ...ruleFor("melasse", "Cane Sugar") },
  { ingredientId: "ing-mvt-teriyakisaus", ...ruleFor("soyasaus") },
  // Vurdert av Kunnskap (#935).
  { ingredientId: "ing-mvt-cashewnotter", ...ruleFor("cashewnøtter") },
  {
    ingredientId: "ing-mvt-rosiner",
    risk: "low",
    commodity: "druer (temperert)",
    rationale: "Bare 0,04 % av avskogingen i DeDuCE er knyttet til druer",
  },
  {
    ingredientId: "ing-mvt-majones",
    risk: "low",
    commodity: "raps",
    rationale: "Hovedråvaren i de norske prisvarene er rapsolje, og ingen av dem har soyaolje",
  },
  {
    ingredientId: "ing-dijonsennep",
    risk: "low",
    commodity: "sennepsfrø",
    rationale: "Nesten ingen avskoging er knyttet til sennepsfrø i DeDuCE",
  },
  {
    ingredientId: "ing-sterk-chilisaus",
    risk: "low",
    commodity: "chili",
    rationale: "Under 0,2 % av avskogingen i DeDuCE er knyttet til chili",
  },
  {
    ingredientId: "ing-mvt-chilisaus",
    risk: "low",
    commodity: "sukker og chili",
    rationale: "Pakningene oppgir vanlig sukker, som regnes som betesukker",
  },
  {
    ingredientId: "ing-mvt-honning",
    risk: "negligible",
    commodity: "honning",
    rationale: "Biehold krever ikke at skog ryddes",
    source: "agribalyse",
  },
  {
    ingredientId: "ing-lonnesirup",
    risk: "negligible",
    commodity: "sevje fra stående lønneskog",
    rationale: "Tappes uten at skogen hogges",
    source: "agribalyse",
  },
  {
    ingredientId: "ing-mvt-bakepulver",
    risk: "negligible",
    commodity: "fosfat og bikarbonat",
    rationale: "Mineraler med litt maisstivelse",
  },
  {
    ingredientId: "ing-mvt-natron",
    risk: "negligible",
    commodity: "natriumbikarbonat",
    rationale: "Et mineral",
  },
  // Nye ingredienser fra den store piloten (#696). Andelene er DeDuCE, snitt 2019–2023.
  {
    ingredientId: "ing-sesamfro",
    risk: "moderate",
    commodity: "sesamfrø (tropisk)",
    rationale: "0,2 % av avskogingen i DeDuCE. Per tonn omtrent som avokado",
  },
  {
    ingredientId: "ing-riseddik",
    risk: "low",
    commodity: "ris",
    rationale: "Ris har lav risiko per tonn i DeDuCE, og eddiken er mest vann",
  },
  {
    ingredientId: "ing-mvt-rodvinseddik",
    risk: "low",
    commodity: "druer",
    rationale: "Bare 0,04 % av avskogingen i DeDuCE er knyttet til druer",
  },
  {
    ingredientId: "ing-mvt-worcestersaus",
    risk: "low",
    commodity: "eddik av bygg",
    rationale:
      "Mest eddik. 0,2 % av avskogingen i DeDuCE er knyttet til bygg, og per tonn er det lite",
  },
  {
    ingredientId: "ing-torket-lok",
    risk: "low",
    commodity: "løk",
    rationale: "Under 0,2 % av avskogingen i DeDuCE er knyttet til løk, og per tonn er det lite",
  },
  {
    ingredientId: "ing-hvitlokssalt",
    risk: "low",
    commodity: "salt og hvitløk",
    rationale: "Mest salt. Bare 0,03 % av avskogingen i DeDuCE er knyttet til hvitløk",
  },
  {
    ingredientId: "ing-mvt-ingefaer-malt",
    risk: "low",
    commodity: "ingefær",
    rationale: "Bare 0,02 % av avskogingen i DeDuCE er knyttet til ingefær",
  },
  {
    ingredientId: "ing-sitronpepper",
    risk: "moderate",
    commodity: "pepper (tropisk)",
    rationale: "Pepper har 0,05 % av avskogingen i DeDuCE, men per tonn mer enn avokado",
  },
  {
    ingredientId: "ing-garam-masala",
    risk: "moderate",
    commodity: "blandede krydder (tropisk)",
    rationale:
      "Spisskummen og koriander har lav risiko i DeDuCE, men kanel og kardemomme høyere per tonn",
  },
];

/** Kilden et trinn bygger på, og hvilken del av den. */
function biodiversitySource(row: BioRow): SourceMetadata {
  const id = `srcm-deduce-bio-${row.ingredientId}`;
  if (row.source === "poore-nemecek") {
    return {
      ...pooreNemecekSource(id),
      sourceVersion: "Datasett S2, «Results - Global Totals», utslipp fra arealbruksendring",
    };
  }
  if (row.source === "agribalyse") {
    return {
      ...agribalyseSource(id),
      sourceVersion: "AGRIBALYSE v3.2, ark «Synthese», klimagass fra arealbruksendring",
    };
  }
  return deduceSource(id);
}

function buildBiodiversityEvidence(row: BioRow): EvidenceItem {
  const mapped = mapDeforestationRisk(row.risk);
  return EvidenceItem.parse({
    id: `ev-deduce-bio-${row.ingredientId}`,
    subjectType: "ingredient",
    subjectId: row.ingredientId,
    claim: `${row.commodity}: avskogingsrisiko ${row.risk} → ${mapped.value}/100 (${row.rationale ?? mapped.rationale})`,
    dimension: "environment",
    value: mapped.value,
    valueUnit: "biodiversity_risk",
    valueBasis: "absolute",
    source: biodiversitySource(row),
    confidence: 0.3,
    retrievedAt: TS,
    notes: row.source ? VERIFY_BIO_OTHER : VERIFY_BIO,
  });
}

/**
 * Avskogingsrisikoen som følger av varens navn og P&N-produktet (ADR 0076), eller `null` når rubrikken ikke
 * har en regel for produktet (kassava).
 */
export function buildProductBiodiversityEvidence(
  ingredientId: string,
  name: string,
  pooreNemecekProduct: string,
): EvidenceItem | null {
  const suggestion = suggestBiodiversityRisk(name, undefined, pooreNemecekProduct);
  return suggestion ? buildBiodiversityEvidence({ ingredientId, ...suggestion }) : null;
}

/** Auto-hentede biodiversitets-mappinger (acquire-gaps, ADR 0076). Validert ved innlasting. */
const ACQUIRED_BIO_ROWS: readonly BioRow[] = z
  .array(BiodiversitySelectionSchema)
  .parse(acquiredBiodiversityJson);

/**
 * Rader for ingredienser med P&N-produkt uten egen rad: risikoen følger av produktet (ADR 0076, #801).
 * Produkter rubrikken ikke har en regel for (kassava), får ingen rad.
 */
const EXPLICIT_BIO_IDS = new Set(
  [...BIO_ROWS, ...ACQUIRED_BIO_ROWS].map((row) => row.ingredientId),
);
const PRODUCT_BIO_ROWS: readonly BioRow[] = [
  ...ALL_POORE_NEMECEK_SELECTION.map(
    ({ ingredientId, label, product }) => [ingredientId, label, product] as const,
  ),
  ...Object.entries(AGENT_FILLED_PRODUCTS).map(([id, product]) => [id, "", product] as const),
].flatMap(([ingredientId, label, product]) => {
  if (EXPLICIT_BIO_IDS.has(ingredientId)) return [];
  const suggestion = suggestBiodiversityRisk(label, undefined, product);
  return suggestion ? [{ ingredientId, ...suggestion }] : [];
});

/** Kuratert (DeDuCE-utvidelse) + auto-hentet + fra P&N-produktet. */
const ALL_BIO_ROWS: readonly BioRow[] = [...BIO_ROWS, ...ACQUIRED_BIO_ROWS, ...PRODUCT_BIO_ROWS];

// Data-integritetsinvariant (jf. P&N): ingen ingrediens kan ha to biodiversitets-mappinger.
(() => {
  const seen = new Set<string>();
  for (const row of ALL_BIO_ROWS) {
    if (seen.has(row.ingredientId)) {
      throw new Error(`Duplikat biodiversitets-mapping for ${row.ingredientId} (ADR 0076).`);
    }
    seen.add(row.ingredientId);
  }
})();

/** Biodiversitets-/avskogingsbevis per ingrediens-id (DeDuCE-risikoflagg). */
export const deduceBiodiversityEvidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]> =
  new Map(ALL_BIO_ROWS.map((row) => [row.ingredientId, [buildBiodiversityEvidence(row)]] as const));

/** Alle DeDuCE-biodiversitetsbevis (flat), for aggregering i faktaskårene. */
export const deduceBiodiversityEvidence: EvidenceItem[] =
  ALL_BIO_ROWS.map(buildBiodiversityEvidence);

/** Eksempel-ingrediens for å vise dyrevelferd: norsk oppdrettslaks. */
export const oppdrettslaksIngredient: Ingredient = Ingredient.parse({
  id: "ing-oppdrettslaks",
  canonicalName: "Oppdrettslaks",
  slug: "oppdrettslaks",
  category: "fisk_skalldyr",
  description:
    "Norsk oppdrettslaks (Atlantisk laks, sjøfase). Eksempeldata for velferds-/miljødemo.",
  isExampleData: true,
  createdAt: TS,
  updatedAt: TS,
});

// Velferdsavbildning via den GODKJENTE rubrikken welfare-rubric@0.1.0 (ADR 0038), ikke lenger
// hardkodet. Rådatum: Fiskehelserapporten 2025 (s. 7–8) – 14,2 % beregnet dødelighetsrisiko for laks
// i sjøfasen (54,8 mill. døde laks) + omfattende avlusing. Rubrikken avbilder dette konservativt til
// de fem wq_*-delskårene. Det RÅ dødelighetstallet er verifisert mot kilden; rubrikken er en tidlig
// (0.1.0) vedtatt versjon, derfor moderat confidence.
const welfareRubric = SOURCE_ANIMAL_WELFARE.oppdrettslaks;
const WELFARE_NOTE =
  `Avbildet med ${welfareRubric.formulaVersion} fra Fiskehelserapporten 2025 (sjøfasedødelighet ` +
  `${SEA_PHASE_MORTALITY_PCT_2025} %). Konservativ (streng fiskemodell); tidlig versjon av rubrikken.`;

/** Dyrevelferdsbevis (wq_*, [0,100]) for oppdrettslaks – fra welfare-rubric@0.1.0. */
export const fiskehelseWelfareEvidence: EvidenceItem[] = welfareRubric.subscores.map((row) =>
  EvidenceItem.parse({
    id: `ev-fhr-${row.unit}`,
    subjectType: "ingredient",
    subjectId: "ing-oppdrettslaks",
    claim: `Oppdrettslaks ${row.unit} = ${row.value}/100: ${row.rationale} (Fiskehelserapporten 2025, s. 7–8)`,
    dimension: "welfare",
    value: row.value,
    valueUnit: row.unit,
    valueBasis: "absolute",
    source: fiskehelseSource(`srcm-fhr-${row.unit}`),
    confidence: welfareRubric.confidence,
    retrievedAt: TS,
    notes: WELFARE_NOTE,
  }),
);

/**
 * Felles kildemetadata for Animalia «Kjøttets tilstand» (peker på den godkjente SourceRecord-en).
 * `sourceVersion` parameteriseres per dyreslag/kapittel så hvert bevis siterer riktig del av rapporten
 * (verpehøns vs. storfe), ikke en hardkodet seksjon (Codex P2).
 */
function animaliaSource(id: string, sourceVersion: string): SourceMetadata {
  return {
    id,
    sourceRecordId: "src-animalia-kjottets-tilstand",
    sourceType: "scientific_publication",
    title: "Animalia – Kjøttets tilstand 2025",
    url: "https://www.animalia.no/no/dyr/kjottets-tilstand/",
    publishedAt: "2025-10-01",
    retrievedAt: TS,
    retrievalMethod: "manual",
    sourceVersion,
    reliabilityTier: "high",
    license:
      "Faktatall (velferdsindikatorer) gjengitt med sporbar sitering (rapport + årgang + kapittel).",
  };
}

// Verpehøne-velferd via rubrikken welfare-rubric-hen@0.1.0 (ADR 0041). Forankret på verifiserbare
// norske velferdsfakta fra Animalia 2025: forbud mot tradisjonelle bur (fra 2012) → frittgående/
// miljøinnredning; DVP verpehøns fra 2020; svært god fjørfehelse med lavt legemiddelforbruk. Animalia
// beregner IKKE verpehøne-dødelighet (16–71 uker), så wq_health er kvalitativt forankret. Konservativ,
// foreløpig rubrikk → moderat confidence.
const henWelfareRubric = SOURCE_ANIMAL_WELFARE.verpehøne;
const HEN_WELFARE_NOTE =
  `Avbildet med ${henWelfareRubric.formulaVersion} fra Animalia «Kjøttets tilstand 2025» ` +
  "(bur-forbud, DVP verpehøns, fjørfehelse). Kvalitativt forankret/konservativ; tidlig rubrikk.";

/**
 * Dyrevelferdsbevis (wq_*, [0,100]) for egg/verpehøns – fra welfare-rubric-hen@0.1.0 – bundet til en gitt
 * ingrediens-id. Parameterisert (id/subjectId/source) slik at BÅDE eksempel-korpuset («ing-egg») og
 * pipeline-korpuset («ing-mvt-egg») kan få egg-velferd med riktig `subjectId` (skåringen krever at
 * bevisets subjectId er ingrediens-id-en). Speiler `buildCattleWelfareEvidence`.
 */
function buildHenWelfareEvidence(ingredientId: string): EvidenceItem[] {
  return henWelfareRubric.subscores.map((row) =>
    EvidenceItem.parse({
      id: `ev-animalia-egg-${ingredientId}-${row.unit}`,
      subjectType: "ingredient",
      subjectId: ingredientId,
      claim: `Egg (verpehøns) ${row.unit} = ${row.value}/100: ${row.rationale} (Animalia 2025)`,
      dimension: "welfare",
      value: row.value,
      valueUnit: row.unit,
      valueBasis: "absolute",
      source: animaliaSource(
        `srcm-animalia-egg-${ingredientId}-${row.unit}`,
        "Kjøttets tilstand 2025, kap. 1.4/2.4/3 (verpehøns)",
      ),
      confidence: henWelfareRubric.confidence,
      retrievedAt: TS,
      notes: HEN_WELFARE_NOTE,
    }),
  );
}

/** Egg-velferdsbevis for eksempel-korpuset (id «ing-egg»). */
export const animaliaHenWelfareEvidence: EvidenceItem[] = buildHenWelfareEvidence("ing-egg");

// --- Melkeku-velferd (meieri) via welfare-rubric-cattle@0.1.0 (ADR 0075) ---
// Animalia «Kjøttets tilstand» dekker storfe; rubrikken avbilder norske velferdsfakta (løsdrift-/
// beitekrav, DVP storfe, god dyrehelse) til wq_*. Kvalitativt forankret/konservativ; lav confidence.
// Konservativ: «mixed» driftsform – antar IKKE full løsdrift for generisk norsk meieri (båsfjøs
// fases ut innen 2034), så wq_environment overdrives ikke (Codex P2).
const cattleWelfareRubric = SOURCE_ANIMAL_WELFARE.melkeku;
const CATTLE_WELFARE_NOTE =
  `Avbildet med ${cattleWelfareRubric.formulaVersion} fra Animalia «Kjøttets tilstand 2025» + norsk ` +
  "regelverk (løsdrift under utfasing av båsfjøs innen 2034, beitekrav, DVP storfe). Kvalitativt " +
  "forankret/konservativ (antar ikke full løsdrift); tidlig rubrikk. Tidlig kalv-separasjon er en " +
  "kjent melkebruksvelferd-bekymring som wq_* bare delvis fanger.";

/** Skjema for én auto-hentet melkeku-velferdsmapping – validerer acquired-welfare-selection.json (ADR 0075). */
export const CattleWelfareSelectionSchema = z.object({ ingredientId: z.string().min(1) });

// Kuraterte meieri-ingredienser med NORSK produksjonskontekst som melkeku-rubrikken passer for.
// VIKTIG (Codex P2): parmesan (Parmigiano Reggiano) er italiensk – norske velferdsfakta (Animalia/
// regelverk) gjelder ikke, så den utelates (heller hull enn feil provenans), som andre proxy-hull.
const CATTLE_WELFARE_SELECTION: readonly string[] = [
  "ing-mvt-melk",
  "ing-mvt-smor",
  "ing-mvt-gulost",
  // Matfløte er et norsk KUMELKPRODUKT – arver melkeku-velferden (samme kyr som melk), ADR 0136.
  // Egen ingrediens (lavere fett enn kremfløte), men kildedyret – og dermed velferden – er det samme.
  "ing-mvt-matflote",
];

/** Auto-hentede melkeku-velferdsmappinger lagt til av velferdsagenten (ADR 0075). Validert ved innlasting. */
export const ACQUIRED_CATTLE_WELFARE_SELECTION: readonly string[] = z
  .array(CattleWelfareSelectionSchema)
  .parse(acquiredWelfareJson)
  .map((entry) => entry.ingredientId);

/**
 * GENERALISERT auto-hentet kildedyr-mapping (ADR 0138): bærer `sourceAnimal` per ingrediens, så ALLE
 * rubrikk-dekte dyr (ikke bare melkeku) kan auto-innhentes. Validerer
 * `acquired-welfare-sources.json`. `sourceAnimal` er bundet til `WelfareSourceAnimal`, så et oppdiktet/
 * ikke-rubrikk-dekt dyr avvises ved innlasting. Skrives av `runWelfareAcquire`.
 */
export const WelfareSourceSelectionSchema = z.object({
  ingredientId: z.string().min(1),
  sourceAnimal: WelfareSourceAnimal,
  rationale: z.string().min(1).optional(),
});

/** Auto-hentede kildedyr-klassifiseringer (generalisert, ADR 0138). Validert ved innlasting. */
export const ACQUIRED_WELFARE_SOURCES: readonly IngredientWelfareSource[] = z
  .array(WelfareSourceSelectionSchema)
  .parse(acquiredWelfareSourcesJson)
  .map((entry) => ({
    ingredientId: entry.ingredientId,
    sourceAnimal: entry.sourceAnimal,
    rationale:
      entry.rationale ??
      `Auto-innhentet kildedyr-klassifisering: ${entry.sourceAnimal} (ADR 0138).`,
  }));

function buildCattleWelfareEvidence(ingredientId: string): EvidenceItem[] {
  return cattleWelfareRubric.subscores.map((row) =>
    EvidenceItem.parse({
      id: `ev-animalia-cattle-${ingredientId}-${row.unit}`,
      subjectType: "ingredient",
      subjectId: ingredientId,
      claim: `Melkeku ${row.unit} = ${row.value}/100: ${row.rationale} (Animalia 2025 + norsk regelverk)`,
      dimension: "welfare",
      value: row.value,
      valueUnit: row.unit,
      valueBasis: "absolute",
      source: animaliaSource(
        `srcm-animalia-cattle-${ingredientId}-${row.unit}`,
        "Kjøttets tilstand 2025 (storfe) + norsk regelverk: løsdrifts-/beitekrav, DVP storfe, dyrehelse",
      ),
      confidence: cattleWelfareRubric.confidence,
      retrievedAt: TS,
      notes: CATTLE_WELFARE_NOTE,
    }),
  );
}

/**
 * Kjente IKKE-norske meierivarer som melkeku-rubrikken (norske velferdsfakta) IKKE gjelder for.
 * Utelukkes alltid – også om de skulle dukke opp i acquired-fixturen (forsvar i dybden, Codex P2):
 * heller hull enn feil provenans (jf. parmesan/Parmigiano Reggiano, italiensk).
 */
export const NON_NORWEGIAN_DAIRY_IDS: ReadonlySet<string> = new Set(["ing-mvt-parmesan"]);

/** Oppdrettslaks-velferd (wq_*, [0,100]) bundet til en gitt id – parameterisert variant for kildedyr-
 *  dispatch (ADR 0136). `fiskehelseWelfareEvidence` over beholder den faste eksempel-id-en uendret. */
function buildSalmonWelfareEvidence(ingredientId: string): EvidenceItem[] {
  return welfareRubric.subscores.map((row) =>
    EvidenceItem.parse({
      id: `ev-fhr-${ingredientId}-${row.unit}`,
      subjectType: "ingredient",
      subjectId: ingredientId,
      claim: `Oppdrettslaks ${row.unit} = ${row.value}/100: ${row.rationale} (Fiskehelserapporten 2025, s. 7–8)`,
      dimension: "welfare",
      value: row.value,
      valueUnit: row.unit,
      valueBasis: "absolute",
      source: fiskehelseSource(`srcm-fhr-${ingredientId}-${row.unit}`),
      confidence: welfareRubric.confidence,
      retrievedAt: TS,
      notes: WELFARE_NOTE,
    }),
  );
}

// --- Sau/lam-velferd via welfare-rubric-sheep@0.1.0 (ADR 0137) ---
// Animalia «Kjøttets tilstand» dekker sau; rubrikken avbilder norske velferdsfakta (utmarksbeite,
// forskrift om hold av småfe, DVP sau, god småfehelse) til wq_*. Kvalitativt forankret/konservativ;
// lav confidence. Lam deler rubrikken (samme driftssystem; lam er ungdyr).
const sheepWelfareRubric = SOURCE_ANIMAL_WELFARE.sau;
const SHEEP_WELFARE_NOTE =
  `Avbildet med ${sheepWelfareRubric.formulaVersion} fra Animalia «Kjøttets tilstand 2025» + norsk ` +
  "regelverk (utmarksbeite, forskrift om hold av småfe, DVP sau, god småfehelse). Kvalitativt " +
  "forankret/konservativ; tidlig rubrikk. Rovvilttap/lammedødelighet på utmark trekker ned.";

function buildSheepWelfareEvidence(ingredientId: string, animalLabel: string): EvidenceItem[] {
  return sheepWelfareRubric.subscores.map((row) =>
    EvidenceItem.parse({
      id: `ev-animalia-sheep-${ingredientId}-${row.unit}`,
      subjectType: "ingredient",
      subjectId: ingredientId,
      claim: `${animalLabel} ${row.unit} = ${row.value}/100: ${row.rationale} (Animalia 2025 + norsk regelverk)`,
      dimension: "welfare",
      value: row.value,
      valueUnit: row.unit,
      valueBasis: "absolute",
      source: animaliaSource(
        `srcm-animalia-sheep-${ingredientId}-${row.unit}`,
        "Kjøttets tilstand 2025 (sau/lam) + norsk regelverk: utmarksbeite, forskrift om hold av småfe, DVP sau",
      ),
      confidence: sheepWelfareRubric.confidence,
      retrievedAt: TS,
      notes: SHEEP_WELFARE_NOTE,
    }),
  );
}

// --- Geite-velferd via welfare-rubric-goat@0.1.0 (ADR 0137) ---
// Animalia «Kjøttets tilstand» dekker geit; rubrikken avbilder norske velferdsfakta («Friskere geiter»-
// saneringen → svært god geitehelse, beite/utmarksbeite, DVP) til wq_*. Kvalitativt forankret/
// konservativ; lav confidence. Tidlig kje-separasjon + avliving av bukkekje trekker ned.
const goatWelfareRubric = SOURCE_ANIMAL_WELFARE.geit;
const GOAT_WELFARE_NOTE =
  `Avbildet med ${goatWelfareRubric.formulaVersion} fra Animalia «Kjøttets tilstand 2025» + norsk ` +
  "regelverk («Friskere geiter»-sanering, beite, DVP). Kvalitativt forankret/konservativ; tidlig " +
  "rubrikk. Tidlig kje-separasjon og avliving av bukkekje er kjente bekymringer wq_* bare delvis fanger.";

function buildGoatWelfareEvidence(ingredientId: string): EvidenceItem[] {
  return goatWelfareRubric.subscores.map((row) =>
    EvidenceItem.parse({
      id: `ev-animalia-goat-${ingredientId}-${row.unit}`,
      subjectType: "ingredient",
      subjectId: ingredientId,
      claim: `Geit ${row.unit} = ${row.value}/100: ${row.rationale} (Animalia 2025 + norsk regelverk)`,
      dimension: "welfare",
      value: row.value,
      valueUnit: row.unit,
      valueBasis: "absolute",
      source: animaliaSource(
        `srcm-animalia-goat-${ingredientId}-${row.unit}`,
        "Kjøttets tilstand 2025 (geit) + norsk regelverk: «Friskere geiter»-sanering, beite, DVP",
      ),
      confidence: goatWelfareRubric.confidence,
      retrievedAt: TS,
      notes: GOAT_WELFARE_NOTE,
    }),
  );
}

// --- Gris/svin-velferd via welfare-rubric-pig@0.1.0 (ADR 0141) ---
// Animalia «Kjøttets tilstand» dekker svin; rubrikken avbilder norske velferdsfakta (dyrevelferds-
// program svin, forbud mot halekupering, løsdrift purke + rotemateriale, god svinehelse/lavt antibiotika)
// til wq_*. Kvalitativt forankret/konservativ; lav confidence. Intensiv innendørs oppstalling +
// spedgristap + CO2-bedøving trekker ned.
const pigWelfareRubric = SOURCE_ANIMAL_WELFARE.gris;
const PIG_WELFARE_NOTE =
  `Avbildet med ${pigWelfareRubric.formulaVersion} fra Animalia «Kjøttets tilstand 2025» + norsk ` +
  "regelverk (dyrevelferdsprogram svin, forbud mot halekupering, løsdrift purke + rotemateriale, god " +
  "svinehelse/lavt antibiotika). Kvalitativt forankret/konservativ; tidlig rubrikk. Intensiv innendørs " +
  "oppstalling, spedgristap og CO2-bedøving trekker ned.";

function buildPigWelfareEvidence(ingredientId: string): EvidenceItem[] {
  return pigWelfareRubric.subscores.map((row) =>
    EvidenceItem.parse({
      id: `ev-animalia-pig-${ingredientId}-${row.unit}`,
      subjectType: "ingredient",
      subjectId: ingredientId,
      claim: `Gris ${row.unit} = ${row.value}/100: ${row.rationale} (Animalia 2025 + norsk regelverk)`,
      dimension: "welfare",
      value: row.value,
      valueUnit: row.unit,
      valueBasis: "absolute",
      source: animaliaSource(
        `srcm-animalia-pig-${ingredientId}-${row.unit}`,
        "Kjøttets tilstand 2025 (svin) + norsk regelverk: dyrevelferdsprogram svin, halekupering-forbud, løsdrift purke, rotemateriale",
      ),
      confidence: pigWelfareRubric.confidence,
      retrievedAt: TS,
      notes: PIG_WELFARE_NOTE,
    }),
  );
}

// --- Slaktekylling/broiler-velferd via welfare-rubric-broiler@0.1.0 (ADR 0141) ---
// Animalia «Kjøttets tilstand» dekker slaktekylling; rubrikken avbilder norske velferdsfakta (dyre-
// velferdsprogram slaktekylling, tråputehelse-scoring, lav dødelighet ~2,6 %, lavt antibiotika) til
// wq_*. Kvalitativt forankret/konservativ; lav confidence. Hurtigvoksende hybrider (beinhelse),
// høy tetthet, store flokker og gassbedøving trekker ned.
const broilerWelfareRubric = SOURCE_ANIMAL_WELFARE.slaktekylling;
const BROILER_WELFARE_NOTE =
  `Avbildet med ${broilerWelfareRubric.formulaVersion} fra Animalia «Kjøttets tilstand 2025» + norsk ` +
  "regelverk (dyrevelferdsprogram slaktekylling, tråputehelse-scoring, lav dødelighet, lavt antibiotika). " +
  "Kvalitativt forankret/konservativ; tidlig rubrikk. Hurtigvoksende hybrider, høy tetthet og " +
  "gassbedøving trekker ned.";

function buildBroilerWelfareEvidence(ingredientId: string): EvidenceItem[] {
  return broilerWelfareRubric.subscores.map((row) =>
    EvidenceItem.parse({
      id: `ev-animalia-broiler-${ingredientId}-${row.unit}`,
      subjectType: "ingredient",
      subjectId: ingredientId,
      claim: `Slaktekylling ${row.unit} = ${row.value}/100: ${row.rationale} (Animalia 2025 + norsk regelverk)`,
      dimension: "welfare",
      value: row.value,
      valueUnit: row.unit,
      valueBasis: "absolute",
      source: animaliaSource(
        `srcm-animalia-broiler-${ingredientId}-${row.unit}`,
        "Kjøttets tilstand 2025 (slaktekylling) + norsk regelverk: dyrevelferdsprogram slaktekylling, tråputehelse, lav dødelighet",
      ),
      confidence: broilerWelfareRubric.confidence,
      retrievedAt: TS,
      notes: BROILER_WELFARE_NOTE,
    }),
  );
}

// --- Kalkun/slaktekalkun-velferd via welfare-rubric-turkey@0.1.0 (ADR 0151) ---
// Animalia «Kjøttets tilstand» dekker slaktekalkun; rubrikken avbilder norske velferdsfakta (eget
// dyrevelferdsprogram for slaktekalkun, daglig dødelighets-/tråputehelse-registrering, lavt antibiotika)
// til wq_*. Kvalitativt forankret/konservativ; lav confidence. Høyere dødelighet (~5 %), hurtigvoksende
// og svært store fugler (beinhelse), høy tetthet og gassbedøving trekker ned.
const turkeyWelfareRubric = SOURCE_ANIMAL_WELFARE.kalkun;
const TURKEY_WELFARE_NOTE =
  `Avbildet med ${turkeyWelfareRubric.formulaVersion} fra Animalia «Kjøttets tilstand 2025» + norsk ` +
  "regelverk (dyrevelferdsprogram slaktekalkun, tråputehelse-registrering, lavt antibiotika). " +
  "Kvalitativt forankret/konservativ; tidlig rubrikk. Høyere dødelighet (~5 %), hurtigvoksende stor " +
  "fugl og gassbedøving trekker ned.";

function buildTurkeyWelfareEvidence(ingredientId: string): EvidenceItem[] {
  return turkeyWelfareRubric.subscores.map((row) =>
    EvidenceItem.parse({
      id: `ev-animalia-turkey-${ingredientId}-${row.unit}`,
      subjectType: "ingredient",
      subjectId: ingredientId,
      claim: `Kalkun ${row.unit} = ${row.value}/100: ${row.rationale} (Animalia 2025 + norsk regelverk)`,
      dimension: "welfare",
      value: row.value,
      valueUnit: row.unit,
      valueBasis: "absolute",
      source: animaliaSource(
        `srcm-animalia-turkey-${ingredientId}-${row.unit}`,
        "Kjøttets tilstand 2025 (slaktekalkun) + norsk regelverk: dyrevelferdsprogram slaktekalkun, tråputehelse, lavt antibiotika",
      ),
      confidence: turkeyWelfareRubric.confidence,
      retrievedAt: TS,
      notes: TURKEY_WELFARE_NOTE,
    }),
  );
}

// --- And-velferd via welfare-rubric-duck@0.1.0 (ADR 0151) ---
// Rubrikken avbilder norske velferdsfakta til wq_*. Kvalitativt forankret/konservativ; lav confidence.
// And ligger bevisst LAVEST av fjørferubrikkene: INGEN artsspesifikk forskrift og INGET dyrevelferds-
// program (kun generell dyrevelferdslov + produksjonsdyrforskrift), ingen krav om vann å svømme/bade i
// (vannfugl nektes naturlig atferd), ingen tetthetskrav, kort liv (~7 uker) og ingen utegang.
const duckWelfareRubric = SOURCE_ANIMAL_WELFARE.and;
const DUCK_WELFARE_NOTE =
  `Avbildet med ${duckWelfareRubric.formulaVersion} fra norsk regelverk + Animalia/fjørfe. Kvalitativt ` +
  "forankret/konservativ; tidlig rubrikk. Ingen artsspesifikk forskrift/dyrevelferdsprogram for and, " +
  "ingen krav om badevann (vannfugl uten svømme-/badevann) og ingen utegang trekker ned – ligger " +
  "lavest av fjørferubrikkene.";

function buildDuckWelfareEvidence(ingredientId: string): EvidenceItem[] {
  return duckWelfareRubric.subscores.map((row) =>
    EvidenceItem.parse({
      id: `ev-animalia-duck-${ingredientId}-${row.unit}`,
      subjectType: "ingredient",
      subjectId: ingredientId,
      claim: `And ${row.unit} = ${row.value}/100: ${row.rationale} (norsk regelverk)`,
      dimension: "welfare",
      value: row.value,
      valueUnit: row.unit,
      valueBasis: "absolute",
      source: animaliaSource(
        `srcm-animalia-duck-${ingredientId}-${row.unit}`,
        "Norsk regelverk + Animalia/fjørfe: ingen artsspesifikk forskrift/dyrevelferdsprogram for and, ingen krav om badevann",
      ),
      confidence: duckWelfareRubric.confidence,
      retrievedAt: TS,
      notes: DUCK_WELFARE_NOTE,
    }),
  );
}

// --- Storfe til kjøtt via welfare-rubric-beef@0.1.0 (ADR 20261226-rch8) ---
// Over halve kjøttvekten kommer fra okser, som er unntatt beitekravet, så melkeku-rubrikken gjelder ikke.
// Hver delskår siterer kilden den bygger mest på, med side eller kapittel.
const beefWelfareRubric = SOURCE_ANIMAL_WELFARE.storfe;
const BEEF_WELFARE_NOTE =
  `Avbildet med ${beefWelfareRubric.formulaVersion} fra Animalia «Kjøttets tilstand 2026» og Mattilsynets ` +
  "veileder om hold av storfe. Delskårene er godkjent av repo-eier 26.12.2026. Tidlig rubrikk: kildene sier " +
  "hva som er tillatt for okser, ikke hvor mange som lever slik.";
const BEEF_READ_AT = "2026-12-26T00:00:00.000Z";

const BEEF_SOURCE_REFS: Readonly<
  Record<WqUnit, { from: "animalia" | "mattilsynet"; reference: string }>
> = {
  wq_environment: {
    from: "mattilsynet",
    reference: "kap. 11.3 og 15.2 (og Animalia, Kjøttets tilstand 2026, s. 93–94)",
  },
  wq_health: { from: "animalia", reference: "s. 60, 62–63 og 93 (storfe)" },
  wq_behaviour: {
    from: "mattilsynet",
    reference: "kap. 17.2 (og Animalia, Kjøttets tilstand 2026, s. 93)",
  },
  wq_slaughter: { from: "animalia", reference: "s. 104 og 106–107 (storfe)" },
  wq_feeding: { from: "mattilsynet", reference: "kap. 1.3 og 5.3" },
};

function beefSource(id: string, unit: WqUnit): SourceMetadata {
  const { from, reference } = BEEF_SOURCE_REFS[unit];
  if (from === "animalia") {
    return {
      ...animaliaSource(id, `Kjøttets tilstand 2026, ${reference}`),
      title: "Animalia – Kjøttets tilstand 2026",
      url: "https://animalia.no/assets/craft-cloud-uploads/documents/Kjottets-tilstand/kjottets-tilstand-26-v2.pdf",
      publishedAt: "2026-10-01",
      retrievedAt: BEEF_READ_AT,
    };
  }
  return {
    id,
    sourceRecordId: "src-mattilsynet-opendata",
    sourceType: "database",
    title: "Mattilsynet – Veileder om hold av storfe",
    url: "https://www.mattilsynet.no/dyr/produksjonsdyr/storfe/veileder-om-hold-av-storfe",
    retrievedAt: BEEF_READ_AT,
    retrievalMethod: "manual",
    sourceVersion: `Veileder om hold av storfe (lest 26.12.2026), ${reference}`,
    reliabilityTier: "high",
    license: "Offentlige norske data (NLOD), gjengitt med kildeangivelse: Mattilsynet.",
  };
}

function buildBeefWelfareEvidence(ingredientId: string): EvidenceItem[] {
  return beefWelfareRubric.subscores.map((row) =>
    EvidenceItem.parse({
      id: `ev-beef-${ingredientId}-${row.unit}`,
      subjectType: "ingredient",
      subjectId: ingredientId,
      claim: `Storfe til kjøtt ${row.unit} = ${row.value}/100: ${row.rationale}`,
      dimension: "welfare",
      value: row.value,
      valueUnit: row.unit,
      valueBasis: "absolute",
      source: beefSource(`srcm-beef-${ingredientId}-${row.unit}`, row.unit),
      confidence: beefWelfareRubric.confidence,
      retrievedAt: BEEF_READ_AT,
      notes: BEEF_WELFARE_NOTE,
    }),
  );
}

// --- Villfanget fisk via welfare-rubric-wild-fish@0.1.0 (#1013) ---
const wildFishWelfareRubric = SOURCE_ANIMAL_WELFARE.villfisk;
const WILD_FISH_READ_AT = "2026-12-31T00:00:00.000Z";
const WILD_FISH_WELFARE_NOTE =
  `Avbildet med ${wildFishWelfareRubric.formulaVersion} fra Meld. St. 8 (2024–2025) Dyrevelferd og innspill fra ` +
  "Havforskningsinstituttet og Mattilsynet. Delskårene er godkjent av repo-eier 31.12.2026. Tidlig rubrikk: " +
  "nivåene er skjønn, og kildene har ingen tall for sykdom, sult eller dødelighet i havet.";

const WILD_FISH_DOCUMENTS = {
  whitePaper: {
    sourceRecordId: "src-meld-st-8-dyrevelferd",
    title: "Meld. St. 8 (2024–2025) Dyrevelferd",
    url: "https://www.regjeringen.no/contentassets/c7a5163695754c3b948139760dd14b59/no/pdfs/stm202420250008000dddpdfs.pdf",
  },
  marineResearch: {
    sourceRecordId: "src-havforskningsinstituttet-dyrevelferd",
    title: "Havforskningsinstituttet – innspill til stortingsmelding om dyrevelferd",
    url: "https://www.regjeringen.no/contentassets/e539497b3bdb410da11a693bbbefb50a/havforskningsinstituttet.pdf",
  },
} as const;

const WILD_FISH_SOURCE_REFS: Readonly<
  Record<WqUnit, { document: keyof typeof WILD_FISH_DOCUMENTS; reference: string }>
> = {
  wq_environment: { document: "whitePaper", reference: "s. 52 og 183" },
  wq_health: {
    document: "marineResearch",
    reference: "s. 6 (og Meld. St. 8 (2024–2025), s. 142–143)",
  },
  wq_behaviour: { document: "whitePaper", reference: "s. 52 og 183" },
  wq_slaughter: {
    document: "whitePaper",
    reference: "s. 141–143 og 183 (og Mattilsynets innspill om akvatiske dyr, s. 16)",
  },
  // Kilden sier bare at fisken lever fritt. Den har ingenting om mat eller sult.
  wq_feeding: { document: "whitePaper", reference: "s. 52 og 183 (ikke om mat eller sult)" },
};

/** Slakt er under den kritiske grensen. Repo-eier har godtatt det for villfisk, så leseren får denne merknaden. */
const WILD_FISH_ACCEPTED_SLAUGHTER = {
  notice: "Villfanget fisk har levd fritt, men blir sjelden bedøvet før den dør.",
  decision: "ADR 20261231-gx7y",
};

function wildFishSource(id: string, unit: WqUnit): SourceMetadata {
  const { document, reference } = WILD_FISH_SOURCE_REFS[unit];
  return {
    id,
    ...WILD_FISH_DOCUMENTS[document],
    sourceType: "other",
    retrievedAt: WILD_FISH_READ_AT,
    retrievalMethod: "manual",
    sourceVersion: `Lest 31.12.2026, ${reference}`,
    reliabilityTier: "high",
    license: "Offentlig dokument på regjeringen.no, gjengitt kort med kildeangivelse.",
  };
}

function buildWildFishWelfareEvidence(ingredientId: string): EvidenceItem[] {
  return wildFishWelfareRubric.subscores.map((row) =>
    EvidenceItem.parse({
      id: `ev-wild-fish-${ingredientId}-${row.unit}`,
      subjectType: "ingredient",
      subjectId: ingredientId,
      claim: `Villfanget fisk ${row.unit} = ${row.value}/100: ${row.rationale}`,
      dimension: "welfare",
      value: row.value,
      valueUnit: row.unit,
      valueBasis: "absolute",
      source: wildFishSource(`srcm-wild-fish-${ingredientId}-${row.unit}`, row.unit),
      confidence: wildFishWelfareRubric.confidence,
      retrievedAt: WILD_FISH_READ_AT,
      notes: WILD_FISH_WELFARE_NOTE,
      ...(row.unit === "wq_slaughter"
        ? { acceptedCriticalFinding: WILD_FISH_ACCEPTED_SLAUGHTER }
        : {}),
    }),
  );
}

/**
 * Bygger kildebelagt velferdsbevis for en ingrediens GITT kildedyret (ADR 0136/0137). Velferd følger
 * KILDEDYRET, ikke prosesseringen – så alle kumelkprodukter får melkeku-rubrikken, all egg-variant
 * verpehøne-rubrikken osv. Tallene er fortsatt deterministiske (prinsipp 9); kildedyret velger bare
 * rubrikk. Total over `WelfareSourceAnimal`-vokabularet. `sau` og `lam` deler sheep-rubrikken (samme
 * driftssystem), men `claim`-etiketten skiller dem for sporbarhet. En sammensatt vare får i tillegg den
 * dokumenterte animalske andelen av kaloriene, så bare den delen teller (#756).
 */
export function welfareEvidenceForSource(
  ingredientId: string,
  sourceAnimal: WelfareSourceAnimal,
): EvidenceItem[] {
  const share = animalCalorieShareEvidence(ingredientId, sourceAnimal);
  const animal = rubricEvidenceForSource(ingredientId, sourceAnimal);
  return share ? [...animal, share] : animal;
}

function rubricEvidenceForSource(
  ingredientId: string,
  sourceAnimal: WelfareSourceAnimal,
): EvidenceItem[] {
  switch (sourceAnimal) {
    case "melkeku":
      return buildCattleWelfareEvidence(ingredientId);
    case "verpehøne":
      return buildHenWelfareEvidence(ingredientId);
    case "oppdrettslaks":
      return buildSalmonWelfareEvidence(ingredientId);
    case "sau":
      return buildSheepWelfareEvidence(ingredientId, "Sau");
    case "lam":
      return buildSheepWelfareEvidence(ingredientId, "Lam");
    case "geit":
      return buildGoatWelfareEvidence(ingredientId);
    case "gris":
      return buildPigWelfareEvidence(ingredientId);
    case "slaktekylling":
      return buildBroilerWelfareEvidence(ingredientId);
    case "kalkun":
      return buildTurkeyWelfareEvidence(ingredientId);
    case "and":
      return buildDuckWelfareEvidence(ingredientId);
    case "storfe":
      return buildBeefWelfareEvidence(ingredientId);
    case "villfisk":
      return buildWildFishWelfareEvidence(ingredientId);
  }
}

/**
 * KILDEDYR-SEED (ADR 0136): per-ingrediens kildedyr-klassifisering, som er den ENESTE sannhetskilden for
 * hvilken velferdsrubrikk en animalsk ingrediens får. Avgjøres per ingrediens (ikke per kategori, så
 * geite-/saueprodukter ikke feilattribueres kuverdier). Seedet speiler dagens kuraterte + auto-hentede
 * meieri-utvalg (alle KUMELKPRODUKTER → melkeku) og egg (→ verpehøne). Utlendinger (parmesan) er allerede
 * utelatt via NON_NORWEGIAN_DAIRY_IDS. Klart for DB/admin-redigering og agent-forslag (senere slices),
 * som datalån (ADR 0130 → 0131). En ingrediens uten oppføring (eller fra et dyr vi mangler rubrikk for)
 * forblir «Ikke vurdert» (ADR 0135).
 */
export const INGREDIENT_WELFARE_SOURCES: readonly IngredientWelfareSource[] = (() => {
  const seed: IngredientWelfareSource[] = [];
  for (const id of [...CATTLE_WELFARE_SELECTION, ...ACQUIRED_CATTLE_WELFARE_SELECTION]) {
    if (NON_NORWEGIAN_DAIRY_IDS.has(id)) continue;
    seed.push({
      ingredientId: id,
      sourceAnimal: "melkeku",
      rationale: "Kumelkprodukt – arver melkeku-velferd (samme dyr som melk, ADR 0136).",
    });
  }
  // Egg (verpehøns) i pipeline-korpuset. Eksempel-korpusets «ing-egg» dekkes separat under.
  seed.push({
    ingredientId: "ing-mvt-egg",
    sourceAnimal: "verpehøne",
    rationale: "Egg/eggprodukt – arver verpehøne-velferd (ADR 0136).",
  });
  // Sammensatte varer med ett kjent dyr og dokumentert animalsk andel, som majones (#756).
  for (const { ingredientId, sourceAnimal, rationale } of COMPOSITE_FOODS) {
    seed.push({ ingredientId, sourceAnimal, rationale });
  }
  // GENERALISERTE auto-hentede klassifiseringer (ADR 0138): union over seedet (siste vinner per
  // ingrediens, som datalån ADR 0131). Disse bærer eksplisitt `sourceAnimal`, så sau/lam/geit (og ev.
  // andre rubrikk-dekte dyr) auto-innhentes – ikke bare melkeku. Utlendinger (parmesan) holdes
  // fortsatt ute som forsvar i dybden.
  const acquired = ACQUIRED_WELFARE_SOURCES.filter(
    (src) => !NON_NORWEGIAN_DAIRY_IDS.has(src.ingredientId),
  );
  return unionIngredientWelfareSources(seed, acquired);
})();

/** Melkeku-velferdsbevis (wq_*, [0,100]) per meieri-ingrediens-id – avledet av kildedyr-seedet. */
export const cattleWelfareEvidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]> = new Map(
  INGREDIENT_WELFARE_SOURCES.filter((src) => src.sourceAnimal === "melkeku").map(
    (src) => [src.ingredientId, buildCattleWelfareEvidence(src.ingredientId)] as const,
  ),
);

/**
 * Alle kildebelagte eksempel-bevis per ingrediens-id (miljø + dyrevelferd), for eksempel-oppskriftene.
 * Slår sammen P&N-miljøbevis og Animalia-velferdsbevis (egg) per ingrediens.
 */
export const exampleSourcedEvidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]> = (() => {
  const map = new Map<string, EvidenceItem[]>();
  for (const [id, evidence] of exampleEnvironmentEvidenceByIngredientId) {
    map.set(id, [...evidence]);
  }
  // AGRIBALYSE-økotoksisitet per ingrediens (der vi har den).
  for (const [id, evidence] of agribalyseEcotoxEvidenceByIngredientId) {
    if (map.has(id)) map.set(id, [...(map.get(id) ?? []), ...evidence]);
  }
  // DeDuCE-biodiversitets-risikoflagg per ingrediens (der vi har det).
  for (const [id, evidence] of deduceBiodiversityEvidenceByIngredientId) {
    if (map.has(id)) map.set(id, [...(map.get(id) ?? []), ...evidence]);
  }
  map.set("ing-egg", [...(map.get("ing-egg") ?? []), ...animaliaHenWelfareEvidence]);
  return map;
})();

// --- AGRIBALYSE sekundærkilde-fallback for miljø (ADR 0107) ---
// Valgene (kuratert + auto-hentet) ligger i `agribalyseFallback.ts`, så innhentingen kan lese dem.

// Data-integritetsinvarianter (ADR 0107):
//  1. Ingen ingrediens kan ha to fallback-mappinger.
//  2. Fallback er KUN fallback: en ingrediens med P&N-miljømapping skal ALDRI også ha AGRIBALYSE-
//     fallback (ellers ville klima/vann telt to ganger fra ulike metodikker som scenario-sprik).
(() => {
  const seen = new Set<string>();
  const pnIds = new Set(ALL_POORE_NEMECEK_SELECTION.map((s) => s.ingredientId));
  for (const s of ALL_AGRIBALYSE_FALLBACK_SELECTION) {
    if (seen.has(s.ingredientId)) {
      throw new Error(`Duplikat AGRIBALYSE-fallback-mapping for ${s.ingredientId} (ADR 0107).`);
    }
    if (pnIds.has(s.ingredientId)) {
      throw new Error(
        `${s.ingredientId} har allerede P&N-miljømapping; AGRIBALYSE-fallback skal kun brukes der ` +
          "hovedkilden mangler (ADR 0107).",
      );
    }
    seen.add(s.ingredientId);
  }
})();

/** AGRIBALYSE-fallback-miljøbevis (klima/vann/økotoks) per ingrediens-id (kuratert + auto-hentet). */
export const agribalyseFallbackEvidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]> =
  new Map(
    ALL_AGRIBALYSE_FALLBACK_SELECTION.map(
      (s) => [s.ingredientId, buildAgribalyseFallbackEvidence(s)] as const,
    ),
  );

/** Alle AGRIBALYSE-fallback-bevis (flat), for aggregering/visning. */
export const agribalyseFallbackEnvironmentEvidence: EvidenceItem[] =
  ALL_AGRIBALYSE_FALLBACK_SELECTION.flatMap(buildAgribalyseFallbackEvidence);

/**
 * Ikke-Matvaretabellen-ingredienser (utenfor `ing-mvt-*`) som LIKEVEL skal ha kildebelagt miljøbevis i
 * pipelinen. Egne kanoniske ingredienser (ADR 0130) som deler en Matvaretabellen-vares miljøprofil og er
 * registrert eksplisitt i økotoks-/biodiversitetsradene over (f.eks. rødløk, som deler løks profil).
 * Uten denne ville `ing-mvt-*`-porten filtrert dem bort, og linjen fått en falsk «mangler miljødata».
 */
const PIPELINE_NON_MVT_ENV_IDS: ReadonlySet<string> = new Set([
  "ing-rodlok",
  "ing-yoghurt",
  "ing-vineddik",
  ...Object.keys(AGENT_FILLED_PRODUCTS),
  // Klimatallene ligger i databasen; koden har bare avskogingsrisikoen (#805).
  "ing-brunt-sukker",
  "ing-melasse",
  "ing-sesamfro",
  "ing-riseddik",
  "ing-torket-lok",
  "ing-hvitlokssalt",
  "ing-sitronpepper",
  "ing-garam-masala",
  "ing-dijonsennep",
  "ing-sterk-chilisaus",
  "ing-lonnesirup",
]);

/**
 * Alt kildebelagt MILJØbevis per ingrediens-id (P&N + AGRIBALYSE-økotoks + DeDuCE + AGRIBALYSE-fallback),
 * for pipelinens skåringssteg (ADR 0069/0107). `ing-mvt-*`-ids (korpuset pipelinen bruker) pluss de
 * eksplisitt tillatte ikke-mvt-ingrediensene i {@link PIPELINE_NON_MVT_ENV_IDS}. Fallback gir miljøskår til
 * varer P&N ikke dekker (avokado, oliven, paprika …).
 */
export const pipelineEnvironmentEvidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]> =
  (() => {
    const map = new Map<string, EvidenceItem[]>();
    const add = (id: string, evidence: readonly EvidenceItem[]) => {
      if (!id.startsWith("ing-mvt-") && !PIPELINE_NON_MVT_ENV_IDS.has(id)) return;
      map.set(id, [...(map.get(id) ?? []), ...evidence]);
    };
    for (const [id, evidence] of pooreNemecekEnvironmentEvidenceByIngredientId) add(id, evidence);
    for (const [id, evidence] of agribalyseEcotoxEvidenceByIngredientId) add(id, evidence);
    for (const [id, evidence] of deduceBiodiversityEvidenceByIngredientId) add(id, evidence);
    for (const [id, evidence] of agribalyseFallbackEvidenceByIngredientId) add(id, evidence);
    return map;
  })();

/**
 * Bygger velferdsbevis-kartet (wq_*, per ingrediens) fra en liste kildedyr-klassifiseringer
 * (ADR 0136). Ren funksjon: hver klassifisering gir velferdsbevis fra den dyrespesifikke rubrikken;
 * ingrediens uten kildedyr → ingen bevis → «Ikke vurdert» (ADR 0135). Eksponert som en SEAM for DB∪seed-
 * laget (ADR 0131-speil): web/worker kan union-e DB-klassifiseringer over seedet (`unionIngredient-
 * WelfareSources`) og bygge et per-forespørsel-kart med samme deterministiske avledning. Gjelder også
 * ingredienser utenfor Matvaretabellen, som kjernemelk og challah (#928).
 */
export function buildPipelineWelfareEvidence(
  sources: readonly IngredientWelfareSource[],
): Map<string, EvidenceItem[]> {
  const map = new Map<string, EvidenceItem[]>();
  for (const src of sources) {
    map.set(src.ingredientId, welfareEvidenceForSource(src.ingredientId, src.sourceAnimal));
  }
  return map;
}

/**
 * Alt kildebelagt DYREVELFERDsbevis per ingrediens-id, for pipelinens skåringssteg.
 * Drevet av KILDEDYR-seedet (ADR 0136) via `buildPipelineWelfareEvidence`. Dekker melkeku (alle
 * kumelkprodukter) og verpehøne (egg). DB-redigerte klassifiseringer (ADR 0131-speil) union-es inn
 * per forespørsel i web/worker-laget (egen slice), ikke her.
 */
export const pipelineWelfareEvidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]> =
  buildPipelineWelfareEvidence(INGREDIENT_WELFARE_SOURCES);

export * from "./pooreNemecek";
export * from "./environmentLookup";
export {
  buildAgribalyseFallbackEvidence,
  AgribalyseFallbackSelectionSchema,
  ACQUIRED_AGRIBALYSE_FALLBACK_SELECTION,
  agribalyseLookupKey,
  agribalyseProductForLookupKey,
  buildAgribalyseEcotoxEvidence,
  buildAgribalyseProductEvidence,
  searchAgribalyseProducts,
  type AgribalyseFallbackSelection,
  type AgribalyseLcaProduct,
} from "./agribalyseFallback";
export {
  suggestBiodiversityRisk,
  BiodiversitySelectionSchema,
  type BiodiversitySelection,
  type BiodiversitySuggestion,
} from "./biodiversityRubric";
export {
  runEnvironmentAcquire,
  runBiodiversityAcquire,
  runWelfareAcquire,
  type EnvironmentAcquireResult,
  type BiodiversityAcquireResult,
  type WelfareAcquireResult,
} from "./acquireRunner";
