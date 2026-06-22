"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@etisk-mat/ui";
import type { IngredientSearchItem } from "@/lib/search-data";

/* Ingrediens-søk med forhåndsvisning (kun ingredienser). Forhåndsvisningen rendres via en PORTAL til
   document.body med fast posisjon ift. søkefeltet, slik at den ALDRI klippes av et kort (overflow:
   hidden) eller en modal (overflow-y: auto) den ligger inni. Gjenbrukes på profilen og i
   allergen-modalen i oppskriftsfilteret. */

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

  // Posisjoner forhåndsvisningen rett under søkefeltet (fast posisjon ift. viewport), og hold den
  // oppdatert ved scroll/resize så lenge den er åpen.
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
              className="em-card"
              style={{
                position: "fixed",
                top: rect.top,
                left: rect.left,
                width: rect.width,
                zIndex: 300,
                padding: 8,
                maxHeight: 320,
                overflowY: "auto",
                boxShadow: "0 12px 30px rgba(0,0,0,0.16)",
              }}
            >
              <div className="em-eyebrow" style={{ padding: "4px 8px 6px" }}>
                Ingredienser
              </div>
              <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                {suggestions.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      // onMouseDown hindrer at søkefeltet mister fokus før klikket; selve valget
                      // skjer på onClick (elementet finnes da fortsatt).
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => choose(item.id)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        width: "100%",
                        textAlign: "left",
                        background: "none",
                        border: "none",
                        padding: 8,
                        borderRadius: 8,
                        cursor: "pointer",
                        color: "inherit",
                      }}
                    >
                      <span className="em-srcrow__icon">
                        <Icon name="ingredient" size={16} />
                      </span>
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ display: "block", fontWeight: 600, fontSize: 14 }}>
                          {item.name}
                        </span>
                        <span className="em-faint" style={{ fontSize: 12 }}>
                          {item.sub}
                        </span>
                      </span>
                      <Icon name="plus" size={15} />
                    </button>
                  </li>
                ))}
              </ul>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
