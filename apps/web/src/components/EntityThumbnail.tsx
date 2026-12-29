import Image from "next/image";
import { Icon } from "@etisk-mat/ui";
import type { IconName } from "@etisk-mat/ui";

/**
 * Liten miniatyr for rad-baserte lister (søketreff, «Brukes i», favoritter, søkeforslag): viser
 * entitetsbildet (ADR 0150) i den oppgitte størrelsen, eller et ikon når det ikke finnes bilde.
 * Kortbaserte lister (oppskriftsrutenett) bruker i stedet bildet innebygd i `RecipeCard`.
 */
export function EntityThumbnail({
  imageUrl,
  icon,
  size,
}: {
  imageUrl?: string;
  icon: IconName;
  size: number;
}) {
  const style = { width: size, height: size };
  if (imageUrl) {
    return (
      <Image
        src={imageUrl}
        alt=""
        className="em-thumb"
        width={size}
        height={size}
        sizes={`${size}px`}
        style={style}
      />
    );
  }
  return (
    <span aria-hidden="true" className="em-thumb" style={style}>
      <Icon name={icon} size={Math.round(size * 0.5)} />
    </span>
  );
}
