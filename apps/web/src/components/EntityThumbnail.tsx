import type { CSSProperties } from "react";
import Image from "next/image";
import { Icon } from "@etisk-mat/ui";
import type { IconName } from "@etisk-mat/ui";

/**
 * Liten, avrundet miniatyr for rad-baserte lister (søketreff, «Brukes i», favoritter, søkeforslag):
 * viser entitetsbildet (ADR 0150) i den oppgitte størrelsen, eller et fallback-ikon uten bilde.
 * Kortbaserte lister (oppskriftsrutenett) bruker i stedet bildet innebygd i `RecipeCard`.
 */
export function EntityThumbnail({
  imageUrl,
  icon,
  size,
  radius = 8,
  className,
}: {
  imageUrl?: string;
  icon: IconName;
  size: number;
  radius?: number;
  /** CSS-klasse for fallback-ikonet (styrer bakgrunn/radius når det ikke finnes bilde ennå). */
  className?: string;
}) {
  if (imageUrl) {
    return (
      <Image
        src={imageUrl}
        alt=""
        className="lx-thumb"
        width={size}
        height={size}
        sizes={`${size}px`}
        style={{
          width: size,
          height: size,
          borderRadius: radius,
          objectFit: "cover",
          flexShrink: 0,
        }}
      />
    );
  }
  const fallbackStyle: CSSProperties | undefined = className
    ? undefined
    : {
        width: size,
        height: size,
        borderRadius: radius,
        flexShrink: 0,
        background: "rgba(0, 0, 0, 0.04)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      };
  return (
    <span
      aria-hidden="true"
      className={`lx-thumb${className ? ` ${className}` : ""}`}
      style={fallbackStyle}
    >
      <Icon name={icon} size={Math.round(size * 0.5)} style={{ color: "var(--em-ink-3)" }} />
    </span>
  );
}
