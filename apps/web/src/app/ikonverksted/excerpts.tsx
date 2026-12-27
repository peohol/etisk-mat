import type { ReactNode } from "react";
import {
  BandLegend,
  Chip,
  CompactScores,
  DETAIL_DIMENSIONS,
  Icon,
  type IconName,
  ScoreRow,
  dimLabel,
  scoreColor,
  scoreState,
} from "@etisk-mat/ui";
import type { ScoreDimension } from "@etisk-mat/domain";
import { BASE_NAV, MY_PAGES_LABEL, type NavGroup } from "@/components/app-nav";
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
import type { IconSetId, MotifId } from "./sets";
import { swapIcons } from "./swap-icons";
import styles from "./workshop.module.css";

/* Utsnittene av appen. De bruker appens egne komponenter og klasser der det går; bare ikonene byttes.
 * Menyen, matlagingsmodusen og forsidekortene ligger inne i større komponenter i appen, og er derfor satt opp på
 * nytt her med de samme klassene. */

export interface SampleState {
  favorite: boolean;
  /** Adressen som er valgt i menyen. */
  activePage: string;
  foundEquipment: readonly number[];
}

export const INITIAL_SAMPLE_STATE: SampleState = {
  favorite: true,
  activePage: "/oppskrifter",
  foundEquipment: [6],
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

function RecipePage({ set, state, onChange }: ExcerptProps) {
  const { favorite } = state;
  return (
    <div className={styles.recipePage}>
      <div>
        <HeroImageOverlay
          image={{ url: TZATZIKI.imageUrl ?? "", alt: "Tzatziki", width: 1200, height: 800 }}
          altFallback={TZATZIKI.title}
          top={<h3 className="emd-h1">{TZATZIKI.title}</h3>}
          bottom={
            <>
              <span className={`em-faint ${styles.heroMeta}`}>
                <MotifIcon set={set} motif="price" size={15} />
                {pricePerServing(TZATZIKI)}
              </span>
              <div style={{ display: "flex" }}>
                {TZATZIKI.dietChips.map((chip) => (
                  <Chip key={chip.label} kind={chip.kind} icon={chip.icon}>
                    {chip.label}
                  </Chip>
                ))}
              </div>
            </>
          }
        />
        <p className="em-muted" style={{ fontSize: 16, lineHeight: 1.5, marginTop: 16 }}>
          {TZATZIKI.description}
        </p>
        <button
          type="button"
          className="em-btn em-btn--ghost em-btn--sm"
          aria-pressed={favorite}
          onClick={() => onChange({ ...state, favorite: !favorite })}
          style={{ marginTop: 20, ...(favorite ? { color: "var(--em-accent)" } : {}) }}
        >
          <MotifIcon
            set={set}
            motif={favorite ? "heart" : "heartOff"}
            size={15}
            style={set === "today" && favorite ? { fill: "currentColor" } : undefined}
          />
          {favorite ? "Favoritt" : "Lagre som favoritt"}
        </button>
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

const MENU_MOTIFS: Readonly<Record<string, MotifId>> = {
  "/oppskrifter": "book",
  "/ingredienser": "ingredient",
  "/hva-kan-jeg-lage": "fridge",
  "/favoritter": "heart",
  "/handleliste": "cart",
};
const MENU_GROUPS = BASE_NAV.filter(
  (item): item is NavGroup =>
    item.kind === "group" && (item.label === "Utforsk" || item.label === MY_PAGES_LABEL),
);

function Menus({ set, state, onChange }: ExcerptProps) {
  return (
    <div className={styles.menus}>
      {MENU_GROUPS.map((group) => (
        <div key={group.label}>
          <h3 className={styles.menuTitle}>{group.label}</h3>
          <div className={`em-tabmenu ${styles.menu}`} role="menu" aria-label={group.label}>
            {group.items.map(({ href, label, icon }) => {
              const motif = MENU_MOTIFS[href];
              const active = state.activePage === href;
              return (
                <a
                  key={href}
                  href={href}
                  role="menuitem"
                  data-active={active}
                  aria-current={active ? "page" : undefined}
                  onClick={() => onChange({ ...state, activePage: href })}
                >
                  {motif ? (
                    <MotifIcon set={set} motif={motif} size={18} />
                  ) : (
                    <Icon name={icon} size={18} />
                  )}
                  <span>{label}</span>
                </a>
              );
            })}
          </div>
        </div>
      ))}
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
                          {checked ? <Icon name="check" size={13} /> : null}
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
    id: "oppskriftskort",
    title: "Oppskriftskort",
    note: "Rutene for helse, miljø og etikk har farge etter skåren. Ikonene må derfor være ensfargede her, som i dag.",
    Excerpt: RecipeCards,
  },
  {
    id: "oppskriftsside",
    title: "Oppskriftsside",
    note: "Ikonene har sine egne farger, og skåren vises med ord, tall og strek. Trykk på favoritt for å se begge tilstander.",
    Excerpt: RecipePage,
  },
  {
    id: "meny",
    title: "Meny",
    note: "Trykk på et punkt for å velge det. Konto, brukervurderinger og allergener har ingen ny tegning ennå.",
    Excerpt: Menus,
  },
  {
    id: "matlaging",
    title: "Utstyr i matlagingsmodus",
    note: "Falafel. Gryter, måleutstyr og kniver er tegnet på nytt. De andre kategoriene har dagens ikoner.",
    Excerpt: CookingEquipment,
  },
  {
    id: "skarniva",
    title: "Lav, høy og manglende skår",
    note: "Miljøikonet skal være det samme uansett skår. Det er tallet, ordet og streken som sier hvor god den er.",
    Excerpt: ScoreLevels,
  },
  {
    id: "forside",
    title: "Kort på forsiden",
    note: "«Hva kan jeg lage?» låner søkeikonet i dag og får sitt eget motiv i de nye settene.",
    Excerpt: FeatureCards,
  },
  {
    id: "proev",
    title: "Prøv også: ikoner i farger på kortet",
    note: "Dette er en idé, ikke dagens design. Ikonet står på lys flate, og skåren vises som en strek under, så ikonfarge og skårfarge ikke blandes.",
    Excerpt: OpenScores,
  },
];
