import { UserRating } from "@etisk-mat/domain";

/** Rad i `user_ratings`-tabellen (snake_case). */
export interface UserRatingRow {
  id: string;
  recipe_id: string;
  user_id: string;
  stars: number;
  is_example_data: boolean;
  created_at: string;
  updated_at: string;
}

/** Lagringsuavhengig port for `user_ratings`. */
export interface UserRatingRowStore {
  insert(row: UserRatingRow): Promise<void>;
  /** Upsert på (user_id, recipe_id): ny vurdering ERSTATTER brukerens forrige for samme oppskrift. */
  upsertByUserRecipe(row: UserRatingRow): Promise<void>;
  selectById(id: string): Promise<UserRatingRow | null>;
  selectByRecipe(recipeId: string): Promise<UserRatingRow[]>;
  /** Alle vurderinger for flere oppskrifter i ett kall (for kort-aggregater i lister). */
  selectByRecipes(recipeIds: string[]): Promise<UserRatingRow[]>;
  /** Alle vurderinger avgitt av én bruker (for «Mine brukervurderinger»). */
  selectByUser(userId: string): Promise<UserRatingRow[]>;
  selectAll(): Promise<UserRatingRow[]>;
  deleteById(id: string): Promise<boolean>;
  /** Slett en brukers stemme på en oppskrift (atomisk på (user_id, recipe_id)). */
  deleteByUserRecipe(userId: string, recipeId: string): Promise<boolean>;
}

/** Mapper en validert UserRating til en databaserad. */
export function toUserRatingRow(rating: UserRating): UserRatingRow {
  return {
    id: rating.id,
    recipe_id: rating.recipeId,
    user_id: rating.userId,
    stars: rating.stars,
    is_example_data: rating.isExampleData,
    created_at: rating.createdAt,
    updated_at: rating.updatedAt,
  };
}

/** Mapper en databaserad tilbake til en validert UserRating (invariantene håndheves av Zod). */
export function fromUserRatingRow(row: UserRatingRow): UserRating {
  return UserRating.parse({
    id: row.id,
    recipeId: row.recipe_id,
    userId: row.user_id,
    stars: row.stars,
    isExampleData: row.is_example_data,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });
}
