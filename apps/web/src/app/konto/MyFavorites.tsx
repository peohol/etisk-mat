import Link from "next/link";
import { EmptyState, Icon } from "@etisk-mat/ui";
import type { IconName } from "@etisk-mat/ui";
import { EntityThumbnail } from "@/components/EntityThumbnail";
import type { FavoriteListItem } from "@/lib/favorites/favorites";
import { removeFavorite } from "./favorite-actions";

/* «Mine favoritter»: oppskrifter og ingredienser brukeren har lagret, delt i to kort (Oppskrifter
   og Ingredienser) med seksjonsikon. Lenke + fjern-knapp per rad; skillelinjer kun MELLOM radene.
   Server-komponent; fjerning går via server-handlingen (RLS: egne rader). */

const SECTIONS: { kind: FavoriteListItem["kind"]; title: string; icon: IconName }[] = [
  { kind: "recipe", title: "Oppskrifter", icon: "book" },
  { kind: "ingredient", title: "Ingredienser", icon: "ingredient" },
];

export function MyFavorites({ favorites }: { favorites: FavoriteListItem[] }) {
  if (favorites.length === 0) {
    return (
      <div className="em-card em-card--pad">
        <EmptyState
          illustration={{ name: "ingen-favoritter", height: 168 }}
          heading="h2"
          title="Ingen favoritter ennå"
          text="Trykk på «Lagre som favoritt» på en oppskrift eller ingrediens for å samle dem her."
          action={
            <Link href="/oppskrifter" className="em-btn em-btn--primary">
              Se oppskriftene
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {SECTIONS.map((section) => {
        const items = favorites.filter((favorite) => favorite.kind === section.kind);
        if (items.length === 0) return null;
        return (
          <section
            key={section.kind}
            className="em-card em-card--pad"
            style={{ display: "flex", flexDirection: "column", gap: 14 }}
          >
            <h2
              className="em-display"
              style={{ fontSize: 19, display: "flex", alignItems: "center", gap: 8 }}
            >
              <Icon name={section.icon} size={18} /> {section.title}
            </h2>
            <div style={{ display: "flex", flexDirection: "column" }}>
              {items.map((favorite) => (
                <div key={favorite.favoriteId} className="em-listrow">
                  <EntityThumbnail imageUrl={favorite.imageUrl} icon={section.icon} size={36} />
                  <span className="em-listrow__title">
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
