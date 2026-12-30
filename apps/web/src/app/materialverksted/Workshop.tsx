"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Combos } from "./Combos";
import { Pick } from "./controls";
import { filmOptions } from "./film-settings";
import { Panel, type Tab } from "./Panel";
import { PreviewFrame, type FrameSize } from "./PreviewFrame";
import {
  changed,
  isToday,
  PRESET_IDS,
  PRESETS,
  presetSetup,
  setupName,
  type Setup,
} from "./presets";
import { Samples } from "./Samples";
import { SCREENS, type Screen, type ScreenId } from "./screens";
import { isSame, withMaterial } from "./settings";
import {
  useSavedSetups,
  useSession,
  VIEWS,
  WIDTHS,
  type Saved,
  type Session,
  type ViewId,
} from "./store";
import { useDensity, useSkin } from "./use-skin";
import styles from "./workshop.module.css";

type Side = 0 | 1;
const SIDES: readonly Side[] = [0, 1];
const other = (side: Side): Side => (side === 0 ? 1 : 0);
const SPLIT_MIN_WIDTH = 640;
const PANE_GAP = 12;
const PANE_TITLE = 44;

const isTyping = (target: EventTarget | null) =>
  (target as Element | null)?.closest?.(
    "input:not([type=range], [type=checkbox]), textarea, select",
  ) != null;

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

function frameSize(
  room: { width: number; height: number },
  width: Session["width"],
): FrameSize | null {
  if (room.width <= 0 || room.height <= 0) return null;
  const device = Math.round(WIDTHS[width].pixels ?? room.width);
  const scale = Math.min(1, room.width / device);
  return { width: device, height: Math.ceil(room.height / scale), scale };
}

export function Workshop() {
  const { session, update, reset } = useSession();
  if (!session) return <div className={styles.root} />;
  return <Loaded session={session} update={update} reset={reset} />;
}

function Loaded({
  session,
  update,
  reset,
}: {
  session: Session;
  update: ReturnType<typeof useSession>["update"];
  reset: () => void;
}) {
  const { view, active, setups, dark, textures, width } = session;
  const saved = useSavedSetups();
  const [panelOpen, setPanelOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("stone");
  const [hidden, setHidden] = useState(false);
  /** Stedet i appen. `visit` øker når man velger et sted på nytt, og `path` følger lenkene man trykker på. */
  const [place, setPlace] = useState<{ path: string; visit: number; screen: ScreenId }>({
    path: SCREENS[session.screen].path,
    visit: 0,
    screen: session.screen,
  });
  const views = useRef<[Window | null, Window | null]>([null, null]);
  const leader = useRef<Side>(0);
  const [stageRef, stage] = useElementSize();
  const density = useDensity();
  const mode = dark ? "dark" : "light";

  const onKey = useCallback(
    (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target)) return;
      const key = event.key.toLowerCase();
      if (key === "h") setHidden((now) => !now);
      if (key === "b") update(({ active: side }) => ({ active: other(side) }));
      if (key === "t") update(({ textures: now }) => ({ textures: !now }));
      if (key === "m") update(({ dark: now }) => ({ dark: !now }));
    },
    [update],
  );
  useEffect(() => {
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onKey]);

  const using = view === "use";
  // To sider ved siden av hverandre blir for smalt på en mobil.
  const split = using && session.split && stage.width >= SPLIT_MIN_WIDTH;
  const size = useMemo(
    () =>
      frameSize(
        {
          width: split ? (stage.width - PANE_GAP) / 2 : stage.width,
          height: split && !hidden ? stage.height - PANE_TITLE : stage.height,
        },
        width,
      ),
    [stage, split, hidden, width],
  );
  // Begge oppsettene holdes klare, så det går på et blunk å bytte.
  const skins = [
    useSkin(setups[0], mode, textures, density),
    useSkin(setups[1], mode, textures, density),
  ] as const;

  const setup = setups[active];
  const changeSetup = (next: Setup) =>
    update(({ setups: [first, second], active: side }) => ({
      setups: side === 0 ? [next, second] : [first, next],
    }));
  /** Legger et oppsett ved siden av det man ser på. */
  const compare = (beside: Setup) =>
    update(({ setups: [first, second], active: side }) => ({
      view: "use",
      split: true,
      setups: side === 0 ? [first, beside] : [beside, second],
    }));
  const go = (screen: ScreenId) => {
    update(() => ({ screen, view: "use" }));
    setPlace(({ visit }) => ({ path: SCREENS[screen].path, visit: visit + 1, screen }));
  };
  const { label: screenLabel, prepare }: Screen = SCREENS[place.screen];

  return (
    <div className={styles.root} data-panel={panelOpen && !hidden} data-view={view}>
      {hidden ? null : (
        <header className={styles.bar}>
          <h1 className="sr-only">Materialverksted</h1>
          <nav className={styles.views} aria-label="Deler av verkstedet">
            {(Object.keys(VIEWS) as ViewId[]).map((id) => (
              <button
                key={id}
                type="button"
                aria-current={view === id ? "page" : undefined}
                onClick={() => update(() => ({ view: id }))}
              >
                {VIEWS[id]}
              </button>
            ))}
          </nav>
          {view === "combos" ? null : (
            <>
              <div className={styles.swap} role="group" aria-label="Bytt mellom to oppsett">
                {SIDES.map((side) => (
                  <button
                    key={side}
                    type="button"
                    aria-pressed={active === side}
                    onClick={() => update(() => ({ active: side }))}
                    title={side === active ? "Dette justerer du nå" : "Bytt hit (B)"}
                  >
                    <small>{side + 1}</small> {setupName(setups[side])}
                  </button>
                ))}
              </div>
              <Choices setup={setup} saved={saved.saved} onChoose={changeSetup} />
            </>
          )}
          <div className={styles.tail}>
            <button
              type="button"
              role="switch"
              aria-checked={textures}
              className={styles.toggle}
              title="Slå alle teksturene av og på (T)"
              onClick={() => update(() => ({ textures: !textures }))}
            >
              Teksturer
            </button>
            <button
              type="button"
              role="switch"
              aria-checked={dark}
              className={styles.toggle}
              title="Bytt mellom lys og mørk modus (M)"
              onClick={() => update(() => ({ dark: !dark }))}
            >
              <span>
                Mørk<span className={styles.wideOnly}> modus</span>
              </span>
            </button>
            {using ? (
              <>
                <Pick label="Sted i appen" value={session.screen} options={SCREENS} onChange={go} />
                <Pick
                  label="Skjermbredde"
                  className={styles.wideOnly}
                  value={width}
                  options={WIDTHS}
                  onChange={(id) => update(() => ({ width: id }))}
                />
                <button
                  type="button"
                  className={styles.wideOnly}
                  aria-pressed={split}
                  onClick={() => update(() => ({ split: !split }))}
                >
                  Side om side
                </button>
              </>
            ) : null}
            {view === "combos" ? null : (
              <button
                type="button"
                aria-expanded={panelOpen}
                aria-pressed={panelOpen}
                onClick={() => setPanelOpen(!panelOpen)}
              >
                Juster
              </button>
            )}
            {using ? (
              <button
                type="button"
                className={styles.hide}
                onClick={() => setHidden(true)}
                title="Skjul menyene (H)"
              >
                Skjul
              </button>
            ) : null}
          </div>
        </header>
      )}

      <div className={styles.stage} ref={stageRef}>
        {view === "samples" ? (
          <Samples
            setup={isToday(setup) ? presetSetup("benk") : setup}
            dark={dark}
            textures={textures}
            density={density}
            onPick={(family, id, tune) => {
              changeSetup(changed(setup, (config) => withMaterial(config, family, id, dark)));
              if (!tune) return;
              setTab(family);
              setPanelOpen(true);
            }}
          />
        ) : null}
        {view === "combos" ? (
          <Combos
            dark={dark}
            textures={textures}
            density={density}
            onOpen={(chosen) => {
              changeSetup(chosen);
              update(() => ({ view: "use" }));
            }}
            onCompare={(chosen) =>
              update(() => ({
                view: "use",
                split: true,
                active: 1,
                setups: [presetSetup("today"), chosen],
              }))
            }
          />
        ) : null}
        {using && size
          ? (split ? SIDES : [0 as const]).map((slot) => {
              // Uten sammenligning er det én ramme, som bytter materialer uten å laste siden på nytt.
              const side = split ? slot : active;
              const own = setups[side];
              const name = setupName(own);
              return (
                <section key={slot} className={styles.pane} aria-label={name}>
                  {split && !hidden ? (
                    <button
                      type="button"
                      className={styles.paneTitle}
                      aria-pressed={active === side}
                      onClick={() => update(() => ({ active: side }))}
                    >
                      {name}
                      <span>
                        {active === side ? "Dette justerer du nå" : "Trykk for å justere"}
                      </span>
                    </button>
                  ) : null}
                  <PreviewFrame
                    title={`${screenLabel}: ${name}`}
                    path={place.path}
                    prepare={prepare}
                    visit={place.visit}
                    state={skins[side]}
                    film={isToday(own) || !textures ? null : filmOptions(own.config)}
                    dark={dark}
                    density={density}
                    size={size}
                    onKey={onKey}
                    onScroll={(source) => {
                      const beside = views.current[other(slot)];
                      // Materialene endrer ingen mål, så samme rulleposisjon er samme sted.
                      if (beside && leader.current === slot) {
                        beside.scrollTo({ top: source.scrollY, behavior: "instant" });
                      }
                    }}
                    onUse={() => {
                      leader.current = slot;
                    }}
                    onNavigate={(path) => setPlace((now) => ({ ...now, path }))}
                    register={(frame) => {
                      views.current[slot] = frame;
                    }}
                  />
                </section>
              );
            })
          : null}
        <Notice
          failed={skins.some(({ failed }) => failed)}
          lightOnly={using && dark && (split ? setups : [setup]).some(isToday)}
          shrunk={using && size !== null && size.scale < 0.9}
        />
      </div>

      {panelOpen && !hidden && view !== "combos" ? (
        <Panel
          setup={setup}
          tab={tab}
          dark={dark}
          skin={skins[active].skin}
          saved={saved}
          onTab={setTab}
          onChange={changeSetup}
          onCompare={compare}
          onResetAll={reset}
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

/** Det man må vite for å dømme riktig ut fra det man ser. */
function Notice({
  failed,
  lightOnly,
  shrunk,
}: {
  failed: boolean;
  lightOnly: boolean;
  shrunk: boolean;
}) {
  const text = failed
    ? "Nettleseren klarte ikke å lage teksturene."
    : lightOnly
      ? "Appen har ingen mørk modus i dag, så «I dag» er alltid lys."
      : shrunk
        ? "Siden er forminsket, så teksturene synes mindre enn de vil gjøre på ekte."
        : null;
  return text ? (
    <p className={styles.notice} role="status">
      {text}
    </p>
  ) : null;
}

function Choices({
  setup,
  saved,
  onChoose,
}: {
  setup: Setup;
  saved: readonly Saved[];
  onChoose: (setup: Setup) => void;
}) {
  return (
    <div className={styles.choices} role="group" aria-label="Kombinasjoner">
      {PRESET_IDS.map((id) => (
        <button
          key={id}
          type="button"
          aria-pressed={!setup.name && setup.base === id}
          title={PRESETS[id].idea}
          onClick={() => onChoose(presetSetup(id))}
        >
          {PRESETS[id].mark}
        </button>
      ))}
      {saved.map((item) => (
        <button
          key={item.id}
          type="button"
          className={styles.favorite}
          aria-pressed={setup.name === item.setup.name && isSame(setup.config, item.setup.config)}
          onClick={() => onChoose(item.setup)}
        >
          {item.setup.name}
        </button>
      ))}
    </div>
  );
}
