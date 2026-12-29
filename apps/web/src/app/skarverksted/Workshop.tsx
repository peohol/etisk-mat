"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ControlPanel } from "./ControlPanel";
import type { FrameControl } from "./frame";
import { PreviewFrame, type FrameSize } from "./PreviewFrame";
import { presetName, presetSetup, PRESETS, setupName, PRESET_IDS, type Setup } from "./presets";
import {
  RECIPE_KINDS,
  SCREEN_SECTIONS,
  SCREENS,
  SCREENS_FOR,
  type Recipe,
  type Screen,
} from "./screens";
import { isSameConfig, type GroupId } from "./settings";
import { filterValues, VISION_IDS, VISIONS, visionFilter } from "./vision";
import { useFavorites, useSession, WIDTHS, ZOOMS, type Favorites, type Session } from "./store";
import styles from "./workshop.module.css";

type Side = 0 | 1;
const SIDES: readonly Side[] = [0, 1];

const SECTIONS = (Object.keys(SCREEN_SECTIONS) as Screen["section"][]).map((id) => ({
  id,
  label: SCREEN_SECTIONS[id],
  screens: SCREENS.filter(({ section }) => section === id),
}));

const isTyping = (target: EventTarget | null) =>
  (target as Element | null)?.closest?.("input:not([type=range]), textarea, select") != null;

function useElementSize() {
  const [element, ref] = useState<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return [ref, size] as const;
}

/** Nettleserens forstørring gjør siden smalere og alt på den større. Her gjøres det samme med rammen. */
function frameSize(
  room: { width: number; height: number },
  { width, zoom }: Pick<Session, "width" | "zoom">,
): FrameSize {
  const device = WIDTHS.find(({ id }) => id === width)?.pixels ?? room.width;
  const fit = Math.min(1, room.width / device);
  const scale = fit * zoom;
  return { width: Math.round(device / zoom), height: Math.ceil(room.height / scale), scale };
}

const SPLIT_MIN_WIDTH = 640;

export function Workshop({ recipes }: { recipes: readonly Recipe[] }) {
  const [session, update] = useSession();
  const favorites = useFavorites();
  const [panelOpen, setPanelOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [visit, setVisit] = useState(0);
  /** Siden brukeren har gått til ved å trykke på lenker inne i appen. */
  const [wanderedTo, setWanderedTo] = useState<string | null>(null);
  const controls = useRef<[FrameControl | null, FrameControl | null]>([null, null]);
  const leader = useRef<Side>(0);
  const [stageRef, stage] = useElementSize();

  const swapOrHide = useCallback(
    (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target)) return;
      if (event.key === "h" || event.key === "H") setHidden((now) => !now);
      if (event.key === "b" || event.key === "B") {
        update(({ active }) => ({ active: active === 0 ? 1 : 0 }));
      }
    },
    [update],
  );
  useEffect(() => {
    window.addEventListener("keydown", swapOrHide);
    return () => window.removeEventListener("keydown", swapOrHide);
  }, [swapOrHide]);

  const follow = useCallback((side: Side, doc: Document) => {
    if (leader.current !== side) return;
    controls.current[side === 0 ? 1 : 0]?.scrollLike(doc);
  }, []);

  const recipe =
    recipes.find(({ slug }) => slug === session?.recipe)?.slug ?? recipes[0]?.slug ?? "";
  const screen = SCREENS.find(({ id }) => id === session?.screen) ?? SCREENS[0]!;
  const path = wanderedTo ?? screen.path(recipe);

  // To sider ved siden av hverandre blir for smalt på en mobil.
  const split = Boolean(session?.split) && stage.width >= SPLIT_MIN_WIDTH;
  const size = useMemo(() => {
    if (!session) return null;
    const width = split ? (stage.width - 12) / 2 : stage.width;
    const height = split ? stage.height - 44 : stage.height;
    return width > 0 && height > 0 ? frameSize({ width, height }, session) : null;
  }, [session, stage, split]);

  if (!session) return <div className={styles.root} />;

  const { setups, active } = session;
  const setup = setups[active];

  const changeSetup = (next: Setup, side: Side = active) =>
    update(({ setups: [first, second] }) => ({
      active: side,
      setups: side === 0 ? [next, second] : [first, next],
    }));
  const goTo = (change: Partial<Session>) => {
    setWanderedTo(null);
    setVisit((now) => now + 1);
    update(() => change);
  };
  const highlight = (group: GroupId) => controls.current[split ? active : 0]?.highlight(group);

  const goToGroup = (group: GroupId) => {
    const screens = SCREENS_FOR[group];
    return !screens || (!wanderedTo && screens.includes(screen.id))
      ? null
      : () => goTo({ screen: screens[0] });
  };
  /** Legger et oppsett ved siden av det man ser på. */
  const compare = (other: Setup) =>
    update(({ setups: [first, second], active: side }) => ({
      split: true,
      setups: side === 0 ? [first, other] : [other, second],
    }));

  const choices = (
    <Choices setup={setup} favorites={favorites.favorites} onChoose={(next) => changeSetup(next)} />
  );

  return (
    <div className={styles.root} data-hidden={hidden} data-panel={panelOpen}>
      {hidden ? null : (
        <header className={styles.bar}>
          <h1 className={styles.title}>Skårer</h1>
          <div className={styles.barChoices}>{choices}</div>
          <div className={styles.swap} role="group" aria-label="Bytt mellom to alternativer">
            {SIDES.map((side) => (
              <button
                key={side}
                type="button"
                aria-pressed={active === side}
                onClick={() => update(() => ({ active: side }))}
              >
                {setupName(setups[side])}
              </button>
            ))}
          </div>
          <div className={styles.view}>
            <label className={styles.field}>
              <span className="sr-only">Side i appen</span>
              <select
                value={wanderedTo ? "" : screen.id}
                onChange={(event) => goTo({ screen: event.target.value })}
              >
                {wanderedTo ? <option value="">Annen side</option> : null}
                {SECTIONS.map(({ id: section, label: heading, screens }) => (
                  <optgroup key={section} label={heading}>
                    {screens.map(({ id, label }) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            {screen.usesRecipe && !wanderedTo ? (
              <label className={styles.field}>
                <span className="sr-only">Oppskrift</span>
                <select value={recipe} onChange={(event) => goTo({ recipe: event.target.value })}>
                  {RECIPE_KINDS.map(({ id: kind, label: heading }) => (
                    <optgroup key={kind} label={heading}>
                      {recipes
                        .filter((item) => item.kind === kind)
                        .map(({ slug, title }) => (
                          <option key={slug} value={slug}>
                            {title}
                          </option>
                        ))}
                    </optgroup>
                  ))}
                </select>
              </label>
            ) : null}
            <label className={`${styles.field} ${styles.wideOnly}`}>
              <span className="sr-only">Skjermbredde</span>
              <select
                value={session.width}
                onChange={(event) => {
                  const next = WIDTHS.find(({ id }) => id === event.target.value);
                  if (next) update(() => ({ width: next.id }));
                }}
              >
                {WIDTHS.map(({ id, label }) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className={`${styles.field} ${styles.wideOnly}`}>
              <span className="sr-only">Forstørring</span>
              <select
                value={session.zoom}
                onChange={(event) => update(() => ({ zoom: Number(event.target.value) }))}
              >
                {ZOOMS.map((zoom) => (
                  <option key={zoom} value={zoom}>
                    {zoom === 1 ? "Vanlig størrelse" : `Forstørret ${zoom * 100} %`}
                  </option>
                ))}
              </select>
            </label>
            <label className={`${styles.field} ${styles.wideOnly}`}>
              <span className="sr-only">Fargesyn</span>
              <select
                value={session.vision}
                onChange={(event) => {
                  const next = VISION_IDS.find((id) => id === event.target.value);
                  if (next) update(() => ({ vision: next }));
                }}
              >
                {VISION_IDS.map((id) => (
                  <option key={id} value={id}>
                    {VISIONS[id].label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.wideOnly}
              aria-pressed={split}
              onClick={() => update(() => ({ split: !split }))}
            >
              Side om side
            </button>
            <button
              type="button"
              aria-pressed={panelOpen}
              aria-expanded={panelOpen}
              onClick={() => setPanelOpen(!panelOpen)}
            >
              Endre
            </button>
            <button type="button" onClick={() => setHidden(true)} title="Skjul menyene (H)">
              Skjul
            </button>
          </div>
        </header>
      )}

      <svg className="sr-only" aria-hidden="true">
        {VISION_IDS.map((id) => {
          const { matrix } = VISIONS[id];
          return matrix ? (
            <filter key={id} id={`syn-${id}`}>
              <feColorMatrix values={filterValues(matrix)} />
            </filter>
          ) : null;
        })}
      </svg>
      <div className={styles.stage} ref={stageRef}>
        {size
          ? (split ? SIDES : [0 as const]).map((slot) => {
              // Uten sammenligning er det én ramme, som bytter design uten å laste siden på nytt.
              const side = split ? slot : active;
              const shown = setups[side];
              return (
                <section key={slot} className={styles.pane} aria-label={setupName(shown)}>
                  {split && !hidden ? (
                    <button
                      type="button"
                      className={styles.paneTitle}
                      aria-pressed={active === side}
                      onClick={() => update(() => ({ active: side }))}
                    >
                      {setupName(shown)}
                      <span>
                        {active === side ? "Endres av valgene over" : "Trykk for å endre"}
                      </span>
                    </button>
                  ) : null}
                  <PreviewFrame
                    name={setupName(shown)}
                    config={shown.config}
                    screen={screen}
                    path={path}
                    visit={visit}
                    size={size}
                    filter={visionFilter(session.vision)}
                    onControl={(control) => {
                      controls.current[slot] = control;
                    }}
                    onNavigate={setWanderedTo}
                    onScroll={(doc) => follow(slot, doc)}
                    onKey={swapOrHide}
                    onUse={() => {
                      leader.current = slot;
                    }}
                  />
                </section>
              );
            })
          : null}
      </div>

      {panelOpen && !hidden ? (
        <ControlPanel
          setup={setup}
          favorites={favorites}
          choices={choices}
          onChange={({ base, name, config }) => changeSetup({ base, name, config })}
          onHighlight={highlight}
          goToGroup={goToGroup}
          onCompare={compare}
          onClose={() => setPanelOpen(false)}
        />
      ) : null}

      {hidden ? (
        <button
          type="button"
          className={styles.reveal}
          onClick={() => setHidden(false)}
          aria-label="Vis menyene igjen"
          title="Vis menyene igjen (H)"
        />
      ) : null}
    </div>
  );
}

function Choices({
  setup,
  favorites,
  onChoose,
}: {
  setup: Setup;
  favorites: Favorites["favorites"];
  onChoose: (setup: Setup) => void;
}) {
  return (
    <div className={styles.choices} role="group" aria-label="Alternativer">
      {PRESET_IDS.map((id) => (
        <button
          key={id}
          type="button"
          aria-pressed={!setup.name && setup.base === id}
          aria-label={presetName(id)}
          title={PRESETS[id].idea}
          onClick={() => onChoose(presetSetup(id))}
        >
          {PRESETS[id].mark}
          {PRESETS[id].mark === PRESETS[id].label ? null : <span> {PRESETS[id].label}</span>}
        </button>
      ))}
      {favorites.map(({ id, name, base, config }) => (
        <button
          key={id}
          type="button"
          className={styles.favorite}
          aria-pressed={setup.name === name && isSameConfig(setup.config, config)}
          onClick={() => onChoose({ base, name, config })}
        >
          {name}
        </button>
      ))}
    </div>
  );
}
