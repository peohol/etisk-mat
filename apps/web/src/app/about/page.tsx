import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Om – Etisk Mat",
};

const principles = [
  "Ingenting publiseres uten kilde (provenance).",
  "Ingen fri crawling av tilfeldige nettsider.",
  "All agent-output valideres mot eksplisitte skjemaer før lagring.",
  "Alle skåringsformler er versjonerte.",
  "Alle vurderinger har et confidence-/usikkerhetstall.",
  "Brukerrettet tekst er på norsk bokmål.",
];

export default function AboutPage() {
  return (
    <article className="max-w-2xl space-y-5">
      <h1 className="em-display" style={{ fontSize: 30, fontWeight: 600, letterSpacing: "-0.02em" }}>
        Om prosjektet
      </h1>
      <p className="em-muted" style={{ lineHeight: 1.6 }}>
        Etisk Mat er en oppskriftsplattform under utvikling. Målet er å samle matoppskrifter,
        standardisere dem til norsk bokmål og norske enheter, bygge en ingrediensdatabase, og etter
        hvert beregne forklarbare skårer for helse, miljø, dyrevelferd, etikk, pris, tilgjengelighet
        og nytelse.
      </p>

      <h2 className="em-display" style={{ fontSize: 20, fontWeight: 600 }}>
        Prinsipper vi ikke fraviker
      </h2>
      <ul
        style={{
          margin: 0,
          paddingLeft: 18,
          display: "flex",
          flexDirection: "column",
          gap: 4,
          lineHeight: 1.55,
          color: "var(--em-ink-2)",
        }}
      >
        {principles.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>

      <h2 className="em-display" style={{ fontSize: 20, fontWeight: 600 }}>
        Status
      </h2>
      <p className="em-muted" style={{ lineHeight: 1.6 }}>
        Dette er en tidlig versjon. Skårene som vises er eksempeldata og representerer ingen reelle
        vurderinger. Se <strong>Metode</strong> for hvordan skåring er tenkt å fungere.
      </p>
    </article>
  );
}
