import type { Ingredient, IngredientReviewDecision } from "@etisk-mat/domain";

/**
 * Deterministisk dedup for nye ingredienser (ADR 0180, adminavvikling trinn B).
 *
 * Agenten velger om et pipeline-utkast skal slås sammen med en eksisterende ingrediens, legges til som
 * alias eller opprettes som ny. Koden avgjør selv hva som er et duplikat: navn, slug og aliaser
 * normaliseres til en nøkkel (små bokstaver, æ/ø/å translitterert, aksenter og tegnsetting fjernet,
 * ordene sortert). Finnes nøkkelen fra før, kan utkastet ikke opprettes som nytt. Nære treff (stavefeil,
 * sammenskrevne ord, ord som inngår i et lengre navn) vises som kandidater for agenten og kontrolløren,
 * men stopper ingenting alene – det er en faglig vurdering.
 *
 * Alt her er rene funksjoner uten I/O, så reglene kan testes uten database.
 */

/** Ordene i et navn, normalisert likt for alle kilder (navn, slug, alias). */
export function dedupTokens(text: string): string[] {
  const folded = text
    .normalize("NFKC")
    .toLocaleLowerCase("nb-NO")
    .replace(/æ/g, "ae")
    .replace(/ø/g, "o")
    .replace(/å/g, "a")
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "");
  return folded.split(/[^a-z0-9]+/).filter((token) => token.length > 0);
}

/** Dedup-nøkkelen: unike ord, sortert, så «løk, rød» og «rød løk» er det samme navnet. */
export function dedupKey(text: string): string {
  return [...new Set(dedupTokens(text))].sort().join(" ");
}

/** Ordene skrevet sammen («pak choi» = «pakchoi»). */
function compactKey(text: string): string {
  return dedupTokens(text).join("");
}

/**
 * Samme navn for dedup: lik nøkkel (samme ord i vilkårlig rekkefølge) eller samme ord skrevet
 * sammen/delt («rød løk» = «rødløk»). Dette er regelen som gjør `create_new` ulovlig.
 */
export function sameName(a: string, b: string): boolean {
  const keyA = dedupKey(a);
  if (keyA === "") return false;
  return keyA === dedupKey(b) || compactKey(a) === compactKey(b);
}

function levenshtein(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const value = Math.min(
        (previous[j] ?? 0) + 1,
        (current[j - 1] ?? 0) + 1,
        (previous[j - 1] ?? 0) + cost,
      );
      current.push(value);
      rowMin = Math.min(rowMin, value);
    }
    if (rowMin > max) return max + 1;
    previous = current;
  }
  return previous[b.length] ?? max + 1;
}

/** Hvor like to navn er (0–1), med grunnen. Bare for å rangere kandidater, aldri for å avgjøre. */
export function nameSimilarity(a: string, b: string): { score: number; why: string } | null {
  const keyA = dedupKey(a);
  const keyB = dedupKey(b);
  if (keyA === "" || keyB === "") return null;
  if (sameName(a, b)) return { score: 1, why: "samme navn" };
  const compactA = compactKey(a);
  const compactB = compactKey(b);
  if (Math.min(compactA.length, compactB.length) >= 5 && levenshtein(compactA, compactB, 2) <= 2) {
    return { score: 0.85, why: "nesten lik stavemåte" };
  }
  const tokensA = dedupTokens(a);
  const tokensB = dedupTokens(b);
  const covers = (from: string[], into: string[]) =>
    from.every((token) =>
      into.some(
        (other) =>
          other === token ||
          (token.length >= 4 && other.includes(token)) ||
          // Sammensatte ord: «rødløk» slutter på «løk», «kyllingfilet» starter med «kylling».
          (token.length >= 3 && (other.endsWith(token) || other.startsWith(token))),
      ),
    );
  if (covers(tokensA, tokensB) || covers(tokensB, tokensA)) {
    return { score: 0.7, why: "det ene navnet inngår i det andre" };
  }
  const shared = tokensA.some((token) =>
    tokensB.some(
      (other) =>
        token.length >= 4 &&
        other.length >= 4 &&
        (token === other || token.startsWith(other) || other.startsWith(token)),
    ),
  );
  return shared ? { score: 0.5, why: "deler et ord" } : null;
}

/** Hvor en ingrediens står i dedup-sammenheng. */
export type IngredientRole =
  /** I det kanoniske korpuset (Matvaretabellen-importen): gyldig mål for sammenslåing og alias. */
  | "corpus"
  /** Pipeline-utkast godkjent som ny ingrediens: gyldig mål. */
  | "approved_draft"
  /** Pipeline-utkast uten beslutning: venter på vurdering. */
  | "pending_draft"
  /** Pipeline-utkast som er slått sammen eller avvist: ikke et mål. */
  | "retired_draft"
  /** Annen ingrediens i databasen: teller som eksisterende ved dedup, men er ikke et mål ennå. */
  | "other";

export interface IndexedIngredient {
  /** Lagrings-id (UUID i databasen). */
  id: string;
  /** Id-en beslutningene og fil-køen bruker (f.eks. `ing-mvt-gulrot` eller `ing-kylling`). */
  fixtureId: string;
  slug: string;
  name: string;
  category: string;
  description: string | null;
  role: IngredientRole;
  aliases: string[];
  decision: IngredientReviewDecision | null;
}

/** En ventende `create_new`-avgjørelse fra en annen agent (kontrollen er ikke ferdig ennå). */
export interface PendingProposal {
  taskId: string;
  /** Når forslaget ble lagt i kø; avgjør hvilket av to samtidige forslag som vinner. */
  createdAt: string;
  ingredientId: string;
  choice: NewIngredientChoice;
  name: string;
  alias: string | null;
}

/** Om forslag `a` kom før `b` (tidspunkt, deretter id): en total, deterministisk rekkefølge. */
export function isEarlier(a: PendingProposal, b: PendingProposal): boolean {
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt;
  return a.taskId < b.taskId;
}

export const NEW_INGREDIENT_CHOICES = ["merge", "alias", "create_new"] as const;
export type NewIngredientChoice = (typeof NEW_INGREDIENT_CHOICES)[number];

export interface IngredientIndex {
  entries: IndexedIngredient[];
  byLookup: Map<string, IndexedIngredient>;
}

const isTarget = (entry: IndexedIngredient) =>
  entry.role === "corpus" || entry.role === "approved_draft";
const countsAsExisting = (entry: IndexedIngredient) => isTarget(entry) || entry.role === "other";

/**
 * Bygger oversikten over ingredienser med rolle og fil-id. `mapId` er samme deterministiske
 * fil-id → UUID-mapping som seedene bruker (ADR 0025), så en databaserad kan knyttes til fil-id-en
 * beslutningene og fil-køen bruker.
 */
export function buildIngredientIndex(input: {
  ingredients: readonly Ingredient[];
  aliases: ReadonlyArray<{ ingredientId: string; alias: string }>;
  decisions: readonly IngredientReviewDecision[];
  corpusIds: readonly string[];
  mapId: (fixtureId: string) => string;
}): IngredientIndex {
  const corpus = new Set(input.corpusIds);
  const knownFixtureIds = new Set<string>([
    ...input.corpusIds,
    ...input.decisions.map((decision) => decision.ingredientId),
    ...input.ingredients.map((ingredient) => `ing-${ingredient.slug}`),
  ]);
  const fixtureByStorageId = new Map<string, string>();
  for (const fixtureId of knownFixtureIds) {
    // Korpus-id-er vinner over avledede utkast-id-er når begge peker på samme rad.
    const storageId = input.mapId(fixtureId);
    if (!fixtureByStorageId.has(storageId) || corpus.has(fixtureId)) {
      fixtureByStorageId.set(storageId, fixtureId);
    }
  }
  const decisionById = new Map(
    input.decisions.map((decision) => [decision.ingredientId, decision]),
  );
  const aliasesById = new Map<string, string[]>();
  for (const { ingredientId, alias } of input.aliases) {
    aliasesById.set(ingredientId, [...(aliasesById.get(ingredientId) ?? []), alias]);
  }

  const entries = input.ingredients.map((ingredient): IndexedIngredient => {
    const fixtureId = fixtureByStorageId.get(ingredient.id) ?? ingredient.id;
    const decision = decisionById.get(fixtureId) ?? decisionById.get(ingredient.id) ?? null;
    let role: IngredientRole;
    if (corpus.has(fixtureId)) role = "corpus";
    else if (ingredient.status !== "draft") role = "other";
    else if (!decision) role = "pending_draft";
    else role = decision.decision === "approved_new" ? "approved_draft" : "retired_draft";
    return {
      id: ingredient.id,
      fixtureId,
      slug: ingredient.slug,
      name: ingredient.canonicalName,
      category: ingredient.category,
      description: ingredient.description ?? null,
      role,
      aliases: aliasesById.get(ingredient.id) ?? [],
      decision,
    };
  });

  const byLookup = new Map<string, IndexedIngredient>();
  for (const entry of entries) {
    for (const key of [entry.id, entry.fixtureId, entry.slug]) {
      if (!byLookup.has(key)) byLookup.set(key, entry);
    }
  }
  return { entries, byLookup };
}

/** Alle navn en ingrediens er kjent under (navn, slug som ord, aliaser). */
function knownNames(entry: IndexedIngredient): string[] {
  return [entry.name, entry.slug.replace(/-/g, " "), ...entry.aliases];
}

export interface CandidateMatch {
  id: string;
  fixtureId: string;
  slug: string;
  name: string;
  category: string;
  aliases: string[];
  /** Om den kan brukes som mål for merge/alias. */
  canBeTarget: boolean;
  score: number;
  why: string;
  matchedName: string;
}

function presentCandidate(
  entry: IndexedIngredient,
  match: { score: number; why: string },
  matchedName: string,
): CandidateMatch {
  return {
    id: entry.id,
    fixtureId: entry.fixtureId,
    slug: entry.slug,
    name: entry.name,
    category: entry.category,
    aliases: entry.aliases,
    canBeTarget: isTarget(entry),
    score: match.score,
    why: match.why,
    matchedName,
  };
}

/** Eksisterende ingredienser som heter det samme (nøkkellikhet) – disse gjør `create_new` ulovlig. */
export function exactMatches(
  index: IngredientIndex,
  name: string,
  excludeId?: string,
): CandidateMatch[] {
  return index.entries
    .filter((entry) => entry.id !== excludeId && countsAsExisting(entry))
    .flatMap((entry) => {
      const hit = knownNames(entry).find((known) => sameName(name, known));
      return hit ? [presentCandidate(entry, { score: 1, why: "samme navn" }, hit)] : [];
    });
}

/** Nære treff, rangert. Bare for vurdering: de stopper ingenting alene. */
export function nearMatches(
  index: IngredientIndex,
  name: string,
  options: { excludeId?: string; limit?: number } = {},
): CandidateMatch[] {
  const limit = options.limit ?? 8;
  const results: CandidateMatch[] = [];
  for (const entry of index.entries) {
    if (entry.id === options.excludeId || !countsAsExisting(entry)) continue;
    let best: { score: number; why: string; matchedName: string } | null = null;
    for (const known of knownNames(entry)) {
      const match = nameSimilarity(name, known);
      if (match && (!best || match.score > best.score)) best = { ...match, matchedName: known };
    }
    if (best && best.score < 1) results.push(presentCandidate(entry, best, best.matchedName));
  }
  return results
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, "nb"))
    .slice(0, limit);
}

export type ChoiceRejection =
  | "not_pending"
  | "target_required"
  | "target_not_allowed"
  | "invalid_target"
  | "duplicate_exists"
  | "duplicate_pending"
  | "alias_known"
  | "alias_taken";

export type ChoiceCheck =
  | {
      ok: true;
      decision: "approved_new" | "matched_existing";
      target: IndexedIngredient | null;
      alias: string | null;
    }
  | { ok: false; code: ChoiceRejection; message: string; matches?: CandidateMatch[] };

/**
 * Den deterministiske porten for et valg. Kjøres både når agenten avgjør og når kontrolløren godkjenner
 * (tilstanden kan ha endret seg imellom).
 *
 * - `create_new`: ulovlig hvis navnet (nøkkelen) finnes på en eksisterende ingrediens eller i en annen
 *   ventende `create_new`/alias-avgjørelse.
 * - `merge`/`alias`: målet må være i korpuset eller et utkast godkjent som nytt, og ikke utkastet selv.
 * - `alias`: aliaset kan ikke allerede være et kjent navn for målet (da er det `merge`), og ikke tilhøre
 *   en annen ingrediens.
 */
export function checkChoice(
  index: IngredientIndex,
  draft: IndexedIngredient,
  choice: { choice: NewIngredientChoice; target?: string; alias?: string },
  pending: readonly PendingProposal[],
): ChoiceCheck {
  if (draft.role !== "pending_draft") {
    return {
      ok: false,
      code: "not_pending",
      message: draft.decision
        ? "Utkastet er allerede vurdert, så det er ingenting å avgjøre."
        : "Dette er ikke et nytt ingrediensutkast som venter på vurdering.",
    };
  }
  const others = pending.filter((proposal) => proposal.ingredientId !== draft.id);

  if (choice.choice === "create_new") {
    if (choice.target) {
      return {
        ok: false,
        code: "target_not_allowed",
        message:
          "create_new tar ikke et mål. Bruk merge eller alias for å koble til en eksisterende.",
      };
    }
    const exact = exactMatches(index, draft.name, draft.id);
    if (exact.length > 0) {
      return {
        ok: false,
        code: "duplicate_exists",
        message: `«${draft.name}» finnes allerede (${exact.map((m) => m.name).join(", ")}). Velg merge eller alias i stedet.`,
        matches: exact,
      };
    }
    const clash = others.find(
      (proposal) =>
        (proposal.choice === "create_new" && sameName(proposal.name, draft.name)) ||
        (proposal.alias !== null && sameName(proposal.alias, draft.name)),
    );
    if (clash) {
      return {
        ok: false,
        code: "duplicate_pending",
        message:
          "En annen agent har nettopp foreslått det samme navnet, og forslaget venter på kontroll. Gi fra deg oppgaven med release_task (out_of_time) og ta den igjen senere, så kan du koble den til den nye ingrediensen.",
      };
    }
    return { ok: true, decision: "approved_new", target: null, alias: null };
  }

  if (!choice.target) {
    return {
      ok: false,
      code: "target_required",
      message: "merge og alias krever et mål (id eller slug til en eksisterende ingrediens).",
    };
  }
  const target = index.byLookup.get(choice.target);
  if (!target || target.id === draft.id || !isTarget(target)) {
    return {
      ok: false,
      code: "invalid_target",
      message:
        "Målet må være en eksisterende, godkjent ingrediens (ikke et annet utkast som venter). Bruk new_ingredient_candidates for gyldige mål (canBeTarget).",
    };
  }
  if (choice.choice === "merge") {
    return { ok: true, decision: "matched_existing", target, alias: null };
  }

  const alias = (choice.alias ?? draft.name).trim();
  if (knownNames(target).some((known) => sameName(alias, known))) {
    return {
      ok: false,
      code: "alias_known",
      message: `«${alias}» er allerede et kjent navn for ${target.name}. Velg merge (ingen ny alias trengs).`,
    };
  }
  const owners = exactMatches(index, alias, draft.id).filter((match) => match.id !== target.id);
  const pendingOwner = others.find(
    (proposal) =>
      (proposal.alias !== null && sameName(proposal.alias, alias)) ||
      (proposal.choice === "create_new" && sameName(proposal.name, alias)),
  );
  if (owners.length > 0 || pendingOwner) {
    return {
      ok: false,
      code: "alias_taken",
      message:
        owners.length > 0
          ? `«${alias}» er allerede navnet på en annen ingrediens (${owners.map((m) => m.name).join(", ")}).`
          : `«${alias}» venter allerede på kontroll i et annet forslag.`,
      ...(owners.length > 0 ? { matches: owners } : {}),
    };
  }
  return { ok: true, decision: "matched_existing", target, alias };
}
