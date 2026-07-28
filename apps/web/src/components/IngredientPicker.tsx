"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@etisk-mat/ui";
import { SuggestionGroup, SuggestionRow } from "@/components/SearchSuggestion";
import type { IngredientSearchItem } from "@/lib/search-data";

/* Ingrediens-søk med forhåndsvisning (kun ingredienser). Bruker de samme forhåndsvisnings-byggeklossene
   og `em-searchmenu`-stilen som topbar-søket, men radene er KNAPPER som legger ingrediensen i
   «unngå»-lista (ikke lenker). Forhåndsvisningen rendres via en PORTAL til document.body med fast
   posisjon ankret til søkefeltet, så den ALDRI klippes av et kort (overflow: hidden) eller en modal. */

const MAX_SUGGESTIONS = 8;

export function IngredientPicker({
  ingredients,
  excludedIds,
  onAdd,
  placeholder = "Søk etter ingrediens …",
}: {
  ingredients: IngredientSearchItem[];
  excludedIds: string[];
  onAdd: (id: string) => void;
  placeholder?: string;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [rect, setRect] = useState<{ top: number; left: number; width: number } | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const q = query.trim().toLowerCase();
  const suggestions = useMemo(() => {
    if (!q) return [];
    const excluded = new Set(excludedIds);
    return ingredients
      .filter((item) => !excluded.has(item.id) && item.searchText.includes(q))
      .slice(0, MAX_SUGGESTIONS);
  }, [ingredients, q, excludedIds]);

  const visible = open && suggestions.length > 0;

  // Posisjoner forhåndsvisningen rett under søkefeltet (fast ift. viewport), oppdatert ved scroll/resize.
  useEffect(() => {
    if (!visible) {
      setRect(null);
      return;
    }
    const update = () => {
      const el = wrapRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      setRect({ top: r.bottom + 6, left: r.left, width: r.width });
    };
    update();
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
    };
  }, [visible]);

  // Lukk når man klikker utenfor både søkefeltet og forhåndsvisningen.
  useEffect(() => {
    if (!visible) return;
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (wrapRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [visible]);

  function choose(id: string) {
    onAdd(id);
    setQuery("");
    setOpen(false);
  }

  return (
    <div ref={wrapRef} style={{ position: "relative" }}>
      <div className="em-search" style={{ height: 40 }}>
        <Icon name="search" size={16} />
        <input
          type="search"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          placeholder={placeholder}
          aria-label="Søk etter ingrediens å unngå"
        />
        {query ? (
          <button
            type="button"
            className="em-sheet__close"
            style={{ width: 22, height: 22 }}
            onClick={() => setQuery("")}
            aria-label="Tøm søk"
          >
            <Icon name="close" size={12} />
          </button>
        ) : null}
      </div>
      {visible && rect
        ? createPortal(
            <div
              ref={menuRef}
              className="em-searchmenu"
              style={{
                position: "fixed",
                top: rect.top,
                left: rect.left,
                width: rect.width,
                zIndex: 300,
              }}
            >
              <div role="listbox" aria-label="Ingrediensforslag">
                <SuggestionGroup label="Ingredienser" icon="ingredient">
                  {suggestions.map((item) => (
                    <SuggestionRow
                      key={item.id}
                      icon="ingredient"
                      title={item.name}
                      sub={item.sub}
                      imageUrl={item.imageUrl}
                      trailingIcon="plus"
                      onSelect={() => choose(item.id)}
                    />
                  ))}
                </SuggestionGroup>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
