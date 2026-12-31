import { Icon } from "@etisk-mat/ui";
import { byEnd, formatClock, secondsLeft, type CookingTimer } from "./timers";

/** Alle timerne, uansett hvilket steg som er åpent. Et trykk på navnet går til steget. */
export function TimerStrip({
  timers,
  now,
  onOpen,
  onDismiss,
}: {
  timers: readonly CookingTimer[];
  now: number;
  /** Utelatt når retten er ferdig og det ikke er noe steg å gå til. */
  onOpen?: (stepId: string) => void;
  onDismiss: (key: string) => void;
}) {
  if (timers.length === 0) return null;
  return (
    <section className="emd-cook__timers" aria-label="Timere">
      <ul className="emd-cook__timersinner">
        {byEnd(timers).map((timer) => {
          const content = (
            <>
              <Icon name="clock" size={14} />
              <span className="emd-timerchip__label">{timer.label}</span>
              <span className="em-mono emd-timerchip__clock">
                {timer.done ? "Ferdig!" : formatClock(secondsLeft(timer, now))}
              </span>
            </>
          );
          return (
            <li key={timer.key} className={`emd-timerchip${timer.done ? " is-done" : ""}`}>
              {onOpen ? (
                <button
                  type="button"
                  className="emd-timerchip__open"
                  title="Gå til steget"
                  onClick={() => onOpen(timer.stepId)}
                >
                  {content}
                </button>
              ) : (
                <span className="emd-timerchip__open">{content}</span>
              )}
              <button
                type="button"
                className="emd-timerchip__x"
                aria-label={`Lukk timeren «${timer.label}»`}
                onClick={() => onDismiss(timer.key)}
              >
                <Icon name="close" size={12} />
              </button>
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
