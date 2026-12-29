import Link from "next/link";
import type { IsoDate } from "@etisk-mat/domain";
import { Icon } from "@etisk-mat/ui";
import type { IconName } from "@etisk-mat/ui";
import { BreathingLogo } from "@/components/BreathingLogo";
import { CalendarNotices } from "@/components/calendar/CalendarNotices";
import { TodaysDishes } from "@/components/calendar/TodaysDishes";
import { FeaturedRecipes } from "@/components/FeaturedRecipes";
import { HomeCover, HomeSearch } from "@/components/HomeLayoutParts";
import type { FrontPageDishes } from "@/lib/meal-calendar/server";
import type { ServerPreferences } from "@/lib/preferences/types";
import type { RecipeListItem } from "@/lib/recipe-list";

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

export function HomeView({
  ranked,
  serverInitial,
  loggedIn,
  canPlan,
  calendar,
  today,
}: {
  /** Alle synlige oppskrifter, best først. */
  ranked: RecipeListItem[];
  serverInitial: ServerPreferences | null;
  loggedIn: boolean;
  canPlan: boolean;
  calendar: FrontPageDishes | null;
  today: IsoDate;
}) {
  // Forsidebildet i de redaksjonelle layoutene: en rett som ikke alt står i «Topp 3».
  const cover = ranked.slice(3).find((recipe) => recipe.imageUrl) ?? null;
  return (
    <div className="emd-page lx-page lx-page--home">
      {canPlan ? (
        // Beskjeden må overleve at det siste i kalenderen er registrert og kortet forsvinner.
        <CalendarNotices>
          {calendar ? <TodaysDishes {...calendar} today={today} /> : null}
        </CalendarNotices>
      ) : null}
      <section className="emd-hero emd-hero--single lx-intro" style={{ display: "block" }}>
        <div className="lx-lead">
          <h1 className="emd-hero__title">
            <span className="lx-classic">Sunn, god og etisk mat</span>
            <span className="lx-only lx-brandtitle">
              <span className="lx-brandtitle__mark">
                <BreathingLogo size={52} tone="clay" calm respectReducedMotion />
              </span>
              Etisk mat
            </span>
          </h1>
          <p className="emd-hero__lede" style={{ maxWidth: 640 }}>
            Helse, miljø, dyrevelferd — i en hektisk hverdag kan det være vanskelig å velge riktig
            mat. Vi hjelper deg med å oppdage, planlegge og tilberede mat som er bra for deg og
            planeten — og som du har råd til.
          </p>
          {canPlan && !calendar ? (
            <p style={{ marginTop: 18 }}>
              <Link href="/kalender" className="em-btn em-btn--ghost em-btn--sm">
                <Icon name="calendar" size={15} /> Planlegg en middag
              </Link>
            </p>
          ) : null}
          <HomeSearch />
        </div>
        {cover ? <HomeCover recipe={cover} /> : null}
        <div className="lx-why">
          <h2 className="em-display" style={{ fontSize: 20, marginTop: 36, marginBottom: 18 }}>
            Hva gjør Etisk mat spesiell?
          </h2>
          <div className="emd-cards lx-features">
            {FEATURE_CARDS.map((card) => (
              <div
                key={card.title}
                className="em-card em-card--pad lx-feature"
                style={{ display: "flex", gap: 12 }}
              >
                <span
                  className="lx-feature__icon"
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

          {!loggedIn && (
            <p style={{ fontSize: 15, fontWeight: 500, marginTop: 40 }}>
              <Link href="/konto" className="em-link">
                Logg inn eller registrer deg nå
              </Link>{" "}
              for å få tilgang til alle funksjonene.
            </p>
          )}
        </div>
      </section>

      <section className="lx-top" style={{ marginBottom: 44 }}>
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
