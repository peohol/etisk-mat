import Link from "next/link";
import { Icon } from "@etisk-mat/ui";
import type { IconName } from "@etisk-mat/ui";
import { RecipeCard } from "@/components/RecipeCard";
import { recipeCardMeta } from "@/lib/recipe-data";
import type { RecipeView } from "@/lib/recipe-data";
import { loadVisibleRecipeViews } from "@/lib/recipe-visibility";
import { liveRatingsBySlug } from "@/lib/ratings/card-ratings";
import { getAuthenticatedUser, isSupabaseAuthConfigured } from "@/lib/supabase/server";

function ethicsPriceRatio(view: RecipeView): number {
  const ethics = view.scores.find((s) => s.dimension === "ethics")?.value;
  if (ethics == null || !view.pricePerServingNok || view.pricePerServingNok <= 0) return -Infinity;
  return ethics / view.pricePerServingNok;
}

const FEATURE_CARDS: { icon: IconName; title: string; text: string }[] = [
  {
    icon: "monitor",
    title: "Datadrevet skåring",
    text: "Hver oppskrift skåres på helse, miljø, dyrevelferd og etikk. Vi bruker kun pålitelige kilder.",
  },
  {
    icon: "price",
    title: "Vi anslår hva maten vil koste",
    text: "Vi henter regelmessig inn norske matvarepriser for å gi deg oppdaterte prisestimater for hver oppskrift.",
  },
  {
    icon: "ethics",
    title: "Få mest mulig etikk per krone",
    text: "Filtrer og sorter oppskrifter etter sunnhet, miljøvennlighet, dyrevelferd, etikk og pris.",
  },
  {
    icon: "search",
    title: "Hva kan jeg lage?",
    text: "Vi finner ut hvilke oppskrifter du er nærmest å kunne lage med de matvarene du har. Hvis du mangler noe viktig, lager vi en handleliste for deg.",
  },
  {
    icon: "spatula",
    title: "Utstyrslister",
    text: "Våre oppskrifter lister ikke bare opp hvilke ingredienser, men også hvilket utstyr du trenger for å lage maten.",
  },
  {
    icon: "method",
    title: "Veiledet matlaging",
    text: "Vi tar deg gjennom matlagingen live, steg for steg, mens du lager maten i ditt tempo. Ryddig, enkelt og stressfritt.",
  },
];

// Auth leser cookies, så siden kan ikke prerendres statisk.
export const dynamic = "force-dynamic";

export default async function HomePage() {
  // Synlige oppskrifter = publiserte + admin-godkjente (ADR 0082) minus skjulte/slettede (ADR 0085).
  const [allVisible, ratingsBySlug, user] = await Promise.all([
    loadVisibleRecipeViews(),
    liveRatingsBySlug(),
    isSupabaseAuthConfigured() ? getAuthenticatedUser() : Promise.resolve(null),
  ]);
  const featured = [...allVisible].sort((a, b) => ethicsPriceRatio(b) - ethicsPriceRatio(a)).slice(0, 3);
  return (
    <div className="emd-page">
      <section className="emd-hero emd-hero--single" style={{ display: "block" }}>
        <h1 className="emd-hero__title">Sunn, god og etisk mat</h1>
        <p className="emd-hero__lede" style={{ maxWidth: 640 }}>
          Helse, miljø, dyrevelferd — i en hektisk hverdag kan det være vanskelig å velge riktig
          mat. Vi hjelper deg med å oppdage, planlegge og tilberede mat som er bra for deg og
          planeten — og som du har råd til.
        </p>
        <h2 className="em-display" style={{ fontSize: 20, marginTop: 36, marginBottom: 18 }}>
          Hva gjør Etisk mat spesiell?
        </h2>
        <div className="emd-cards">
          {FEATURE_CARDS.map((card) => (
            <div key={card.title} className="em-card em-card--pad" style={{ display: "flex", gap: 12 }}>
              <span
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 9,
                  flexShrink: 0,
                  background: "var(--em-accent-soft)",
                  color: "var(--em-accent-ink)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon name={card.icon} size={17} />
              </span>
              <div>
                <h3 className="em-cardtitle" style={{ marginBottom: 5 }}>
                  {card.title}
                </h3>
                <p className="em-muted" style={{ fontSize: 14, lineHeight: 1.5 }}>
                  {card.text}
                </p>
              </div>
            </div>
          ))}
        </div>

        {!user && (
          <p style={{ fontSize: 15, marginTop: 40 }}>
            <Link href="/konto" className="em-link">
              Logg inn eller registrer deg nå
            </Link>{" "}
            for å få tilgang til alle funksjonene.
          </p>
        )}
      </section>

      <section style={{ marginBottom: 44 }}>
        <div className="emd-listbar" style={{ marginBottom: 18 }}>
          <h2 className="em-display" style={{ fontSize: 22 }}>
            Mest etikk per krone — Topp 3 oppskrifter
          </h2>
          <Link href="/oppskrifter" className="em-linkbtn">
            Se alle <Icon name="chevron" size={13} />
          </Link>
        </div>
        <div className="emd-cards">
          {featured.map((recipe) => (
            <RecipeCard
              key={recipe.id}
              href={`/oppskrifter/${recipe.slug}`}
              title={recipe.title}
              description={recipe.description}
              meta={recipeCardMeta(recipe)}
              chips={recipe.dietChips}
              rating={ratingsBySlug.get(recipe.slug)}
              scores={recipe.scores}
            />
          ))}
        </div>
      </section>

    </div>
  );
}
