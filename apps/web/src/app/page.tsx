import Link from "next/link";
import { addDays } from "@etisk-mat/domain";
import { Icon } from "@etisk-mat/ui";
import type { IconName } from "@etisk-mat/ui";
import { CalendarNotices } from "@/components/calendar/CalendarNotices";
import { TodaysDishes } from "@/components/calendar/TodaysDishes";
import { FeaturedRecipes } from "@/components/FeaturedRecipes";
import { LEFTOVER_LOOKBACK_DAYS, todayInNorway } from "@/lib/meal-calendar/dates";
import { frontPageDishes, loadPlannedDishes, toCalendarDishes } from "@/lib/meal-calendar/server";
import type { RecipeListItem } from "@/lib/recipe-list";
import { loadVisibleRecipeListItems } from "@/lib/recipe-visibility";
import { withLiveRatings } from "@/lib/ratings/card-ratings";
import { loadPreferences } from "@/app/konto/preferences-actions";
import { toServerPreferences } from "@/lib/preferences/types";
import { getAuthenticatedUser, isSupabaseAuthConfigured } from "@/lib/supabase/server";

function ethicsPriceRatio(item: RecipeListItem): number {
  const ethics = item.scores.find((s) => s.dimension === "ethics")?.value;
  if (ethics == null || !item.pricePerServingNok || item.pricePerServingNok <= 0) return -Infinity;
  return ethics / item.pricePerServingNok;
}

const FEATURE_CARDS: { icon: IconName; title: string; text: string }[] = [
  {
    icon: "scoring",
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
    icon: "fridge",
    title: "Hva kan jeg lage?",
    text: "Vi finner ut hvilke oppskrifter du er nærmest å kunne lage med de matvarene du har. Hvis du mangler noe viktig, lager vi en handleliste for deg.",
  },
  {
    icon: "pot",
    title: "Utstyrslister",
    text: "Våre oppskrifter lister ikke bare opp hvilke ingredienser, men også hvilket utstyr du trenger for å lage maten.",
  },
  {
    icon: "guide",
    title: "Veiledet matlaging",
    text: "Vi tar deg gjennom matlagingen live, steg for steg, mens du lager maten i ditt tempo. Ryddig, enkelt og stressfritt.",
  },
];

/** Forsiden viser dagens rett og det som er planlagt den neste uka. */
const DAYS_SHOWN = 7;

// Auth leser cookies, så siden kan ikke prerendres statisk.
export const dynamic = "force-dynamic";

export default async function HomePage() {
  // Synlige oppskrifter = publiserte + admin-godkjente (ADR 0082) minus skjulte/slettede (ADR 0085).
  const today = todayInNorway();
  const [items, user, userPrefs, planned] = await Promise.all([
    loadVisibleRecipeListItems(),
    isSupabaseAuthConfigured() ? getAuthenticatedUser() : Promise.resolve(null),
    loadPreferences(),
    loadPlannedDishes(addDays(today, -LEFTOVER_LOOKBACK_DAYS), LEFTOVER_LOOKBACK_DAYS + DAYS_SHOWN),
  ]);
  const calendar = planned && frontPageDishes(toCalendarDishes(planned, items), today);
  // Alle synlige som listeelementer (med ekte vurderinger + allergener + miniatyrbilde), sortert
  // etter etikk per krone. FeaturedRecipes (klient) filtrerer bort brukerens allergener/ingredienser
  // og viser de tre øverste.
  const ranked = (await withLiveRatings(items)).sort(
    (a, b) => ethicsPriceRatio(b) - ethicsPriceRatio(a),
  );
  const serverInitial = toServerPreferences(userPrefs);
  return (
    <div className="emd-page">
      {planned ? (
        // Beskjeden må overleve at det siste i kalenderen er registrert og kortet forsvinner.
        <CalendarNotices>
          {calendar ? <TodaysDishes {...calendar} today={today} /> : null}
        </CalendarNotices>
      ) : null}
      <section className="emd-hero emd-hero--single" style={{ display: "block" }}>
        <h1 className="emd-hero__title">Sunn, god og etisk mat</h1>
        <p className="emd-hero__lede" style={{ maxWidth: 640 }}>
          Helse, miljø, dyrevelferd — i en hektisk hverdag kan det være vanskelig å velge riktig
          mat. Vi hjelper deg med å oppdage, planlegge og tilberede mat som er bra for deg og
          planeten — og som du har råd til.
        </p>
        {planned && !calendar ? (
          <p style={{ marginTop: 18 }}>
            <Link href="/kalender" className="em-btn em-btn--ghost em-btn--sm">
              <Icon name="calendar" size={15} /> Planlegg en middag
            </Link>
          </p>
        ) : null}
        <h2 className="em-display" style={{ fontSize: 20, marginTop: 36, marginBottom: 18 }}>
          Hva gjør Etisk mat spesiell?
        </h2>
        <div className="emd-cards">
          {FEATURE_CARDS.map((card) => (
            <div
              key={card.title}
              className="em-card em-card--pad"
              style={{ display: "flex", gap: 12 }}
            >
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
                <Icon name={card.icon} size={22} />
              </span>
              <div>
                <h3 className="em-cardtitle" style={{ marginBottom: 5 }}>
                  {card.title}
                </h3>
                <p className="em-muted" style={{ fontSize: 14 }}>
                  {card.text}
                </p>
              </div>
            </div>
          ))}
        </div>

        {!user && (
          <p style={{ fontSize: 15, fontWeight: 500, marginTop: 40 }}>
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
        <FeaturedRecipes items={ranked} serverInitial={serverInitial} />
      </section>
    </div>
  );
}
