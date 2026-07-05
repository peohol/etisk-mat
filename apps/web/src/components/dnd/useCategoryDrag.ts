import { useEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";

/*
 * Spesialtilpasset dra-og-slipp for å flytte ÉN ingrediens til ÉN kategori (ikke omrokering).
 *
 * Interaksjonen (repo-eier-spec): idet man løfter en ingrediens, lukkes ALLE kategorier og hver
 * kategoritittel får et «mottakerfelt». Man drar den flytende klonen over en kategori (peker-treff mot
 * de registrerte kategori-elementene) og slipper – da får kalleren (ingrediens-id, mål-kategori) og
 * setter kategoritilstandene tilbake slik de var før løftet. Ingen placeholder/flip: rekkefølgen innad
 * i en kategori er uansett alltid alfabetisk, så det er ingenting å omrokere.
 */

export interface CategoryDragClone {
  id: string;
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface UseCategoryDragOptions {
  /** Kalles ved løft (typisk: lukk alle kategorier midlertidig). */
  onStart?: () => void;
  /** Kalles ved slipp med ingrediens-id og kategorien pekeren var over (eller null utenfor alle). */
  onDrop: (itemId: string, targetCategoryId: string | null) => void;
}

export interface UseCategoryDragResult {
  dragId: string | null;
  clone: CategoryDragClone | null;
  /** Kategorien pekeren er over akkurat nå (for å fremheve mottakerfeltet), eller null. */
  activeCategoryId: string | null;
  isDragging: boolean;
  handleProps: (itemId: string) => { onPointerDown: (event: ReactPointerEvent) => void; style: CSSProperties };
  /** Ref på hvert ingrediens-element (måler klonens størrelse ved løft). */
  registerItem: (itemId: string) => (el: HTMLElement | null) => void;
  /** Ref på hvert kategori-element som skal være en slippsone (peker-treff). */
  registerCategory: (categoryId: string) => (el: HTMLElement | null) => void;
}

const HANDLE_STYLE: CSSProperties = {
  cursor: "grab",
  touchAction: "none",
  userSelect: "none",
};

export function useCategoryDrag(options: UseCategoryDragOptions): UseCategoryDragResult {
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const [dragId, setDragId] = useState<string | null>(null);
  const [clone, setClone] = useState<CategoryDragClone | null>(null);
  const [activeCategoryId, setActiveCategoryId] = useState<string | null>(null);

  const items = useRef(new Map<string, HTMLElement>());
  const categories = useRef(new Map<string, HTMLElement>());
  const cleanupRef = useRef<(() => void) | null>(null);
  const activeRef = useRef<string | null>(null);

  // Rydd opp hvis komponenten forsvinner midt i et drag.
  useEffect(() => () => cleanupRef.current?.(), []);

  const registerItem = (id: string) => (el: HTMLElement | null) => {
    if (el) items.current.set(id, el);
    else items.current.delete(id);
  };

  const registerCategory = (id: string) => (el: HTMLElement | null) => {
    if (el) categories.current.set(id, el);
    else categories.current.delete(id);
  };

  const handleProps = (id: string) => ({
    style: HANDLE_STYLE,
    onPointerDown: (event: ReactPointerEvent) => startDrag(id, event),
  });

  const startDrag = (id: string, event: ReactPointerEvent) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    if (cleanupRef.current) return; // Alt et drag i gang (f.eks. andre finger).
    const el = items.current.get(id);
    if (!el) return;
    event.preventDefault();

    const rect = el.getBoundingClientRect();
    const grabDX = event.clientX - rect.left;
    const grabDY = event.clientY - rect.top;

    activeRef.current = null;
    setActiveCategoryId(null);
    setDragId(id);
    setClone({ id, left: rect.left, top: rect.top, width: rect.width, height: rect.height });
    optionsRef.current.onStart?.();

    const onMove = (moveEvent: PointerEvent) => {
      moveEvent.preventDefault();

      // Autoscroll mot topp/bunn av vinduet.
      const margin = 90;
      if (moveEvent.clientY < margin) {
        window.scrollBy(0, -Math.ceil((margin - moveEvent.clientY) / 5));
      } else if (moveEvent.clientY > window.innerHeight - margin) {
        window.scrollBy(0, Math.ceil((moveEvent.clientY - (window.innerHeight - margin)) / 5));
      }

      setClone((prev) =>
        prev ? { ...prev, left: moveEvent.clientX - grabDX, top: moveEvent.clientY - grabDY } : prev,
      );

      // Peker-treff mot kategori-slippsonene (live posisjoner, etter at alt er kollapset).
      let hit: string | null = null;
      for (const [categoryId, categoryEl] of categories.current) {
        const r = categoryEl.getBoundingClientRect();
        if (
          moveEvent.clientY >= r.top &&
          moveEvent.clientY <= r.bottom &&
          moveEvent.clientX >= r.left &&
          moveEvent.clientX <= r.right
        ) {
          hit = categoryId;
          break;
        }
      }
      if (hit !== activeRef.current) {
        activeRef.current = hit;
        setActiveCategoryId(hit);
      }
    };

    const finish = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      cleanupRef.current = null;
      const target = activeRef.current;
      activeRef.current = null;
      setDragId(null);
      setClone(null);
      setActiveCategoryId(null);
      optionsRef.current.onDrop(id, target);
    };

    cleanupRef.current = finish;
    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
  };

  return {
    dragId,
    clone,
    activeCategoryId,
    isDragging: dragId !== null,
    handleProps,
    registerItem,
    registerCategory,
  };
}
