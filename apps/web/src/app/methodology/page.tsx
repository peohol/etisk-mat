import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Metode – Etisk Mat",
};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="em-display" style={{ fontSize: 20, fontWeight: 600 }}>
        {title}
      </h2>
      <p className="em-muted" style={{ lineHeight: 1.6 }}>
        {children}
      </p>
    </section>
  );
}

export default function MethodologyPage() {
  return (
    <article className="max-w-2xl space-y-6">
      <header className="space-y-2">
        <h1 className="em-display" style={{ fontSize: 30, fontWeight: 600, letterSpacing: "-0.02em" }}>
          Metode
        </h1>
        <p className="em-muted">Hvordan skåring er tenkt å fungere – og hva som gjelder nå.</p>
      </header>

      <section className="em-caveat em-caveat--warn">
        <div>
          <strong>Status i dag.</strong> Skåringsmodulen inneholder kun versjonerte
          placeholder-funksjoner. Alle skårer som vises er eksempeldata med lav confidence og uten
          vitenskapelig grunnlag.
        </div>
      </section>

      <Section title="Dimensjoner">
        Plattformen planlegger skårer for helse, miljø, dyrevelferd, etikk, pris, tilgjengelighet og
        nytelse. Hver dimensjon får sin egen, tydelig avgrensede metodikk.
      </Section>

      <Section title="Versjonering og forklarbarhet">
        Hver skår bærer en formelversjon og en forklaring (sammendrag, faktorer, forbehold og hvilke
        bevis som ligger til grunn). Når en formel endres, bumpes versjonen, slik at resultater kan
        spores og reproduseres.
      </Section>

      <Section title="Confidence">
        Alle vurderinger har et confidence-tall mellom 0 og 1 som uttrykker usikkerhet, blant annet
        basert på dekning og kvalitet på underliggende kilder.
      </Section>

      <Section title="Enheter">
        Oppskrifter vises i g, ml, ts, ss og stk. Internt regnes alt om til kanoniske enheter (gram og
        milliliter), der 1 ts = 5 ml og 1 ss = 15 ml. For stk kreves en sporbar standardvekt eller
        eksplisitt kanonisk mengde.
      </Section>

      <Section title="Beregnet fra grunndata">
        Oppskriftsskårer skal beregnes fra underliggende data (mengder, næringsinnhold, miljøtall og
        bevis), ikke som et naivt gjennomsnitt av ferdige ingrediensskårer.
      </Section>
    </article>
  );
}
