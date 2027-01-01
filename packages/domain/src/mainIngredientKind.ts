/**
 * Hovedråvarer som er samme mat på tallerkenen, men har hver sin ingrediens fordi næring eller pris er ulik. Brukes bare når
 * vi ser om to middager ligner (#1043). Kikerter, bønner og linser holdes fra hverandre med vilje.
 */
const SAME_AS: Readonly<Record<string, string>> = {
  "ing-hermetiske-kikerter": "ing-mvt-kikerter",
  "ing-kyllingfilet": "ing-kylling",
};

export const mainIngredientKind = (ingredientId: string): string =>
  SAME_AS[ingredientId] ?? ingredientId;
