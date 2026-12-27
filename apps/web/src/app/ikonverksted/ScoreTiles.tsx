import type { CSSProperties } from "react";
import { type CompactScores, dimLabel, readableInk, scoreColor, scoreState } from "@etisk-mat/ui";
import type { ComponentProps } from "react";
import { SetIcon } from "./SetIcon";
import { isMotifId } from "./sets";

/* Skårrutene på oppskriftskortet med de nye ikonene. Ruta, fargen og teksten er som i CompactScores. */

export type TileLook = "color" | "framed" | "mono";

export const TILE_LOOKS: readonly { id: TileLook; label: string }[] = [
  { id: "color", label: "Farger" },
  { id: "framed", label: "Farger i ramme" },
  { id: "mono", label: "Ensfarget" },
];

function tileStyle(look: TileLook, solid: string): CSSProperties {
  if (look !== "framed") {
    return { background: solid, color: readableInk(solid), border: "1px solid transparent" };
  }
  return {
    background: `color-mix(in srgb, ${solid} 30%, var(--em-surface))`,
    border: `2px solid ${solid}`,
  };
}

export function ScoreTiles({
  scores,
  dims = ["health", "environment", "price", "ethics"],
  look,
}: ComponentProps<typeof CompactScores> & { look: TileLook }) {
  return (
    <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
      {dims.map((dimension) => {
        const state = scoreState(scores.find((score) => score.dimension === dimension));
        const missing = state.band === "missing";
        // Uten skår er ruta tom og ikonet grått, uansett utseende.
        const mono = missing || look === "mono";
        return (
          <span
            key={dimension}
            title={`${dimLabel(dimension)}: ${state.bandLabel}`}
            style={{
              width: 30,
              height: 30,
              borderRadius: 9,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              ...(missing
                ? { color: "var(--em-ink-3)", border: "1px dashed var(--em-line-strong)" }
                : tileStyle(look, scoreColor(state).solid)),
              opacity: state.band === "prelim" ? 0.7 : 1,
            }}
          >
            {isMotifId(dimension) ? (
              <SetIcon motif={dimension} size={mono ? 16 : 20} mono={mono} onTile />
            ) : null}
          </span>
        );
      })}
    </div>
  );
}
