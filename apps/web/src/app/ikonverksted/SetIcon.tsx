import type { CSSProperties } from "react";
import generated from "./drawings.generated.json";
import type { MotifId } from "./sets";

const SPRITE = "/ikonverksted/ikoner.svg";

const DRAWINGS: Record<MotifId, { small: boolean; inkOnly: boolean }> = generated.drawings;

/** Under dette tegnes ikonet i én farge, som teksten det står ved. */
const MIN_COLOR_SIZE = 15;
/** Under dette brukes den forenklede tegningen, for motivene som har en. */
const MIN_REGULAR_SIZE = 20;

/** Et ikon fra Naturhåndbok. Dekorativt: teksten ved siden av bærer meningen. */
export function SetIcon({
  motif,
  size,
  mono = false,
  className,
  style,
}: {
  motif: MotifId;
  size: number;
  /** Tegn i tekstfargen i stedet for ikonets egne farger, for ikoner på fargede flater. */
  mono?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const { small, inkOnly } = DRAWINGS[motif];
  const drawing = small && size < MIN_REGULAR_SIZE ? "small" : "regular";
  const mode = mono || inkOnly || size < MIN_COLOR_SIZE ? "mono" : "color";
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      className={className}
      style={style}
      aria-hidden="true"
    >
      <use href={`${SPRITE}#${motif}-${drawing}-${mode}`} />
    </svg>
  );
}
