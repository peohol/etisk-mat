import Link from "next/link";
import { NO_RECIPE_CATEGORIES, addDays, matchesRecipeCategories } from "@etisk-mat/domain";
import { Icon } from "@etisk-mat/ui";
import type { IconName } from "@etisk-mat/ui";
import { BreathingLogo } from "@/components/BreathingLogo";
import { CalendarNotices } from "@/components/calendar/CalendarNotices";
import { TodaysDishes } from "@/components/calendar/TodaysDishes";
import { FeaturedRecipes } from "@/components/FeaturedRecipes";
import { LEFTOVER_LOOKBACK_DAYS, todayInNorway } from "@/lib/meal-calendar/dates";
import {
  frontPageDishes,
  loadPlannedDishes,
  loadSidesToShow,
  toCalendarDishes,
} from "@/lib/meal-calendar/server";
import { sortRecipes } from "@/lib/recipe-list";
import { loadVisibleRecipeListItems } from "@/lib/recipe-visibility";
import { withLiveRatings } from "@/lib/ratings/card-ratings";
import { loadPreferences } from "@/app/konto/preferences-actions";
import { toServerPreferences } from "@/lib/preferences/types";
import { getAuthenticatedUser, isSupabaseAuthConfigured } from "@/lib/supabase/server";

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
    title: "Få mest mulig for pengene",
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
  const calendar =
    planned &&
    frontPageDishes(
      toCalendarDishes(planned, items, await loadSidesToShow(planned, userPrefs)),
      today,
    );
  // Hovedrettene som gir mest for pengene, samme rekkefølge som i oppskriftslista. Dipper og annet tilbehør koster lite
  // per porsjon og er ikke et måltid. FeaturedRecipes (klient) filtrerer bort brukerens allergener/ingredienser og viser
  // de tre øverste.
  const mains = items.filter(({ categories }) =>
    matchesRecipeCategories(categories, { ...NO_RECIPE_CATEGORIES, servingRoles: ["hovedrett"] }),
  );
  const ranked = sortRecipes(await withLiveRatings(mains), "value-for-money", "desc", null);
  const serverInitial = toServerPreferences(userPrefs);
  return (
    <div className="emd-page">
      {planned ? (
        // Beskjeden må overleve at det siste i kalenderen er registrert og kortet forsvinner.
        <CalendarNotices>
          {calendar ? <TodaysDishes {...calendar} today={today} /> : null}
        </CalendarNotices>
      ) : null}
      <section className="emd-hero">
        <h1 className="emd-hero__title">
          {/* Mobilen har ingen toppmeny, så logoen står her. */}
          <span className="emd-hero__mark">
            <BreathingLogo size={52} tone="clay" calm respectReducedMotion />
          </span>
          Etisk mat
        </h1>
        <p className="emd-hero__lede">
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
      </section>

      <section>
        <div className="emd-listbar emd-homehead">
          <h2>Mest for pengene — Topp 3 hovedretter</h2>
          <Link href="/oppskrifter" className="em-linkbtn">
            Se alle <Icon name="chevron" size={13} />
          </Link>
        </div>
        <FeaturedRecipes items={ranked} serverInitial={serverInitial} />
      </section>

      <section className="emd-features">
        <h2 className="emd-homehead">Hva gjør Etisk mat spesiell?</h2>
        <div className="emd-features__grid">
          {FEATURE_CARDS.map((card) => (
            <div key={card.title} className="emd-feature">
              <Icon name={card.icon} size={22} />
              <div>
                <h3 className="em-cardtitle">{card.title}</h3>
                <p className="em-muted">{card.text}</p>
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
    </div>
  );
}
