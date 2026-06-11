import Link from "next/link";
import { Icon } from "@etisk-mat/ui";
import type { FavoriteListItem } from "@/lib/favorites/favorites";
import { removeFavorite } from "./favorite-actions";

/* «Mine favoritter» på kontosiden: oppskrifter og ingredienser brukeren har hjertet, med lenke og
   fjern-knapp. Server-komponent; fjerning går via server-handlingen (RLS: egne rader). */

const KIND_LABELS: Record<FavoriteListItem["kind"], string> = {
  recipe: "Oppskrift",
  ingredient: "Ingrediens",
};

export function MyFavorites({ favorites }: { favorites: FavoriteListItem[] }) {
  return (
    <div className="em-card em-card--pad" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <h2 className="em-display" style={{ fontSize: 19, display: "flex", alignItems: "center", gap: 8 }}>
        <Icon name="heart" size={17} /> Mine favoritter
      </h2>
      {favorites.length === 0 ? (
        <p className="em-muted" style={{ fontSize: 13.5, margin: 0 }}>
          Ingen favoritter ennå. Trykk på hjertet på en oppskrift eller ingrediens for å samle dem
          her.
        </p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column" }}>
          {favorites.map((favorite) => (
            <div
              key={favorite.favoriteId}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: "9px 0",
                borderTop: "1px solid var(--em-line)",
              }}
            >
              <span className="em-faint" style={{ fontSize: 11.5, width: 76, flexShrink: 0 }}>
                {KIND_LABELS[favorite.kind]}
              </span>
              <span style={{ flex: 1, fontSize: 14, fontWeight: 600 }}>
                {favorite.href ? <Link href={favorite.href}>{favorite.title}</Link> : favorite.title}
              </span>
              <form action={removeFavorite.bind(null, favorite.favoriteId)}>
                <button
                  type="submit"
                  className="em-btn em-btn--ghost em-btn--sm"
                  aria-label={`Fjern ${favorite.title} fra favoritter`}
                >
                  Fjern
                </button>
              </form>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
