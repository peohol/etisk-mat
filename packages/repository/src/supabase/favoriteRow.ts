import { Favorite } from "@etisk-mat/domain";

/** Rad i `favorites`-tabellen (snake_case). */
export interface FavoriteRow {
  id: string;
  user_id: string;
  kind: string;
  subject_id: string;
  created_at: string;
}

/** Lagringsuavhengig port for `favorites`. */
export interface FavoriteRowStore {
  insert(row: FavoriteRow): Promise<void>;
  selectById(id: string): Promise<FavoriteRow | null>;
  selectByUser(userId: string): Promise<FavoriteRow[]>;
  selectAll(): Promise<FavoriteRow[]>;
  deleteById(id: string): Promise<boolean>;
}

/** Mapper en validert Favorite til en databaserad. */
export function toFavoriteRow(favorite: Favorite): FavoriteRow {
  return {
    id: favorite.id,
    user_id: favorite.userId,
    kind: favorite.kind,
    subject_id: favorite.subjectId,
    created_at: favorite.createdAt,
  };
}

/** Mapper en databaserad tilbake til en validert Favorite. */
export function fromFavoriteRow(row: FavoriteRow): Favorite {
  return Favorite.parse({
    id: row.id,
    userId: row.user_id,
    kind: row.kind,
    subjectId: row.subject_id,
    createdAt: row.created_at,
  });
}
