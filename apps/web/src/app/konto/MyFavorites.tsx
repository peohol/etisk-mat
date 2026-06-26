import Link from "next/link";
import { Icon } from "@etisk-mat/ui";
import type { IconName } from "@etisk-mat/ui";
import type { FavoriteListItem } from "@/lib/favorites/favorites";
import { removeFavorite } from "./favorite-actions";

/* «Mine favoritter»: oppskrifter og ingredienser brukeren har hjertet, delt i to kort (Oppskrifter
   og Ingredienser) med seksjonsikon. Lenke + fjern-knapp per rad; skillelinjer kun MELLOM radene.
   Server-komponent; fjerning går via server-handlingen (RLS: egne rader). */

const SECTIONS: { kind: FavoriteListItem["kind"]; title: string; icon: IconName }[] = [
  { kind: "recipe", title: "Oppskrifter", icon: "book" },
  { kind: "ingredient", title: "Ingredienser", icon: "ingredient" },
];

export function MyFavorites({ favorites }: { favorites: FavoriteListItem[] }) {
  if (favorites.length === 0) {
    return (
      <div className="em-card em-card--pad" style={{ maxWidth: 600 }}>
        <p className="em-muted" style={{ fontSize: 13.5, margin: 0 }}>
          Ingen favoritter ennå. Trykk på hjertet på en oppskrift eller ingrediens for å samle dem
          her.
        </p>
      </div>
    );
  }

  // Listene er smale av natur (navn + «Fjern»); hold kortene innenfor en behagelig lesebredde i
  // stedet for å strekke dem over hele siden.
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18, maxWidth: 600 }}>
      {SECTIONS.map((section) => {
        const items = favorites.filter((favorite) => favorite.kind === section.kind);
        if (items.length === 0) return null;
        return (
          <section
            key={section.kind}
            className="em-card em-card--pad"
            style={{ display: "flex", flexDirection: "column", gap: 6 }}
          >
            <h2
              className="em-display"
              style={{ fontSize: 17, display: "flex", alignItems: "center", gap: 8 }}
            >
              <Icon name={section.icon} size={18} /> {section.title}
            </h2>
            <div style={{ display: "flex", flexDirection: "column" }}>
              {items.map((favorite, index) => (
                <div
                  key={favorite.favoriteId}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "9px 0",
                    borderTop: index === 0 ? undefined : "1px solid var(--em-line)",
                  }}
                >
                  <span style={{ flex: 1, fontSize: 14, fontWeight: 600 }}>
                    {favorite.href ? (
                      <Link href={favorite.href}>{favorite.title}</Link>
                    ) : (
                      favorite.title
                    )}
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
          </section>
        );
      })}
    </div>
  );
}
