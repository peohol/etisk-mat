"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { optionsOf, Pick } from "./controls";
import { FAMILY_IDS, loadDrawing } from "./drawings";
import { Gallery } from "./Gallery";
import { Overview } from "./Overview";
import { Panel } from "./Panel";
import { PreviewFrame, type FrameSize } from "./PreviewFrame";
import { PRESET_IDS, presetName, PRESETS, presetSetup, setupName, type Setup } from "./presets";
import { familyLook, isSameConfig, withSpot } from "./settings";
import { framePath, SITUATION_IDS, SITUATIONS } from "./situations";
import {
  useSavedSetups,
  useSession,
  useStars,
  VIEWS,
  WIDTHS,
  ZOOMS,
  type Saved,
  type Session,
  type ViewId,
} from "./store";
import styles from "./workshop.module.css";

type Side = 0 | 1;
const SIDES: readonly Side[] = [0, 1];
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

/** Nettleserens forstørring gjør siden smalere og alt på den større. Her gjøres det samme med rammen. */
function frameSize(
  room: { width: number; height: number },
  { width, zoom }: { width: Session["width"]; zoom: number },
): FrameSize {
  const device = WIDTHS[width].pixels ?? room.width;
  const scale = Math.min(1, room.width / device) * zoom;
  return {
    width: Math.round(device / zoom),
    height: Math.ceil(room.height / scale),
    scale,
  };
}

/** Kopierer hvor langt ned siden er rullet, så begge sidene viser samme sted. */
function scrollLike(target: Window, source: Window): void {
  const room = (view: Window) =>
    (view.document.scrollingElement?.scrollHeight ?? 0) - view.innerHeight;
  const share = room(source) > 0 ? source.scrollY / room(source) : 0;
  target.scrollTo({ top: share * Math.max(0, room(target)), behavior: "instant" });
}

export function Workshop() {
  const { session, update, reset } = useSession();
  const saved = useSavedSetups();
  const stars = useStars();
  const [panelOpen, setPanelOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [replay, setReplay] = useState(0);
  const views = useRef<[Window | null, Window | null]>([null, null]);
  const leader = useRef<Side>(0);
  const [stageRef, stage] = useElementSize();

  const onKey = useCallback(
    (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target)) return;
      const key = event.key.toLowerCase();
      if (key === "h") setHidden((now) => !now);
      if (key === "b") update(({ active }) => ({ active: active === 0 ? 1 : 0 }));
    },
    [update],
  );
  useEffect(() => {
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onKey]);

  // Henter alle retningene på forhånd, så det går på et blunk å bytte.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      for (const family of FAMILY_IDS) void loadDrawing(family, "pot");
    }, 1500);
    return () => window.clearTimeout(timer);
  }, []);

  const using = session?.view === "use";
  // To sider ved siden av hverandre blir for smalt på en mobil.
  const split = Boolean(using && session?.split) && stage.width >= SPLIT_MIN_WIDTH;
  const width = session?.width ?? "fit";
  const zoom = session?.zoom ?? 1;
  const size = useMemo(() => {
    const room = {
      width: split ? (stage.width - PANE_GAP) / 2 : stage.width,
      height: split && !hidden ? stage.height - PANE_TITLE : stage.height,
    };
    return room.width > 0 && room.height > 0 ? frameSize(room, { width, zoom }) : null;
  }, [stage, split, hidden, width, zoom]);
  const setups = session?.setups;
  const states = useMemo(() => setups?.map((setup) => ({ setup, replay })), [setups, replay]);

  if (!session || !states) return <div className={styles.root} />;
  const { view, active, situation } = session;
  const setup = session.setups[active];

  const changeSetup = (next: Setup) =>
    update(({ setups: [first, second], active: side }) => ({
      setups: side === 0 ? [next, second] : [first, next],
    }));
  /** Legger et oppsett ved siden av det man ser på. */
  const compare = (other: Setup) =>
    update(({ setups: [first, second], active: side }) => ({
      view: "use",
      split: true,
      setups: side === 0 ? [first, other] : [other, second],
    }));
  const go = (next: ViewId) => update(() => ({ view: next }));

  const choices = <Choices setup={setup} saved={saved.saved} onChoose={changeSetup} />;

  return (
    <div className={styles.root} data-panel={panelOpen && !hidden} data-view={view}>
      {hidden ? null : (
        <header className={styles.bar}>
          <h1 className="sr-only">Illustrasjonsverksted</h1>
          <nav className={styles.views} aria-label="Deler av verkstedet">
            {(Object.keys(VIEWS) as ViewId[]).map((id) => (
              <button
                key={id}
                type="button"
                aria-current={view === id ? "page" : undefined}
                onClick={() => go(id)}
              >
                {VIEWS[id]}
              </button>
            ))}
          </nav>
          {view === "gallery" ? null : (
            <>
              <div className={styles.swap} role="group" aria-label="Bytt mellom to alternativer">
                {SIDES.map((side) => (
                  <button
                    key={side}
                    type="button"
                    aria-pressed={active === side}
                    onClick={() => update(() => ({ active: side }))}
                    title={side === active ? "Dette endrer du nå" : "Bytt hit (B)"}
                  >
                    <small>{side + 1}</small> {setupName(session.setups[side])}
                  </button>
                ))}
              </div>
              {choices}
            </>
          )}
          <div className={styles.tail}>
            {using ? (
              <>
                <Pick
                  label="Sted i appen"
                  value={situation}
                  options={optionsOf(SITUATIONS)}
                  onChange={(id) => update(() => ({ situation: id }))}
                />
                <Pick
                  label="Skjermbredde"
                  className={styles.wideOnly}
                  value={width}
                  options={optionsOf(WIDTHS)}
                  onChange={(id) => update(() => ({ width: id }))}
                />
                <Pick
                  label="Tekststørrelse"
                  className={styles.wideOnly}
                  value={String(zoom)}
                  options={ZOOMS.map((value) => ({
                    id: String(value),
                    label: value === 1 ? "Vanlig tekst" : `Forstørret ${value * 100} %`,
                  }))}
                  onChange={(id) => update(() => ({ zoom: Number(id) }))}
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
            <button
              type="button"
              aria-expanded={panelOpen}
              aria-pressed={panelOpen}
              onClick={() => setPanelOpen(!panelOpen)}
            >
              {view === "gallery" ? "Farger og strek" : "Endre"}
            </button>
            {using ? (
              <button type="button" onClick={() => setHidden(true)} title="Skjul menyene (H)">
                Skjul
              </button>
            ) : null}
          </div>
        </header>
      )}

      <div className={styles.stage} ref={stageRef}>
        {view === "gallery" ? (
          <Gallery
            state={session.gallery}
            look={familyLook(setup.config)}
            stars={stars}
            onChange={(change) => update(({ gallery }) => ({ gallery: { ...gallery, ...change } }))}
            onUse={({ family, motif }) => {
              const id =
                SITUATION_IDS.find((other) => SITUATIONS[other].layout.motif === motif) ??
                "forside";
              // Dagens design skal stå urørt i den andre ruta, så det er noe å sammenligne med.
              const config = withSpot(setup.config, id, { show: "drawing", family, motif });
              changeSetup({ ...setup, config });
              update(() => ({ view: "use", situation: id }));
            }}
          />
        ) : null}
        {view === "overview" ? (
          <Overview
            setup={setup}
            onChange={changeSetup}
            onOpen={(id) => update(() => ({ view: "use", situation: id }))}
          />
        ) : null}
        {using && size
          ? (split ? SIDES : [0 as const]).map((slot) => {
              // Uten sammenligning er det én ramme, som bytter oppsett uten å laste siden på nytt.
              const side = split ? slot : active;
              const name = setupName(session.setups[side]);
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
                      <span>{active === side ? "Dette endrer du nå" : "Trykk for å endre"}</span>
                    </button>
                  ) : null}
                  <PreviewFrame
                    title={`${SITUATIONS[situation].label}: ${name}`}
                    path={framePath(situation)}
                    state={states[side]!}
                    size={size}
                    onKey={onKey}
                    onScroll={(source) => {
                      const other = views.current[slot === 0 ? 1 : 0];
                      if (other && leader.current === slot) scrollLike(other, source);
                    }}
                    onUse={() => {
                      leader.current = slot;
                    }}
                    register={(frame) => {
                      views.current[slot] = frame;
                    }}
                  />
                </section>
              );
            })
          : null}
      </div>

      {panelOpen && !hidden ? (
        <Panel
          setup={setup}
          situation={view === "use" ? situation : null}
          saved={saved}
          onChange={changeSetup}
          onCompare={compare}
          onReplay={() => setReplay((count) => count + 1)}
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
    <div className={styles.choices} role="group" aria-label="Alternativer">
      {PRESET_IDS.map((id) => (
        <button
          key={id}
          type="button"
          aria-pressed={!setup.name && setup.base === id}
          aria-label={presetName(id)}
          title={`${presetName(id)}. ${PRESETS[id].idea}`}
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
          aria-pressed={
            setup.name === item.setup.name && isSameConfig(setup.config, item.setup.config)
          }
          onClick={() => onChoose(item.setup)}
        >
          {item.setup.name}
        </button>
      ))}
    </div>
  );
}
