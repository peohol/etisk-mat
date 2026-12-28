import { z } from "zod";
import {
  AttributeProvenance,
  EvidenceItem,
  Ingredient,
  IngredientCategory,
  ML_PER_SS,
  ML_PER_TS,
  type PieceSize,
  type ServingPortion,
} from "@etisk-mat/domain";
import { resolveSourcedDensity, type SourcedDensity } from "@etisk-mat/density";
import {
  NUTRIENT_MAPPING,
  OPTIONAL_NUTRIENT_MAPPING,
  attributeUnitText,
  physicalUnitLabel,
  type NutrientMappingEntry,
} from "./nutrientMapping";
import type { RawFood, RawPortion, Snapshot, SnapshotRow } from "./rawSchema";
import {
  MATVARETABELLEN_FOODS_ENDPOINT,
  MATVARETABELLEN_LICENSE,
  MATVARETABELLEN_PUBLISHER,
  MATVARETABELLEN_SOURCE_RECORD_ID,
  MATVARETABELLEN_TITLE,
} from "./sourceInfo";
import { cookedFormFor } from "./cookedForm";
import { soldEdibleFractionByFoodId } from "./ediblePart";
import acquiredSelectionJson from "./fixtures/acquired-selection.json";

/**
 * Mapping fra Matvaretabellen-råstruktur (test-snapshot) til domeneobjekter.
 *
 * - rå matvare → `Ingredient` (kildebasert testdata, status `needs_review`, IKKE eksempeldata)
 * - hver mappet næringsverdi → `EvidenceItem` (per 100 g, dimensjon `health`, med `SourceMetadata`)
 * - hver mappet næringsverdi → `AttributeProvenance` som knytter faktatallet til sitt `EvidenceItem`
 *
 * VIKTIG om dimensjon: `EvidenceItem.dimension` er en `ScoreDimension` (helse/miljø/…), ikke en
 * `SourceDimension`. Næringstall er INPUTDATA til helseskår og bæres derfor som `health` – det er
 * også dimensjonen `estimateRecipeNutrientsPerServing` leser. KILDE-godkjenningen skjer separat mot
 * `SourceDimension` `"nutrition"` (se testene som kaller `assessEvidenceSourceApproval`). `"nutrition"`
 * finnes ikke i `ScoreDimension`, så det kan ikke settes på `EvidenceItem.dimension`.
 */

/** Høy, men ikke absolutt: offisiell kilde, men mapping og utgave bør reviewes før publisering. */
export const NUTRITION_CONFIDENCE = 0.85;
/** ScoreDimension som næringstall bæres som (se modul-doc over). */
export const NUTRITION_SCORE_DIMENSION = "health" as const;

/** Normaliser et ingrediensnavn for FAO-alias-oppslag (små bokstaver + NFC + trim). */
function normalizeName(value: string): string {
  return value.toLowerCase().normalize("NFC").trim();
}

/**
 * Kuratert norsk→FAO-alias for tetthets-FALLBACK når Matvaretabellen mangler porsjons-/tetthetsdata
 * (ADR 0083/0084). FAO/INFOODS-radnavn er engelske, så et automatisk navnesøk er ikke trygt – hver
 * alias legges til manuelt etter en verifisert, ENTYDIG FAO-rad med en tetthet som passer volummål i
 * matlaging (bulk-tetthet). Krystall-/materialtettheter som ikke gjelder kjøkkenmål (f.eks. natron/
 * natriumbikarbonat 2,2 g/ml) utelates bevisst – de ville overdrevet massen av et ts/ss-mål.
 * Delt av korpus-byggingen (`mapRow`, kun verdien) og resolveren for utkast/visning (`resolveMassFacts`).
 */
export const NORWEGIAN_TO_FAO: Readonly<Record<string, string>> = {
  rapsolje: "Oil, rapeseed (at 20 C)",
  olivenolje: "Oil, vegetable, olive",
  maisolje: "Oil, vegetable, corn",
  kokosolje: "Oil, vegetable, coconut",
  peanøttolje: "Oil, vegetable, peanut",
  soyaolje: "Oil, vegetable, soya",
  bakepulver: "Baking powder",
  hvitløkspulver: "Garlic, powder",
  // ADR 0127: tetthet for råvarer der Matvaretabellen/Mattilsynets «Mål, vekt og porsjonsstørrelser»
  // mangler volum-/tetthetsdata (verifisert mot live-API-et). Repo-eier-godkjent bruk av FAO/INFOODS
  // (allerede godkjent tetthetskilde):
  //   - jalapeño → «Chili, red» (0,5 g/ml): jalapeño er en chili; låser opp ml-målt jalapeño.
  // (limesaft låner nå tetthet fra sitronsaft via det deklarative datalånet, ADR 0130 – ikke FAO.)
  jalapeño: "Chili, red",
  // Pris (ADR 0179): kjernemelk selges i liter og trenger tetthet for kr/kg. Matvaretabellen-snapshotet
  // har ikke kjernemelk; FAO har den samme varen direkte («Milk, buttermilk», 1,022 g/ml).
  kjernemelk: "Milk, buttermilk",
  // Lønnesirup finnes ikke i Matvaretabellen (#683); FAO har varen direkte («Syrup, maple», 1,32 g/ml).
  lønnesirup: "Syrup, maple",
};

/**
 * Tettheten FAO/INFOODS har for navnet via aliasen over, med kildebeviset, eller `undefined` uten en
 * entydig rad.
 */
export function faoSourcedDensityFor(
  name: string,
  ingredientId: string,
): SourcedDensity | undefined {
  const foodName = NORWEGIAN_TO_FAO[normalizeName(name)];
  if (foodName === undefined) return undefined;
  try {
    return resolveSourcedDensity({ ingredientId, foodName, label: name });
  } catch {
    return undefined; // Ingen entydig FAO-rad → ingen tetthet (ingen påstand uten kilde).
  }
}

/**
 * Eksplisitt utvalg: hvilken Matvaretabellen-matvare som mappes til hvilken `Ingredient`. Ved
 * tvetydige treff er den mest generiske/rå basisvaren valgt; `rationale` dokumenterer valget. Dette
 * utvalget er selve "mappingreviewet" for testimporten og skal reviewes før en større import.
 */
export interface IngredientSelection {
  readonly foodId: string;
  readonly ingredientId: string;
  readonly slug: string;
  readonly canonicalName: string;
  readonly category: IngredientCategory;
  readonly rationale: string;
}

export const INGREDIENT_SELECTION: readonly IngredientSelection[] = [
  {
    foodId: "05.003",
    ingredientId: "ing-mvt-havregryn",
    slug: "havregryn",
    canonicalName: "Havregryn",
    category: "korn",
    rationale: "Generisk havregryn; valgt framfor «økologiske» og sammensatte produkter.",
  },
  {
    foodId: "06.036",
    ingredientId: "ing-mvt-gulrot",
    slug: "gulrot",
    canonicalName: "Gulrot",
    category: "grønnsak",
    rationale: "Rå norsk gulrot (basisvare); valgt framfor kokt, importert og fryst.",
  },
  {
    foodId: "06.184",
    ingredientId: "ing-mvt-rode-linser",
    slug: "rode-linser",
    canonicalName: "Røde linser",
    category: "belgfrukt",
    rationale: "Tørre røde linser (basisvare); valgt framfor hermetisk.",
  },
  {
    foodId: "06.704",
    ingredientId: "ing-mvt-tofu",
    slug: "tofu",
    canonicalName: "Tofu",
    category: "annet",
    rationale:
      "Naturell tofu; valgt framfor røkt og silke. Bearbeidet soyaprodukt uten egen kategori → «annet».",
  },
  {
    foodId: "08.235",
    ingredientId: "ing-mvt-rapsolje",
    slug: "rapsolje",
    canonicalName: "Rapsolje",
    category: "fett_olje",
    rationale: "Generisk rapsolje; valgt framfor merkevare (kaldpresset).",
  },
  // Utvidelse for oppskriftsimporten (ADR 0058): kuraterte basisvarer som dekker lasagne-
  // kandidatens ingredienser. Samme kvalitetsbar – hver matvare håndplukket med begrunnelse.
  {
    foodId: "06.042",
    ingredientId: "ing-mvt-lok",
    slug: "lok",
    canonicalName: "Løk",
    category: "grønnsak",
    rationale: "Rå gul norsk løk (basisvare); valgt framfor kokt og sprøstekt.",
  },
  {
    foodId: "06.038",
    ingredientId: "ing-mvt-hvitlok",
    slug: "hvitlok",
    canonicalName: "Hvitløk",
    category: "grønnsak",
    rationale: "Rå hvitløk (basisvare); valgt framfor hvitløkspulver.",
  },
  {
    foodId: "06.070",
    ingredientId: "ing-mvt-hermetiske-tomater",
    slug: "hermetiske-tomater",
    canonicalName: "Hermetiske tomater",
    category: "grønnsak",
    rationale:
      "Hermetisk tomat (basisvare for hermetiske/hakkede tomater); valgt framfor tetrapak og produkter med fisk/bønner.",
  },
  {
    foodId: "06.080",
    ingredientId: "ing-mvt-tomatpure",
    slug: "tomatpure",
    canonicalName: "Tomatpuré",
    category: "grønnsak",
    rationale: "Tomatpuré (eneste generiske oppføring i tabellen).",
  },
  {
    foodId: "06.111",
    ingredientId: "ing-mvt-basilikum",
    slug: "basilikum",
    canonicalName: "Basilikum",
    category: "krydder_urter",
    rationale: "Fersk rå basilikum (basisvare); valgt framfor tørket.",
  },
  {
    foodId: "12.022",
    ingredientId: "ing-mvt-salt",
    slug: "salt",
    canonicalName: "Salt",
    category: "krydder_urter",
    rationale:
      "Bordsalt; valgt framfor jodert variant. Grupperes med krydder og urter (smakstilsetning).",
  },
  {
    foodId: "12.111",
    ingredientId: "ing-mvt-pepper",
    slug: "pepper",
    canonicalName: "Pepper",
    category: "krydder_urter",
    rationale: "Sort pepper (eneste generiske oppføring).",
  },
  {
    foodId: "08.019",
    ingredientId: "ing-mvt-olivenolje",
    slug: "olivenolje",
    canonicalName: "Olivenolje",
    category: "fett_olje",
    rationale: "Generisk olivenolje; valgt framfor extra virgin.",
  },
  {
    foodId: "08.005",
    ingredientId: "ing-mvt-smor",
    slug: "smor",
    canonicalName: "Smør",
    category: "meieri",
    rationale: "Generisk smør; valgt framfor usaltet og merkevare.",
  },
  {
    foodId: "05.010",
    ingredientId: "ing-mvt-hvetemel",
    slug: "hvetemel",
    canonicalName: "Hvetemel",
    category: "tørrvarer_bakevarer",
    rationale:
      "Siktet hvetemel (basisvare); valgt framfor sammalt og økologisk. Kategori «Tørrvarer og bakevarer» (mel hører hjemme her, ikke i «Korn»).",
  },
  {
    foodId: "01.291",
    ingredientId: "ing-mvt-melk",
    slug: "melk",
    canonicalName: "Melk",
    category: "meieri",
    rationale: "Uspesifisert melk (generisk meieribasisvare).",
  },
  {
    foodId: "01.200",
    ingredientId: "ing-mvt-parmesan",
    slug: "parmesan",
    canonicalName: "Parmesan",
    category: "meieri",
    rationale: "Parmesan/Parmigiano Reggiano (eneste oppføring).",
  },
  {
    foodId: "06.161",
    ingredientId: "ing-mvt-muskatnott",
    slug: "muskatnott",
    canonicalName: "Muskatnøtt",
    category: "krydder_urter",
    rationale: "Malt muskat (eneste oppføring); frø brukt som krydder, ikke matallergen-nøtt.",
  },
  {
    foodId: "05.016",
    ingredientId: "ing-mvt-lasagneplater",
    slug: "lasagneplater",
    canonicalName: "Lasagneplater",
    category: "korn",
    rationale:
      "Naturell tørr pasta (generisk hvetepasta) som ernæringsproxy; tabellen har ingen egen lasagneplate-oppføring.",
  },
  {
    foodId: "01.185",
    ingredientId: "ing-mvt-gulost",
    slug: "gulost",
    canonicalName: "Gulost",
    category: "meieri",
    rationale: "Uspesifisert gulost (generisk revet gratineringsost); valgt framfor merkevarer.",
  },
  {
    foodId: "06.678",
    ingredientId: "ing-mvt-plantebasert-middagsdeig",
    slug: "plantebasert-middagsdeig",
    canonicalName: "Plantebasert middagsdeig",
    category: "annet",
    rationale:
      "Plantebasert middagsdeig av soyaprotein (nærmeste til vegansk kjøttdeig); valgt framfor burger/pølse/schnitzel. Plantebasert → «annet», ikke «kjøtt».",
  },
  {
    foodId: "10.138",
    ingredientId: "ing-mvt-miso",
    slug: "miso",
    canonicalName: "Miso",
    category: "sauser_smakstilsetninger",
    rationale:
      "Fermentert soyabønnepasta (miso); smakstilsetning/pasta → «Sauser, pastaer, smakstilsetninger og væsker».",
  },
];

/** Skjema for én ingrediens-mapping – validerer den auto-hentede `acquired-selection.json` (ADR 0073). */
const IngredientSelectionSchema = z.object({
  foodId: z.string().min(1),
  ingredientId: z.string().min(1),
  slug: z.string().min(1),
  canonicalName: z.string().min(1),
  category: IngredientCategory,
  rationale: z.string().min(1),
});

/**
 * Auto-hentede mappinger (matvarekode → ingrediens) lagt til av acquire-skriptet (ADR 0073). Slås
 * sammen med den kuraterte `INGREDIENT_SELECTION`. Validert ved innlasting.
 */
export const ACQUIRED_SELECTION: readonly IngredientSelection[] = z
  .array(IngredientSelectionSchema)
  .parse(acquiredSelectionJson);

const ALL_SELECTIONS: readonly IngredientSelection[] = [
  ...INGREDIENT_SELECTION,
  ...ACQUIRED_SELECTION,
];

/**
 * Data-integritetsinvariant (Codex P2, ADR 0073): `ingredientId` og `slug` må være unike på tvers av
 * kuratert + auto-hentet utvalg. To matvarer som mapper til samme `ingredientId` ville gitt to
 * `Ingredient` med samme primær-id (upsert overskriver, oppblåste tellinger). Kaster ved innlasting
 * – fanges av tester og hindrer at en hånd-redigert `acquired-selection.json` smugler inn duplikater.
 */
function assertUniqueSelections(selections: readonly IngredientSelection[]): void {
  const seenIngredientIds = new Set<string>();
  const seenSlugs = new Set<string>();
  for (const selection of selections) {
    if (seenIngredientIds.has(selection.ingredientId)) {
      throw new Error(
        `Duplikat ingredient-id «${selection.ingredientId}» i ingrediensutvalget (ADR 0073).`,
      );
    }
    if (seenSlugs.has(selection.slug)) {
      throw new Error(`Duplikat slug «${selection.slug}» i ingrediensutvalget (ADR 0073).`);
    }
    seenIngredientIds.add(selection.ingredientId);
    seenSlugs.add(selection.slug);
  }
}
assertUniqueSelections(ALL_SELECTIONS);

const SELECTION_BY_FOOD_ID = new Map(ALL_SELECTIONS.map((s) => [s.foodId, s] as const));

/** "05.003" → "05-003" og "g_protein" → "g-protein", for lesbare, mønster-gyldige id-er. */
function foodKey(foodId: string): string {
  return foodId.replace(/\./g, "-");
}
function unitKey(valueUnit: string): string {
  return valueUnit.toLowerCase().replace(/_/g, "-");
}

/** Henter rå tallverdi + enhet + Matvaretabellen-kildekode for én mappingoppføring. */
function resolveRawValue(
  raw: RawFood,
  entry: NutrientMappingEntry,
): { quantity: number; unit: string; mvtSourceId: string } {
  if (entry.source.kind === "topLevel") {
    const measured = raw[entry.source.field];
    return { quantity: measured.quantity, unit: measured.unit, mvtSourceId: measured.sourceId };
  }
  const { nutrientId } = entry.source;
  const constituent = raw.constituents.find((c) => c.nutrientId === nutrientId);
  if (constituent === undefined) {
    throw new Error(`Snapshot for matvare ${raw.foodId} mangler konstituent "${nutrientId}".`);
  }
  return {
    quantity: constituent.quantity,
    unit: constituent.unit,
    mvtSourceId: constituent.sourceId,
  };
}

/** Felles `SourceMetadata` for alle bevis fra samme matvare-snapshot (samme rad/hash). */
function buildSourceMetadata(
  row: SnapshotRow,
  selection: IngredientSelection,
  key: string,
): unknown {
  const { raw } = row;
  return {
    id: `srcm-mvt-${key}`,
    sourceRecordId: MATVARETABELLEN_SOURCE_RECORD_ID,
    sourceType: "database",
    title: MATVARETABELLEN_TITLE,
    url: MATVARETABELLEN_FOODS_ENDPOINT,
    publisher: MATVARETABELLEN_PUBLISHER,
    retrievedAt: row.retrievedAt,
    retrievalMethod: "api",
    reliabilityTier: "high",
    sourceVersion: "nb/foods.json (uversjonert API; se snapshotHash)",
    snapshotHash: row.snapshotHash,
    license: MATVARETABELLEN_LICENSE,
    notes:
      `Matvarekode ${raw.foodId} («${raw.foodName}») → ${selection.ingredientId}. ` +
      "Kontrollert test-snapshot fra godkjent kilde (kun nutrition); ikke fullimport. " +
      "Matvaretabellen oppgis som kilde.",
  };
}

/** Resultatet av å mappe én snapshot-rad. */
export interface RowImport {
  selection: IngredientSelection;
  ingredient: Ingredient;
  evidence: EvidenceItem[];
  attributeProvenance: AttributeProvenance[];
}

/** Ett utledet masse-faktatall fra en porsjon, med nok kontekst til å bygge AttributeProvenance. */
export interface DerivedMassFact {
  field: "densityGramPerMl" | "gramPerPiece" | "gramPerPieceBySize" | "gramPerCountedUnit";
  value: number;
  /** Delenhet-etiketten for `gramPerCountedUnit` (fedd/skive/båt). Uutfylt for de andre feltene. */
  countedUnit?: string;
  /** Størrelsen for `gramPerPieceBySize`. Uutfylt for de andre feltene. */
  size?: PieceSize;
  /** Fritekst-enhet for AttributeProvenance (g/ml, g/stk, g). */
  attributeUnit: string;
  /** Kildemål porsjonen ga (for sporbar notes-tekst). */
  sourceMeasure: string;
}

/**
 * Telte DELENHETER (ADR 0099/0123): navngitte deler av den hele varen. Avgrenset vokabular – samme som
 * `RecipeIngredient.countedUnit`. Matvaretabellen bruker `portionUnit: "stk"` også for disse (f.eks.
 * `{ portionName: "fedd", portionUnit: "stk", quantity: 3, unit: "g" }`), så vi gjenkjenner dem på at
 * `portionName` STARTER med delenhets-ordet (ikke skje/glass/porsjon/boks/beger – de er ikke deler av varen).
 */
const SUB_UNIT_PORTION_NAMES: ReadonlySet<string> = new Set(["fedd", "skive", "båt"]);

/** Delenhet-etiketten en porsjon teller, eller `undefined` om porsjonsnavnet ikke er en kjent delenhet. */
function subUnitName(portionName: string): string | undefined {
  const first = portionName.trim().toLowerCase().split(/\s+/)[0];
  return first !== undefined && SUB_UNIT_PORTION_NAMES.has(first) ? first : undefined;
}

/** Stabil ascii-id-bit fra en delenhet-etikett (båt → bat), for evidens-/provenans-id-er. */
export function countedUnitKey(label: string): string {
  return label
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Vektene en ingrediens kan få fra porsjonsmålene. */
export type PortionWeights = Pick<
  Ingredient,
  "densityGramPerMl" | "gramPerPiece" | "gramPerPieceBySize" | "gramPerCountedUnit"
>;

/** Faktatallene samlet i feltene ingrediensen har for dem. */
export function portionWeightsOf(facts: readonly DerivedMassFact[]): PortionWeights {
  const weights: PortionWeights = {};
  for (const { field, value, countedUnit, size } of facts) {
    if (field === "gramPerCountedUnit") {
      if (countedUnit !== undefined) (weights.gramPerCountedUnit ??= {})[countedUnit] = value;
    } else if (field === "gramPerPieceBySize") {
      if (size !== undefined) (weights.gramPerPieceBySize ??= {})[size] = value;
    } else {
      weights[field] = value;
    }
  }
  return weights;
}

/** Felt-deskriptor for et masse-faktatall: id-bit, visningsetikett og provenans-attributt. */
export function massFactDescriptor(fact: DerivedMassFact): {
  key: string;
  label: string;
  attribute: string;
} {
  if (fact.field === "densityGramPerMl") {
    return { key: "density", label: "Tetthet", attribute: "densityGramPerMl" };
  }
  if (fact.field === "gramPerPiece") {
    return { key: "grampiece", label: "Standardvekt per stykk", attribute: "gramPerPiece" };
  }
  if (fact.field === "gramPerPieceBySize") {
    return {
      key: `grampiece-${fact.size}`,
      label: `Vekt per stykk (${fact.size})`,
      attribute: `gramPerPieceBySize.${fact.size}`,
    };
  }
  const cu = fact.countedUnit ?? "delenhet";
  return {
    key: `countedunit-${countedUnitKey(cu)}`,
    label: `Standardvekt per ${cu}`,
    attribute: `gramPerCountedUnit.${cu}`,
  };
}

/**
 * Utleder masse­faktatall fra Matvaretabellens porsjonsdata (ADR 0060):
 *   - `densityGramPerMl` fra «dl»-porsjonen (entydig: 1 dl = 100 ml ⇒ tetthet = gram/100),
 *     som lar masselaget regne om ml/dl/ss/ts → gram.
 *   - `gramPerPiece` fra HELE-stykk-porsjoner. VIKTIG (Codex P2): `portionUnit === "stk"` er IKKE
 *     nok – Matvaretabellen bruker det også for «spiseskje», «teskje», «glass», «porsjon», «fedd»,
 *     «skive», «båt», «beger», «boks» osv. Vi filtrerer derfor på at `portionName` starter med ORDET
 *     «stk» (`^stk\b`), som dekker både rene «stk» og størrelsesvariantene «stk (liten/middels/stor)»
 *     uten å slippe gjennom skje-/glass-/fedd-mål. Flere størrelser slås sammen til ÉN representativ
 *     vekt i {@link representativePieceWeight}.
 * Begge er kildebelagte (Matvaretabellen), men settes bare ved entydig grunnlag.
 */
export function resolvePortionMassFacts(portions: SnapshotRow["portions"]): DerivedMassFact[] {
  if (!portions || portions.length === 0) return [];
  const facts: DerivedMassFact[] = [];

  const dl = portions.filter((p) => p.portionUnit === "dl" && p.unit === "g" && p.quantity > 0);
  if (dl.length === 1 && dl[0]) {
    facts.push({
      field: "densityGramPerMl",
      value: Number((dl[0].quantity / 100).toFixed(4)),
      attributeUnit: "g/ml",
      sourceMeasure: `1 dl = ${dl[0].quantity} g`,
    });
  }
  // Hele tellbare stykker: portionName starter med ordet «stk» (ev. «stk (liten/middels/stor)»),
  // ikke skje/glass/porsjon/fedd/skive/båt. Matvaretabellen lister ofte flere størrelser – velg én
  // representativ standardvekt (se representativePieceWeight) i stedet for å kreve nøyaktig én rad.
  const wholePieces = portions.filter(
    (p) =>
      p.portionUnit === "stk" && /^stk\b/i.test(p.portionName) && p.unit === "g" && p.quantity > 0,
  );
  const gramPerPiece = representativePieceWeight(wholePieces);
  if (gramPerPiece !== undefined) {
    facts.push({
      field: "gramPerPiece",
      value: gramPerPiece,
      attributeUnit: "g/stk",
      sourceMeasure: `1 stk = ${gramPerPiece} g`,
    });
  }
  // Små og store stykker, til linjer som sier at stykket er det (#918).
  for (const size of PIECE_SIZES) {
    const value = pieceWeightOfSize(wholePieces, size);
    if (value === undefined) continue;
    facts.push({
      field: "gramPerPieceBySize",
      size,
      value,
      attributeUnit: "g/stk",
      sourceMeasure: `1 stk (${size}) = ${value} g`,
    });
  }

  // Telte delenheter (ADR 0099/0123): «1 fedd = 3 g» osv. Samme «portionUnit stk + unit g»-grunnlag
  // som hele stykker, men gjenkjent på delenhets-ordet i portionName og nøklet PER delenhet. Flere
  // størrelser for samme delenhet slås sammen til én representativ vekt (samme regel som hele stykker).
  const subUnitGroups = new Map<string, RawPortion[]>();
  for (const p of portions) {
    if (p.portionUnit !== "stk" || p.unit !== "g" || p.quantity <= 0) continue;
    const name = subUnitName(p.portionName);
    if (name === undefined) continue;
    const group = subUnitGroups.get(name) ?? [];
    group.push(p);
    subUnitGroups.set(name, group);
  }
  for (const [name, group] of subUnitGroups) {
    const weight = representativePieceWeight(group);
    if (weight !== undefined) {
      facts.push({
        field: "gramPerCountedUnit",
        countedUnit: name,
        value: weight,
        attributeUnit: "g",
        sourceMeasure: `1 ${name} = ${weight} g`,
      });
    }
  }
  return facts;
}

/**
 * Matvarens eget mål «porsjon» (ris: 55 g tørr), til standardporsjonen (ADR 0184 pkt. 8, #900). `undefined` når
 * raden også har vekt per stykk eller del («skive»): da er det den som er porsjonen.
 */
export function servingPortionOf(row: SnapshotRow): ServingPortion | undefined {
  const weights = resolvePortionMassFacts(row.portions);
  if (weights.some(({ field }) => field !== "densityGramPerMl")) return undefined;
  const portions = (row.portions ?? []).filter(
    ({ portionName, unit, quantity }) =>
      portionName.trim().toLowerCase() === "porsjon" && unit === "g" && quantity > 0,
  );
  return portions.length === 1
    ? { grams: portions[0]!.quantity, foodName: row.raw.foodName }
    : undefined;
}

/**
 * Skje-volumene Matvaretabellen oppgir porsjonsvekt for, med plattformens kanoniske volum (samme
 * konvensjon som `canonicalizeQuantity`: 1 ts = 5 ml, 1 ss = 15 ml). Teskje foretrekkes framfor
 * spiseskje fordi krydder typisk måles i ts, og en ts-linje round-tripper da EKSAKT mot porsjonen.
 */
const SPOON_VOLUMES: ReadonlyArray<{ prefix: string; ml: number; label: string }> = [
  { prefix: "teskje", ml: ML_PER_TS, label: "teskje" },
  { prefix: "spiseskje", ml: ML_PER_SS, label: "spiseskje" },
];

/**
 * Høyeste tetthet (g/ml) et skjemål kan gi. De tyngste matvarene som måles i skje, ligger rundt
 * 1,4 g/ml i FAO/INFOODS (syltetøy 1,43, maissirup 1,40, fint salt 1,38). Et skjemål over grensen er en
 * toppet skje, ikke matvarens tetthet, og ville gjort alle volummål for tunge (#694: honning, 1 ts = 11 g).
 */
const MAX_SPOON_DENSITY_GRAM_PER_ML = 1.6;

/**
 * Utleder en tetthet (g/ml) fra Matvaretabellens SKJE-porsjon (teskje/spiseskje) når matvaren mangler
 * en dl-porsjon (ADR 0126). Krydder og pulver (pepper, muskat, …) har ofte bare et teskje-mål i
 * tabellen; uten tetthet kan en ts/ss/ml-linje ikke regnes om til gram, så kcal-skalering blokkeres og
 * ingredienslista mangler riktige gram.
 *
 * Tettheten = porsjonens gram ÷ skjeens kanoniske volum (1 ts = 5 ml, 1 ss = 15 ml). Gram-tallet er et
 * versjonert snapshot-faktatall fra en godkjent kilde (Matvaretabellen); ml-tallet er plattformens egen
 * kanoniske skje→ml-omregning som ALLEREDE brukes til å kanonisere hver ts/ss-linje. Derfor er en
 * ts-linje round-trippet EKSAKT (5 ml × tetthet = teskje-gram), og hele utledningen er deterministisk
 * (prinsipp 9) – ingen LLM, ingen ny kilde.
 *
 * Teskje foretrekkes framfor spiseskje. Krever entydig porsjon (nøyaktig én av den valgte skjen). Et mål
 * som gir en urimelig høy tetthet ({@link MAX_SPOON_DENSITY_GRAM_PER_ML}), hoppes over.
 * Returnerer `undefined` når ingen skje-porsjon finnes – da settes ingen tetthet (ingen påstand uten
 * kilde). Lavere prioritet enn dl-porsjonen (eksakt volum) og den kuraterte FAO-fallbacken; kalleren
 * bruker den bare når de mangler.
 */
export function resolveSpoonDensityFact(
  portions: SnapshotRow["portions"],
): DerivedMassFact | undefined {
  if (!portions || portions.length === 0) return undefined;
  for (const { prefix, ml, label } of SPOON_VOLUMES) {
    const matches = portions.filter(
      (p) =>
        p.portionUnit === "stk" &&
        p.unit === "g" &&
        p.quantity > 0 &&
        p.portionName.trim().toLowerCase().startsWith(prefix),
    );
    if (matches.length === 1 && matches[0]) {
      const grams = matches[0].quantity;
      if (grams / ml > MAX_SPOON_DENSITY_GRAM_PER_ML) continue;
      return {
        field: "densityGramPerMl",
        value: Number((grams / ml).toFixed(4)),
        attributeUnit: "g/ml",
        sourceMeasure: `1 ${label} = ${grams} g (${ml} ml)`,
      };
    }
  }
  return undefined;
}

const PIECE_SIZES: readonly PieceSize[] = ["liten", "stor"];

/** Kildens vekt for hele stykker av størrelsen («stk (stor)»). */
function pieceWeightOfSize(
  wholePieces: readonly RawPortion[],
  size: PieceSize | "middels",
): number | undefined {
  return wholePieces.find(({ portionName }) => new RegExp(`\\b${size}\\b`, "i").test(portionName))
    ?.quantity;
}

/**
 * Velger ÉN representativ standardvekt for «1 stk» fra Matvaretabellens hele-stykk-porsjoner, som
 * ofte kommer i flere størrelser («stk (liten)», «stk (middels)», «stk (stor)») eller med et ekstra
 * lite «stk»-delmål:
 *   - finnes «middels» → bruk den (den typiske størrelsen),
 *   - ellers finnes både «liten» og «stor» → bruk midtpunktet (typisk mellomstørrelse),
 *   - ellers → bruk det STØRSTE hele-stykk-målet (selve den hele varen; mindre «stk»-mål er delstykker).
 * Returnerer `undefined` når det ikke finnes noen hele-stykk-porsjon. Alle utfall er kildebelagte
 * (verdiene kommer rett fra Matvaretabellens porsjonsdata; kun valget mellom dem er vår regel).
 */
function representativePieceWeight(wholePieces: readonly RawPortion[]): number | undefined {
  if (wholePieces.length === 0) return undefined;
  const middels = pieceWeightOfSize(wholePieces, "middels");
  if (middels !== undefined) return middels;
  const liten = pieceWeightOfSize(wholePieces, "liten");
  const stor = pieceWeightOfSize(wholePieces, "stor");
  if (liten !== undefined && stor !== undefined) {
    return Number(((liten + stor) / 2).toFixed(4));
  }
  return Math.max(...wholePieces.map((p) => p.quantity));
}

function mapRow(row: SnapshotRow): RowImport {
  const selection = SELECTION_BY_FOOD_ID.get(row.raw.foodId);
  if (selection === undefined) {
    throw new Error(`Ingen ingrediens-mapping for matvarekode ${row.raw.foodId}.`);
  }
  return mapRowWithSelection(row, selection);
}

/**
 * Mapper én snapshot-rad til validerte domeneobjekter for et gitt utvalg (matvare → ingrediens). Samme
 * regler for korpuset i repoet og for versjonerte DB-snapshots (ADR 0185). `key` skiller id-ene når
 * samme matvare brukes for en annen ingrediens (default: matvarekoden).
 */
export function mapRowWithSelection(
  row: SnapshotRow,
  selection: IngredientSelection,
  key: string = foodKey(row.raw.foodId),
): RowImport {
  const { raw } = row;
  const source = buildSourceMetadata(row, selection, key);

  const evidence: EvidenceItem[] = [];
  const attributeProvenance: AttributeProvenance[] = [];
  const evidenceIds: string[] = [];

  for (const entry of NUTRIENT_MAPPING) {
    const { quantity, unit, mvtSourceId } = resolveRawValue(raw, entry);
    if (unit !== entry.matvaretabellenUnit) {
      throw new Error(
        `Uventet enhet for ${entry.valueUnit} i matvare ${raw.foodId}: fikk "${unit}", ` +
          `forventet "${entry.matvaretabellenUnit}".`,
      );
    }

    const evidenceId = `ev-mvt-${key}-${unitKey(entry.valueUnit)}`;
    evidence.push(
      EvidenceItem.parse({
        id: evidenceId,
        subjectType: "ingredient",
        subjectId: selection.ingredientId,
        claim:
          `${entry.label}: ${quantity} ${physicalUnitLabel(entry.valueUnit)} per 100 g ` +
          `(${MATVARETABELLEN_TITLE}, matvare ${raw.foodId})`,
        dimension: NUTRITION_SCORE_DIMENSION,
        value: quantity,
        valueUnit: entry.valueUnit,
        valueBasis: "per_100g",
        source,
        confidence: NUTRITION_CONFIDENCE,
        retrievedAt: row.retrievedAt,
        notes: `Matvaretabellen-kildekode for verdien: ${mvtSourceId}.`,
      }),
    );
    evidenceIds.push(evidenceId);

    attributeProvenance.push(
      AttributeProvenance.parse({
        id: `attr-mvt-${key}-${unitKey(entry.valueUnit)}`,
        subjectType: "ingredient",
        subjectId: selection.ingredientId,
        attribute: `nutrition.per100g.${entry.valueUnit}`,
        value: quantity,
        valueUnit: attributeUnitText(entry.valueUnit),
        evidenceIds: [evidenceId],
        confidence: NUTRITION_CONFIDENCE,
        createdAt: row.retrievedAt,
        notes: `Importert næringsverdi fra ${MATVARETABELLEN_TITLE} (matvare ${raw.foodId}).`,
      }),
    );
  }

  // VALGFRIE næringsstoffer (tilsatt sukker + mikronæring, ADR 0100): emit KUN når snapshotet faktisk
  // bærer konstituenten. Manglende valgfri konstituent hoppes over (aldri antatt 0) – `health@1.2.0`
  // håndterer fraværet med caveat/lavere confidence. Disse inngår i ingrediensens `evidenceIds`.
  for (const entry of OPTIONAL_NUTRIENT_MAPPING) {
    if (entry.source.kind !== "constituent") continue;
    const nutrientId = entry.source.nutrientId;
    const constituent = raw.constituents.find((c) => c.nutrientId === nutrientId);
    if (constituent === undefined) continue; // valgfri: ikke i snapshotet for denne matvaren
    if (constituent.unit !== entry.matvaretabellenUnit) {
      throw new Error(
        `Uventet enhet for ${entry.valueUnit} i matvare ${raw.foodId}: fikk "${constituent.unit}", ` +
          `forventet "${entry.matvaretabellenUnit}".`,
      );
    }
    const evidenceId = `ev-mvt-${key}-${unitKey(entry.valueUnit)}`;
    evidence.push(
      EvidenceItem.parse({
        id: evidenceId,
        subjectType: "ingredient",
        subjectId: selection.ingredientId,
        claim:
          `${entry.label}: ${constituent.quantity} ${physicalUnitLabel(entry.valueUnit)} per 100 g ` +
          `(${MATVARETABELLEN_TITLE}, matvare ${raw.foodId})`,
        dimension: NUTRITION_SCORE_DIMENSION,
        value: constituent.quantity,
        valueUnit: entry.valueUnit,
        valueBasis: "per_100g",
        source,
        confidence: NUTRITION_CONFIDENCE,
        retrievedAt: row.retrievedAt,
        notes: `Matvaretabellen-kildekode for verdien: ${constituent.sourceId}.`,
      }),
    );
    evidenceIds.push(evidenceId);
    attributeProvenance.push(
      AttributeProvenance.parse({
        id: `attr-mvt-${key}-${unitKey(entry.valueUnit)}`,
        subjectType: "ingredient",
        subjectId: selection.ingredientId,
        attribute: `nutrition.per100g.${entry.valueUnit}`,
        value: constituent.quantity,
        valueUnit: attributeUnitText(entry.valueUnit),
        evidenceIds: [evidenceId],
        confidence: NUTRITION_CONFIDENCE,
        createdAt: row.retrievedAt,
        notes: `Importert næringsverdi fra ${MATVARETABELLEN_TITLE} (matvare ${raw.foodId}).`,
      }),
    );
  }

  // Masse-faktatall fra porsjonsdata (ADR 0060): sett feltene OG emit bevis + AttributeProvenance,
  // slik at masse-dekningsgaten (assessMassProvenanceCoverage) ser dem som kildebelagte (Codex P2).
  // Masse-beviset holdes UTENFOR ingrediensens nærings-`evidenceIds` (de forblir de ni næringstallene),
  // men inngår i importens samlede bevis/attributter (1:1, så `length`-invarianten holder).
  const massFacts = resolvePortionMassFacts(row.portions);
  // Skje-utledet tetthet (ADR 0126): når Matvaretabellen mangler en dl-porsjon (ingen eksakt
  // volum-tetthet) OG matvaren ikke dekkes av den kuraterte FAO-aliasen, utled tetthet fra teskje-/
  // spiseskje-porsjonen. Rekkefølge: dl-porsjon > FAO > skje. Vi legger bare til skje-faktumet når
  // FAO-aliasen IKKE finnes, så FAO-tettheten (under) fortsatt har forrang for de varene den dekker.
  const hasDlDensity = massFacts.some((f) => f.field === "densityGramPerMl");
  const hasFaoAlias = NORWEGIAN_TO_FAO[normalizeName(selection.canonicalName)] !== undefined;
  if (!hasDlDensity && !hasFaoAlias) {
    const spoon = resolveSpoonDensityFact(row.portions);
    if (spoon) massFacts.push(spoon);
  }
  const portionMeasures = portionWeightsOf(massFacts);
  for (const fact of massFacts) {
    const desc = massFactDescriptor(fact);
    const massEvidenceId = `ev-mvt-${key}-${desc.key}`;
    evidence.push(
      EvidenceItem.parse({
        id: massEvidenceId,
        subjectType: "ingredient",
        subjectId: selection.ingredientId,
        claim:
          `${desc.label} ${fact.value} ${fact.attributeUnit} utledet av porsjonsmål ` +
          `(${fact.sourceMeasure}, ${MATVARETABELLEN_TITLE}, matvare ${raw.foodId}).`,
        source,
        confidence: NUTRITION_CONFIDENCE,
        retrievedAt: row.retrievedAt,
        notes: `Masse-faktatall for enhetsomregning (ikke et næringstall).`,
      }),
    );
    attributeProvenance.push(
      AttributeProvenance.parse({
        id: `attr-mvt-${key}-${desc.key}`,
        subjectType: "ingredient",
        subjectId: selection.ingredientId,
        attribute: desc.attribute,
        value: fact.value,
        valueUnit: fact.attributeUnit,
        evidenceIds: [massEvidenceId],
        confidence: NUTRITION_CONFIDENCE,
        createdAt: row.retrievedAt,
        notes: `Utledet av porsjonsmål (${fact.sourceMeasure}) fra ${MATVARETABELLEN_TITLE} (matvare ${raw.foodId}).`,
      }),
    );
  }

  // FAO-tetthet (fallback, ADR 0083/0084): når Matvaretabellen mangler tetthet og varen er i den
  // kuraterte norsk→FAO-aliasen, settes tetthetsVERDIEN fra FAO/INFOODS, slik at ts/ss/ml-linjer med
  // krydder/pulver får masse og g↔ml-konvertering. Kun verdien settes her – kilde-renheten i
  // Matvaretabellen-importen bevares (ingen FAO-bevis smugles inn i bunten). Provenansen re-utledes
  // deterministisk fra navnet i web-laget (`ingredient-mass-provenance`, ADR 0084). Bare ved entydig rad.
  if (portionMeasures.densityGramPerMl === undefined) {
    const density = faoSourcedDensityFor(
      selection.canonicalName,
      selection.ingredientId,
    )?.densityGramPerMl;
    if (density !== undefined) portionMeasures.densityGramPerMl = density;
  }

  const ingredient = Ingredient.parse({
    id: selection.ingredientId,
    canonicalName: selection.canonicalName,
    slug: selection.slug,
    category: selection.category,
    // Brukerrettet beskrivelse: ren kildehenvisning uten interne utvalgs-/reviewnotater.
    // Utvalgs-begrunnelsen (`selection.rationale`) er intern og holdes utenfor description;
    // den er fortsatt tilgjengelig via selection-fixturene for admin-/dev-flater.
    description:
      `Næringsverdier fra ${MATVARETABELLEN_TITLE} (matvarekode ${raw.foodId}: ` +
      `«${raw.foodName}»), oppgitt per 100 g.`,
    ...portionMeasures,
    // Spiselig andel (issue #645). Sporbar til matvaren og kildekoden i den versjonerte tabellen.
    edibleFraction: soldEdibleFractionByFoodId.get(raw.foodId),
    cookedForm: cookedFormFor(raw.foodId),
    evidenceIds,
    status: "needs_review",
    isExampleData: false,
    createdAt: row.retrievedAt,
    updatedAt: row.retrievedAt,
  });

  return { selection, ingredient, evidence, attributeProvenance };
}

export interface MatvaretabellenImport {
  rows: RowImport[];
  ingredients: Ingredient[];
  evidence: EvidenceItem[];
  attributeProvenance: AttributeProvenance[];
}

/** Mapper hele test-snapshotet til validerte domeneobjekter. Kaster ved manglende mapping/enhetsavvik. */
export function mapSnapshotToImport(snapshot: Snapshot): MatvaretabellenImport {
  const rows = snapshot.rows.map(mapRow);
  return {
    rows,
    ingredients: rows.map((r) => r.ingredient),
    evidence: rows.flatMap((r) => r.evidence),
    attributeProvenance: rows.flatMap((r) => r.attributeProvenance),
  };
}
