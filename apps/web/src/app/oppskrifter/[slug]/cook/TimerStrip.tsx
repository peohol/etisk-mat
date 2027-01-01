import { useState } from "react";
import { Icon } from "@etisk-mat/ui";
import {
  byEnd,
  canShorten,
  finishedText,
  formatClock,
  isPaused,
  secondsLeft,
  type CookingTimer,
} from "./timers";

const MINUTE = 60;

/**
 * Alle timerne, uansett hvilket steg som er åpent. Et trykk på en timer som går, åpner valgene for akkurat den. En som er
 * ferdig, har svarene fremme med en gang.
 */
export function TimerStrip({
  timers,
  now,
  currentStepId,
  onOpen,
  onPause,
  onAddSeconds,
  onDismiss,
}: {
  timers: readonly CookingTimer[];
  now: number;
  currentStepId: string | undefined;
  /** Utelatt når retten er ferdig og det ikke er noe steg å gå til. */
  onOpen?: (stepId: string) => void;
  onPause: (key: string) => void;
  onAddSeconds: (key: string, seconds: number) => void;
  onDismiss: (key: string) => void;
}) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  if (timers.length === 0) return null;

  const button = (
    timer: CookingTimer,
    text: string,
    onClick: () => void,
    { disabled = false, label = text }: { disabled?: boolean; label?: string } = {},
  ) => (
    <button
      type="button"
      className="emd-timerchip__action"
      aria-label={`${label}: ${timer.label}`}
      disabled={disabled}
      onClick={onClick}
    >
      {text}
    </button>
  );
  const add = (timer: CookingTimer, minutes: number) =>
    button(timer, `+${minutes} min`, () => onAddSeconds(timer.key, minutes * MINUTE), {
      label: `Legg til ${minutes} min`,
    });
  const goToStep = (timer: CookingTimer) =>
    onOpen && timer.stepId !== currentStepId
      ? button(timer, "Gå til steget", () => {
          setOpenKey(null);
          onOpen(timer.stepId);
        })
      : null;

  return (
    <section className="emd-cook__timers" aria-label="Timere">
      <ul className="emd-cook__timersinner">
        {byEnd(timers).map((timer) => {
          const { key, label, done } = timer;
          const paused = isPaused(timer);
          const open = !done && openKey === key;
          const face = (
            <>
              <Icon name="clock" size={14} />
              <span className="emd-timerchip__label">{label}</span>
              <span className="em-mono emd-timerchip__clock">
                {done ? finishedText(timer, now) : formatClock(secondsLeft(timer, now))}
                {paused ? " · pause" : ""}
              </span>
            </>
          );
          return (
            <li
              key={key}
              className={`emd-timerchip${done ? " is-done" : ""}${paused ? " is-paused" : ""}${open ? " is-open" : ""}`}
            >
              {done ? (
                <span className="emd-timerchip__open">{face}</span>
              ) : (
                <button
                  type="button"
                  className="emd-timerchip__open"
                  aria-expanded={open}
                  title="Pause, juster eller avslutt"
                  onClick={() => setOpenKey(open ? null : key)}
                >
                  {face}
                  <Icon name={"chevronDown"} size={14} className="emd-timerchip__chevron" />
                </button>
              )}
              {done ? (
                <span className="emd-timerchip__actions">
                  {button(timer, "OK", () => onDismiss(key), { label: "Lukk timeren" })}
                  {add(timer, 1)}
                  {add(timer, 5)}
                  {goToStep(timer)}
                </span>
              ) : open ? (
                <span className="emd-timerchip__actions">
                  {button(timer, paused ? "Fortsett" : "Pause", () => onPause(key))}
                  {button(timer, "−1 min", () => onAddSeconds(key, -MINUTE), {
                    label: "Trekk fra 1 min",
                    disabled: !canShorten(timer, MINUTE, now),
                  })}
                  {add(timer, 1)}
                  {add(timer, 5)}
                  {button(timer, "Avslutt", () => onDismiss(key), { label: "Avslutt timeren" })}
                  {goToStep(timer)}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
      <p role="status" className="sr-only">
        {timers
          .filter((timer) => timer.done)
          .map((timer) => `${timer.label} er ferdig.`)
          .join(" ")}
      </p>
    </section>
  );
}
