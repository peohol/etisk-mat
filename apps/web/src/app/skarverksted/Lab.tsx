"use client";

import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { z } from "zod";
import type { ScoreDimension } from "@etisk-mat/domain";
import { DETAIL_DIMENSIONS, dimLabel } from "@etisk-mat/ui";
import { RecipeCard } from "@/components/RecipeCard";
import { MinScoreSlider as MinScoreSliderToday } from "@/components/RecipesList";
import {
  CONFIDENCE_LEVELS,
  demoScore,
  demoScores,
  ethicsOf,
  OWN_DIMENSIONS,
  partsOf,
  SCENARIOS,
  type DemoSet,
  type DemoValue,
} from "./demo";
import styles from "./lab.module.css";
import { isChanged, presetName, PRESET_IDS, PRESETS } from "./presets";
import { isSameConfig, type ScoreConfig, type Surface } from "./settings";
import { CompactScores, ExplanationPanel, MinScoreSlider, ScoreList, ScoreRow } from "./viz";
import { useDesign, useScoreConfig, WithDesign } from "./viz/design";
import { ExplanationBody } from "./viz/explanation";
import { SingleScore } from "./viz/scores";

/* Prøvesidene med tenkte verdier. Skårene tegnes av de samme komponentene som på de ekte sidene. */

export function DemoNote({ children }: { children?: ReactNode }) {
  return (
    <p className={styles.demo}>
      <strong>Demonstrasjon.</strong>{" "}
      {children ??
        "Skårene her er tenkte verdier, ikke ekte vurderinger. Ingenting lagres i databasen."}
    </p>
  );
}

export function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Readonly<Record<T, string>>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className={styles.choice} role="group" aria-label={label}>
      {(Object.keys(options) as T[]).map((id) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}>
          {options[id]}
        </button>
      ))}
    </div>
  );
}

/* ── Prøv egne verdier ────────────────────────────────────────────────────── */

const demoValue = z.object({
  value: z.number().min(0).max(100).nullable(),
  confidence: z.number().min(0).max(1),
});
const demoSet = z.object({
  health: demoValue,
  environment: demoValue,
  welfare: demoValue,
  ethics: demoValue.optional(),
});
const labSchema = z.object({ first: demoSet, second: demoSet.nullable() });
type LabState = z.infer<typeof labSchema>;

const LAB_KEY = "etiskmat:skarer:verdier";
const START: LabState = { first: SCENARIOS[3]!.first, second: null };

function readLab(): LabState {
  try {
    return labSchema.parse(JSON.parse(localStorage.getItem(LAB_KEY) ?? ""));
  } catch {
    return START;
  }
}

/** Verdiene deles mellom de to rammene når man sammenligner to design side om side. */
function useLab() {
  const [state, setState] = useState(START);
  useEffect(() => {
    const read = () => setState(readLab());
    read();
    window.addEventListener("storage", read);
    return () => window.removeEventListener("storage", read);
  }, []);
  return [
    state,
    (next: LabState) => {
      setState(next);
      try {
        localStorage.setItem(LAB_KEY, JSON.stringify(next));
      } catch {
        // Uten lagring virker siden fortsatt, men uten at rammene følger hverandre.
      }
    },
  ] as const;
}

export function Values() {
  const [{ first, second }, setLab] = useLab();
  const [why, setWhy] = useState<{ dimension: ScoreDimension; set: DemoSet } | null>(null);
  const chosen = SCENARIOS.find(
    (scenario) =>
      JSON.stringify([scenario.first, scenario.second ?? null]) === JSON.stringify([first, second]),
  );
  const sets = second ? [first, second] : [first];
  return (
    <>
      <DemoNote />
      <div className={styles.scenarios} role="group" aria-label="Ferdige eksempler">
        {SCENARIOS.map((scenario) => (
          <button
            key={scenario.id}
            type="button"
            aria-pressed={chosen === scenario}
            onClick={() => setLab({ first: scenario.first, second: scenario.second ?? null })}
          >
            {scenario.label}
          </button>
        ))}
      </div>
      <div className={styles.sets} data-two={second ? true : undefined}>
        {sets.map((set, index) => (
          <section key={index} className={styles.set} aria-label={`Rett ${"AB"[index]}`}>
            <Editor
              name={`Rett ${"AB"[index]}`}
              set={set}
              onChange={(next) =>
                setLab(index === 0 ? { first: next, second } : { first, second: next })
              }
            />
            <div className={styles.shown}>
              <RecipeCard
                href="#"
                title={`Tenkt rett ${"AB"[index]}`}
                meta={[{ icon: "clock", label: "30 min" }]}
                scores={demoScores(set)}
              />
              <div className={`em-card em-card--pad ${styles.stack}`}>
                <CompactScores scores={demoScores(set)} surface="list" />
              </div>
              <div className={`em-card em-card--pad ${styles.stack}`}>
                <ScoreList
                  scores={demoScores(set)}
                  onWhy={(dimension) => setWhy({ dimension, set })}
                />
              </div>
            </div>
          </section>
        ))}
      </div>
      <button
        type="button"
        className="em-btn em-btn--ghost"
        onClick={() => setLab({ first, second: second ? null : first })}
      >
        {second ? "Vis bare én rett" : "Sammenlign med en rett til"}
      </button>
      {why ? (
        <ExplanationPanel
          subject={{
            dimension: why.dimension,
            score: demoScores(why.set).find((score) => score.dimension === why.dimension),
            subjectTitle: "Demonstrasjon",
          }}
          centered
          onClose={() => setWhy(null)}
        />
      ) : null}
    </>
  );
}

function Editor({
  name,
  set,
  onChange,
}: {
  name: string;
  set: DemoSet;
  onChange: (set: DemoSet) => void;
}) {
  const computed = ethicsOf(set);
  return (
    <div className={styles.editor}>
      {OWN_DIMENSIONS.map((dimension) => (
        <ValueInput
          key={dimension}
          label={dimLabel(dimension)}
          name={name}
          value={set[dimension]}
          onChange={(value) => onChange({ ...set, [dimension]: value })}
        />
      ))}
      <ValueInput
        label={dimLabel("ethics")}
        name={name}
        value={set.ethics ?? computed}
        locked={!set.ethics}
        onChange={(ethics) => onChange({ ...set, ethics })}
      />
      <label className={styles.check}>
        <input
          type="checkbox"
          checked={!set.ethics}
          onChange={(event) =>
            onChange({ ...set, ethics: event.target.checked ? undefined : computed })
          }
        />
        Regn etikken av de tre andre, med appens formel
      </label>
    </div>
  );
}

function ValueInput({
  label,
  name,
  value: { value, confidence },
  locked = false,
  onChange,
}: {
  label: string;
  name: string;
  value: DemoValue;
  locked?: boolean;
  onChange: (value: DemoValue) => void;
}) {
  const [last, setLast] = useState(50);
  const missing = value === null;
  const set = (next: number) => {
    if (Number.isFinite(next)) {
      onChange({ value: Math.min(100, Math.max(0, next)), confidence });
    }
  };
  const level =
    [...CONFIDENCE_LEVELS].reverse().find((option) => option.value <= confidence + 0.1) ??
    CONFIDENCE_LEVELS[0];
  return (
    <fieldset className={styles.input} disabled={locked}>
      <legend>{label}</legend>
      <input
        type="range"
        min={0}
        max={100}
        step={1}
        disabled={missing}
        value={value ?? 0}
        aria-label={`${label}, ${name}`}
        onChange={(event) => set(Number(event.target.value))}
      />
      <input
        type="number"
        min={0}
        max={100}
        step="any"
        disabled={missing}
        value={value === null ? "" : Math.round(value * 10) / 10}
        aria-label={`Nøyaktig verdi for ${label}, ${name}`}
        onChange={(event) => set(event.target.valueAsNumber)}
      />
      <select
        disabled={missing}
        value={level.value}
        aria-label={`Datagrunnlag for ${label}, ${name}`}
        onChange={(event) => onChange({ value, confidence: Number(event.target.value) })}
      >
        {CONFIDENCE_LEVELS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <label className={styles.check}>
        <input
          type="checkbox"
          checked={missing}
          onChange={(event) => {
            if (value !== null) setLast(value);
            onChange({
              value: event.target.checked ? null : last,
              confidence: confidence || CONFIDENCE_LEVELS[2].value,
            });
          }}
        />
        Mangler
      </label>
    </fieldset>
  );
}

/* ── Gode, dårlige og manglende ───────────────────────────────────────────── */

export function States() {
  return (
    <>
      <DemoNote />
      <div className="emd-cards">
        {SCENARIOS.flatMap(({ id, label, first, second }) =>
          (second ? [first, second] : [first]).map((set, index) => (
            <RecipeCard
              key={`${id}-${index}`}
              href="#"
              title={second ? `${label} (${"AB"[index]})` : label}
              scores={demoScores(set)}
            />
          )),
        )}
      </div>
    </>
  );
}

/* ── Galleriet ────────────────────────────────────────────────────────────── */

interface Sample {
  label: string;
  value: DemoValue;
}
const known = (value: number, confidence = 0.65): Sample => ({
  label: String(value),
  value: { value, confidence },
});
const SAMPLES: readonly Sample[] = [
  ...[0, 10, 25, 39, 40, 50, 64, 65, 80, 100].map((value) => known(value)),
  { label: "Mangler", value: { value: null, confidence: 0 } },
  { label: "72, foreløpig", value: { value: 72, confidence: 0.1 } },
  { label: "72, svakt", value: { value: 72, confidence: 0.35 } },
  { label: "72, sterkt", value: { value: 72, confidence: 0.9 } },
];

const GALLERY = {
  card: "Kort",
  list: "Tett liste",
  page: "Oppskriftsside",
  detail: "«Hvorfor?»",
  filter: "Filter",
} as const satisfies Record<Surface, string>;
const SETS = SCENARIOS.filter(({ id }) =>
  ["ulike", "middels", "en-mangler", "usikker-hoy"].includes(id),
);

export function Gallery() {
  const current = useScoreConfig();
  const [surface, setSurface] = useState<Surface>("card");
  const own = PRESET_IDS.every((id) => !isSameConfig(current, PRESETS[id].config));
  const designs: { id: string; name: string; idea: string; config: ScoreConfig }[] = [
    ...(own ? [{ id: "own", name: "Ditt oppsett nå", idea: "", config: current }] : []),
    ...PRESET_IDS.map((id) => ({
      id,
      name: presetName(id),
      idea: PRESETS[id].idea,
      config: PRESETS[id].config,
    })),
  ];
  return (
    <>
      <DemoNote>
        Alle designene med de samme tenkte verdiene. 40 og 65 er der nivået skifter fra lav til
        middels og fra middels til god.
      </DemoNote>
      <Choice label="Hvor skåren vises" options={GALLERY} value={surface} onChange={setSurface} />
      <div className={styles.gallery}>
        {designs.map(({ id, name, idea, config }) => (
          <section key={id}>
            <header>
              <h2>{name}</h2>
              <p>{idea}</p>
            </header>
            <WithDesign config={config}>
              <Specimen surface={surface} />
            </WithDesign>
          </section>
        ))}
      </div>
    </>
  );
}

function Specimen({ surface }: { surface: Surface }) {
  const design = useDesign("detail");
  const today = design.look.form === "today";
  switch (surface) {
    case "card":
    case "list":
      return (
        <>
          <div className={styles.sets4} data-surface={surface}>
            {SETS.map(({ id, label, first }) => (
              <figure key={id}>
                <CompactScores scores={demoScores(first)} surface={surface} />
                <figcaption>{label}</figcaption>
              </figure>
            ))}
          </div>
          <div className={styles.samples} data-surface={surface}>
            {SAMPLES.map(({ label, value }) => (
              <figure key={label}>
                <SingleScore
                  dimension="environment"
                  score={demoScore("environment", value)}
                  surface={surface}
                />
                <figcaption>{label}</figcaption>
              </figure>
            ))}
          </div>
        </>
      );
    case "page":
      return (
        <div className={styles.samples} data-surface="page">
          {SAMPLES.map(({ label, value }) => (
            <ScoreRow
              key={label}
              dimension="environment"
              score={demoScore("environment", value)}
              onWhy={() => {}}
            />
          ))}
        </div>
      );
    case "detail":
      return today ? (
        <p>Dagens forklaring vises i et eget vindu. Velg «Hvorfor?» under «En ekte oppskrift».</p>
      ) : (
        <div className={styles.details}>
          {[
            { value: 58, confidence: 0.65 },
            { value: 72, confidence: 0.35 },
          ].map((value) => (
            <div key={value.value} className="em-card em-card--pad">
              <ExplanationBody
                dimension="environment"
                score={demoScore("environment", value, partsOf("environment", value.value))}
                design={design}
              />
            </div>
          ))}
        </div>
      );
    case "filter":
      return <Filters />;
  }
}

const SPREAD = [22, 38, 41, 47, 52, 55, 58, 61, 63, 66, 66, 71, 74, 78, 83, 86, 91, null];

function Filters() {
  const [limits, setLimits] = useState([0, 40, 65]);
  return (
    <div className={styles.samples} data-surface="page">
      {limits.map((value, index) => (
        <MinScoreSlider
          key={index}
          dimension={OWN_DIMENSIONS[index]!}
          label={`Minimum ${dimLabel(OWN_DIMENSIONS[index]!).toLowerCase()}`}
          value={value}
          values={SPREAD}
          onChange={(next) => setLimits(limits.map((old, at) => (at === index ? next : old)))}
          today={(color) => (
            <MinScoreSliderToday
              color={color}
              label={`Minimum ${dimLabel(OWN_DIMENSIONS[index]!).toLowerCase()}`}
              value={value}
              onChange={(next) => setLimits(limits.map((old, at) => (at === index ? next : old)))}
            />
          )}
        />
      ))}
    </div>
  );
}

/* ── Fem oppgaver ─────────────────────────────────────────────────────────────
   En liten test man tar på seg selv. Tallene trekkes på nytt hver runde, så man ikke husker svaret fra forrige design. */

interface Task {
  question: string;
  options: readonly string[];
  answer: number;
  show: ReactNode;
}

const random = (min: number, max: number) => Math.round(min + Math.random() * (max - min));
function shuffled<T>(items: readonly T[]): T[] {
  return items
    .map((item) => ({ item, order: Math.random() }))
    .sort((a, b) => a.order - b.order)
    .map(({ item }) => item);
}
const NAMES = ["Suppe", "Gryte", "Salat", "Pasta", "Pai", "Wok"];
const sure = (value: number): DemoValue => ({ value, confidence: 0.65 });
const demoSetOf = (health: number, environment: number, welfare: number): DemoSet => ({
  health: sure(health),
  environment: sure(environment),
  welfare: sure(welfare),
});

function Six({ sets }: { sets: readonly DemoSet[] }) {
  return (
    <div className="emd-cards">
      {sets.map((set, index) => (
        <RecipeCard key={index} href="#" title={NAMES[index]!} scores={demoScores(set)} />
      ))}
    </div>
  );
}

function makeTasks(): Task[] {
  const top = random(70, 88);
  const highest = shuffled([top, top - 8, top - 13, top - 22, top - 34, top - 47]).map(
    (environment) => demoSetOf(random(35, 90), environment, random(35, 95)),
  );
  const both = shuffled([
    demoSetOf(random(70, 85), random(40, 80), random(70, 90)),
    demoSetOf(random(75, 92), random(40, 80), random(30, 55)),
    demoSetOf(random(35, 55), random(40, 80), random(75, 95)),
    demoSetOf(random(45, 58), random(40, 80), random(45, 58)),
    demoSetOf(random(80, 92), random(60, 85), random(50, 60)),
    demoSetOf(random(50, 60), random(60, 85), random(80, 95)),
  ]);
  const uneven = shuffled([random(72, 88), random(60, 72), random(24, 38)]) as [
    number,
    number,
    number,
  ];
  const weak = random(0, 2);
  const basis = demoSetOf(random(66, 84), random(66, 84), random(66, 84));
  basis[OWN_DIMENSIONS[weak]!].confidence = 0.1;
  const gap = shuffled([3, 12, 27])[0]!;
  const low = random(42, 60);
  const environmentOf = (sets: readonly DemoSet[]) => sets.map((set) => set.environment.value ?? 0);
  return [
    {
      question: "Hvilken av de seks rettene har høyest miljøskår?",
      options: NAMES,
      answer: environmentOf(highest).indexOf(top),
      show: <Six sets={highest} />,
    },
    {
      question: "Hvilken rett har minst 65 på både helse og dyrevelferd?",
      options: NAMES,
      answer: both.findIndex(
        ({ health, welfare }) => (health.value ?? 0) >= 65 && (welfare.value ?? 0) >= 65,
      ),
      show: <Six sets={both} />,
    },
    {
      question: "Hva trekker denne retten mest ned?",
      options: OWN_DIMENSIONS.map(dimLabel),
      answer: uneven.indexOf(Math.min(...uneven)),
      show: (
        <div className="em-card em-card--pad">
          <ScoreList scores={demoScores(demoSetOf(...uneven))} />
        </div>
      ),
    },
    {
      question: "Hvilken av vurderingene vet vi for lite om?",
      options: OWN_DIMENSIONS.map(dimLabel),
      answer: weak,
      show: (
        <div className={styles.oneCard}>
          <RecipeCard href="#" title="Omelett" scores={demoScores(basis)} />
        </div>
      ),
    },
    {
      question: "Hvor stor er forskjellen i miljøskår mellom de to rettene?",
      options: ["Nesten ingen (under 5)", "Litt (rundt 10)", "Stor (over 20)"],
      answer: [3, 12, 27].indexOf(gap),
      show: (
        <div className="emd-cards">
          {[low, low + gap].map((environment, index) => (
            <RecipeCard
              key={index}
              href="#"
              title={NAMES[index]!}
              scores={demoScores(demoSetOf(random(60, 70), environment, random(60, 70)))}
            />
          ))}
        </div>
      ),
    },
  ];
}

const resultSchema = z.array(
  z.object({ design: z.string(), right: z.number(), seconds: z.number() }),
);
type Result = z.infer<typeof resultSchema>[number];
const RESULTS_KEY = "etiskmat:skarer:oppgaver";

function designName(config: ScoreConfig): string {
  const id = PRESET_IDS.find((preset) => !isChanged({ base: preset, name: null, config }));
  return id ? presetName(id) : "Eget oppsett";
}

export function Tasks() {
  const config = useScoreConfig();
  const [round, setRound] = useState<{
    tasks: Task[];
    started: number;
    right: number;
    at: number;
  } | null>(null);
  const [feedback, setFeedback] = useState("");
  const [results, setResults] = useState<Result[]>([]);
  useEffect(() => {
    try {
      setResults(resultSchema.parse(JSON.parse(localStorage.getItem(RESULTS_KEY) ?? "[]")));
    } catch {
      setResults([]);
    }
  }, []);
  const store = (next: Result[]) => {
    setResults(next);
    try {
      localStorage.setItem(RESULTS_KEY, JSON.stringify(next));
    } catch {
      // Uten lagring vises resultatene til siden lastes på nytt.
    }
  };

  const task = round?.tasks[round.at];
  const answer = (choice: number) => {
    if (!round || !task) return;
    const correct = choice === task.answer;
    setFeedback(correct ? "Riktig." : `Riktig svar var «${task.options[task.answer]}».`);
    const right = round.right + (correct ? 1 : 0);
    if (round.at + 1 < round.tasks.length) {
      setRound({ ...round, right, at: round.at + 1 });
      window.scrollTo({ top: 0, behavior: "instant" });
      return;
    }
    const seconds = Math.round((performance.now() - round.started) / 1000);
    store([...results, { design: designName(config), right, seconds }]);
    setRound(null);
  };

  return (
    <>
      <DemoNote />
      {round && task ? (
        <section className={styles.task}>
          <p>
            Oppgave {round.at + 1} av {round.tasks.length}. {feedback}
          </p>
          <h2>{task.question}</h2>
          <div className={styles.choice}>
            {task.options.map((option, index) => (
              <button key={option} type="button" onClick={() => answer(index)}>
                {option}
              </button>
            ))}
          </div>
          {task.show}
        </section>
      ) : (
        <section className={styles.task}>
          <p>
            Fem korte spørsmål som viser hvor fort og riktig du leser skårene. Ta testen med ett
            design, bytt design øverst, og ta den på nytt. Tallene er nye hver gang.
          </p>
          <button
            type="button"
            className="em-btn em-btn--primary"
            onClick={() => {
              setFeedback("");
              setRound({ tasks: makeTasks(), started: performance.now(), right: 0, at: 0 });
            }}
          >
            Start med {designName(config)}
          </button>
          {feedback && results.length > 0 ? <p>{feedback}</p> : null}
          {results.length > 0 ? (
            <>
              <table className={styles.results}>
                <thead>
                  <tr>
                    <th>Design</th>
                    <th>Riktige</th>
                    <th>Tid</th>
                  </tr>
                </thead>
                <tbody>
                  {results.map(({ design, right, seconds }, index) => (
                    <tr key={index}>
                      <td>{design}</td>
                      <td>{right} av 5</td>
                      <td>{seconds} s</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <button type="button" className="em-linkbtn" onClick={() => store([])}>
                Slett resultatene
              </button>
            </>
          ) : null}
        </section>
      )}
    </>
  );
}

/* ── Sammenligning av ekte oppskrifter ────────────────────────────────────── */

export interface ComparedRow {
  id: string;
  title: string;
  href: string;
  imageUrl?: string;
  note?: string;
  scores: Parameters<typeof CompactScores>[0]["scores"];
  /** Dyrevelferd gjelder ikke mat uten dyr. */
  notApplicable?: readonly ScoreDimension[];
}

export function Comparison({
  rows,
  dimensions = DETAIL_DIMENSIONS,
  sortable = true,
  heading,
}: {
  rows: readonly ComparedRow[];
  dimensions?: readonly ScoreDimension[];
  sortable?: boolean;
  heading: string;
}) {
  const id = useId();
  const { look } = useDesign("list");
  const [by, setBy] = useState<ScoreDimension | null>(null);
  const sorted = useMemo(() => {
    if (!by) return rows;
    const valueOf = ({ scores }: ComparedRow) =>
      Math.round(scores.find(({ dimension }) => dimension === by)?.value ?? -1);
    return [...rows].sort((a, b) => valueOf(b) - valueOf(a));
  }, [rows, by]);
  return (
    <div className={styles.tablewrap}>
      <table className={styles.table} aria-labelledby={id}>
        <thead>
          <tr>
            <th id={id} scope="col">
              {heading}
            </th>
            {dimensions.map((dimension) => (
              <th
                key={dimension}
                scope="col"
                aria-sort={by === dimension ? "descending" : undefined}
              >
                {sortable ? (
                  <button type="button" onClick={() => setBy(by === dimension ? null : dimension)}>
                    {dimLabel(dimension)}
                    {by === dimension ? " ↓" : ""}
                  </button>
                ) : (
                  dimLabel(dimension)
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map(({ id: key, title, href, imageUrl, note, scores, notApplicable }) => (
            <tr key={key}>
              <th scope="row">
                <a href={href}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {imageUrl ? <img src={imageUrl} alt="" loading="lazy" /> : <span />}
                  <span>
                    {note ? <small>{note}</small> : null}
                    {title}
                  </span>
                </a>
              </th>
              {look.form === "line" ? (
                <td colSpan={dimensions.length}>
                  <CompactScores
                    scores={scores}
                    surface="list"
                    dimensions={dimensions.filter(
                      (dimension) => !notApplicable?.includes(dimension),
                    )}
                  />
                </td>
              ) : (
                dimensions.map((dimension) => (
                  <td key={dimension} data-label={dimLabel(dimension)}>
                    {notApplicable?.includes(dimension) ? (
                      <span className={styles.na}>
                        <span className={styles.naName}>{dimLabel(dimension)}: </span>ikke aktuelt
                      </span>
                    ) : (
                      <SingleScore
                        dimension={dimension}
                        score={scores.find((score) => score.dimension === dimension)}
                      />
                    )}
                  </td>
                ))
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
