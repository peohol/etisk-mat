import {
  ingredientFormOf,
  ingredientNameInForm,
  type Ingredient,
  type IngredientCategory,
} from "@etisk-mat/domain";
import { computeSnapshotHash } from "./snapshotHash";
import { OPTIONAL_CONSTITUENT_IDS, REQUIRED_CONSTITUENT_IDS } from "./nutrientMapping";
import { RawFood, SnapshotRow, type RawConstituent, type RawPortion } from "./rawSchema";
import type { IngredientSelection } from "./mapFood";
import type { ApiFood } from "./api";

/**
 * REN mapping fra en API-matvare til en snapshot-rad + et forslag til ingrediens-mapping (ADR 0073).
 * Ingen nettverk. Gjenbruker buildSnapshot-logikken: behold KUN de mappede konstituentene (sortert),
 * valider mot RawFood, og beregn den reproduserbare snapshotHash-en. Porsjonsdata tas med (masse).
 */

/** En API-/fil-konstituent slik vi leser den (felter er valgfrie i kilden). */
export interface InputConstituentLike {
  readonly nutrientId: string;
  readonly sourceId?: string;
  readonly quantity?: number;
  readonly unit?: string;
}

/**
 * Velger konstituentene snapshotet skal lagre: ALLE påkrevde makroer (kaster hvis en mangler) pluss
 * de VALGFRIE (tilsatt sukker + mikronæring) som faktisk finnes med en tallverdi. Valgfrie som mangler
 * hoppes over (aldri antatt 0, ADR 0100). Sortert på nutrientId for reproduserbar hash. Delt av
 * `buildSnapshot` og `buildAcquiredRow` så de aldri kommer i utakt.
 */
export function buildSnapshotConstituents(
  constituents: readonly InputConstituentLike[],
  foodLabel: string,
): RawConstituent[] {
  const out: RawConstituent[] = [];
  for (const nutrientId of REQUIRED_CONSTITUENT_IDS) {
    const match = constituents.find((c) => c.nutrientId === nutrientId);
    if (
      match === undefined ||
      match.quantity === undefined ||
      match.unit === undefined ||
      match.sourceId === undefined
    ) {
      throw new Error(`Matvare ${foodLabel} mangler en brukbar konstituent "${nutrientId}".`);
    }
    out.push({ nutrientId, sourceId: match.sourceId, quantity: match.quantity, unit: match.unit });
  }
  for (const nutrientId of OPTIONAL_CONSTITUENT_IDS) {
    const match = constituents.find((c) => c.nutrientId === nutrientId);
    if (
      match === undefined ||
      match.quantity === undefined ||
      match.unit === undefined ||
      match.sourceId === undefined
    ) {
      continue; // valgfri konstituent uten verdi – hopp over (aldri antatt 0)
    }
    out.push({ nutrientId, sourceId: match.sourceId, quantity: match.quantity, unit: match.unit });
  }
  return out.sort((a, b) => a.nutrientId.localeCompare(b.nutrientId));
}

/** Bygger en validert SnapshotRow fra en API-matvare. Kaster hvis en PÅKREVD konstituent mangler. */
export function buildAcquiredRow(food: ApiFood, retrievedAt: string): SnapshotRow {
  const constituents = buildSnapshotConstituents(
    food.constituents,
    `${food.foodId} («${food.foodName}»)`,
  );

  const raw = RawFood.parse({
    foodId: food.foodId,
    foodName: food.foodName,
    foodGroupId: food.foodGroupId,
    energy: food.energy,
    calories: food.calories,
    constituents,
  });

  const portions: RawPortion[] = (food.portions ?? []).map((p) => ({
    portionName: p.portionName,
    portionUnit: p.portionUnit,
    quantity: p.quantity,
    unit: p.unit,
  }));

  return SnapshotRow.parse({
    retrievedAt,
    snapshotHash: computeSnapshotHash(raw),
    raw,
    ...(portions.length > 0 ? { portions } : {}),
  });
}

/**
 * Matvaregruppe i Matvaretabellen → ingredienskategori. Undergruppen («13.1») går foran hovedgruppen.
 *
 * Kategorien styrer matgruppe-delen av helseskåren, så bare grupper som er ensartede, står her. Resten
 * blir «annet» (nøytralt) til en agent har vurdert varen (#674). Det gjelder blant annet
 * grønnsaksprodukter (6.6, ketchup), fruktprodukter (13.3, syltetøy), frø (14.1, som også har quinoa),
 * nøtteprodukter (14.3), poteter (15, som kostrådene holder utenfor grønnsakene), sukker (7),
 * drikke (9) og diverse (10).
 */
const FOOD_GROUP_CATEGORY: Readonly<Record<string, IngredientCategory>> = {
  "01": "meieri",
  "02": "egg",
  "03": "kjøtt",
  "04": "fisk_skalldyr",
  "05": "korn",
  "06.2": "grønnsak",
  "08": "fett_olje",
  "10.11": "sauser_smakstilsetninger",
  "12": "belgfrukt",
  "13.1": "frukt",
  "13.2": "frukt",
  "14.2": "nøtter_frø",
  "16": "krydder_urter",
};

/**
 * Varene i en ellers ensartet gruppe som er noe annet enn resten (#1112). Mel følger råvaren, og smør og
 * ghee er meieri selv om de ligger blant spisefettet. Vegetabilsk ghee er planteolje.
 */
const FOOD_NAME_CATEGORY: Readonly<
  Record<string, ReadonlyArray<readonly [RegExp, IngredientCategory]>>
> = {
  "05.1": [
    [/^(?:kikert|linse|bønne|erte|soya|lupin)mel\b/, "belgfrukt"],
    [/^(?:mandel|kokos)mel\b/, "nøtter_frø"],
    [/^potetmel\b/, "annet"],
  ],
  "08.1": [[/^(?:smør|ghee)\b(?!.*vegetabilsk)/, "meieri"]],
};

/**
 * Utleder kategori fra matvaregruppen. Matvaretabellen oppgir gruppen både som «6.2» og «06.2», så
 * hovedgruppen null-paddes til to sifre. Ukjente og blandede grupper gir «annet» (krever vurdering).
 */
export function inferCategory(food: Pick<ApiFood, "foodGroupId" | "foodName">): IngredientCategory {
  const [main = "", sub] = food.foodGroupId.split(".");
  const mainGroup = main.padStart(2, "0");
  const name = food.foodName.toLowerCase().normalize("NFC");
  const named = FOOD_NAME_CATEGORY[`${mainGroup}.${sub}`]?.find(([pattern]) => pattern.test(name));
  if (named) return named[1];
  return FOOD_GROUP_CATEGORY[`${mainGroup}.${sub}`] ?? FOOD_GROUP_CATEGORY[mainGroup] ?? "annet";
}

/** Lager en gyldig slug (a–z0–9 + bindestrek) fra et norsk navn (translittererer æ/ø/å m.m.). */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFC")
    .replace(/æ/g, "ae")
    .replace(/ø/g, "o")
    .replace(/å/g, "a")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Alle Matvaretabellen-kildekoder en snapshot-rad bruker (energi + kalorier + konstituenter), sortert. */
export function rowSourceIds(row: SnapshotRow): string[] {
  const ids = new Set<string>([row.raw.energy.sourceId, row.raw.calories.sourceId]);
  for (const constituent of row.raw.constituents) ids.add(constituent.sourceId);
  return [...ids].sort();
}

/**
 * Slår beskrivelsene for radens kildekoder inn i `_meta.sourceCodes` (ADR 0073). Eksisterende koder
 * beholdes uendret (og i rekkefølge); nye koder legges til bakerst med beskrivelse fra `descriptions`.
 * KASTER hvis en ny kode mangler beskrivelse – da ville provenansen fått hull (Codex P2), og vi
 * heller avbryter enn å skrive en rad med ubeskrevet kilde.
 */
export function mergeSourceCodes(
  existing: Readonly<Record<string, string>>,
  row: SnapshotRow,
  descriptions: ReadonlyMap<string, string>,
): Record<string, string> {
  const merged: Record<string, string> = { ...existing };
  for (const id of rowSourceIds(row)) {
    if (id in merged) continue;
    const description = descriptions.get(id);
    if (description === undefined || description.length === 0) {
      throw new Error(
        `Matvaretabellen-kildekode «${id}» mangler beskrivelse i sources.json – avbryter for å ` +
          "unngå hull i provenansen (_meta.sourceCodes).",
      );
    }
    merged[id] = description;
  }
  return merged;
}

/**
 * Tilstands-/opprinnelses-deskriptorer som IKKE gjør en matvare til en egen ingrediens (Codex P2 på
 * ADR 0153): «Gulrot, importert, rå» er fortsatt gulrot – kolliderer den med `ing-mvt-gulrot`, skal
 * den til review, ikke bli en egen `ing-mvt-gulrot-importert`. Kun segmenter utenfor denne lista
 * (ekte varietet-/sortsnavn som «cayenne») kvalifiserer for slug-disambiguering.
 */
const NON_DISTINCT_VARIANT_SEGMENTS = new Set([
  "norsk",
  "importert",
  "utenlandsk",
  "rå",
  "kokt",
  "stekt",
  "bakt",
  "grillet",
  "fersk",
  "frisk",
  "fryst",
  "frossen",
  "tørket",
  "tørr",
  "tørre",
  "hermetisk",
  "økologisk",
  "saltet",
  "røkt",
  "uspesifisert",
  "pasteurisert",
  "upasteurisert",
]);

/**
 * Er matvarens andre komma-segment et ekte variant-/sortsnavn (→ kandidat for disambiguering), og
 * ikke bare en tilstands-/opprinnelses-deskriptor? Ren funksjon; `undefined`-segment gir `false`.
 */
export function isDistinctVariantSegment(segment: string | undefined): boolean {
  if (segment === undefined) return false;
  const normalized = segment.trim().toLowerCase();
  return normalized.length > 0 && !NON_DISTINCT_VARIANT_SEGMENTS.has(normalized);
}

export interface ProposeSelectionOptions {
  /** Overstyr utledet kategori (review). */
  category?: IngredientCategory;
  /**
   * Bruk de TO første komma-segmentene som basisnavn (ADR 0153, Fase A-funn #5): «Pepper, cayenne,
   * rød» → slug «pepper-cayenne»/navn «Pepper, cayenne». Brukes som andre forsøk når det rene
   * basisnavnet kolliderer med en eksisterende mapping (f.eks. «pepper»), slik at varianten kan
   * hentes som egen ingrediens i stedet for å avvises.
   */
  disambiguate?: boolean;
  /** Bruk dette navnet i stedet for basisnavnet, f.eks. «Tørket basilikum» (`nameInOwnForm`). */
  canonicalName?: string;
}

/**
 * Navnet på en tørket urt eller en hermetisk vare når råvaren alt er en egen ingrediens: «Basilikum, tørket» →
 * «Tørket basilikum» (#887), «Mais, hermetisk» → «Hermetisk mais» (#913). «Tørket» gjelder bare urter og
 * krydder: for andre varer er det en tilstand som skal vurderes.
 */
export function nameInOwnForm(
  food: Pick<ApiFood, "foodName">,
  category: IngredientCategory,
): string | undefined {
  const [base, state] = food.foodName.split(",").map((segment) => segment.trim());
  const form = ingredientFormOf(state);
  if (!base || form === undefined) return undefined;
  if (form === "dried" && category !== "krydder_urter") return undefined;
  return ingredientNameInForm(base, form);
}

/**
 * Finner en eksisterende mapping som kolliderer med et forslag på `ingredientId` ELLER `slug`
 * (begge avledes av basisnavnet). Brukes til å avvise at to Matvaretabellen-varianter av samme
 * basisvare (f.eks. «Gulrot, norsk, rå» og «Gulrot, importert, rå») begge mapper til
 * `ing-mvt-gulrot` – det ville gitt to `Ingredient` med samme primær-id (Codex P2). Returnerer den
 * kolliderende oppføringen, eller `undefined`. Oppføringer med samme `foodId` regnes ikke som
 * kollisjon (det er samme matvare og fanges av foodId-sjekken).
 */
export function findSelectionCollision(
  proposed: IngredientSelection,
  existing: readonly IngredientSelection[],
): IngredientSelection | undefined {
  return existing.find(
    (s) =>
      s.foodId !== proposed.foodId &&
      (s.ingredientId === proposed.ingredientId || s.slug === proposed.slug),
  );
}

/** En ingrediens som finnes utenfor Matvaretabellen-korpuset: et utkast i fil-pipelinen. */
export type PipelineIngredient = Pick<Ingredient, "id" | "slug">;

/** Slugen uten skille mellom ordene, så «kylling-filet» og «kyllingfilet» er samme navn. */
const compactSlug = (slug: string): string => slug.replaceAll("-", "");

/** Pipeline-utkastet som alt har dette navnet, eller `undefined`. Slugen er unik i databasen. */
export function findPipelineIngredient<T extends PipelineIngredient>(
  slug: string,
  ingredients: readonly T[],
): T | undefined {
  return ingredients.find((ingredient) => compactSlug(ingredient.slug) === compactSlug(slug));
}

/**
 * Foreslår en ingrediens-mapping fra en API-matvare. Bruker BASISNAVNET (delen før komma, f.eks.
 * «Gulrot» fra «Gulrot, norsk, rå»). Mappingen er kvalitetsgaten – derfor merkes rationale med at
 * den er auto-hentet og bør reviewes (ingrediensen får uansett status `needs_review` ved import).
 */
export function proposeSelection(
  food: ApiFood,
  options: ProposeSelectionOptions = {},
): IngredientSelection {
  const segments = food.foodName
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  const baseName =
    options.canonicalName ??
    (options.disambiguate
      ? segments.slice(0, 2).join(", ")
      : (segments[0] ?? food.foodName.trim()));
  const slug = slugify(baseName);
  if (slug.length === 0) {
    throw new Error(`Kan ikke utlede slug fra matvarenavn «${food.foodName}».`);
  }
  const canonicalName = baseName.charAt(0).toUpperCase() + baseName.slice(1);
  const category = options.category ?? inferCategory(food);
  const categorySource = options.category ? "valgt manuelt" : "utledet av matvaregruppe";
  return {
    foodId: food.foodId,
    ingredientId: `ing-mvt-${slug}`,
    slug,
    canonicalName,
    category,
    rationale:
      `Auto-hentet fra Matvaretabellen («${food.foodName}», matvarekode ${food.foodId}). ` +
      `Kategori ${categorySource} – mapping bør reviewes.`,
  };
}
