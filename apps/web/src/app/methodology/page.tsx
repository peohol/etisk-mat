import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Metode – Etisk Mat",
};

export default function MethodologyPage() {
  return (
    <article className="max-w-2xl space-y-6">
      <header className="space-y-2">
        <h1 className="text-3xl font-bold">Metode</h1>
        <p className="text-gray-600">Hvordan skåring er tenkt å fungere – og hva som gjelder nå.</p>
      </header>

      <section className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-amber-900">
        <h2 className="text-lg font-semibold">Status i dag</h2>
        <p className="mt-1 text-sm">
          Skåringsmodulen inneholder kun versjonerte <strong>placeholder-funksjoner</strong>. Alle
          skårer som vises er eksempeldata med lav confidence og uten vitenskapelig grunnlag.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-xl font-semibold">Dimensjoner</h2>
        <p className="text-gray-700">
          Plattformen planlegger skårer for helse, miljø, dyrevelferd, etikk, pris, tilgjengelighet
          og nytelse. Hver dimension får sin egen, tydelig avgrensede metodikk.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-xl font-semibold">Versjonering og forklarbarhet</h2>
        <p className="text-gray-700">
          Hver skår bærer en formelversjon og en forklaring (sammendrag, faktorer, forbehold og
          hvilke bevis som ligger til grunn). Når en formel endres, bumpes versjonen, slik at
          resultater kan spores og reproduseres.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-xl font-semibold">Confidence</h2>
        <p className="text-gray-700">
          Alle vurderinger har et confidence-tall mellom 0 og 1 som uttrykker usikkerhet, blant annet
          basert på dekning og kvalitet på underliggende kilder.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-xl font-semibold">Enheter</h2>
        <p className="text-gray-700">
          Oppskrifter vises i g, ml, ts, ss og stk. Internt regnes alt om til kanoniske enheter (gram
          og milliliter), der 1 ts = 5 ml og 1 ss = 15 ml. For stk kreves en sporbar standardvekt
          eller eksplisitt kanonisk mengde.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-xl font-semibold">Beregnet fra grunndata</h2>
        <p className="text-gray-700">
          Oppskriftsskårer skal beregnes fra underliggende data (mengder, næringsinnhold,
          miljøtall og bevis), ikke som et naivt gjennomsnitt av ferdige ingrediensskårer.
        </p>
      </section>
    </article>
  );
}
