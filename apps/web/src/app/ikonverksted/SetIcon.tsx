import type { CSSProperties } from "react";
import families from "./families.generated.json";
import type { MotifId, NewSetId } from "./sets";

const SPRITE = "/ikonverksted/ikoner.svg";

const SMALL_DRAWINGS: Record<NewSetId, { smallDrawings: readonly string[] }> = families;

/** Under dette tegnes ikonet i én farge, som de andre småikonene i linjen. */
const MIN_COLOR_SIZE = 15;
/** Under dette brukes den forenklede tegningen, for motivene som har en. */
const MIN_REGULAR_SIZE = 20;

/** Et ikon fra en av de nye familiene. Dekorativt: teksten ved siden av bærer meningen. */
export function SetIcon({
  set,
  motif,
  size,
  mono = false,
  className,
  style,
}: {
  set: NewSetId;
  motif: MotifId;
  size: number;
  /** Tegn i tekstfargen i stedet for ikonets egne farger. */
  mono?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const simplify = size < MIN_REGULAR_SIZE && SMALL_DRAWINGS[set].smallDrawings.includes(motif);
  const drawing = simplify ? "small" : "regular";
  const mode = mono || size < MIN_COLOR_SIZE ? "mono" : "color";
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      className={className}
      style={style}
      aria-hidden="true"
    >
      <use href={`${SPRITE}#${set}-${motif}-${drawing}-${mode}`} />
    </svg>
  );
}
