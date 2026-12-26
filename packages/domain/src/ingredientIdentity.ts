/**
 * Én ingrediensidentitet (#608). Hver ingrediens har ÉN id som gjelder overalt: fil-id-en fra korpuset
 * eller pipeline-utkastet (`ing-mvt-dill`, `ing-yoghurt`). Databasens UUID er en lagringsdetalj, avledet
 * deterministisk av fil-id-en (ADR 0025/0049), og skal ikke brukes i grensesnitt, agent-API, hull,
 * oppgaver, overlegg eller skåring. Modulen er eneste sted id-er oversettes; alt annet kaller den.
 *
 * Oversettelsen gjettes aldri: en UUID gir en fil-id bare når fil-id-en faktisk avledes til den UUID-en.
 * En ingrediens uten kjent fil-id beholder UUID-en som sin identitet.
 */
export interface IngredientIdentity {
  /** Alle kjente fil-id-er. */
  readonly fileIds: readonly string[];
  /** Den ene id-en ingrediensen har, uansett om den oppgis som fil-id, eldre id eller database-UUID. */
  canonicalId(id: string): string;
  /** Som `canonicalId`, men kan også kjenne igjen en ny databaserad på slug (verifisert mot UUID-en). */
  canonicalIdForRow(row: { id: string; slug: string }): string;
  /** Id-en ingrediensen er lagret under i databasen (`ingredients.id`). */
  databaseId(id: string): string;
}

export function createIngredientIdentity(input: {
  /** Fil-id-ene til kjente ingredienser (korpus, pipeline-utkast, beslutninger). */
  fileIds: Iterable<string>;
  /** Deterministisk fil-id → UUID (`createFixtureIdToUuidMapper`). En UUID returneres uendret. */
  toDatabaseId: (fileId: string) => string;
  /** Eldre id-er for samme ingrediens → gjeldende fil-id. */
  synonyms?: Readonly<Record<string, string>>;
}): IngredientIdentity {
  const { toDatabaseId, synonyms = {} } = input;
  // En «fil-id» som selv er en UUID (eldre beslutninger) sier ingenting om fil-id-en.
  const fileIds = [...new Set(input.fileIds)].filter((id) => toDatabaseId(id) !== id);
  const fileIdByDatabaseId = new Map(fileIds.map((id) => [toDatabaseId(id), id]));
  for (const [synonym, fileId] of Object.entries(synonyms)) {
    fileIdByDatabaseId.set(toDatabaseId(synonym), fileId);
  }
  const canonicalId = (id: string) =>
    Object.hasOwn(synonyms, id) ? synonyms[id]! : (fileIdByDatabaseId.get(id) ?? id);

  return {
    fileIds,
    canonicalId,
    canonicalIdForRow({ id, slug }) {
      const known = canonicalId(id);
      if (known !== id) return known;
      return (
        [`ing-mvt-${slug}`, `ing-${slug}`].find(
          (candidate) => candidate !== id && toDatabaseId(candidate) === id,
        ) ?? id
      );
    },
    databaseId: (id) => toDatabaseId(canonicalId(id)),
  };
}

/** Rader som bærer ingrediens-id-en i feltet `ingredientId`. */
export function canonicalizeIngredientRows<T extends { ingredientId: string }>(
  rows: readonly T[],
  identity: Pick<IngredientIdentity, "canonicalId">,
  /** Hva som gjør to rader for samme ingrediens til den samme raden (f.eks. dimensjonen). */
  discriminator: (row: T) => string = () => "",
): T[] {
  return canonicalizeRows(rows, identity, {
    idOf: (row) => row.ingredientId,
    withId: (row, ingredientId) => ({ ...row, ingredientId }),
    discriminator,
  });
}

/**
 * Leser lagrede rader på den ene ingrediens-id-en. Eldre rader kan være lagret på databasens UUID; de
 * gjelder den samme ingrediensen. Finnes det rader både på fil-id-en og på UUID-en, vinner fil-id-en
 * (og UUID-radene for samme ingrediens og `discriminator` faller bort), så ingenting telles to ganger.
 */
export function canonicalizeRows<T>(
  rows: readonly T[],
  identity: Pick<IngredientIdentity, "canonicalId">,
  accessors: {
    idOf: (row: T) => string;
    withId: (row: T, id: string) => T;
    discriminator?: (row: T) => string;
  },
): T[] {
  const { idOf, withId, discriminator = () => "" } = accessors;
  const keyOf = (row: T, id: string) => `${id}\u0000${discriminator(row)}`;
  const onCanonicalId = new Set(
    rows
      .filter((row) => identity.canonicalId(idOf(row)) === idOf(row))
      .map((row) => keyOf(row, idOf(row))),
  );
  return rows.flatMap((row) => {
    const id = idOf(row);
    const canonical = identity.canonicalId(id);
    if (canonical === id) return [row];
    return onCanonicalId.has(keyOf(row, canonical)) ? [] : [withId(row, canonical)];
  });
}
