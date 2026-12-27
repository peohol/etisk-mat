import generated from "../drawings.generated.json";
import { SetIcon } from "../SetIcon";
import type { MotifId } from "../sets";
import styles from "../workshop.module.css";

/* Kortversjonen av design/ikonverksted/formsprak.md. */

const SHOWCASE: readonly MotifId[] = ["welfare", "home", "favorite", "ethics", "allergens", "user"];

const RULES = [
  {
    term: "Slektskap med logoen",
    text: "Pennestrøkene kommer i små bunter av parallelle linjer med runde ender, som i logoen.",
  },
  {
    term: "Form",
    text: "Lyset kommer alltid ovenfra til venstre. Streken er tynn mot lyset og tykk i skyggen, og fargen når aldri helt ut til den lyse kanten.",
  },
  {
    term: "Handlinger",
    text: "Piler, kryss, haker og pluss er bare ett pennestrøk uten farge. De følger fargen på teksten de står ved.",
  },
  {
    term: "Nye motiver",
    text: "Velg én detalj som er sann for tingen. Tegn også en enklere utgave uten småstreker til bruk under 20 piksler.",
  },
];

export function FormLanguage() {
  return (
    <section className={styles.family} aria-labelledby="formsprak">
      <div className={styles.familyIcons}>
        {SHOWCASE.map((motif) => (
          <SetIcon key={motif} motif={motif} size={104} />
        ))}
      </div>
      <div>
        <h2 id="formsprak" className="em-display">
          Slik er ikonene tegnet
        </h2>
        <p>
          Som plansjene i en flora: en penn som trykker tyngre i skyggen, litt farge lagt på med
          pensel, og én detalj man bare ser når man har sett tingen på ordentlig.
        </p>
        <dl>
          {RULES.map(({ term, text }) => (
            <div key={term}>
              <dt>{term}</dt>
              <dd>{text}</dd>
            </div>
          ))}
          <div>
            <dt>Farger</dt>
            <dd className={styles.palette} aria-hidden="true">
              {Object.entries(generated.palette).map(([tone, color]) => (
                <span key={tone} style={{ background: color }} />
              ))}
            </dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
