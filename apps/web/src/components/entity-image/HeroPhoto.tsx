import Image from "next/image";
import type { ReactNode } from "react";
import type { EntityImageView } from "@/lib/image-format";

/* Bildet øverst på oppskrifts- og ingredienssiden. Tittelen står over bildet, og korte fakta ligger som etiketter
   nederst på det. */
export function HeroPhoto({
  image,
  altFallback,
  children,
}: {
  image: EntityImageView;
  /** Alt-tekst når bildet ikke har en egen beskrivelse. */
  altFallback: string;
  /** Etikettene på bildet. */
  children: ReactNode;
}) {
  return (
    <figure className="emd-photo">
      <Image
        src={image.url}
        alt={image.alt ?? altFallback}
        width={image.width}
        height={image.height}
        priority
        sizes="(max-width: 800px) 100vw, 760px"
        className="emd-photo__img"
      />
      <div className="emd-photo__labels">{children}</div>
    </figure>
  );
}
