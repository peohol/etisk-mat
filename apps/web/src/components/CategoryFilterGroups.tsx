"use client";

import { useId, useRef, useState } from "react";
import {
  RECIPE_CATEGORY_DIMENSIONS,
  type RecipeCategories,
  type RecipeCategoryCounts,
  type RecipeCategoryId,
  type RecipeCategoryKey,
} from "@etisk-mat/domain";
import { Icon } from "@etisk-mat/ui";

/* Filteret på måltid, serveringsrolle og rettstype (#825). Hver gruppe kan foldes sammen, og viser da bare det
   som er valgt, så filterpanelet er kort på mobil og et valg alltid kan ses og fjernes. */

/** Hvilke grupper som er åpne, husket til siden lastes på nytt, så panelet er likt når leseren går tilbake. */
let openGroups: ReadonlySet<RecipeCategoryKey> = new Set(["meals"]);

export function CategoryFilterGroups({
  available,
  counts,
  chosen,
  onChange,
}: {
  /** Kategoriene som finnes blant oppskriftene, uten hensyn til filtrene. Resten vises ikke. */
  available: RecipeCategoryCounts;
  /** Antall treff per kategori nå (`countRecipeCategories`). */
  counts: RecipeCategoryCounts;
  chosen: RecipeCategories;
  onChange: (next: RecipeCategories) => void;
}) {
  const [open, setOpen] = useState(openGroups);
  const toggleOpen = (key: RecipeCategoryKey) => {
    const next = new Set(open);
    if (!next.delete(key)) next.add(key);
    openGroups = next;
    setOpen(next);
  };

  return RECIPE_CATEGORY_DIMENSIONS.map(({ key, label, categories }) => {
    const own: readonly RecipeCategoryId[] = chosen[key];
    const options = categories
      .filter(({ id }) => own.includes(id) || available[key][id] !== undefined)
      .map(({ id, label }) => ({
        id,
        label,
        count: counts[key][id] ?? 0,
        active: own.includes(id),
      }));
    if (options.length === 0) return null;
    return (
      <CategoryGroup
        key={key}
        label={label}
        options={options}
        open={open.has(key)}
        onToggleOpen={() => toggleOpen(key)}
        onToggle={(id) =>
          onChange({
            ...chosen,
            [key]: own.includes(id) ? own.filter((other) => other !== id) : [...own, id],
          })
        }
      />
    );
  });
}

interface CategoryOption {
  id: RecipeCategoryId;
  label: string;
  count: number;
  active: boolean;
}

function CategoryGroup({
  label,
  options,
  open,
  onToggleOpen,
  onToggle,
}: {
  label: string;
  options: CategoryOption[];
  open: boolean;
  onToggleOpen: () => void;
  onToggle: (id: RecipeCategoryId) => void;
}) {
  const id = useId();
  const header = useRef<HTMLButtonElement>(null);
  const active = options.filter((option) => option.active);
  const shown = open ? options : active;
  return (
    <div className="emd-rail__group" role="group" aria-labelledby={`${id}-label`}>
      <button
        type="button"
        ref={header}
        className="em-filtergroup"
        aria-expanded={open}
        aria-controls={`${id}-options`}
        onClick={onToggleOpen}
      >
        <span className="em-eyebrow" id={`${id}-label`}>
          {label}
        </span>
        {active.length > 0 ? (
          <span className="em-filtergroup__count">{active.length} valgt</span>
        ) : null}
        <Icon name="chevronDown" size={16} className="em-filtergroup__chevron" />
      </button>
      <div id={`${id}-options`} className="em-filtergroup__options" hidden={shown.length === 0}>
        {shown.map((option) => (
          <button
            key={option.id}
            type="button"
            className="em-filterchip"
            aria-pressed={option.active}
            aria-label={`${option.label}, ${option.count} ${option.count === 1 ? "oppskrift" : "oppskrifter"}`}
            disabled={option.count === 0 && !option.active}
            onClick={() => {
              // I en lukket gruppe forsvinner knappen når valget fjernes, så fokus flyttes til overskriften.
              if (!open) header.current?.focus();
              onToggle(option.id);
            }}
          >
            {option.active ? <Icon name="check" size={13} /> : null}
            {option.label}
            <span className="count">{option.count}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
