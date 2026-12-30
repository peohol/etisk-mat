"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { resolveTones, type Tones } from "./colors";
import {
  familyWith,
  isWide,
  loadDrawing,
  readyDrawing,
  type Drawing,
  type FamilyId,
  type Layer,
  type MotifId,
} from "./drawings";
import { play } from "./motion";
import { paletteOf, type Look } from "./settings";

export type Style = Pick<Look, "family" | "palette" | "range" | "saturation" | "weight" | "detail">;

/** Lagene slik de skal vises, og fargene deres. */
export function styledLayers({ layers }: Drawing, { weight, detail }: Style): Layer[] {
  return layers
    .filter((layer) => detail === "full" || !layer.detail)
    .map((layer) => (weight === "thin" && layer.thin ? { ...layer, d: layer.thin } : layer));
}
export const tonesFor = (style: Style): Tones =>
  resolveTones({
    palette: paletteOf(style),
    range: style.range,
    saturation: style.saturation,
  });
/** Kraftigere strek er en ekstra kant rundt de mørke flatene. */
export const BOLD_EDGE = 1.1;
export const edgeOf = ({ tone }: Layer, { weight }: Style) =>
  weight === "bold" && tone === "ink" ? BOLD_EDGE : 0;

/** Lag etter hverandre med samme gruppe, samlet. */
export function groupRuns(layers: readonly Layer[]): { part?: string; layers: Layer[] }[] {
  const runs: { part?: string; layers: Layer[] }[] = [];
  for (const layer of layers) {
    const last = runs.at(-1);
    if (last && last.part === layer.group) last.layers.push(layer);
    else runs.push({ part: layer.group, layers: [layer] });
  }
  return runs;
}

/** Tegningen, eller den forrige mens en ny hentes, så det ikke blinker. */
export function useDrawing(family: FamilyId, motif: MotifId) {
  const source = familyWith(family, motif);
  const ready = readyDrawing(source, motif);
  const [shown, setShown] = useState<{ drawing: Drawing; motif: MotifId } | null>(null);
  useEffect(() => {
    let current = true;
    void loadDrawing(source, motif).then((drawing) => {
      if (current && drawing) setShown({ drawing, motif });
    });
    return () => {
      current = false;
    };
  }, [source, motif]);
  return ready ? { drawing: ready, motif } : shown;
}

/** Tegningen er pynt, og skjult for skjermlesere. Det som er viktig, står som tekst ved siden av. */
export function Illustration({
  motif,
  style: look,
  moving = false,
  replay = 0,
  className,
  css,
}: {
  motif: MotifId;
  style: Style;
  /** Spill bevegelsen når tegningen kommer, og når `replay` øker. */
  moving?: boolean;
  replay?: number;
  className?: string;
  css?: CSSProperties;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const shown = useDrawing(look.family, motif);
  const drawing = shown?.drawing;
  const { family, palette, range, saturation, weight, detail } = look;
  const picture = useMemo(() => {
    if (!drawing) return null;
    const style = { family, palette, range, saturation, weight, detail };
    const tones = tonesFor(style);
    return groupRuns(styledLayers(drawing, style)).map(({ part, layers }, run) => (
      <g key={run} data-part={part}>
        {layers.map((layer, index) => {
          const edge = edgeOf(layer, style);
          return (
            <path
              key={index}
              d={layer.d}
              fill={tones[layer.tone]}
              opacity={layer.opacity}
              stroke={edge ? tones[layer.tone] : undefined}
              strokeWidth={edge || undefined}
            />
          );
        })}
      </g>
    ));
  }, [drawing, family, palette, range, saturation, weight, detail]);

  useEffect(() => {
    if (moving && drawing && ref.current) play(ref.current, motif);
  }, [moving, replay, drawing, motif]);

  return (
    <svg
      ref={ref}
      viewBox={drawing?.viewBox ?? "0 0 320 240"}
      preserveAspectRatio={isWide(motif) ? "xMinYMid" : undefined}
      fillRule="evenodd"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
      style={css}
    >
      {picture}
    </svg>
  );
}
