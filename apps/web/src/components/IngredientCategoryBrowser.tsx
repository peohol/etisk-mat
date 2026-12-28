"use client";

import { useId, useRef, useState, useTransition } from "react";
import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import { EmptyState, Icon } from "@etisk-mat/ui";
import type { IngredientCategory } from "@etisk-mat/domain";
import { EntityThumbnail } from "@/components/EntityThumbnail";
import { useDragReorder } from "@/components/dnd/useDragReorder";
import type { UseDragReorderResult } from "@/components/dnd/useDragReorder";
import { useLayoutChoice } from "./layout-hooks";
import { useCategoryDrag } from "@/components/dnd/useCategoryDrag";
import { withActionLoading } from "@/components/NavigationLoader";
import {
  createFoodCategory,
  deleteFoodCategory,
  moveIngredientToCategory,
  renameFoodCategory,
  reorderFoodCategories,
  setFoodCategoryInstructions,
} from "@/app/ingredienser/category-actions";

/*
 * Ingrediensoversikt med admin-redigerbare matvarekategorier.
 *
 *  - For admin: en redigerbar innholdsfortegnelse øverst (dra-og-slipp rekkefølge, endre navn,
 *    opprette og slette kategorier). Skjult for vanlige besøkende – de lukkede kategoriene fungerer
 *    som innholdsfortegnelse.
 *  - «Vis alle» / «Skjul alle» åpner/lukker alle kategoriene.
 *  - Kategoriene er lukket som standard og kan åpnes/lukkes (grid-animasjon som appens <details>, uten
 *    den vertikale linjen). Søk åpner kategoriene til treffene; å tømme søket lukker alle igjen.
 *  - For admin har hver kategori et fritekstfelt med instrukser til agenter, og ingrediensene har
 *    håndtak: idet man løfter en ingrediens lukkes alle kategorier og hver tittel får et mottakerfelt,
 *    så man slipper ingrediensen på ønsket kategori (rekkefølgen innad er alltid alfabetisk).
 *
 * Kategoriene er et presentasjonslag oppå den semantiske `IngredientCategory` (som driver skåring).
 * Å dra en ingrediens inn i en STANDARDkategori retter også den bakenforliggende kategorien
 * (server-side, ADR 0166/0168); custom-kategorier endrer bare visningen.
 */

/** Ingrediens slik den vises i oversikten (id-en er nøkkelen for plassering og dra-og-slipp). */
export interface CategorizedIngredient {
  id: string;
  slug: string;
  name: string;
  semanticCategory: IngredientCategory;
  /** Effektiv matvarekategori (oppløst på serveren) – startplasseringen i oversikten. */
  categoryId: string;
  alias?: string;
  imageUrl?: string;
  searchText: string;
  /** «Ikke i bruk»-merking (kun satt for admin). */
  unused?: boolean;
}

/** Matvarekategori slik klienten redigerer den (rekkefølgen ligger i array-rekkefølgen). */
export interface EditableFoodCategory {
  id: string;
  name: string;
  agentInstructions?: string;
  isProtected: boolean;
}

export interface IngredientCategoryBrowserProps {
  categories: EditableFoodCategory[];
  ingredients: CategorizedIngredient[];
  isAdmin: boolean;
}

const TOC_LANE = "toc";
const HANDLE_TITLE = "Dra for å endre rekkefølgen";

const byName = (a: { name: string }, b: { name: string }): number =>
  a.name.localeCompare(b.name, "nb");

const anchorId = (categoryId: string): string => `kategori-${categoryId}`;

const handleGripStyle: CSSProperties = {
  color: "var(--em-ink-3)",
  fontSize: 15,
  lineHeight: 1,
  padding: "3px 4px",
};

/** Grupperer ingrediensene i kategori-bøtter (alle kategori-id-er får en bøtte, alfabetisk sortert). */
function groupIngredients(
  categories: EditableFoodCategory[],
  ingredients: CategorizedIngredient[],
): Record<string, CategorizedIngredient[]> {
  const ids = new Set(categories.map((category) => category.id));
  // Fallback for en ingrediens hvis kategori-id ikke finnes: «Annet» hvis den finnes, ellers første
  // kategori – ALDRI en fremmed id (som ville laget en bøtte ingen seksjon rendrer, så ingrediensen
  // forsvant fra oversikten). «Annet» finnes normalt alltid (kan ikke slettes); dette er ren robusthet.
  const fallbackId = categories.find((category) => category.isProtected)?.id ?? categories[0]?.id;
  const grouped: Record<string, CategorizedIngredient[]> = {};
  for (const category of categories) grouped[category.id] = [];
  for (const ingredient of ingredients) {
    const target = ids.has(ingredient.categoryId) ? ingredient.categoryId : fallbackId;
    if (target === undefined) continue; // ingen kategorier å vise i det hele tatt
    (grouped[target] ??= []).push(ingredient);
  }
  for (const id of Object.keys(grouped)) grouped[id]!.sort(byName);
  return grouped;
}

export function IngredientCategoryBrowser({
  categories,
  ingredients,
  isAdmin,
}: IngredientCategoryBrowserProps) {
  const [cats, setCats] = useState<EditableFoodCategory[]>(categories);
  const [grouped, setGrouped] = useState<Record<string, CategorizedIngredient[]>>(() =>
    groupIngredients(categories, ingredients),
  );
  // Kategoriene er LUKKET som standard (tom = lukket via `?? false`).
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [editingNameId, setEditingNameId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const catsArrRef = useRef<EditableFoodCategory[]>(cats);
  catsArrRef.current = cats;
  const groupedRef = useRef(grouped);
  groupedRef.current = grouped;

  const q = query.trim().toLowerCase();
  const editable = isAdmin;

  const countOf = (categoryId: string): number => grouped[categoryId]?.length ?? 0;

  // ── Dra-og-slipp: ingrediens → kategori (spesialtilpasset, se useCategoryDrag) ────────────────────
  const ingredientDrag = useCategoryDrag({
    onStart: () => {
      // Alle kategorier lukkes midlertidig mens man drar (tilstanden i `open` røres ikke, så den
      // gjenopprettes automatisk når draget er ferdig).
    },
    onDrop: (itemId, targetCategoryId) => handleIngredientDrop(itemId, targetCategoryId),
  });
  const dragging = ingredientDrag.isDragging;

  const openByDefault = useLayoutChoice("catalog-open") === "yes";

  // Effektiv åpen/lukket-tilstand: kollapset under et drag; alle treff åpne under søk; ellers `open`.
  const isOpen = (categoryId: string): boolean => {
    if (dragging) return false;
    if (q) return true;
    return open[categoryId] ?? openByDefault;
  };

  // ── Dra-og-slipp: kategori-rekkefølge i innholdsfortegnelsen (admin) ──────────────────────────────
  const tocDnd = useDragReorder<EditableFoodCategory>({
    lanes: [TOC_LANE],
    items: { [TOC_LANE]: cats },
    getId: (category) => category.id,
    onReorder: (next) => {
      const arr = next[TOC_LANE] ?? cats;
      catsArrRef.current = arr;
      setCats(arr);
    },
    onDrop: (changed) => {
      if (!changed) return;
      const ids = catsArrRef.current.map((category) => category.id);
      startTransition(async () => {
        const result = await reorderFoodCategories(ids);
        if (!result.ok) setError(result.error);
      });
    },
  });

  function handleIngredientDrop(itemId: string, targetCategoryId: string | null): void {
    if (targetCategoryId === null) return; // sluppet utenfor alle kategorier
    const current = groupedRef.current;
    let sourceCategoryId: string | null = null;
    let item: CategorizedIngredient | undefined;
    for (const [categoryId, list] of Object.entries(current)) {
      const found = list.find((candidate) => candidate.id === itemId);
      if (found) {
        sourceCategoryId = categoryId;
        item = found;
        break;
      }
    }
    if (!item || sourceCategoryId === null || sourceCategoryId === targetCategoryId) return;

    // Optimistisk: flytt ingrediensen til målkategorien (alfabetisk innsatt).
    setGrouped((prev) => {
      const next = { ...prev };
      next[sourceCategoryId!] = (next[sourceCategoryId!] ?? []).filter(
        (candidate) => candidate.id !== itemId,
      );
      next[targetCategoryId] = [...(next[targetCategoryId] ?? []), item!].sort(byName);
      return next;
    });

    startTransition(async () => {
      const result = await moveIngredientToCategory({
        ingredientId: itemId,
        foodCategoryId: targetCategoryId,
        slug: item!.slug,
      });
      if (!result.ok) setError(result.error);
    });
  }

  function setAll(openState: boolean): void {
    setOpen(Object.fromEntries(cats.map((category) => [category.id, openState])));
  }

  function toggle(categoryId: string): void {
    if (dragging || q) return; // ingen manuell toggling under drag/søk (tilstanden er overstyrt)
    setOpen((prev) => ({ ...prev, [categoryId]: !(prev[categoryId] ?? openByDefault) }));
  }

  function changeQuery(value: string): void {
    setQuery(value);
    if (value.trim() === "") setOpen({}); // tømt søk → alle kategorier lukkes igjen
  }

  function handleRename(id: string, name: string): void {
    setEditingNameId(null);
    const trimmed = name.trim();
    if (trimmed.length === 0) return;
    setCats((prev) =>
      prev.map((category) => (category.id === id ? { ...category, name: trimmed } : category)),
    );
    startTransition(async () => {
      // Vis den delte lasteindikatoren mens navneendringen lagres (knappehandling, ikke dra-og-slipp).
      const result = await withActionLoading(() => renameFoodCategory({ id, name: trimmed }));
      if (!result.ok) setError(result.error);
    });
  }

  function handleAdd(name: string): void {
    const trimmed = name.trim();
    if (trimmed.length === 0) return;
    startTransition(async () => {
      // Vis den delte lasteindikatoren mens den nye kategorien opprettes.
      const result = await withActionLoading(() => createFoodCategory(trimmed));
      if (!result.ok) {
        setError(result.error);
        return;
      }
      const category = result.category;
      const editableCategory: EditableFoodCategory = {
        id: category.id,
        name: category.name,
        isProtected: category.isProtected,
        ...(category.agentInstructions !== undefined
          ? { agentInstructions: category.agentInstructions }
          : {}),
      };
      setCats((prev) => [...prev, editableCategory]);
      setGrouped((prev) => ({ ...prev, [category.id]: [] }));
    });
  }

  function handleDelete(category: EditableFoodCategory): void {
    const annet = cats.find((candidate) => candidate.isProtected);
    if (!annet || category.isProtected) return;
    setConfirmDeleteId(null);

    // Optimistisk: flytt kategoriens ingredienser til «Annet» og fjern kategorien lokalt.
    setGrouped((prev) => {
      const next = { ...prev };
      const moved = next[category.id] ?? [];
      delete next[category.id];
      next[annet.id] = [...(next[annet.id] ?? []), ...moved].sort(byName);
      return next;
    });
    setCats((prev) => prev.filter((candidate) => candidate.id !== category.id));

    startTransition(async () => {
      // Vis den delte lasteindikatoren mens kategorien slettes.
      const result = await withActionLoading(() => deleteFoodCategory({ id: category.id }));
      if (!result.ok) setError(result.error);
    });
  }

  function handleSaveInstructions(id: string, text: string): void {
    const value = text.trim();
    setCats((prev) =>
      prev.map((category) =>
        category.id === id
          ? {
              ...category,
              ...(value.length > 0
                ? { agentInstructions: value }
                : { agentInstructions: undefined }),
            }
          : category,
      ),
    );
    startTransition(async () => {
      const result = await setFoodCategoryInstructions({ id, instructions: value });
      if (!result.ok) setError(result.error);
    });
  }

  function navigateTo(categoryId: string): void {
    setOpen((prev) => ({ ...prev, [categoryId]: true }));
    if (typeof window !== "undefined") {
      window.requestAnimationFrame(() => {
        document.getElementById(anchorId(categoryId))?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      });
    }
  }

  const visibleItems = (categoryId: string): CategorizedIngredient[] => {
    const items = grouped[categoryId] ?? [];
    return q ? items.filter((item) => item.searchText.includes(q)) : items;
  };

  const showSection = (category: EditableFoodCategory): boolean => {
    if (q) return visibleItems(category.id).length > 0;
    return isAdmin || countOf(category.id) > 0;
  };

  const tocCategories = cats.filter((category) => isAdmin || countOf(category.id) > 0);
  const anyVisibleSection = cats.some(showSection);
  const draggedIngredient = ingredientDrag.dragId
    ? Object.values(grouped)
        .flat()
        .find((item) => item.id === ingredientDrag.dragId)
    : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {error ? (
        <div className="em-card em-card--pad" role="alert" style={{ borderColor: "#b91c1c" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Icon name="alert" size={16} style={{ color: "#b91c1c" }} />
            <span style={{ fontSize: 14 }}>{error}</span>
            <button
              type="button"
              className="em-sheet__close"
              style={{ width: 24, height: 24, marginLeft: "auto" }}
              onClick={() => setError(null)}
              aria-label="Lukk melding"
            >
              <Icon name="close" size={13} />
            </button>
          </div>
        </div>
      ) : null}

      <div className="em-search">
        <Icon name="search" size={18} />
        <input
          value={query}
          onChange={(event) => changeQuery(event.target.value)}
          placeholder="Søk etter ingrediens …"
          aria-label="Søk etter ingrediens"
        />
        {query ? (
          <button
            type="button"
            className="em-sheet__close"
            style={{ width: 24, height: 24 }}
            onClick={() => changeQuery("")}
            aria-label="Tøm søk"
          >
            <Icon name="close" size={13} />
          </button>
        ) : null}
      </div>

      {/* ── Innholdsfortegnelse (kun admin) ─────────────────────────────────────────────────────── */}
      {editable ? (
        <CategoryToc
          categories={tocCategories}
          editingNameId={editingNameId}
          confirmDeleteId={confirmDeleteId}
          countOf={countOf}
          dnd={tocDnd}
          onNavigate={navigateTo}
          onStartRename={setEditingNameId}
          onRename={handleRename}
          onCancelRename={() => setEditingNameId(null)}
          onRequestDelete={setConfirmDeleteId}
          onConfirmDelete={handleDelete}
          onCancelDelete={() => setConfirmDeleteId(null)}
          onAdd={handleAdd}
        />
      ) : null}

      {/* ── Vis alle / Skjul alle ───────────────────────────────────────────────────────────────── */}
      {anyVisibleSection && !q ? (
        <div className="lx-catalog__toggles" style={{ display: "flex", gap: 8 }}>
          <button
            type="button"
            className="em-btn em-btn--ghost em-btn--sm"
            onClick={() => setAll(true)}
          >
            Vis alle
          </button>
          <button
            type="button"
            className="em-btn em-btn--ghost em-btn--sm"
            onClick={() => setAll(false)}
          >
            Skjul alle
          </button>
        </div>
      ) : null}

      {anyVisibleSection && !q ? (
        <nav className="lx-only lx-catalog__index" aria-label="Kategorier">
          {tocCategories.map((category) => (
            <button key={category.id} type="button" onClick={() => navigateTo(category.id)}>
              {category.name}
              <span>{countOf(category.id)}</span>
            </button>
          ))}
        </nav>
      ) : null}

      {/* ── Kategoriseksjonene ──────────────────────────────────────────────────────────────────── */}
      {!anyVisibleSection ? (
        <EmptyState
          icon="search"
          title="Ingen treff"
          text="Ingen ingredienser passer søket. Prøv et annet ord eller et synonym."
        />
      ) : (
        <div className="lx-catalog" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {cats.map((category) => {
            if (!showSection(category)) return null;
            const items = visibleItems(category.id);
            const opened = isOpen(category.id);
            const active = ingredientDrag.activeCategoryId === category.id;
            return (
              <section key={category.id} id={anchorId(category.id)} className="lx-cat">
                <div
                  ref={ingredientDrag.registerCategory(category.id)}
                  role="button"
                  tabIndex={0}
                  aria-expanded={opened}
                  onClick={() => toggle(category.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      toggle(category.id);
                    }
                  }}
                  className="em-cat-head"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    width: "100%",
                    padding: "8px 8px",
                    cursor: dragging || q ? "default" : "pointer",
                    borderRadius: 10,
                    // Fremhev mottakerkategorien under et drag.
                    background: active
                      ? "var(--em-accent-soft, rgba(194,107,77,0.16))"
                      : "transparent",
                    outline: active ? "2px solid var(--em-accent, #c26b4d)" : "none",
                    transition: "background 0.12s ease",
                  }}
                >
                  <Icon
                    name="chevron"
                    size={16}
                    style={{
                      color: "var(--em-ink-3)",
                      transform: opened ? "rotate(90deg)" : "none",
                      transition: "transform 0.2s ease",
                      flexShrink: 0,
                      opacity: dragging ? 0.4 : 1,
                    }}
                  />
                  <h2
                    style={{
                      fontSize: 22,
                      color: "var(--em-title)",
                      margin: 0,
                    }}
                  >
                    {category.name}
                  </h2>
                  {dragging ? (
                    <span
                      style={{
                        marginLeft: "auto",
                        fontSize: 13,
                        fontWeight: 600,
                        color: active ? "var(--em-accent, #c26b4d)" : "var(--em-ink-3)",
                        border: `1.5px dashed ${active ? "var(--em-accent, #c26b4d)" : "var(--em-line-strong)"}`,
                        borderRadius: 999,
                        padding: "3px 12px",
                      }}
                    >
                      Slipp her
                    </span>
                  ) : (
                    <span className="em-faint" style={{ fontSize: 13, marginLeft: "auto" }}>
                      {countOf(category.id)}
                    </span>
                  )}
                </div>

                <div
                  style={{
                    display: "grid",
                    gridTemplateRows: opened ? "1fr" : "0fr",
                    transition: "grid-template-rows 0.28s ease",
                  }}
                >
                  <div style={{ overflow: "hidden", minHeight: 0 }}>
                    {/* Rikelig bunn-luft så kortenes boks-skygge (også ved hover) ikke klippes av overflow. */}
                    <div className="lx-cat__body" style={{ padding: "6px 2px 28px" }}>
                      {editable ? (
                        <InstructionsEditor
                          key={category.id}
                          initial={category.agentInstructions ?? ""}
                          onSave={(text) => handleSaveInstructions(category.id, text)}
                        />
                      ) : null}

                      {items.length === 0 ? (
                        <p className="em-faint" style={{ fontSize: 13, margin: "6px 2px" }}>
                          {isAdmin
                            ? "Ingen ingredienser her ennå. Dra en ingrediens hit for å plassere den i kategorien."
                            : "Ingen ingredienser i denne kategorien."}
                        </p>
                      ) : (
                        <div className="emd-cards lx-ingcards">
                          {items.map((ingredient) => {
                            const showHandle = editable && !q;
                            const handle = ingredientDrag.handleProps(ingredient.id);
                            return (
                              <div
                                key={ingredient.id}
                                ref={ingredientDrag.registerItem(ingredient.id)}
                                style={{ display: "flex", alignItems: "stretch", gap: 4 }}
                              >
                                {showHandle ? (
                                  <span
                                    {...handle}
                                    title="Dra for å flytte til en annen kategori"
                                    aria-label={`Dra for å flytte ${ingredient.name} til en annen kategori`}
                                    style={{
                                      ...handle.style,
                                      ...handleGripStyle,
                                      display: "flex",
                                      alignItems: "center",
                                      alignSelf: "center",
                                    }}
                                  >
                                    ⠿
                                  </span>
                                ) : null}
                                <IngredientCard ingredient={ingredient} />
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Den løftede ingrediensen som henger med pekeren mens man drar. */}
      {ingredientDrag.clone && draggedIngredient ? (
        <DragClone clone={ingredientDrag.clone}>
          <span style={{ ...handleGripStyle, alignSelf: "center" }}>⠿</span>
          <span style={{ fontWeight: 600, fontSize: 15 }}>{draggedIngredient.name}</span>
        </DragClone>
      ) : null}

      {/* Den løftede kategorien fra innholdsfortegnelsen. */}
      {tocDnd.clone && tocDnd.dragId ? (
        <DragClone clone={tocDnd.clone}>
          <span style={{ ...handleGripStyle, alignSelf: "center" }}>⠿</span>
          <span style={{ fontWeight: 600, fontSize: 15 }}>
            {cats.find((category) => category.id === tocDnd.dragId)?.name}
          </span>
        </DragClone>
      ) : null}
    </div>
  );
}

// ── Innholdsfortegnelse (kun admin) ──────────────────────────────────────────────────────────────

interface CategoryTocProps {
  categories: EditableFoodCategory[];
  editingNameId: string | null;
  confirmDeleteId: string | null;
  countOf: (id: string) => number;
  dnd: UseDragReorderResult;
  onNavigate: (id: string) => void;
  onStartRename: (id: string) => void;
  onRename: (id: string, name: string) => void;
  onCancelRename: () => void;
  onRequestDelete: (id: string) => void;
  onConfirmDelete: (category: EditableFoodCategory) => void;
  onCancelDelete: () => void;
  onAdd: (name: string) => void;
}

function CategoryToc({
  categories,
  editingNameId,
  confirmDeleteId,
  countOf,
  dnd,
  onNavigate,
  onStartRename,
  onRename,
  onCancelRename,
  onRequestDelete,
  onConfirmDelete,
  onCancelDelete,
  onAdd,
}: CategoryTocProps) {
  return (
    <nav aria-label="Innholdsfortegnelse" className="em-card em-card--pad">
      <div className="em-eyebrow" style={{ marginBottom: 10 }}>
        Innholdsfortegnelse
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        {categories.map((category) => {
          const dragged = dnd.dragId === category.id;
          const handle = dnd.handleProps(category.id);
          const editing = editingNameId === category.id;
          const confirming = confirmDeleteId === category.id;
          return (
            <div
              key={category.id}
              ref={dnd.registerItem(category.id)}
              style={
                dragged
                  ? {
                      height: dnd.clone?.height,
                      borderRadius: 8,
                      border: "2px dashed var(--em-accent, #c26b4d)",
                      background: "var(--em-data-bg, rgba(194,107,77,0.07))",
                    }
                  : {
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "4px 0",
                      borderBottom: "1px solid var(--em-line)",
                    }
              }
            >
              {dragged ? null : confirming ? (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    flexWrap: "wrap",
                    width: "100%",
                  }}
                >
                  <span style={{ fontSize: 13.5 }}>
                    {countOf(category.id) > 0 ? (
                      <>
                        «{category.name}» har {countOf(category.id)}{" "}
                        {countOf(category.id) === 1 ? "ingrediens" : "ingredienser"} som blir
                        flyttet til «Annet». Slette likevel?
                      </>
                    ) : (
                      <>Slette «{category.name}»?</>
                    )}
                  </span>
                  <span style={{ display: "inline-flex", gap: 6, marginLeft: "auto" }}>
                    <button
                      type="button"
                      className="em-btn em-btn--sm"
                      style={{ background: "var(--em-danger)", color: "#fff" }}
                      onClick={() => onConfirmDelete(category)}
                    >
                      Slett
                    </button>
                    <button
                      type="button"
                      className="em-btn em-btn--ghost em-btn--sm"
                      onClick={onCancelDelete}
                    >
                      Avbryt
                    </button>
                  </span>
                </div>
              ) : (
                <>
                  <span
                    {...handle}
                    title={HANDLE_TITLE}
                    aria-label={`Dra for å endre rekkefølgen på ${category.name}`}
                    style={{
                      ...handle.style,
                      ...handleGripStyle,
                      display: "flex",
                      alignItems: "center",
                    }}
                  >
                    ⠿
                  </span>
                  {editing ? (
                    <InlineName
                      initial={category.name}
                      onSave={(name) => onRename(category.id, name)}
                      onCancel={onCancelRename}
                    />
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => onNavigate(category.id)}
                        style={{
                          flex: 1,
                          minWidth: 0,
                          textAlign: "left",
                          background: "none",
                          border: "none",
                          padding: "4px 2px",
                          cursor: "pointer",
                          color: "inherit",
                          fontSize: 14.5,
                          fontWeight: 500,
                        }}
                      >
                        {category.name}
                        <span className="em-faint" style={{ fontWeight: 400, marginLeft: 8 }}>
                          {countOf(category.id)}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="em-btn em-btn--ghost em-btn--sm"
                        onClick={() => onStartRename(category.id)}
                      >
                        Endre navn
                      </button>
                      {category.isProtected ? (
                        <span
                          className="em-faint"
                          title="«Annet» er samlekategorien og kan ikke slettes."
                          style={{ fontSize: 12, padding: "0 6px" }}
                        >
                          Fast
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="em-btn em-btn--ghost em-btn--sm"
                          onClick={() => onRequestDelete(category.id)}
                        >
                          Slett
                        </button>
                      )}
                    </>
                  )}
                </>
              )}
            </div>
          );
        })}

        <AddCategory onAdd={onAdd} />
      </div>
    </nav>
  );
}

// ── Små, isolerte redigeringsfelt (egen lokal state så tastetrykk ikke re-rendrer hele treet) ───────

function InlineName({
  initial,
  onSave,
  onCancel,
}: {
  initial: string;
  onSave: (name: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <form
      style={{ display: "flex", alignItems: "center", gap: 6, flex: 1, minWidth: 0 }}
      onSubmit={(event) => {
        event.preventDefault();
        onSave(value);
      }}
    >
      <input
        autoFocus
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") onCancel();
        }}
        aria-label="Nytt kategorinavn"
        className="em-input"
        style={{ flex: 1, minWidth: 0 }}
        maxLength={80}
      />
      <button type="submit" className="em-btn em-btn--primary em-btn--sm">
        Lagre
      </button>
      <button type="button" className="em-btn em-btn--ghost em-btn--sm" onClick={onCancel}>
        Avbryt
      </button>
    </form>
  );
}

function AddCategory({ onAdd }: { onAdd: (name: string) => void }) {
  const [adding, setAdding] = useState(false);
  const [value, setValue] = useState("");
  if (!adding) {
    return (
      <button
        type="button"
        className="em-btn em-btn--ghost em-btn--sm"
        style={{ alignSelf: "flex-start", marginTop: 8 }}
        onClick={() => setAdding(true)}
      >
        <Icon name="plus" size={14} /> Legg til kategori
      </button>
    );
  }
  return (
    <form
      style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 8 }}
      onSubmit={(event) => {
        event.preventDefault();
        const name = value.trim();
        if (name.length === 0) return;
        onAdd(name);
        setValue("");
        setAdding(false);
      }}
    >
      <input
        autoFocus
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            setAdding(false);
            setValue("");
          }
        }}
        placeholder="Navn på ny kategori"
        aria-label="Navn på ny kategori"
        className="em-input"
        style={{ flex: 1, minWidth: 0, maxWidth: 260 }}
        maxLength={80}
      />
      <button type="submit" className="em-btn em-btn--primary em-btn--sm">
        Legg til
      </button>
      <button
        type="button"
        className="em-btn em-btn--ghost em-btn--sm"
        onClick={() => {
          setAdding(false);
          setValue("");
        }}
      >
        Avbryt
      </button>
    </form>
  );
}

function InstructionsEditor({
  initial,
  onSave,
}: {
  initial: string;
  onSave: (text: string) => void;
}) {
  const [value, setValue] = useState(initial);
  const [saved, setSaved] = useState(false);
  const fieldId = useId();
  const dirty = value.trim() !== initial.trim();
  return (
    <div style={{ marginBottom: 10 }}>
      <label className="em-eyebrow" style={{ display: "block", marginBottom: 4 }} htmlFor={fieldId}>
        Instruks til agenter – hvilke ingredienser hører hjemme her?
      </label>
      <textarea
        id={fieldId}
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
          setSaved(false);
        }}
        onBlur={() => {
          if (dirty) {
            onSave(value);
            setSaved(true);
          }
        }}
        rows={2}
        placeholder="F.eks.: «Her hører frokostblandinger og müsli hjemme. IKKE havregryn (de ligger under Korn).»"
        className="em-input"
        style={{ width: "100%", resize: "vertical", fontSize: 13.5 }}
        maxLength={2000}
      />
      <div className="em-faint" style={{ fontSize: 12, marginTop: 2, minHeight: 16 }}>
        {saved && !dirty
          ? "Lagret."
          : dirty
            ? "Endringer lagres når du klikker utenfor feltet."
            : ""}
      </div>
    </div>
  );
}

// ── Ingredienskort + dra-klon ──────────────────────────────────────────────────────────────────────

function IngredientCard({ ingredient }: { ingredient: CategorizedIngredient }) {
  const photos = useLayoutChoice("catalog") === "photos";
  return (
    <Link
      href={`/ingredienser/${ingredient.slug}`}
      className="em-card em-card--pad lx-ingcard"
      style={{
        textDecoration: "none",
        color: "inherit",
        display: "flex",
        alignItems: "center",
        gap: 12,
        flex: 1,
        minWidth: 0,
      }}
    >
      <EntityThumbnail
        imageUrl={ingredient.imageUrl}
        icon="ingredient"
        size={photos ? 256 : 56}
        radius={10}
      />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="lx-ingcard__name" style={{ fontWeight: 600, fontSize: 15 }}>
          {ingredient.name}
          {ingredient.unused ? (
            <span style={{ color: "#b91c1c", fontSize: 12, fontWeight: 700, marginLeft: 8 }}>
              Ikke i bruk
            </span>
          ) : null}
        </div>
        {ingredient.alias ? (
          <div className="em-faint lx-ingcard__alias" style={{ fontSize: 12 }}>
            {ingredient.alias}
          </div>
        ) : null}
      </div>
      <Icon name="chevron" size={15} style={{ color: "var(--em-ink-3)" }} />
    </Link>
  );
}

function DragClone({
  clone,
  children,
}: {
  clone: { left: number; top: number; width: number; height: number };
  children: ReactNode;
}) {
  return (
    <div
      aria-hidden="true"
      className="em-card em-card--pad"
      style={{
        position: "fixed",
        left: clone.left,
        top: clone.top,
        width: clone.width,
        height: clone.height,
        zIndex: 60,
        pointerEvents: "none",
        overflow: "hidden",
        display: "flex",
        alignItems: "center",
        gap: 8,
        boxShadow: "0 18px 42px rgba(0, 0, 0, 0.28)",
        transform: "scale(1.015)",
        opacity: 0.97,
        cursor: "grabbing",
      }}
    >
      {children}
    </div>
  );
}
