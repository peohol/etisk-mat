"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { RatingStarIcon } from "@etisk-mat/ui";
import { rateRecipe, removeRating } from "@/app/oppskrifter/[slug]/rating-actions";
import type { MyRatingItem } from "@/lib/ratings/my-ratings";

/* «Brukervurderinger»: rettene innlogget bruker har vurdert, med klikkbare stjerner for å endre
   (1–5) og en fjern-knapp. Endring/sletting gjenbruker de samme server-handlingene som
   oppskriftssiden (RLS sikrer egen rad); router.refresh() henter lista på nytt etterpå. */

export function MyRatings({ ratings }: { ratings: MyRatingItem[] }) {
  if (ratings.length === 0) {
    return (
      <div className="em-card em-card--pad" style={{ maxWidth: 600 }}>
        <p className="em-muted" style={{ fontSize: 13.5, margin: 0 }}>
          Du har ikke vurdert noen retter ennå. Åpne en oppskrift og gi den 1–5 stjerner.
        </p>
      </div>
    );
  }

  // Hver rad er navn + stjerner + «Fjern» – holder kortet på en behagelig lesebredde i stedet for
  // å spre innholdet over hele siden.
  return (
    <div className="em-card em-card--pad" style={{ display: "flex", flexDirection: "column", maxWidth: 600 }}>
      {ratings.map((rating, index) => (
        <RatingRow
          key={rating.slug}
          rating={rating}
          first={index === 0}
          last={index === ratings.length - 1}
        />
      ))}
    </div>
  );
}

function RatingRow({
  rating,
  first,
  last,
}: {
  rating: MyRatingItem;
  first: boolean;
  last: boolean;
}) {
  const router = useRouter();
  const [hover, setHover] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // Stjernene fylles etter pekeren under valg, ellers etter lagret stemme.
  const shown = hover ?? rating.stars;

  const setStars = (stars: number) => {
    if (stars === rating.stars) return;
    setError(null);
    startTransition(async () => {
      const result = await rateRecipe(rating.slug, stars);
      if (result.error) setError(result.error);
      else router.refresh();
    });
  };

  const remove = () => {
    setError(null);
    setHover(null);
    startTransition(async () => {
      const result = await removeRating(rating.slug);
      if (result.error) setError(result.error);
      else router.refresh();
    });
  };

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        flexWrap: "wrap",
        // Kortet (.em-card--pad) gir allerede 16px luft rundt lista, så første rad dropper
        // topp-padding og siste rad dropper bunn-padding. Mellom radene gir 11px + 11px jevn luft.
        paddingTop: first ? 0 : 11,
        paddingBottom: last ? 0 : 11,
        borderTop: first ? undefined : "1px solid var(--em-line)",
      }}
    >
      <Link
        href={rating.href}
        style={{ flex: 1, minWidth: 160, fontSize: 14.5, fontWeight: 600 }}
      >
        {rating.title}
      </Link>

      <span
        style={{ display: "inline-flex", gap: 3 }}
        role="radiogroup"
        aria-label={`Din vurdering av ${rating.title}, 1 til 5 stjerner`}
        onMouseLeave={() => setHover(null)}
      >
        {[1, 2, 3, 4, 5].map((stars) => (
          <button
            key={stars}
            type="button"
            role="radio"
            aria-checked={rating.stars === stars}
            aria-label={`${stars} av 5 stjerner`}
            disabled={pending}
            onMouseEnter={() => setHover(stars)}
            onFocus={() => setHover(stars)}
            onBlur={() => setHover(null)}
            onClick={() => setStars(stars)}
            style={{
              background: "none",
              border: "none",
              padding: 2,
              cursor: pending ? "wait" : "pointer",
              lineHeight: 0,
            }}
          >
            <RatingStarIcon
              size={20}
              fill={stars <= shown ? "var(--em-accent)" : "var(--em-line-strong)"}
            />
          </button>
        ))}
      </span>

      <button
        type="button"
        disabled={pending}
        onClick={remove}
        className="em-btn em-btn--ghost em-btn--sm"
        aria-label={`Fjern vurderingen av ${rating.title}`}
      >
        Fjern
      </button>

      {error ? (
        <p className="em-formerror" style={{ width: "100%", margin: "4px 0 0" }}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
