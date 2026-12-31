"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { EmptyState } from "@etisk-mat/ui";
import { ShoppingGroups, ShoppingNotes, ShoppingSummary } from "@/components/shopping/ShoppingRows";
import { useChecks } from "@/components/shopping/useChecks";
import type { ShoppingItem } from "@/lib/shopping-list/aggregate";
import type { MyShoppingListData } from "@/lib/shopping-list/shopping-list";
import { removePlannedRecipe, setShoppingItemChecked } from "./shopping-list-actions";

/* Rettene brukeren har lagt til uten en dag (ADR 0086), med det de manglet. Fjernes en rett, regnes lista ut på nytt. */

const check = ({ ingredientId, checked }: ShoppingItem) => ({ id: ingredientId, checked });

export function MyShoppingList({ data }: { data: MyShoppingListData }) {
  const { plannedRecipes, list } = data;
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const items = useMemo(() => list.groups.flatMap((group) => group.items.map(check)), [list]);
  const checks = useChecks(items, ({ id }, checked) => setShoppingItemChecked(id, checked));
  const error = removeError ?? checks.error;

  function removeRecipe(recipeId: string) {
    setRemoveError(null);
    startTransition(async () => {
      const result = await removePlannedRecipe(recipeId);
      if (result.error) setRemoveError(result.error);
    });
  }

  return (
    <div className="em-card em-card--pad emd-shop">
      {error ? (
        <p className="em-formerror emd-shop__error" role="alert">
          {error}
        </p>
      ) : null}

      <section className="emd-shop__part">
        <h3 className="em-listtitle">Planlagte retter</h3>
        {plannedRecipes.length === 0 ? (
          <EmptyState
            illustration={{ name: "tom-handleliste", height: 176 }}
            title="Ingen planlagte retter ennå"
            text="Gå til «Hva kan jeg lage?» og trykk «Legg til i handleliste» på en rett."
            action={
              <Link href="/hva-kan-jeg-lage" className="em-btn em-btn--primary">
                Hva kan jeg lage?
              </Link>
            }
          />
        ) : (
          <div>
            {plannedRecipes.map((recipe) => (
              <div key={recipe.recipeId} className="em-listrow">
                <span className="em-listrow__title">
                  {recipe.href ? <Link href={recipe.href}>{recipe.title}</Link> : recipe.title}
                  <span
                    className="em-faint"
                    style={{ fontWeight: 400, fontSize: 12, marginLeft: 8 }}
                  >
                    {recipe.missingCount} ingrediens{recipe.missingCount === 1 ? "" : "er"} å handle
                  </span>
                </span>
                <button
                  type="button"
                  className="em-btn em-btn--ghost em-btn--sm"
                  onClick={() => removeRecipe(recipe.recipeId)}
                  disabled={pending}
                  aria-label={`Fjern ${recipe.title} fra planlagte retter`}
                >
                  Fjern
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {list.itemCount > 0 ? (
        <section className="emd-shop__part">
          <ShoppingSummary list={list} checkedCount={checks.checkedCount} />
          <ShoppingGroups
            list={list}
            isChecked={(item) => checks.isChecked(check(item))}
            onToggle={(item) => checks.toggle(check(item))}
          />

          {/* Under lista, så ingenting flytter seg mens man krysser av. */}
          {checks.checkedCount === list.itemCount ? (
            <EmptyState
              illustration={{ name: "alt-er-handlet", height: 96 }}
              beside
              title="Alt er handlet"
              text="Fjern rettene øverst når du vil begynne på en ny liste."
            />
          ) : null}
          <ShoppingNotes
            list={list}
            amounts="Mengdene er regnet om til gram fra oppskriftene (hele oppskriftens mengde) og summert på tvers av rettene."
          />
        </section>
      ) : null}
    </div>
  );
}
