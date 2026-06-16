import Link from "next/link";
import type { ReactNode } from "react";
import type { Metadata } from "next";
import { CaveatBox, Icon } from "@etisk-mat/ui";
import type { IconName } from "@etisk-mat/ui";

export const metadata: Metadata = {
  title: "Metode – Etisk mat",
};

/* «Metode»: en superenkel forklaring av hvordan en oppskrift og tallene rundt den blir til, og hva
   vurderingene betyr. Skrevet for vanlige folk – uten faguttrykk eller teknisk sjargong. Selve
   listen over kildene ligger på «Kilder». */

const STEPS: { title: string; body: string }[] = [
  {
    title: "Vi finner en oppskrift",
    body: "Vi starter med en oppskrift fra et sted vi stoler på – aldri tilfeldige nettsider. Hvor oppskriften kommer fra, kan du alltid se.",
  },
  {
    title: "Vi oversetter og rydder den",
    body: "Vi gjør oppskriften om til norsk, med mål du kjenner igjen (gram, desiliter, teskjeer og spiseskjeer), og skriver tydelige trinn som er lette å følge.",
  },
  {
    title: "Vi finner ut nøyaktig hva som er i retten",
    body: "Vi kobler hver råvare til en fast oppføring i vår egen oversikt over ingredienser. Da vet vi nøyaktig hva det er – også når oppskriften bruker et uvanlig navn på en vare.",
  },
  {
    title: "Vi slår opp fakta om hver råvare",
    body: "For hver råvare henter vi tall fra pålitelige kilder: hva som er i den (næring), hva den koster, og hvordan den påvirker miljøet og dyrene.",
  },
  {
    title: "Vi regner ut vurderingene",
    body: "Ut fra disse tallene regner vi ut hvor sunn, miljøvennlig og etisk retten er. Vi tar hensyn til hvor mye av hver råvare retten inneholder – mye av noe teller mer enn en liten klype.",
  },
  {
    title: "Vi sjekker det før vi viser det",
    body: "Før en oppskrift blir lagt ut, går vi gjennom den. Mangler vi gode nok tall på noe, sier vi tydelig fra i stedet for å gjette.",
  },
];

const DIMENSIONS: { icon: IconName; title: string; body: string }[] = [
  {
    icon: "health",
    title: "Helse",
    body: "Vi ser på hva som er i maten – stoffer som er bra for oss (som fiber og protein) og stoffer vi bør få i oss mindre av (som mye salt, sukker og mettet fett) – og veier det sammen.",
  },
  {
    icon: "environment",
    title: "Miljø",
    body: "Vi regner sammen hvor mye hver råvare belaster miljøet, for eksempel klimagassutslipp og hvor mye jord og vann som trengs for å lage den.",
  },
  {
    icon: "welfare",
    title: "Dyrevelferd",
    body: "Gjelder bare mat fra dyr. Vi ser på hvordan dyra har hatt det – helse, plass, fôr og håndtering. Når vi er usikre, er vi forsiktige og lar tvilen komme dyret til gode.",
  },
  {
    icon: "ethics",
    title: "Etikk",
    body: "En samlet vurdering av helse, miljø og dyrevelferd sett under ett. Er én av delene veldig dårlig, trekker det helheten tydelig ned – du kan ikke veie opp dårlig dyrevelferd med sunn mat.",
  },
];

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="em-card em-card--pad emd-section">
      <h2 className="em-display" style={{ fontSize: 22 }}>
        {title}
      </h2>
      {children}
    </section>
  );
}

export default function MetodePage() {
  return (
    <div className="emd-page">
      <div className="emd-article" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
        <header>
          <span className="em-eyebrow">Åpenhet</span>
          <h1 className="emd-h1" style={{ fontSize: 38, marginTop: 6 }}>
            Slik blir en oppskrift til
          </h1>
          <p className="em-muted" style={{ fontSize: 16, lineHeight: 1.55, marginTop: 10 }}>
            Vi vil at du skal kunne stole på det du ser. Her forklarer vi enkelt hvordan en oppskrift
            – og tallene rundt den – blir til hos oss, og hva vurderingene egentlig betyr.
          </p>
        </header>

        <CaveatBox warn title="Tidlig versjon. ">
          Tallene og vurderingene du ser nå er eksempler som viser hvordan det skal se ut – ikke ekte
          vurderinger ennå. Vi jobber med å fylle på med ekte tall, kilde for kilde.
        </CaveatBox>

        <Card title="Veien fra oppskrift til ferdig side">
          <p className="em-muted" style={{ fontSize: 14.5, lineHeight: 1.55 }}>
            En oppskrift går gjennom noen enkle steg før den havner på siden du leser:
          </p>
          <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 14 }}>
            {STEPS.map((step, index) => (
              <li key={index} style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                <span
                  style={{
                    width: 30,
                    height: 30,
                    borderRadius: "50%",
                    flexShrink: 0,
                    background: "var(--em-accent-soft)",
                    color: "var(--em-accent-ink)",
                    fontWeight: 700,
                    fontSize: 14,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {index + 1}
                </span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 15 }}>{step.title}</div>
                  <p className="em-muted" style={{ fontSize: 14, lineHeight: 1.55, marginTop: 3 }}>
                    {step.body}
                  </p>
                </div>
              </li>
            ))}
          </ol>
          <p style={{ fontSize: 14.5, lineHeight: 1.55, marginTop: 4 }}>
            Hele veien tar vi vare på hvor hvert tall kommer fra, så du alltid kan klikke deg videre
            til kilden og se det selv.
          </p>
        </Card>

        <Card title="Hva vurderingene betyr">
          <p className="em-muted" style={{ fontSize: 14.5, lineHeight: 1.55 }}>
            For hver rett gir vi noen vurderinger. Hver av dem gjelder hele retten, og hver råvare
            teller etter hvor mye av den retten inneholder.
          </p>
          {DIMENSIONS.map((dimension) => (
            <div key={dimension.title} style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
              <span
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 9,
                  flexShrink: 0,
                  background: "var(--em-surface-sunken)",
                  color: "var(--em-ink-2)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon name={dimension.icon} size={17} />
              </span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 15 }}>{dimension.title}</div>
                <p className="em-muted" style={{ fontSize: 14, lineHeight: 1.55, marginTop: 3 }}>
                  {dimension.body}
                </p>
              </div>
            </div>
          ))}
          <p className="em-muted" style={{ fontSize: 13.5, lineHeight: 1.55 }}>
            Pris, næringsinnhold og miljøtall viser vi i tillegg som konkrete tall (for eksempel
            kroner per porsjon), ikke som en karakter.
          </p>
        </Card>

        <Card title="Når noe er usikkert eller mangler">
          <p style={{ fontSize: 14.5, lineHeight: 1.55 }}>
            Noen ganger har vi ikke gode nok tall til å vurdere alt. Da later vi ikke som. Vi viser
            heller at noe mangler, og en vurdering kan derfor være ufullstendig eller ikke gitt i det
            hele tatt. Etter hvert som vi får inn flere kilder, blir vurderingene sikrere. Vi vil
            heller være ærlige enn å gjette.
          </p>
        </Card>

        <div style={{ display: "flex", justifyContent: "center", paddingTop: 4 }}>
          <Link href="/kilder" className="em-linkbtn">
            Se alle kildene vi bruker <Icon name="chevron" size={13} />
          </Link>
        </div>
      </div>
    </div>
  );
}
