import Link from "next/link";
import { Icon } from "@etisk-mat/ui";
import { RecipeCard } from "@/components/RecipeCard";
import { recipeCardMeta } from "@/lib/recipe-data";
import { loadVisibleRecipeViews } from "@/lib/recipe-visibility";
import { liveRatingsBySlug } from "@/lib/ratings/card-ratings";
import { getAuthenticatedUser, isSupabaseAuthConfigured } from "@/lib/supabase/server";

// Auth leser cookies, så siden kan ikke prerendres statisk.
export const dynamic = "force-dynamic";

export default async function HomePage() {
  // Synlige oppskrifter = publiserte + admin-godkjente (ADR 0082) minus skjulte/slettede (ADR 0085).
  const [featured, ratingsBySlug, user] = await Promise.all([
    loadVisibleRecipeViews().then((r) => r.slice(0, 3)),
    liveRatingsBySlug(),
    isSupabaseAuthConfigured() ? getAuthenticatedUser() : Promise.resolve(null),
  ]);
  return (
    <div className="emd-page">
      <section className="emd-hero emd-hero--single" style={{ display: "block" }}>
        <h1 className="emd-hero__title">Sunn, god og etisk mat</h1>
        <p className="emd-hero__lede" style={{ maxWidth: 640 }}>
          Helse, miljø, dyrevelferd — i en hektisk hverdag kan det være vanskelig å velge riktig
          mat. Vi hjelper deg med å oppdage, planlegge og tilberede mat som er bra for deg og
          planeten — og som du har råd til.
        </p>
        <p style={{ fontSize: 15, marginTop: 12, maxWidth: 640 }}>
          Vi bruker kun pålitelige{" "}
          <Link href="/kilder" className="em-link">
            kilder
          </Link>{" "}
          og er helt åpne om{" "}
          <Link href="/metode" className="em-link">
            metodene
          </Link>{" "}
          våre.
        </p>

        <h2 className="em-display" style={{ fontSize: 20, marginTop: 36, marginBottom: 8 }}>
          Hvorfor bruke Etisk mat?
        </h2>
        <p style={{ fontSize: 15, marginBottom: 14, maxWidth: 640 }}>
          Hos Etisk mat finner du funksjoner de fleste matsider og -apper ikke har.
        </p>
        <ul style={{ fontSize: 15, lineHeight: 1.65, paddingLeft: 22, maxWidth: 640 }}>
          <li>
            Filtrer og sorter oppskrifter etter sunnhet, miljøvennlighet, dyrevelferd, etikk og
            pris.
          </li>
          <li>
            Undersøk hvilke oppskrifter du enklest kan lage med de ingrediensene du allerede har.
          </li>
          <li>Opprett automatisk handlelister for å kjøpe det du mangler.</li>
          <li>
            Få live-veiledning når du skal lage mat — vi tar deg gjennom matlagingen på en ryddig
            og stressfri måte.
          </li>
        </ul>

        <hr style={{ margin: "28px 0", borderColor: "var(--em-line)" }} />

        {!user && (
          <p style={{ fontSize: 15 }}>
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
            Noen oppskrifter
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

      <section className="emd-band">
        <div style={{ maxWidth: 620 }}>
          <span className="em-eyebrow">Transparens</span>
          <p
            className="em-display"
            style={{ fontSize: 22, lineHeight: 1.3, marginTop: 8, color: "var(--em-ink)" }}
          >
            Ingen oppskrift eller vurdering publiseres uten en dokumentert kilde.
          </p>
          <p className="em-muted" style={{ fontSize: 14.5, marginTop: 8, lineHeight: 1.5 }}>
            Skårene er versjonerte og forklarbare — du kan alltid spørre «hvorfor?» og se grunnlaget.
          </p>
        </div>
        <Link href="/metode" className="em-btn em-btn--ghost">
          <Icon name="method" size={16} /> Metode og kilder
        </Link>
      </section>
    </div>
  );
}
