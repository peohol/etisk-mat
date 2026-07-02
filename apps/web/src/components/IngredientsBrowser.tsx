"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { EmptyState, Icon } from "@etisk-mat/ui";

/* Ingrediensoversikt med søk: filtrerer på navn, synonymer og kategori. */

export interface BrowsableIngredient {
  slug: string;
  name: string;
  /** Synonym(er) vises som undertekst når de finnes (f.eks. havregryn = havreflak). */
  alias?: string;
  /** Bilde av ingrediensen (ADR 0150); placeholder når det mangler. */
  imageUrl?: string;
  searchText: string;
  /** «Ikke i bruk»-merking (ADR 0152). Settes KUN når betrakteren er admin. */
  unused?: boolean;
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
      {ingredient.imageUrl ? (
        <Image
          src={ingredient.imageUrl}
          alt=""
          width={56}
          height={56}
          sizes="56px"
          style={{ width: 56, height: 56, borderRadius: 10, objectFit: "cover", flexShrink: 0 }}
        />
      ) : (
        <span
          aria-hidden="true"
          style={{
            width: 56,
            height: 56,
            borderRadius: 10,
            flexShrink: 0,
            background: "rgba(0, 0, 0, 0.04)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icon name="ingredient" size={22} style={{ color: "var(--em-ink-3)" }} />
        </span>
      )}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 600, fontSize: 15 }}>
          {ingredient.name}
          {ingredient.unused ? (
            <span style={{ color: "#b91c1c", fontSize: 12, fontWeight: 700, marginLeft: 8 }}>
              Ikke i bruk
            </span>
          ) : null}
        </div>
        {ingredient.alias ? (
          <div className="em-faint" style={{ fontSize: 12 }}>
            {ingredient.alias}
          </div>
        ) : null}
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
            <h2
              style={{
                fontFamily: "var(--em-font-display)",
                fontSize: 22,
                fontWeight: 500,
                letterSpacing: "-0.01em",
                color: "var(--em-title)",
                margin: "0 0 14px",
              }}
            >
              {group.label}
            </h2>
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
