import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import {
  arrangementsEqual,
  buildReorderArrangement,
  computeReorderTarget,
  type ReorderItemRect,
} from "./dragReorderGeometry";

/*
 * Gjenbrukbar dra-og-slipp-omrokering (peker + animasjon), bygget på den rene geometrien i
 * `dragReorderGeometry`. Ett eller flere «baner» (lanes): én for en enkel liste, flere for
 * grupperte lister (f.eks. oppskriftsstegene per fase).
 *
 * Oppførsel:
 *  - Feltet man drar løftes ut og henger med pekeren (en «klon» posisjonert av forbrukeren, gjerne
 *    med boks-skygge). Der feltet lå vises en placeholder (forbrukeren rendrer den for `dragId`).
 *  - Nabofelter bytter plass automatisk ved den kant-baserte 1/3-terskelen (se geometrien), og
 *    SMETTER på plass med en kort FLIP-animasjon (default 200 ms).
 *  - Tomme baner kan slippes i via en registrert slippsone (`registerLaneEnd`).
 *
 * Forbrukerkontrakt:
 *  - Spre `handleProps(lane, id)` på dra-håndtaket.
 *  - Sett `registerItem(id)` som ref på hvert felt-element. Elementet MÅ ikke selv sette `transform`
 *    eller `transition` i sin React-`style` (hooken styrer dem imperativt for animasjonen).
 *  - Rendr `dragId`-elementet som en placeholder, og en klon når `clone` finnes.
 *  - `onReorder(next)` oppdaterer forbrukerens tilstand; `onDrop(changed)` kalles ved slipp.
 */

export interface DragCloneState {
  id: string;
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface UseDragReorderOptions<T> {
  /** Banene i visuell rekkefølge. Enkel liste: én bane. */
  lanes: readonly string[];
  /** Gjeldende fordeling bane→elementer. */
  items: Record<string, T[]>;
  getId: (item: T) => string;
  /** Kalles med ny fordeling når rekkefølgen endres under draget. */
  onReorder: (next: Record<string, T[]>) => void;
  /** Kalles ved slipp; `changed` = om sluttresultatet skiller seg fra utgangspunktet. */
  onDrop?: (changed: boolean) => void;
  /** Animasjonstid i ms for at felter «smetter på plass» (default 200). */
  animationMs?: number;
}

export interface DragHandleProps {
  onPointerDown: (event: ReactPointerEvent) => void;
  style: CSSProperties;
  "aria-hidden"?: boolean;
}

export interface UseDragReorderResult {
  /** Id-en til feltet som dras (rendr det som placeholder), eller null. */
  dragId: string | null;
  /** Den flytende klonen som følger pekeren (klient-koordinater), eller null. */
  clone: DragCloneState | null;
  isDragging: boolean;
  handleProps: (id: string) => DragHandleProps;
  registerItem: (id: string) => (el: HTMLElement | null) => void;
  registerLaneEnd: (lane: string) => (el: HTMLElement | null) => void;
  /** Skal den tomme banens slippsone vises (dvs. draget pågår og banen er tom akkurat nå)? */
  isEmptyLaneActive: (lane: string) => boolean;
}

const HANDLE_STYLE: CSSProperties = {
  cursor: "grab",
  touchAction: "none",
  userSelect: "none",
};

export function useDragReorder<T>(options: UseDragReorderOptions<T>): UseDragReorderResult {
  const { animationMs = 200 } = options;

  // Fersk tilgang til forbrukerens data/callbacks fra window-lyttere uten stale closures.
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const [dragId, setDragId] = useState<string | null>(null);
  const [clone, setClone] = useState<DragCloneState | null>(null);
  const dragIdRef = useRef<string | null>(null);

  const elements = useRef(new Map<string, HTMLElement>());
  const laneEnds = useRef(new Map<string, HTMLElement>());
  const prevRects = useRef(new Map<string, { x: number; y: number }>());
  const appliedRef = useRef<Record<string, T[]> | null>(null);
  const cleanupRef = useRef<(() => void) | null>(null);

  // FLIP: bumpes ved drag-start, hver omrokering og ved slipp – kun da skal felter animeres.
  const [flipGen, setFlipGen] = useState(0);

  // Rydd opp hvis komponenten forsvinner midt i et drag.
  useEffect(() => () => cleanupRef.current?.(), []);

  useLayoutEffect(() => {
    const els = elements.current;
    const prev = prevRects.current;
    const next = new Map<string, { x: number; y: number }>();
    // Mål ekte layout-posisjon (nullstill ev. pågående animasjon først).
    els.forEach((el, id) => {
      el.style.transition = "";
      el.style.transform = "";
      const rect = el.getBoundingClientRect();
      next.set(id, { x: rect.left, y: rect.top });
    });
    // Inverter til gammel posisjon, spill så tilbake til ny (FLIP) – hopp over feltet som dras.
    els.forEach((el, id) => {
      if (id === dragIdRef.current) return;
      const before = prev.get(id);
      const now = next.get(id);
      if (!before || !now) return;
      const dx = before.x - now.x;
      const dy = before.y - now.y;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
      el.style.transition = "none";
      el.style.transform = `translate(${dx}px, ${dy}px)`;
      void el.offsetWidth; // tving reflow så invert-posisjonen males før vi spiller
      requestAnimationFrame(() => {
        el.style.transition = `transform ${animationMs}ms ease`;
        el.style.transform = "";
      });
    });
    prevRects.current = next;
    // Kun FLIP når rekkefølgen faktisk endret seg (flipGen), ikke ved hver klon-flytt.
  }, [flipGen]);

  const registerItem = (id: string) => (el: HTMLElement | null) => {
    if (el) elements.current.set(id, el);
    else elements.current.delete(id);
  };

  const registerLaneEnd = (lane: string) => (el: HTMLElement | null) => {
    if (el) laneEnds.current.set(lane, el);
    else laneEnds.current.delete(lane);
  };

  const isEmptyLaneActive = (lane: string) =>
    dragId !== null && (optionsRef.current.items[lane]?.length ?? 0) === 0;

  const handleProps = (id: string): DragHandleProps => ({
    style: HANDLE_STYLE,
    onPointerDown: (event: ReactPointerEvent) => startDrag(id, event),
  });

  const startDrag = (id: string, event: ReactPointerEvent) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    if (cleanupRef.current) return; // Alt et drag i gang (f.eks. andre finger).
    const el = elements.current.get(id);
    if (!el) return;
    event.preventDefault();

    const { lanes, items, getId } = optionsRef.current;
    const rect = el.getBoundingClientRect();
    const grabDX = event.clientX - rect.left;
    const grabDY = event.clientY - rect.top;
    const height = rect.height;
    const scrollY = window.scrollY;

    // Frys layouten i side-rom (inkl. scroll).
    const frame: ReorderItemRect[] = [];
    for (const lane of lanes) {
      for (const item of items[lane] ?? []) {
        const itemEl = elements.current.get(getId(item));
        if (!itemEl) continue;
        const r = itemEl.getBoundingClientRect();
        frame.push({
          id: getId(item),
          lane,
          top: r.top + scrollY,
          bottom: r.bottom + scrollY,
          height: r.height,
        });
      }
    }
    const snapshot: Record<string, T[]> = Object.fromEntries(
      lanes.map((lane) => [lane, [...(items[lane] ?? [])]]),
    );

    prevRects.current = new Map();
    appliedRef.current = snapshot;
    dragIdRef.current = id;
    setDragId(id);
    setClone({ id, left: rect.left, top: rect.top, width: rect.width, height });
    setFlipGen((gen) => gen + 1);

    let changed = false;

    const onMove = (moveEvent: PointerEvent) => {
      moveEvent.preventDefault();
      const { lanes: curLanes, getId: curGetId } = optionsRef.current;

      // Autoscroll mot topp/bunn av vinduet.
      const margin = 90;
      if (moveEvent.clientY < margin) {
        window.scrollBy(0, -Math.ceil((margin - moveEvent.clientY) / 5));
      } else if (moveEvent.clientY > window.innerHeight - margin) {
        window.scrollBy(0, Math.ceil((moveEvent.clientY - (window.innerHeight - margin)) / 5));
      }

      const cloneTopClient = moveEvent.clientY - grabDY;
      const dragTop = cloneTopClient + window.scrollY;
      const dragBottom = dragTop + height;

      // Tom bane: slipp inn dersom klonens senter er over slippsonen.
      let target: { lane: string; index: number } | null = null;
      const cloneCenterClient = cloneTopClient + height / 2;
      for (const lane of curLanes) {
        if ((appliedRef.current?.[lane]?.length ?? 0) > 0) continue;
        const endEl = laneEnds.current.get(lane);
        if (!endEl) continue;
        const r = endEl.getBoundingClientRect();
        if (cloneCenterClient >= r.top && cloneCenterClient <= r.bottom) {
          target = { lane, index: 0 };
          break;
        }
      }
      if (!target) target = computeReorderTarget(frame, id, dragTop, dragBottom);

      const next = buildReorderArrangement(snapshot, curLanes, curGetId, id, target);
      if (!arrangementsEqual(next, appliedRef.current ?? snapshot, curLanes, curGetId)) {
        appliedRef.current = next;
        optionsRef.current.onReorder(next);
        setFlipGen((gen) => gen + 1);
      }
      changed = !arrangementsEqual(next, snapshot, curLanes, curGetId);

      setClone((prev) =>
        prev ? { ...prev, left: moveEvent.clientX - grabDX, top: cloneTopClient } : prev,
      );
    };

    const finish = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      cleanupRef.current = null;
      dragIdRef.current = null;
      setDragId(null);
      setClone(null);
      setFlipGen((gen) => gen + 1);
      optionsRef.current.onDrop?.(changed);
    };

    cleanupRef.current = finish;
    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
  };

  return {
    dragId,
    clone,
    isDragging: dragId !== null,
    handleProps,
    registerItem,
    registerLaneEnd,
    isEmptyLaneActive,
  };
}
