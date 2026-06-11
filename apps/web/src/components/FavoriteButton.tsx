"use client";

import { useState, useTransition } from "react";
import type { FavoriteKind } from "@etisk-mat/domain";
import { Icon } from "@etisk-mat/ui";
import { setFavorite } from "@/app/konto/favorite-actions";

/* Favoritt-hjerte for innloggede brukere (vises ikke for uinnloggede – tilstanden kommer fra
   serveren). Klienten sender ØNSKET tilstand (ikke «toggle»), så et klikk i en utdatert fane gjør
   aldri det motsatte av det brukeren ser. Optimistisk fylling mens lagringen pågår; feil vises i
   klartekst og tilstanden rulles tilbake. */

export function FavoriteButton({
  kind,
  slug,
  active: initialActive,
}: {
  kind: FavoriteKind;
  slug: string;
  active: boolean;
}) {
  const [active, setActive] = useState(initialActive);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const toggle = () => {
    setError(null);
    const next = !active;
    setActive(next);
    startTransition(async () => {
      const result = await setFavorite(kind, slug, next);
      if (result.error) {
        setActive(!next);
        setError(result.error);
      } else if (result.active !== undefined) {
        setActive(result.active);
      }
    });
  };

  return (
    <span style={{ display: "inline-flex", flexDirection: "column", gap: 4 }}>
      <button
        type="button"
        className="em-btn em-btn--ghost em-btn--sm"
        onClick={toggle}
        disabled={pending}
        aria-pressed={active}
        style={active ? { color: "var(--em-accent)" } : undefined}
      >
        <Icon name="heart" size={15} style={active ? { fill: "currentColor" } : undefined} />
        {active ? "Favoritt" : "Lagre som favoritt"}
      </button>
      {error ? (
        <span style={{ fontSize: 12, color: "#9a3b2e" }} role="alert">
          {error}
        </span>
      ) : null}
    </span>
  );
}
