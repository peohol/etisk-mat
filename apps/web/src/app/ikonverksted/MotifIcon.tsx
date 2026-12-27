import type { CSSProperties } from "react";
import { Icon } from "@etisk-mat/ui";
import { SetIcon } from "./SetIcon";
import { MOTIFS, type IconSetId, type MotifId } from "./sets";

/** Motivet i det valgte settet. «I dag» gir ikonet appen bruker nå, med samme strek og fyll. */
export function MotifIcon({
  set,
  motif,
  size,
  mono,
  className,
  style,
}: {
  set: IconSetId;
  motif: MotifId;
  size: number;
  mono?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  if (set === "nature") return <SetIcon {...{ motif, size, mono, className, style }} />;
  const filled = motif === "favorite" ? { fill: "currentColor" } : {};
  return (
    <Icon
      name={MOTIFS[motif].today}
      size={size}
      className={className}
      style={{ ...filled, ...style }}
    />
  );
}
