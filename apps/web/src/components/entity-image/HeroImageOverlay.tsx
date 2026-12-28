import Image from "next/image";
import type { ReactNode } from "react";
import type { EntityImageView } from "@/lib/image-format";

/* Hero-bilde med glass-overlegg (ADR 0150, repo-eier-layout 2026-07-02): bildet fyller bredden,
   og innhold legges OPPÅ bildet i delvis gjennomsiktige, blur-bakgrunnede beholdere – tittel øverst
   til venstre, meta/merkelapper/vurdering nederst til venstre. Sparer vertikal plass og lar bildet
   dominere. Delt mellom oppskrifts- og ingredienssiden. Ingen bokskygge (bevisst, ren glass-effekt). */

export function HeroImageOverlay({
  image,
  altFallback,
  top,
  bottom,
}: {
  image: EntityImageView;
  /** Alt-tekst når bildet ikke har en egen beskrivelse. */
  altFallback: string;
  /** Innhold i beholderen øverst til venstre (typisk tittelen). */
  top?: ReactNode;
  /** Innhold i beholderen nederst til venstre (typisk meta + merkelapper + vurdering). */
  bottom?: ReactNode;
}) {
  return (
    <figure className="emd-photo lx-hero__photo">
      <Image
        src={image.url}
        alt={image.alt ?? altFallback}
        width={image.width}
        height={image.height}
        priority
        sizes="(max-width: 800px) 100vw, 760px"
        className="emd-photo__img"
      />
      {top ? <div className="emd-photo__overlay emd-photo__overlay--top">{top}</div> : null}
      {bottom ? (
        <div className="emd-photo__overlay emd-photo__overlay--bottom">{bottom}</div>
      ) : null}
    </figure>
  );
}
