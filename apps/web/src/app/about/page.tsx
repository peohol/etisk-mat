import Link from "next/link";
import type { Metadata } from "next";
import { CaveatBox, Icon } from "@etisk-mat/ui";

export const metadata: Metadata = {
  title: "Om – Etisk mat",
};

const principles = [
  "Ingenting publiseres uten en dokumentert kilde.",
  "Ingen fri innhenting av data fra tilfeldige nettsider.",
  "All agent-produsert data kontrolleres mot eksplisitte regler før lagring.",
  "Alle skåringsformler er versjonerte.",
  "Alle vurderinger har et eget sikkerhetstall som viser hvor godt belagt de er.",
  "Brukerrettet tekst er på norsk bokmål.",
];

export default function AboutPage() {
  return (
    <div className="emd-page">
      <div className="emd-article" style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <header>
          <span className="em-eyebrow">Om</span>
          <h1 className="emd-h1" style={{ marginTop: 6 }}>
            Om prosjektet
          </h1>
          <p className="em-muted" style={{ fontSize: 16, lineHeight: 1.55, marginTop: 10 }}>
            Etisk mat er en oppskriftsplattform som samler matoppskrifter, standardiserer dem til
            norsk bokmål og norske enheter, bygger en ingrediensdatabase, og beregner forklarbare
            skårer for helse, miljø, dyrevelferd, etikk og pris. Hvor god maten smaker, overlater vi
            til brukerne: vurderinger fra ekte mennesker, ikke en beregnet «nytelsesskår».
          </p>
        </header>

        <section className="em-card em-card--pad emd-section">
          <h2 className="em-display" style={{ fontSize: 21 }}>
            Prinsipper vi ikke fraviker
          </h2>
          <ul
            style={{
              margin: 0,
              paddingLeft: 18,
              display: "flex",
              flexDirection: "column",
              gap: 6,
              lineHeight: 1.55,
              color: "var(--em-ink-2)",
              fontSize: 14.5,
            }}
          >
            {principles.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>

        <CaveatBox icon="info" title="Om skårene. ">
          Skårene bygger på dokumenterte kilder og versjonerte formler. Der vi ennå mangler gode nok
          data, viser vi «ikke vurdert» i stedet for å gjette – du skal alltid kunne se hva en
          vurdering bygger på.
        </CaveatBox>

        <Link
          href="/metode"
          className="em-btn em-btn--ghost em-btn--sm"
          style={{ alignSelf: "flex-start" }}
        >
          <Icon name="scoring" size={15} /> Les om metoden
        </Link>
      </div>
    </div>
  );
}
