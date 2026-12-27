import type { ReactNode } from "react";
import {
  BandLegend,
  CaveatBox,
  Chip,
  CompactScores,
  DETAIL_DIMENSIONS,
  type IconName,
  RatingStars,
  ScoreRow,
  dimLabel,
  scoreColor,
  scoreState,
} from "@etisk-mat/ui";
import type { RecipeAllergens, ScoreDimension } from "@etisk-mat/domain";
import { AllergenInfo } from "@/components/AllergenInfo";
import { buildNav, type NavGroup, type NavLeaf } from "@/components/app-nav";
import { EquipmentGroups } from "@/components/EquipmentGroups";
import { HeroImageOverlay } from "@/components/entity-image/HeroImageOverlay";
import { RecipeCard } from "@/components/RecipeCard";
import { priceEstimateLabel } from "@/lib/format-price";
import { lowerFirst } from "@/lib/text";
import { MotifIcon } from "./MotifIcon";
import {
  FALAFEL_EQUIPMENT,
  GREEK_SALAD,
  OMELETTE,
  TZATZIKI,
  VEGETABLE_SOUP,
  type SampleRecipe,
} from "./sample";
import { motifFor, type IconSetId, type MotifId } from "./sets";
import { swapIcons } from "./swap-icons";
import styles from "./workshop.module.css";

/* Utsnittene av appen. De bruker appens egne komponenter og klasser der det går; bare ikonene byttes.
 * Det som ligger inne i større komponenter i appen, som menyen, matlagingsmodusen og forsidekortene, er satt opp
 * på nytt her med de samme klassene. */

export interface SampleState {
  favorite: boolean;
  /** Adressen som er valgt i menyen. */
  activePage: string;
  foundEquipment: readonly number[];
  servings: number;
}

export const INITIAL_SAMPLE_STATE: SampleState = {
  favorite: true,
  activePage: "/oppskrifter",
  foundEquipment: [6],
  servings: 4,
};

interface ExcerptProps {
  set: IconSetId;
  state: SampleState;
  onChange: (state: SampleState) => void;
}

const CARD_RECIPES = [GREEK_SALAD, TZATZIKI, OMELETTE];

function pricePerServing(recipe: SampleRecipe): string {
  return `${priceEstimateLabel(recipe) ?? ""} per porsjon`;
}

function cardMeta(recipe: SampleRecipe): { icon: IconName; label: string }[] {
  return [
    ...(recipe.totalTimeMinutes === undefined
      ? []
      : [{ icon: "clock" as const, label: `${recipe.totalTimeMinutes} min` }]),
    { icon: "price", label: pricePerServing(recipe) },
  ];
}

function RecipeCards({ set }: ExcerptProps) {
  return (
    <div className="emd-cards">
      {CARD_RECIPES.map((recipe) =>
        swapIcons(
          <RecipeCard
            key={recipe.slug}
            href={`/oppskrifter/${recipe.slug}`}
            title={recipe.title}
            description={recipe.description}
            meta={cardMeta(recipe)}
            chips={recipe.dietChips}
            scores={recipe.scores}
            imageUrl={recipe.imageUrl}
          />,
          set,
        ),
      )}
    </div>
  );
}

const RECIPE_META: readonly { motif: MotifId; label: string }[] = [
  { motif: "clock", label: "15 min" },
  { motif: "portions", label: "4 porsjoner" },
  { motif: "price", label: pricePerServing(TZATZIKI) },
];

function RecipePage({ set, state, onChange }: ExcerptProps) {
  const { favorite, servings } = state;
  return (
    <div className={styles.recipePage}>
      <div>
        <HeroImageOverlay
          image={{ url: TZATZIKI.imageUrl ?? "", alt: "Tzatziki", width: 1200, height: 800 }}
          altFallback={TZATZIKI.title}
          top={<h3 className="emd-h1">{TZATZIKI.title}</h3>}
          bottom={
            <>
              <div className={`em-faint ${styles.heroMeta}`}>
                {RECIPE_META.map(({ motif, label }) => (
                  <span key={motif}>
                    <MotifIcon set={set} motif={motif} size={15} />
                    {label}
                  </span>
                ))}
              </div>
              <div style={{ display: "flex" }}>
                {TZATZIKI.dietChips.map((chip) =>
                  swapIcons(
                    <Chip key={chip.label} kind={chip.kind} icon={chip.icon}>
                      {chip.label}
                    </Chip>,
                    set,
                  ),
                )}
              </div>
            </>
          }
        />
        <p className="em-muted" style={{ fontSize: 16, lineHeight: 1.5, marginTop: 16 }}>
          {TZATZIKI.description}
        </p>
        <div className={styles.actions}>
          <button type="button" className="em-btn em-btn--primary">
            <MotifIcon set={set} motif="play" size={15} mono /> Start veiledning
          </button>
          <button
            type="button"
            className="em-btn em-btn--ghost em-btn--sm"
            aria-pressed={favorite}
            onClick={() => onChange({ ...state, favorite: !favorite })}
            style={favorite ? { color: "var(--em-accent)" } : undefined}
          >
            <MotifIcon set={set} motif={favorite ? "favorite" : "favoriteOff"} size={15} />
            {favorite ? "Favoritt" : "Lagre som favoritt"}
          </button>
        </div>
        <div className={styles.servings}>
          <button
            type="button"
            className="em-sheet__close"
            aria-label="Færre porsjoner"
            onClick={() => onChange({ ...state, servings: Math.max(1, servings - 1) })}
          >
            <MotifIcon set={set} motif="minus" size={14} />
          </button>
          <strong>{servings} porsj.</strong>
          <button
            type="button"
            className="em-sheet__close"
            aria-label="Flere porsjoner"
            onClick={() => onChange({ ...state, servings: servings + 1 })}
          >
            <MotifIcon set={set} motif="plus" size={14} />
          </button>
          <span className={styles.energy}>
            <MotifIcon set={set} motif="energy" size={14} /> Energi per porsjon
          </span>
        </div>
      </div>
      <div className="em-card em-card--pad">
        <div className={styles.scoreRows}>
          {DETAIL_DIMENSIONS.map((dimension) =>
            swapIcons(
              <ScoreRow
                key={dimension}
                dimension={dimension}
                score={scoreOf(TZATZIKI, dimension)}
              />,
              set,
            ),
          )}
        </div>
        <div className={styles.legend}>
          <BandLegend />
        </div>
      </div>
    </div>
  );
}

function scoreOf(recipe: SampleRecipe, dimension: ScoreDimension) {
  return recipe.scores.find((score) => score.dimension === dimension);
}

const NAV = buildNav(true);
const MENU_GROUPS = NAV.filter((item): item is NavGroup => item.kind === "group");

const menuMotif = ({ href, icon }: Partial<NavLeaf> & Pick<NavLeaf, "icon">): MotifId =>
  motifFor(icon, href) ?? "missing";

function Menus({ set, state, onChange }: ExcerptProps) {
  return (
    <>
      <div className={styles.tabs}>
        {NAV.map((item) => (
          <span
            key={item.label}
            aria-current={item.match(state.activePage) ? "true" : undefined}
            className={styles.tab}
          >
            <MotifIcon set={set} motif={menuMotif({ icon: item.icon })} size={21} />
            {item.kind === "group" ? (item.mobileLabel ?? item.label) : item.label}
          </span>
        ))}
      </div>
      <div className={styles.menus}>
        {MENU_GROUPS.map((group) => (
          <div key={group.label}>
            <h3 className={styles.menuTitle}>{group.label}</h3>
            <div className={`em-tabmenu ${styles.menu}`} role="menu" aria-label={group.label}>
              {group.items.map((item) => {
                const active = state.activePage === item.href;
                return (
                  <a
                    key={item.href}
                    href={item.href}
                    role="menuitem"
                    data-active={active}
                    aria-current={active ? "page" : undefined}
                    onClick={() => onChange({ ...state, activePage: item.href })}
                  >
                    <MotifIcon set={set} motif={menuMotif(item)} size={18} />
                    <span>{item.label}</span>
                  </a>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

const PAGE_TITLES: readonly { motif: MotifId; title: string }[] = [
  { motif: "favorite", title: "Favoritter" },
  { motif: "ratings", title: "Brukervurderinger" },
  { motif: "allergens", title: "Allergener" },
  { motif: "cart", title: "Handleliste" },
  { motif: "book", title: "Oppskrifter" },
  { motif: "ingredient", title: "Ingredienser" },
  { motif: "fridge", title: "Hva kan jeg lage?" },
  { motif: "scoring", title: "Metode" },
  { motif: "sources", title: "Kilder" },
  { motif: "user", title: "Konto" },
];

function PageTitles({ set }: ExcerptProps) {
  return (
    <div className={styles.titles}>
      {PAGE_TITLES.map(({ motif, title }) => (
        <h3 key={motif} className="emd-h1">
          <MotifIcon set={set} motif={motif} size={26} />
          {title}
        </h3>
      ))}
    </div>
  );
}

const SAMPLE_ALLERGENS: RecipeAllergens = {
  certain: ["melk", "egg", "gluten"],
  varying: [],
  unknown: [],
};

function SearchAndMessages({ set }: ExcerptProps) {
  return (
    <div className={styles.recipePage}>
      <div className={styles.stack}>
        <div className="em-search">
          <MotifIcon set={set} motif="search" size={18} />
          <input placeholder="Søk i oppskrifter …" aria-label="Søk i oppskrifter (eksempel)" />
        </div>
        {swapIcons(<AllergenInfo allergens={SAMPLE_ALLERGENS} />, set)}
        <button type="button" className={`em-btn em-btn--ghost em-btn--sm ${styles.start}`}>
          <MotifIcon set={set} motif="plus" size={14} /> Legg til allergen
        </button>
        <span className={styles.energy}>
          <MotifIcon set={set} motif="help" size={15} /> Bruk som standard
        </span>
        <div className={styles.ratingRow}>
          <RatingStars average={4.3} count={12} />
          <span className="em-faint">Stjernene for vurderinger er som før (eksempeltall)</span>
        </div>
      </div>
      <div className={styles.stack}>
        {MESSAGES.map(({ icon, warn, text }) => (
          <div key={text}>
            {swapIcons(
              <CaveatBox icon={icon} warn={warn}>
                {text}
              </CaveatBox>,
              set,
            )}
          </div>
        ))}
        <a href="/oppskrifter" className={styles.energy}>
          <MotifIcon set={set} motif="swap" size={14} /> Kan byttes med: gresk yoghurt
        </a>
        <a href="/kilder" className={styles.energy}>
          Besøk kilden <MotifIcon set={set} motif="external" size={13} />
        </a>
      </div>
    </div>
  );
}

const MESSAGES: readonly { icon: IconName; warn?: boolean; text: string }[] = [
  { icon: "info", text: "Skåren er foreløpig, fordi vi mangler noen av tallene." },
  {
    icon: "alert",
    warn: true,
    text: "Lenken virket ikke. Logg inn med en ny kode under.",
  },
  { icon: "missing", text: "Vi har ikke vurdert denne oppskriften ennå." },
  { icon: "check", text: "Endringene er lagret." },
];

function CookingStep({ set }: ExcerptProps) {
  return (
    <div className={`em-card em-card--pad ${styles.cooking} ${styles.stack}`}>
      <div className="emd-cook__bar">
        <a href="/oppskrifter/falafel" className="emd-cook__exit">
          <MotifIcon set={set} motif="close" size={14} /> Avslutt veiledning
        </a>
        <div className="emd-cook__controls">
          <button type="button" className="emd-cook__ctrl">
            <MotifIcon set={set} motif="restart" size={13} /> Start på nytt
          </button>
          <button type="button" className="emd-cook__ctrl is-on">
            <MotifIcon set={set} motif="sound" size={14} /> Les opp · på
          </button>
        </div>
      </div>
      <p className="emd-cook__steptext em-display">Stek falaflene gylne på begge sider.</p>
      <p className="emd-cook__meta">
        <MotifIcon set={set} motif="utensils" size={16} /> Utstyr: stekepanne, stekespade
      </p>
      <p className="emd-cook__meta">
        <MotifIcon set={set} motif="bowl" size={16} /> Hent fra: kikertbolle
      </p>
      <p className="emd-cook__cue">
        <MotifIcon set={set} motif="info" size={14} /> Tegn på at det er klart: sprø, brun skorpe
      </p>
      <button type="button" className={`emd-cook__timerbtn ${styles.start}`}>
        <MotifIcon set={set} motif="clock" size={15} mono /> Start timer (04:00)
      </button>
    </div>
  );
}

function CookingEquipment({ set, state, onChange }: ExcerptProps) {
  const found = new Set(state.foundEquipment);
  const total = FALAFEL_EQUIPMENT.flatMap((group) => group.items).length;
  const toggle = (position: number) =>
    onChange({
      ...state,
      foundEquipment: found.has(position)
        ? state.foundEquipment.filter((other) => other !== position)
        : [...state.foundEquipment, position],
    });
  return (
    <div className={`emd-cook__stepcard ${styles.cooking}`}>
      <div className="emd-gather">
        <p className="emd-cook__steptext em-display">Finn frem utstyret — kryss av etter hvert.</p>
        <span className="em-faint" style={{ fontSize: 13 }}>
          {found.size} av {total} funnet frem
        </span>
        {swapIcons(
          <EquipmentGroups groups={FALAFEL_EQUIPMENT}>
            {(items) => (
              <ul className="emd-gather__list emd-gather__list--compact">
                {items.map(({ name, position }) => {
                  const checked = found.has(position);
                  return (
                    <li key={position}>
                      <button
                        type="button"
                        className={`emd-gather__item${checked ? " is-checked" : ""}`}
                        aria-pressed={checked}
                        onClick={() => toggle(position)}
                      >
                        <span className="emd-gather__box">
                          {checked ? <MotifIcon set={set} motif="check" size={13} /> : null}
                        </span>
                        <span className="emd-gather__label">{lowerFirst(name)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </EquipmentGroups>,
          set,
        )}
      </div>
    </div>
  );
}

const SCORE_LEVELS = [
  { label: OMELETTE.title, score: scoreOf(OMELETTE, "environment") },
  { label: VEGETABLE_SOUP.title, score: scoreOf(VEGETABLE_SOUP, "environment") },
  { label: "Eksempel uten data", score: undefined },
];

function ScoreLevels({ set }: ExcerptProps) {
  return (
    <div className={`em-card em-card--pad ${styles.levels}`}>
      {SCORE_LEVELS.map(({ label, score }) => (
        <div key={label}>
          <h3>{label}</h3>
          {swapIcons(<ScoreRow dimension="environment" score={score} />, set)}
          <div className={styles.levelTile}>
            {swapIcons(<CompactScores scores={score ? [score] : []} dims={["environment"]} />, set)}
            <span className="em-faint">slik på oppskriftskortet</span>
          </div>
        </div>
      ))}
    </div>
  );
}

const FEATURES: readonly { motif: MotifId; title: string; text: string }[] = [
  {
    motif: "scoring",
    title: "Datadrevet skåring",
    text: "Hver oppskrift skåres på helse, miljø, dyrevelferd og etikk. Vi bruker kun pålitelige kilder.",
  },
  {
    motif: "price",
    title: "Vi anslår hva maten vil koste",
    text: "Vi henter regelmessig inn norske matvarepriser for å gi deg oppdaterte prisestimater for hver oppskrift.",
  },
  {
    motif: "ethics",
    title: "Få mest mulig etikk per krone",
    text: "Filtrer og sorter oppskrifter etter sunnhet, miljøvennlighet, dyrevelferd, etikk og pris.",
  },
  {
    motif: "fridge",
    title: "Hva kan jeg lage?",
    text: "Vi finner ut hvilke oppskrifter du er nærmest å kunne lage med de matvarene du har. Hvis du mangler noe viktig, lager vi en handleliste for deg.",
  },
  {
    motif: "pot",
    title: "Utstyrslister",
    text: "Våre oppskrifter lister ikke bare opp hvilke ingredienser, men også hvilket utstyr du trenger for å lage maten.",
  },
  {
    motif: "guide",
    title: "Veiledet matlaging",
    text: "Vi tar deg gjennom matlagingen live, steg for steg, mens du lager maten i ditt tempo. Ryddig, enkelt og stressfritt.",
  },
];

function FeatureCards({ set }: ExcerptProps) {
  return (
    <div className="emd-cards">
      {FEATURES.map(({ motif, title, text }) => (
        <div key={title} className="em-card em-card--pad" style={{ display: "flex", gap: 12 }}>
          <span className={styles.featureTile}>
            <MotifIcon set={set} motif={motif} size={17} />
          </span>
          <div>
            <h3 className="em-cardtitle" style={{ marginBottom: 5 }}>
              {title}
            </h3>
            <p className="em-muted" style={{ fontSize: 14, lineHeight: 1.5 }}>
              {text}
            </p>
          </div>
        </div>
      ))}
    </div>
  );
}

const OPEN_SCORE_DIMENSIONS: readonly (ScoreDimension & MotifId)[] = [
  "health",
  "environment",
  "ethics",
];

/** Ikke i appen i dag: ikonet står på lys flate, og skåren er en strek under. */
function OpenScores({ set }: ExcerptProps) {
  return (
    <div className={styles.openCards}>
      {[...CARD_RECIPES, VEGETABLE_SOUP].map((recipe) => (
        <div key={recipe.slug} className="em-card em-card--pad">
          <h3 className="em-display" style={{ fontSize: 18.5, lineHeight: 1.12 }}>
            {recipe.title}
          </h3>
          <ul className={styles.openScores}>
            {OPEN_SCORE_DIMENSIONS.map((dimension) => {
              const state = scoreState(scoreOf(recipe, dimension));
              return (
                <li key={dimension}>
                  <MotifIcon set={set} motif={dimension} size={28} />
                  <span>{dimLabel(dimension)}</span>
                  <span className="em-bar" aria-hidden="true">
                    <span
                      className="em-bar__fill"
                      style={{
                        right: `${100 - (state.value ?? 0)}%`,
                        background: scoreColor(state).solid,
                      }}
                    />
                  </span>
                  <span className="em-faint">{state.bandLabel}</span>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

export const EXCERPTS: readonly {
  id: string;
  title: string;
  note: string;
  Excerpt: (props: ExcerptProps) => ReactNode;
}[] = [
  {
    id: "meny",
    title: "Meny",
    note: "Favoritter har fått stjerne. Brukervurderinger hadde stjerne fra før, og har nå en snakkeboble med stjerne i. Trykk på et punkt for å velge det.",
    Excerpt: Menus,
  },
  {
    id: "sidetitler",
    title: "Overskrifter på sidene",
    note: "Slik står ikonene ved navnet øverst på hver side.",
    Excerpt: PageTitles,
  },
  {
    id: "oppskriftskort",
    title: "Oppskriftskort",
    note: "Rutene for helse, miljø og etikk har farge etter skåren. Ikonene må derfor være ensfargede her, som i dag.",
    Excerpt: RecipeCards,
  },
  {
    id: "oppskriftsside",
    title: "Oppskriftsside",
    note: "Trykk på favoritt for å se stjernen fylt og tom. Tid og porsjoner er eksempler.",
    Excerpt: RecipePage,
  },
  {
    id: "matlaging",
    title: "Utstyr i matlagingsmodus",
    note: "Falafel. Hver utstyrskategori har sitt eget ikon.",
    Excerpt: CookingEquipment,
  },
  {
    id: "steg",
    title: "Et steg i matlagingen",
    note: "De minste ikonene følger fargen på teksten, så de ikke tar oppmerksomhet fra den. Teksten er et eksempel.",
    Excerpt: CookingStep,
  },
  {
    id: "sok",
    title: "Søk, allergener og beskjeder",
    note: "Merkelappene for allergener har et nøytralt tegn. En peanøtt der kunne blitt misforstått.",
    Excerpt: SearchAndMessages,
  },
  {
    id: "skarniva",
    title: "Lav, høy og manglende skår",
    note: "Miljøikonet er det samme uansett skår. Det er tallet, ordet og streken som sier hvor god den er.",
    Excerpt: ScoreLevels,
  },
  {
    id: "forside",
    title: "Kort på forsiden",
    note: "«Hva kan jeg lage?» låner søkeikonet i dag og har nå sitt eget.",
    Excerpt: FeatureCards,
  },
  {
    id: "proev",
    title: "Prøv også: ikoner i farger på kortet",
    note: "Dette er en idé, ikke dagens design. Ikonet står på lys flate, og skåren vises som en strek under, så ikonfarge og skårfarge ikke blandes.",
    Excerpt: OpenScores,
  },
];
