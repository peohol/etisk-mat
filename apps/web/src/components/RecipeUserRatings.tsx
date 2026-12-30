"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { CaveatBox, EmptyInline, RatingHistogram, RatingStarIcon } from "@etisk-mat/ui";
import { rateRecipe, removeRating } from "@/app/oppskrifter/[slug]/rating-actions";

/* Ekte brukervurderinger for en oppskrift: histogram av avgitte stemmer + innlogget brukers egen
   stemme (1–5 stjerner, klikkbar). Ikke-innloggede får en «logg inn for å vurdere»-lenke.
   Lagringen skjer via server-handlingen rateRecipe (RLS sikrer egen rad); revalidatePath
   oppdaterer statistikken etterpå. */

export interface RecipeUserRatingsProps {
  slug: string;
  average: number;
  count: number;
  /** Histogram `[1★..5★]`. */
  distribution: number[];
  /** Innlogget brukers egen stemme (1–5), eller null. */
  ownStars: number | null;
  /** Er en bruker logget inn (og kan stemme)? */
  signedIn: boolean;
}

export function RecipeUserRatings({
  slug,
  count,
  distribution,
  ownStars,
  signedIn,
}: RecipeUserRatingsProps) {
  const [hover, setHover] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = (stars: number) => {
    setError(null);
    startTransition(async () => {
      const result = await rateRecipe(slug, stars);
      if (result.error) setError(result.error);
    });
  };

  const remove = () => {
    setError(null);
    setHover(null);
    startTransition(async () => {
      const result = await removeRating(slug);
      if (result.error) setError(result.error);
    });
  };

  // Stjernene fylles etter pekeren under valg, ellers etter brukerens lagrede stemme.
  const shown = hover ?? ownStars ?? 0;

  return (
    <>
      {count > 0 ? (
        <RatingHistogram distribution={distribution} />
      ) : (
        <EmptyInline
          icon="info"
          title="Ingen vurderinger ennå"
          text="Bli den første til å vurdere denne oppskriften."
        />
      )}

      <div style={{ borderTop: "1px solid var(--em-line)", paddingTop: 12 }}>
        {signedIn ? (
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>Din vurdering:</span>
            <span
              style={{ display: "inline-flex", gap: 3 }}
              role="radiogroup"
              aria-label="Din vurdering, 1 til 5 stjerner"
              onMouseLeave={() => setHover(null)}
            >
              {[1, 2, 3, 4, 5].map((stars) => (
                <button
                  key={stars}
                  type="button"
                  role="radio"
                  aria-checked={ownStars === stars}
                  aria-label={`${stars} av 5 stjerner`}
                  disabled={pending}
                  onMouseEnter={() => setHover(stars)}
                  onFocus={() => setHover(stars)}
                  onBlur={() => setHover(null)}
                  onClick={() => submit(stars)}
                  style={{
                    background: "none",
                    border: "none",
                    padding: 2,
                    cursor: pending ? "wait" : "pointer",
                    lineHeight: 0,
                  }}
                >
                  <RatingStarIcon
                    size={22}
                    fill={stars <= shown ? "var(--em-accent-fg)" : "var(--em-line-strong)"}
                  />
                </button>
              ))}
            </span>
            {pending ? (
              <span className="em-faint" style={{ fontSize: 12 }}>
                Lagrer …
              </span>
            ) : ownStars != null ? (
              <>
                <span className="em-faint" style={{ fontSize: 12 }}>
                  Du ga {ownStars} av 5 – trykk for å endre.
                </span>
                <button
                  type="button"
                  disabled={pending}
                  onClick={remove}
                  style={{
                    background: "none",
                    border: "none",
                    padding: 0,
                    fontSize: 12,
                    cursor: pending ? "wait" : "pointer",
                    color: "var(--em-data-ink)",
                    textDecoration: "underline",
                  }}
                >
                  Fjern vurdering
                </button>
              </>
            ) : null}
          </div>
        ) : (
          <p className="em-faint" style={{ fontSize: 13, margin: 0 }}>
            <Link href="/konto" style={{ color: "var(--em-data-ink)" }}>
              Logg inn
            </Link>{" "}
            for å vurdere oppskriften (1–5 stjerner).
          </p>
        )}
        {error ? (
          <p className="em-formerror" style={{ marginTop: 8, marginBottom: 0 }}>
            {error}
          </p>
        ) : null}
      </div>

      <CaveatBox icon="info">
        Stemmer fra innloggede brukere. Én stemme per bruker – en ny stemme erstatter den forrige,
        og du kan fjerne stemmen din igjen. Søylene er normalisert, så høyden viser fordeling – ikke
        antall stemmer.
      </CaveatBox>
    </>
  );
}
