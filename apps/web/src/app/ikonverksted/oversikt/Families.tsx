import families from "../families.generated.json";
import { SetIcon } from "../SetIcon";
import { ICON_SETS, setLabel, type MotifId, type NewSetId } from "../sets";
import styles from "../workshop.module.css";

/* Kortversjonen av design/ikonverksted/formsprak.md. */

const SHOWCASE: readonly MotifId[] = ["welfare", "environment", "ethics", "price", "fridge", "pot"];

const FORM_LANGUAGE: Record<
  NewSetId,
  { idea: string; logo: string; shape: string; newMotifs: string }
> = {
  a: {
    idea: "Som vignettene i en god, gammel kokebok: én mørk form, åpnet av noen få lyse snitt, og én farge.",
    logo: "Snittene er logoens parallelle linjer med runde ender. De er alltid like brede, og det som står igjen mellom dem, er klart bredere, som i logoen. Der formen svinger, svinger den som logoens U.",
    shape: "Formen skal kunne klippes ut av ett stykke papir. Høyst tre snitt på rad.",
    newMotifs:
      "Tegn omrisset først. Åpne det med ett til tre snitt som forklarer motivet. Legg fargen på den ene delen som er mat, varme eller verdi.",
  },
  b: {
    idea: "Som plansjene i en flora: en penn som trykker tyngre i skyggen, litt farge lagt på med pensel, og én detalj man bare ser når man har sett tingen på ordentlig.",
    logo: "Pennestrøkene kommer i små bunter av parallelle linjer med runde ender, som i logoen.",
    shape:
      "Lyset kommer alltid ovenfra til venstre. Streken er tynn mot lyset og tykk i skyggen, og fargen når aldri helt ut til den lyse kanten.",
    newMotifs:
      "Velg én detalj som er sann for tingen. Tegn også en enklere utgave uten småstreker til bruk under 20 piksler.",
  },
  c: {
    idea: "Som mønsteret på en kjøkkenduk eller en kaffeboks fra 1960-tallet: halvsirkler og kvartsirkler satt tett sammen, uten omriss.",
    logo: "Alt er bygd av logoens to deler, den rette stripen og den runde vendingen, brukt som flater i stedet for linjer.",
    shape:
      "Flatene møtes kant i kant. Den ene siden er lys og den andre mørk, så formen blir tydelig uten strek.",
    newMotifs:
      "Bygg motivet av sirkeldeler og rette striper. Bruk to til fire farger, og la minst én være mørk. Gjenta gjerne en form, som en rytme.",
  },
};

export function Families() {
  return (
    <div className={styles.families}>
      {ICON_SETS.map((set) => {
        if (set.id === "today") return null;
        const id = set.id;
        const { idea, logo, shape, newMotifs } = FORM_LANGUAGE[id];
        return (
          <section key={id} className={styles.family} aria-labelledby={`familie-${id}`}>
            <div className={styles.familyIcons}>
              {SHOWCASE.map((motif) => (
                <SetIcon key={motif} set={id} motif={motif} size={104} />
              ))}
            </div>
            <div>
              <h2 id={`familie-${id}`} className="em-display">
                {setLabel(set)}
              </h2>
              <p>{idea}</p>
              <dl>
                <div>
                  <dt>Slektskap med logoen</dt>
                  <dd>{logo}</dd>
                </div>
                <div>
                  <dt>Form</dt>
                  <dd>{shape}</dd>
                </div>
                <div>
                  <dt>Farger</dt>
                  <dd className={styles.palette} aria-hidden="true">
                    {Object.entries(families[id].palette).map(([tone, color]) => (
                      <span key={tone} style={{ background: color }} />
                    ))}
                  </dd>
                </div>
                <div>
                  <dt>Nye motiver</dt>
                  <dd>{newMotifs}</dd>
                </div>
              </dl>
            </div>
          </section>
        );
      })}
    </div>
  );
}
