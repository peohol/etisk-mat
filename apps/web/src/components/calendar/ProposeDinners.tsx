"use client";

import { useEffect, useRef, useState } from "react";
import { type IsoDate } from "@etisk-mat/domain";
import { Icon, Sheet } from "@etisk-mat/ui";
import { addProposal, proposeDinners, undoProposal } from "@/app/kalender/proposal-actions";
import { AnimatedDetails } from "@/components/AnimatedDetails";
import { EntityThumbnail } from "@/components/EntityThumbnail";
import { Stepper } from "@/components/Stepper";
import { DIET_OPTIONS } from "@/lib/recipe-list";
import { relativeDay } from "@/lib/meal-calendar/dates";
import type { MenuProposal } from "@/lib/menu-proposal/propose";
import { upperFirst, wordList } from "@/lib/text";
import { NO_WISHES, type MenuWishes, type Priority } from "@/lib/menu-proposal/wishes";
import { useCalendarEditor } from "./CalendarEditor";
import { useAnnounce } from "./CalendarNotices";
import { useCalendarAction } from "./useCalendarAction";

/* «Foreslå middager»: velg dager og ønsker, se forslaget, bytt enkeltdager, og legg alt i kalenderen. Ingenting lagres før
   brukeren legger det inn. */

const PRIORITY_LABELS: Readonly<Record<Priority, string>> = {
  balansert: "Litt av alt",
  helse: "Helse",
  miljo: "Miljø",
  dyrevelferd: "Dyrevelferd",
  pris: "Lav pris",
};
const TIME_LIMITS = [null, 30, 45, 60] as const;
const PRICE_LIMITS = [null, 30, 40, 50] as const;

const dinnerCount = (count: number) => `${count} ${count === 1 ? "middag" : "middager"}`;

export function ProposeDinners({
  emptyDays,
  today,
  savedDiet,
}: {
  /** Dagene i uka som vises, som ikke har noen middag ennå. */
  emptyDays: readonly IsoDate[];
  today: IsoDate;
  /** Kostholdet brukeren har som fast filter. */
  savedDiet: MenuWishes["diet"];
}) {
  const [open, setOpen] = useState(false);
  // Blir den siste dagen opptatt mens arket er åpent, skal brukeren fortsatt få se beskjeden.
  if (emptyDays.length === 0 && !open) return null;
  return (
    <div className="emd-propose">
      <button type="button" className="em-btn em-btn--primary" onClick={() => setOpen(true)}>
        <Icon name="utensils" size={16} /> Foreslå middager
      </button>
      {open ? (
        <ProposalSheet
          emptyDays={emptyDays}
          today={today}
          savedDiet={savedDiet}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </div>
  );
}

function ProposalSheet({
  emptyDays,
  today,
  savedDiet,
  onClose,
}: {
  emptyDays: readonly IsoDate[];
  today: IsoDate;
  savedDiet: MenuWishes["diet"];
  onClose: () => void;
}) {
  const announce = useAnnounce();
  const { pending, error, run, clearError } = useCalendarAction();
  const [dates, setDates] = useState<readonly IsoDate[]>(emptyDays);
  const [wishes, setWishes] = useState<MenuWishes>({ ...NO_WISHES, diet: savedDiet });
  const [proposal, setProposal] = useState<MenuProposal | null>(null);
  const [declined, setDeclined] = useState<readonly string[]>([]);
  /** Dagen som byttes, og det som gjorde at den ikke lot seg bytte. */
  const [swapping, setSwapping] = useState<IsoDate | null>(null);
  const [stuck, setStuck] = useState<IsoDate | null>(null);

  const change = (next: Partial<MenuWishes>) => setWishes({ ...wishes, ...next });
  // En dag som har fått middag i mellomtiden, er ikke lenger med.
  const chosen = emptyDays.filter((date) => dates.includes(date));
  const vegetarian = Math.min(wishes.vegetarian, chosen.length);
  const fish = Math.min(wishes.fish, chosen.length - vegetarian);
  const { priority: _priority, ...more } = wishes;
  const hasMore = (Object.keys(more) as (keyof typeof more)[]).some(
    (key) => more[key] !== NO_WISHES[key],
  );

  function propose(asked: MenuWishes) {
    setWishes(asked);
    setStuck(null);
    setSwapping(null);
    run(() => proposeDinners({ dates: chosen, wishes: asked, declined: [...declined] }), {
      onSuccess: ({ proposal: found }) => setProposal(found ?? null),
    });
  }

  function swap(date: IsoDate) {
    if (proposal?.status !== "forslag") return;
    const old = proposal.dinners.find((dinner) => dinner.date === date);
    if (!old) return;
    const without = [...declined, old.recipeId];
    const keep = proposal.dinners
      .filter((dinner) => dinner !== old)
      .map(({ date: day, recipeId }) => ({ date: day, recipeId }));
    setSwapping(date);
    setStuck(null);
    run(() => proposeDinners({ dates: chosen, wishes, keep, declined: without }), {
      onSuccess: ({ proposal: found }) => {
        // Går det ikke, blir forslaget stående som det var.
        if (found?.status !== "forslag") return setStuck(date);
        setDeclined(without);
        setProposal(found);
      },
    });
  }

  function accept() {
    if (proposal?.status !== "forslag") return;
    const dinners = proposal.dinners.map(({ date, recipeId }) => ({ date, recipeId }));
    run(() => addProposal(dinners), {
      onSuccess: ({ added }) => {
        announce({
          text: `${dinnerCount(dinners.length)} er lagt i kalenderen.`,
          ...(added ? { undo: () => undoProposal(added) } : {}),
        });
        onClose();
      },
    });
  }

  const back = () => {
    clearError();
    setProposal(null);
  };
  const problem = error ? (
    <p className="em-formerror" role="alert">
      {error}
    </p>
  ) : null;

  if (proposal?.status === "forslag")
    return (
      <Sheet
        title="Forslag til middager"
        subtitle={proposal.priceLabel ? `${proposal.priceLabel} per person til sammen` : undefined}
        onClose={onClose}
        footer={
          <div className="emd-shopdiff__actions">
            {problem}
            <button
              type="button"
              className="em-btn em-btn--primary"
              disabled={pending}
              onClick={accept}
            >
              Legg i kalenderen
            </button>
            <button type="button" className="em-btn" disabled={pending} onClick={back}>
              Endre ønsker
            </button>
          </div>
        }
      >
        <ProposedDinners
          proposal={proposal}
          today={today}
          busy={pending ? swapping : null}
          disabled={pending}
          stuck={stuck}
          onSwap={swap}
        />
      </Sheet>
    );

  return (
    <Sheet
      title="Foreslå middager"
      onClose={onClose}
      footer={
        <div className="emd-shopdiff__actions">
          {problem}
          <button
            type="button"
            className="em-btn em-btn--primary"
            disabled={pending || chosen.length === 0}
            onClick={() => propose({ ...wishes, vegetarian, fish })}
          >
            {pending ? "Finner middager …" : `Foreslå ${dinnerCount(chosen.length)}`}
          </button>
        </div>
      }
    >
      {/* Låst mens vi leter, så svaret alltid gjelder det som står her. */}
      <fieldset className="emd-wishes" disabled={pending} aria-busy={pending}>
        {proposal ? <NoProposal proposal={proposal} pending={pending} onTry={propose} /> : null}
        <Choices
          legend="Dager uten middag"
          options={emptyDays.map((date) => ({
            id: date,
            label: upperFirst(relativeDay(date, today)),
            on: dates.includes(date),
          }))}
          onPick={(date) =>
            setDates(dates.includes(date) ? dates.filter((day) => day !== date) : [...dates, date])
          }
        />
        <Choices
          legend="Hva er viktigst?"
          options={(Object.keys(PRIORITY_LABELS) as Priority[]).map((id) => ({
            id,
            label: PRIORITY_LABELS[id],
            on: wishes.priority === id,
          }))}
          onPick={(priority) => change({ priority })}
        />
        <AnimatedDetails
          defaultOpen={hasMore}
          summary="Flere valg"
          summaryClassName="emd-wishes__more"
        >
          <div className="emd-wishes">
            <Choices
              legend="Hvor lang tid kan det ta?"
              options={limitOptions(TIME_LIMITS, wishes.maxMinutes, "min")}
              onPick={(maxMinutes) => change({ maxMinutes })}
            />
            <Choices
              legend="Hva kan en middag koste?"
              hint="Per person, i snitt. Det gjelder maten som går med, ikke hele pakker."
              options={limitOptions(PRICE_LIMITS, wishes.maxPrice, "kr")}
              onPick={(maxPrice) => change({ maxPrice })}
            />
            <Choices
              legend="Hva slags mat?"
              options={DIET_OPTIONS.map(([id, label]) => ({ id, label, on: wishes.diet === id }))}
              onPick={(diet) => change({ diet })}
            />
            {wishes.diet === null ? (
              <>
                <AtLeast
                  name="vegetarmiddager"
                  count={vegetarian}
                  max={chosen.length - fish}
                  onChange={(count) => change({ vegetarian: count })}
                />
                <AtLeast
                  name="fiskemiddager"
                  count={fish}
                  max={chosen.length - vegetarian}
                  onChange={(count) => change({ fish: count })}
                />
              </>
            ) : null}
          </div>
        </AnimatedDetails>
        <p className="em-faint">
          Retter som har eller kan ha noe du unngår, blir ikke foreslått. Det samme gjelder retter
          du har valgt «Ikke foreslå igjen» for.
        </p>
      </fieldset>
    </Sheet>
  );
}

/** Grensene man kan velge, og den som gjelder når den er en annen. */
const limitOptions = (limits: readonly (number | null)[], current: number | null, unit: string) =>
  [...new Set([...limits, current])].map((limit) => ({
    id: limit,
    label: limit === null ? "Det er ikke så nøye" : `Høyst ${limit} ${unit}`,
    on: current === limit,
  }));

function AtLeast({
  name,
  count,
  max,
  onChange,
}: {
  name: string;
  count: number;
  max: number;
  onChange: (count: number) => void;
}) {
  return (
    <div className="emd-portions__row">
      <span className="emd-choice__name">{upperFirst(name)}, minst</span>
      <Stepper
        text={String(count)}
        value={count}
        min={0}
        max={max}
        labels={{ fewer: `Færre ${name}`, more: `Flere ${name}` }}
        onChange={onChange}
      />
    </div>
  );
}

function Choices<Id extends string | number | null>({
  legend,
  hint,
  options,
  onPick,
}: {
  legend: string;
  hint?: string;
  options: readonly { id: Id; label: string; on: boolean }[];
  onPick: (id: Id) => void;
}) {
  return (
    <fieldset className="emd-wishes__group">
      <legend className="em-cardtitle">{legend}</legend>
      <div className="emd-wishes__options">
        {options.map(({ id, label, on }) => (
          <button
            key={String(id)}
            type="button"
            className="em-filterchip"
            aria-pressed={on}
            onClick={() => onPick(id)}
          >
            {label}
          </button>
        ))}
      </div>
      {hint ? <p className="em-faint emd-wishes__hint">{hint}</p> : null}
    </fieldset>
  );
}

function ProposedDinners({
  proposal,
  today,
  busy,
  disabled,
  stuck,
  onSwap,
}: {
  proposal: Extract<MenuProposal, { status: "forslag" }>;
  today: IsoDate;
  busy: IsoDate | null;
  disabled: boolean;
  stuck: IsoDate | null;
  onSwap: (date: IsoDate) => void;
}) {
  const { choices } = useCalendarEditor();
  const images = new Map(choices.map(({ id, imageUrl }) => [id, imageUrl]));
  // Bare når forslaget kommer. Byttes én dag, skal man bli stående der man er.
  const list = useFocusWhenNew<HTMLUListElement>("forslag");
  // Knappen mister fokus mens den er låst. Det skal tilbake, med mindre brukeren har gått videre.
  const pressed = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (disabled) return;
    if (document.activeElement === document.body) pressed.current?.focus();
    pressed.current = null;
  }, [disabled]);
  return (
    <ul ref={list} tabIndex={-1} className="emd-proposal">
      {proposal.dinners.map(({ date, recipeId, slug, title, timeLabel, priceLabel }) => {
        const day = relativeDay(date, today);
        return (
          <li key={date} aria-busy={busy === date}>
            <EntityThumbnail imageUrl={images.get(recipeId)} icon="book" size={48} />
            <div className="emd-proposal__dish">
              <span className="em-faint">{upperFirst(day)}</span>
              <a href={`/oppskrifter/${slug}`} target="_blank" rel="noreferrer">
                {title}
              </a>
              <span className="em-faint">
                {[timeLabel, priceLabel].filter(Boolean).join(" · ")}
              </span>
              {stuck === date ? (
                <span role="status">Fant ikke en annen rett som passer denne dagen.</span>
              ) : null}
            </div>
            <button
              type="button"
              className="em-btn em-btn--ghost em-btn--sm"
              aria-label={`Bytt ${title}, ${day}`}
              disabled={disabled}
              onClick={({ currentTarget }) => {
                pressed.current = currentTarget;
                onSwap(date);
              }}
            >
              {busy === date ? "Bytter …" : "Bytt"}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Svaret står øverst, og på mobil har man ofte rullet ned. Fokus viser det, og får skjermleseren til å lese det. */
function useFocusWhenNew<Element extends HTMLElement>(answer: unknown) {
  const ref = useRef<Element>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    ref.current?.scrollIntoView({ block: "start" });
  }, [answer]);
  return ref;
}

const MOST_NAMES = 5;
const shownNames = (names: readonly string[]) =>
  names.length <= MOST_NAMES + 1
    ? names
    : [...names.slice(0, MOST_NAMES), `${names.length - MOST_NAMES} til`];

/** Hvorfor det ikke gikk, og endringene som er prøvd og virker. */
function NoProposal({
  proposal,
  pending,
  onTry,
}: {
  proposal: Exclude<MenuProposal, { status: "forslag" }>;
  pending: boolean;
  onTry: (wishes: MenuWishes) => void;
}) {
  // Hvert svar er et nytt objekt, også når det sier det samme som sist.
  const answer = useFocusWhenNew<HTMLDivElement>(proposal);
  if (proposal.status === "ikke_avgjort")
    return (
      <div ref={answer} tabIndex={-1} className="emd-wishes__answer">
        Vi rakk ikke å finne ut om det går. Prøv med færre dager eller færre ønsker.
      </div>
    );
  const { uncertain, eased } = proposal;
  return (
    <div ref={answer} tabIndex={-1} className="emd-wishes__answer">
      <p>
        <strong>Vi har ikke nok retter som passer til alt du ba om.</strong>{" "}
        {eased.length > 0
          ? "Dette er nok til at det går:"
          : "Prøv med færre dager eller færre ønsker."}
      </p>
      {eased.length > 0 ? (
        <div className="emd-wishes__options">
          {eased.map(({ label, wishes }) => (
            <button
              key={label}
              type="button"
              className="em-filterchip"
              disabled={pending}
              onClick={() => onTry(wishes)}
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}
      {uncertain.length > 0 ? (
        <p>
          Disse passer kanskje, men vi er ikke sikre, så de er ikke foreslått:{" "}
          {wordList(shownNames(uncertain))}.
        </p>
      ) : null}
    </div>
  );
}
