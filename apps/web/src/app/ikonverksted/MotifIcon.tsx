import type { CSSProperties } from "react";
import { Icon } from "@etisk-mat/ui";
import { SetIcon } from "./SetIcon";
import { MOTIFS, type IconSetId, type MotifId } from "./sets";

/** Motivet i det valgte settet. «I dag» gir ikonet appen bruker nå, med samme strek og fyll. */
export function MotifIcon({
  set,
  motif,
  size,
  strokeWidth,
  className,
  style,
}: {
  set: IconSetId;
  motif: MotifId;
  size: number;
  strokeWidth?: number;
  className?: string;
  style?: CSSProperties;
}) {
  if (set !== "today") return <SetIcon {...{ set, motif, size, className, style }} />;
  return (
    <Icon
      name={MOTIFS[motif].today}
      {...{ size, className, style }}
      {...(strokeWidth === undefined ? {} : { strokeWidth })}
    />
  );
}
