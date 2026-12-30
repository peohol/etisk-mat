"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { DRAWINGS } from "./drawings";
import { FilmDrawing } from "./FilmDrawing";
import { filmOptions } from "./film-settings";
import { FAMILIES, FAMILY_IDS, materialsIn, type FamilyId, type MaterialId } from "./materials";
import type { Setup } from "./presets";
import { chosenIn, withMaterial, type Config } from "./settings";
import { Scoped } from "./Scoped";
import { States } from "./States";
import { useSeen, useSkin } from "./use-skin";
import own from "./samples.module.css";
import styles from "./workshop.module.css";

/* Materialprøvene: hvert materiale i en stor flate, i den størrelsen det har i appen, med en lupe som viser det
   forstørret. */

const ZOOM = 5;
const ABOUT: Record<FamilyId, string> = {
  stone:
    "Bakgrunnen er én stor, rolig flate. Fine korn ligger i en flis, og de langsomme skyene i en annen og mye større, så mønsteret ikke gjentar seg der du ser det.",
  paper:
    "Kortene er ark som ligger på steinen. Kanten er helt skarp. Fibre og groper synes bare når lyset treffer dem.",
  clay: "Det du kan trykke på eller har valgt, er glasert og fanger lyset. Resten er rå, matt leire. Slik sier materialet selv hva som er hva.",
  film: "Kornet ligger bare i illustrasjonene, aldri på matfoto. Det følger lysheten og fargen i tegningen, og holder seg unna strekene.",
};

/** Oppsettet med akkurat dette materialet, og teksturen på. */
const sampleConfig = (config: Config, family: FamilyId, id: MaterialId, dark: boolean): Config => {
  const next = withMaterial(config, family, id, dark);
  return { ...next, [family]: { ...next[family], on: true } };
};

export function Samples({
  setup,
  dark,
  textures,
  density,
  onPick,
}: {
  setup: Setup;
  dark: boolean;
  textures: boolean;
  density: number;
  /** Bruker materialet i oppsettet, og åpner bryterne når `tune` er på. */
  onPick: (family: FamilyId, id: MaterialId, tune: boolean) => void;
}) {
  return (
    <div className={styles.wall}>
      {FAMILY_IDS.map((family) => (
        <section key={family} aria-labelledby={`prover-${family}`}>
          <header>
            <h2 id={`prover-${family}`}>{FAMILIES[family].label}</h2>
            <p>{ABOUT[family]}</p>
          </header>
          <ul className={styles.samples} data-family={family}>
            {materialsIn(family).map(([id, { label, idea }]) => {
              const inUse = chosenIn(setup.config, family, dark) === id;
              return (
                <li key={id}>
                  <Sample
                    family={family}
                    config={sampleConfig(setup.config, family, id, dark)}
                    dark={dark}
                    textures={textures}
                    density={density}
                  />
                  <div className={styles.about}>
                    <h3>{label}</h3>
                    <p>{idea}</p>
                    <div className={styles.links}>
                      <button
                        type="button"
                        aria-pressed={inUse}
                        onClick={() => onPick(family, id, false)}
                      >
                        {inUse ? "I bruk" : "Bruk"}
                      </button>
                      <button type="button" onClick={() => onPick(family, id, true)}>
                        Juster
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

function Sample({
  family,
  config,
  dark,
  textures,
  density,
}: {
  family: FamilyId;
  config: Config;
  dark: boolean;
  textures: boolean;
  density: number;
}) {
  const [ref, seen] = useSeen();
  const { skin } = useSkin(
    { base: "benk", name: null, config },
    dark ? "dark" : "light",
    textures,
    density,
    seen,
  );
  return (
    <Scoped rootRef={ref} skin={skin} dark={dark} className={styles.sample}>
      <Loupe>
        <Piece family={family} config={config} textures={textures} density={density} />
      </Loupe>
    </Scoped>
  );
}

function Piece({
  family,
  config,
  textures,
  density,
}: {
  family: FamilyId;
  config: Config;
  textures: boolean;
  density: number;
}) {
  if (family === "stone") return <div className={own.fill} data-mat="stone" />;
  if (family === "paper") return <div className={`em-card ${own.sheet}`} />;
  if (family === "film") {
    return (
      <div className={`em-card ${own.sheet} ${own.center}`}>
        <FilmDrawing
          src={DRAWINGS.winter}
          film={textures ? filmOptions(config) : null}
          width={400}
          density={density}
        />
      </div>
    );
  }
  return (
    <div className={`em-card ${own.sheet} ${own.clay}`}>
      <div className={own.slabs} aria-hidden="true">
        <span className="em-btn em-btn--primary">Glasur</span>
        <span className="em-filterchip" aria-pressed="true">
          Valgt
        </span>
        <span className="em-btn em-btn--ghost">Rå leire</span>
      </div>
      <States />
    </div>
  );
}

/** Rund lupe nederst til høyre. Den viser stedet pekeren er over, eller stedet man trykker på. */
function Loupe({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      const { clientWidth, clientHeight } = element;
      const start = {
        w: clientWidth,
        h: clientHeight,
        x: clientWidth * 0.34,
        y: clientHeight * 0.42,
      };
      for (const [name, value] of Object.entries(start)) {
        element.style.setProperty(`--${name}`, `${value}px`);
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const move = (x: number, y: number) => {
    const element = ref.current;
    if (!element) return;
    const box = element.getBoundingClientRect();
    element.style.setProperty("--x", `${x - box.left}px`);
    element.style.setProperty("--y", `${y - box.top}px`);
  };
  return (
    <div
      ref={ref}
      className={own.loupe}
      style={{ "--zoom": ZOOM } as CSSProperties}
      onPointerMove={(event) => move(event.clientX, event.clientY)}
      onPointerDown={(event) => move(event.clientX, event.clientY)}
    >
      <div className={own.piece}>{children}</div>
      <div className={own.lens} data-mat="stone" aria-hidden="true" inert>
        <div className={own.magnified}>{children}</div>
      </div>
    </div>
  );
}
