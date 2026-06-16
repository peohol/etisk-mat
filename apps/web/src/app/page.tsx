import Link from "next/link";
import { BandLegend, Icon } from "@etisk-mat/ui";
import type { IconName } from "@etisk-mat/ui";
import { RecipeCard } from "@/components/RecipeCard";
import { recipeCardMeta } from "@/lib/recipe-data";
import { loadVisibleRecipeViews } from "@/lib/recipe-visibility";
import { liveRatingsBySlug } from "@/lib/ratings/card-ratings";

// Hent ekte brukervurderinger til kortene, men behold statisk forside med jevnlig ISR-oppdatering.
// Godkjente oppskrifter vises også (publishedRecipeViews); admin-handlingen revaliderer «/».
export const revalidate = 300;

const READING: { icon: IconName; t: string; d: string }[] = [
  {
    icon: "check",
    t: "Nivå, ikke fasit",
    d: "God / Middels / Lav — ikke et tall som ser mer presist ut enn det er.",
  },
  {
    icon: "info",
    t: "Sikkerhet vises alltid",
    d: "En måler forteller hvor godt belagt vurderingen er.",
  },
  {
    icon: "missing",
    t: "Vi skjuler ikke hull",
    d: "Mangler data, sier vi ifra — i stedet for å gjette.",
  },
];

export default async function HomePage() {
  // Synlige oppskrifter = publiserte + admin-godkjente (ADR 0082) minus skjulte/slettede (ADR 0085).
  const featured = (await loadVisibleRecipeViews()).slice(0, 3);
  const ratingsBySlug = await liveRatingsBySlug();
  return (
    <div className="emd-page">
      <section className="emd-hero">
        <div>
          <span className="em-eyebrow">Kildebelagt oppskriftsplattform</span>
          <h1 className="emd-hero__title" style={{ marginTop: 12 }}>
            Sunn, god og etisk mat — uten synsing.
          </h1>
          <p className="emd-hero__lede">
            Finn, lag og forstå mat du kan stå inne for. Vi viser helse, miljø, pris og etikk —
            og er åpne om hva vi vet, hva vi anslår, og hva vi ennå ikke kan svare på.
          </p>
          <div className="emd-hero__cta">
            <Link href="/oppskrifter" className="em-btn em-btn--primary">
              <Icon name="list" size={16} /> Utforsk oppskrifter
            </Link>
            <Link href="/methodology" className="em-btn em-btn--ghost">
              Slik vurderer vi
            </Link>
          </div>
        </div>

        <div
          className="em-card em-card--pad"
          style={{ background: "var(--em-surface-2)", display: "flex", flexDirection: "column", gap: 14 }}
        >
          <h3 className="em-display" style={{ fontSize: 17 }}>
            Slik leser du en vurdering
          </h3>
          {READING.map((row) => (
            <div key={row.t} style={{ display: "flex", gap: 11 }}>
              <span
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  flexShrink: 0,
                  background: "var(--em-surface-sunken)",
                  color: "var(--em-ink-2)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon name={row.icon} size={16} />
              </span>
              <div>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{row.t}</div>
                <div className="em-muted" style={{ fontSize: 12.5, lineHeight: 1.45 }}>
                  {row.d}
                </div>
              </div>
            </div>
          ))}
          <div style={{ borderTop: "1px solid var(--em-line)", paddingTop: 12 }}>
            <BandLegend compact />
          </div>
        </div>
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
        <Link href="/methodology" className="em-btn em-btn--ghost">
          <Icon name="method" size={16} /> Metode og kilder
        </Link>
      </section>
    </div>
  );
}
