"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { EmptyState, Icon } from "@etisk-mat/ui";

/* Ingrediensoversikt med søk: filtrerer på navn, synonymer og kategori. */

export interface BrowsableIngredient {
  slug: string;
  name: string;
  /** Undertekst: synonymer hvis de finnes, ellers kategorinavnet. */
  sub: string;
  /** Farge på dekningsprikken (CSS-verdi). */
  dotColor: string;
  dotTitle: string;
  searchText: string;
}

export interface IngredientGroup {
  label: string;
  items: BrowsableIngredient[];
}

function IngredientCardLink({ ingredient }: { ingredient: BrowsableIngredient }) {
  return (
    <Link
      href={`/ingredienser/${ingredient.slug}`}
      className="em-card em-card--pad"
      style={{
        textDecoration: "none",
        color: "inherit",
        display: "flex",
        alignItems: "center",
        gap: 12,
      }}
    >
      <span
        className="em-legenddot"
        style={{ background: ingredient.dotColor, flexShrink: 0 }}
        title={ingredient.dotTitle}
      />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 600, fontSize: 15 }}>{ingredient.name}</div>
        <div className="em-faint" style={{ fontSize: 12 }}>
          {ingredient.sub}
        </div>
      </div>
      <Icon name="chevron" size={15} style={{ color: "var(--em-ink-3)" }} />
    </Link>
  );
}

export function IngredientsBrowser({ groups }: { groups: IngredientGroup[] }) {
  const [q, setQ] = useState("");
  const query = q.trim().toLowerCase();

  const filtered = useMemo(() => {
    if (!query) return groups;
    return groups
      .map((group) => ({
        ...group,
        items: group.items.filter((item) => item.searchText.includes(query)),
      }))
      .filter((group) => group.items.length > 0);
  }, [groups, query]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 26 }}>
      <div className="em-search">
        <Icon name="search" size={18} />
        <input
          value={q}
          onChange={(event) => setQ(event.target.value)}
          placeholder="Søk etter ingrediens …"
          aria-label="Søk etter ingrediens"
        />
        {q ? (
          <button
            type="button"
            className="em-sheet__close"
            style={{ width: 24, height: 24 }}
            onClick={() => setQ("")}
            aria-label="Tøm søk"
          >
            <Icon name="close" size={13} />
          </button>
        ) : null}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon="search"
          title="Ingen treff"
          text="Ingen ingredienser passer søket. Prøv et annet ord eller et synonym."
        />
      ) : (
        filtered.map((group) => (
          <section key={group.label}>
            <div className="em-eyebrow" style={{ marginBottom: 12 }}>
              {group.label}
            </div>
            <div className="emd-cards">
              {group.items.map((ingredient) => (
                <IngredientCardLink key={ingredient.slug} ingredient={ingredient} />
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
