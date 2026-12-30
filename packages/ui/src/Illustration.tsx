import checkedOff from "./illustrations/alt-er-handlet.svg";
import brokenEgg from "./illustrations/feilside.svg";
import cooked from "./illustrations/ferdig-matlaging.svg";
import cookedSteam from "./illustrations/ferdig-matlaging-bevegelse.svg";
import fridge from "./illustrations/hva-kan-jeg-lage.svg";
import noFavorites from "./illustrations/ingen-favoritter.svg";
import noResults from "./illustrations/ingen-treff.svg";
import emptyList from "./illustrations/tom-handleliste.svg";

/* Tegningene lages av `design/illustrasjoner/bygg.mjs`. Reglene for når og hvordan de brukes, står i formsprak.md der. */
const drawings = {
  "alt-er-handlet": { still: checkedOff },
  feilside: { still: brokenEgg },
  // Dampen er en egen fil, så den kan stige mens gryta står i ro.
  "ferdig-matlaging": { still: cooked, steam: cookedSteam },
  "hva-kan-jeg-lage": { still: fridge },
  "ingen-favoritter": { still: noFavorites },
  "ingen-treff": { still: noResults },
  "tom-handleliste": { still: emptyList },
} satisfies Record<string, { still: { src: string }; steam?: { src: string } }>;

export type IllustrationName = keyof typeof drawings;

/** Alle tegningene er 320 × 240. */
const RATIO = 4 / 3;

/** En tegning til pynt. Teksten ved siden av må si alt som er viktig, for skjermlesere hopper over den. */
export function Illustration({ name, height }: { name: IllustrationName; height: number }) {
  const { still, steam }: { still: { src: string }; steam?: { src: string } } = drawings[name];
  return (
    <span className="em-illustration" style={{ width: Math.round(height * RATIO) }} aria-hidden>
      <Drawing src={still.src} />
      {steam ? <Drawing src={steam.src} className="em-illustration__steam" /> : null}
    </span>
  );
}

/** Hentes med <use> og ikke <img>, så tegningen får den lyse kanten i mørk modus (design/farger.md). */
function Drawing({ src, className }: { src: string; className?: string }) {
  return (
    <svg viewBox="0 0 320 240" fillRule="evenodd" className={className}>
      <use href={`${src}#tegning`} />
    </svg>
  );
}
