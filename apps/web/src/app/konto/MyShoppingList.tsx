"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { estimatedPriceText, priceEstimateLabel, uncorrectedPriceText } from "@/lib/format-price";
import type { MyShoppingListData } from "@/lib/shopping-list/shopping-list";
import { shoppingAmount, type ShoppingItem } from "@/lib/shopping-list/aggregate";
import { useExample } from "@/lib/example";
import { Notes } from "@/components/layout-hooks";
import { removePlannedRecipe, setShoppingItemChecked } from "./shopping-list-actions";

/* «Min handleliste» på konto-siden (ADR 0086): planlagte retter (med fjern-knapp) + den utledede,
   kategorisorterte ingredienslista med avkryssingsbokser og prisanslag. Avkryssing er optimistisk
   (bakgrunnslagring); fjerning av en rett revalidererer siden, så lista re-utledes fra serveren. */

/** Prisetikett for en rad: «ca. X—Y kr» / «ca. X kr», eller null når raden ikke har pris. */
function itemPriceLabel(item: ShoppingItem): string | null {
  if (item.priceCentralNok === undefined) return null;
  return priceEstimateLabel({
    pricePerServingNok: item.priceCentralNok,
    priceRangeLowNok: item.priceLowNok,
    priceRangeHighNok: item.priceHighNok,
  });
}

export function MyShoppingList({ data }: { data: MyShoppingListData }) {
  const { plannedRecipes, list } = data;
  const example = useExample();
  const [error, setError] = useState<string | null>(null);
  // Optimistiske avkryssings-overstyringer (ingrediens-id → ny verdi), lagt over serverens tilstand.
  const [overrides, setOverrides] = useState<Map<string, boolean>>(new Map());
  const [pending, startTransition] = useTransition();

  // Når serveren sender fersk sannhet (f.eks. etter at en rett legges til/fjernes – som revaliderer),
  // skal de optimistiske overstyringene forkastes så serveren vinner. Avkryssing alene revaliderer
  // IKKE, så signaturen er uendret da og overstyringene består (forblir optimistiske).
  const serverSignature = useMemo(
    () =>
      list.groups
        .flatMap((group) => group.items)
        .map((item) => `${item.ingredientId}:${item.checked ? 1 : 0}`)
        .join("|"),
    [list],
  );
  useEffect(() => {
    setOverrides(new Map());
  }, [serverSignature]);

  const isChecked = (item: ShoppingItem): boolean =>
    overrides.get(item.ingredientId) ?? item.checked;

  // Antall avkryssede regnes ut fra den OPTIMISTISKE tilstanden (avkryssing revaliderer ikke, så
  // serverens `checkedCount` ville hengt etter til neste full lasting).
  const allItems = useMemo(() => list.groups.flatMap((group) => group.items), [list]);
  const checkedCount = allItems.reduce((count, item) => count + (isChecked(item) ? 1 : 0), 0);

  function toggleChecked(item: ShoppingItem) {
    setError(null);
    const next = !isChecked(item);
    setOverrides((prev) => new Map(prev).set(item.ingredientId, next));
    if (example) return;
    startTransition(async () => {
      const result = await setShoppingItemChecked(item.ingredientId, next);
      if (result.error) {
        setOverrides((prev) => new Map(prev).set(item.ingredientId, !next));
        setError(result.error);
      }
    });
  }

  function removeRecipe(recipeId: string) {
    if (example) return;
    setError(null);
    startTransition(async () => {
      const result = await removePlannedRecipe(recipeId);
      if (result.error) setError(result.error);
    });
  }

  const totalLabel =
    list.totalCentralNok > 0
      ? priceEstimateLabel({
          pricePerServingNok: list.totalCentralNok,
          priceRangeLowNok: list.hasBand ? list.totalLowNok : undefined,
          priceRangeHighNok: list.hasBand ? list.totalHighNok : undefined,
        })
      : null;

  return (
    <div
      className="em-card em-card--pad lx-list lx-shopping"
      style={{ display: "flex", flexDirection: "column", gap: 16 }}
    >
      {error ? (
        <p className="em-formerror" role="alert">
          {error}
        </p>
      ) : null}

      {/* Planlagte retter */}
      <section style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <h3 className="em-eyebrow">Planlagte retter</h3>
        {plannedRecipes.length === 0 ? (
          <p className="em-muted" style={{ fontSize: 13.5, margin: 0 }}>
            Ingen planlagte retter ennå. Gå til «Hva kan jeg lage?» og trykk «Legg til i
            handleliste» på en rett.
          </p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column" }}>
            {plannedRecipes.map((recipe) => (
              <div
                key={recipe.recipeId}
                className="lx-row"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "9px 0",
                  borderTop: "1px solid var(--em-line)",
                }}
              >
                <span className="lx-row__title" style={{ flex: 1, fontSize: 14, fontWeight: 600 }}>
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

      {/* Handlelista */}
      {list.itemCount > 0 ? (
        <section style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div
            className="lx-shopping__sum"
            style={{
              display: "flex",
              alignItems: "baseline",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <h3 className="em-eyebrow">
              Å handle ({checkedCount}/{list.itemCount} handlet)
            </h3>
            {totalLabel ? (
              <span style={{ fontSize: 13.5 }}>
                Anslått sum: <strong>{totalLabel}</strong>
                {list.hasUnpricedItems ? <span className="em-faint"> +</span> : null}
              </span>
            ) : null}
          </div>

          {list.groups.map((group) => (
            <div key={group.category} className="lx-shopping__group">
              <div className="em-eyebrow" style={{ marginBottom: 6 }}>
                {group.label}
              </div>
              <ul
                style={{
                  listStyle: "none",
                  margin: 0,
                  padding: 0,
                  display: "flex",
                  flexDirection: "column",
                  gap: 2,
                }}
              >
                {group.items.map((item) => {
                  const checked = isChecked(item);
                  const priceLabel = itemPriceLabel(item);
                  return (
                    <li key={item.ingredientId}>
                      <label
                        className="em-checkrow lx-checkrow"
                        style={{ display: "flex", alignItems: "center", gap: 10, padding: "5px 0" }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleChecked(item)}
                        />
                        <span
                          style={{
                            flex: 1,
                            fontSize: 14,
                            textDecoration: checked ? "line-through" : "none",
                            color: checked ? "var(--em-ink-3)" : "var(--em-ink)",
                          }}
                        >
                          {item.name}
                          <span className="em-faint" style={{ fontSize: 12, marginLeft: 8 }}>
                            {shoppingAmount(item) ?? "etter behov"}
                          </span>
                        </span>
                        <span
                          className="em-faint em-mono"
                          style={{ fontSize: 12.5, flexShrink: 0 }}
                        >
                          {priceLabel ?? "–"}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}

          <Notes label="Om mengdene og prisen">
            <p className="em-faint" style={{ fontSize: 11.5, margin: 0 }}>
              Mengdene er regnet om til gram fra oppskriftene (hele oppskriftens mengde) og summert
              på tvers av rettene. Prisanslaget er det samme som på oppskriftssidene. Grovt anslag;
              varierer med butikk, merke og sesong.
              {list.hasUnpricedItems
                ? " Noen ingredienser mangler pris eller mengde og er ikke med i summen (markert med +)."
                : ""}
              {list.uncorrectedPriceItems.length > 0
                ? ` ${uncorrectedPriceText(list.uncorrectedPriceItems)}`
                : ""}
              {list.estimatedPriceItems.length > 0
                ? ` ${estimatedPriceText(list.estimatedPriceItems)}`
                : ""}
            </p>
          </Notes>
        </section>
      ) : null}
    </div>
  );
}
