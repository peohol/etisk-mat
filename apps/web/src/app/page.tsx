import Link from "next/link";
import { Card } from "@etisk-mat/ui";

const principles = [
  {
    title: "Alltid kilde (provenance)",
    body: "Ingen oppskrift eller ingrediensvurdering publiseres uten en dokumentert kilde.",
  },
  {
    title: "Validert mot schema",
    body: "All agent-output valideres mot eksplisitte Zod-skjemaer før den lagres.",
  },
  {
    title: "Versjonerte formler",
    body: "Alle skåringsformler er versjonerte, slik at resultater kan spores og reproduseres.",
  },
  {
    title: "Confidence på alt",
    body: "Hver vurdering bærer et eksplisitt usikkerhetstall mellom 0 og 1.",
  },
  {
    title: "Norske enheter",
    body: "Visning i g, ml, ts og ss. Intern beregning skjer på kanoniske enheter (gram/ml).",
  },
  {
    title: "Beregnet fra grunndata",
    body: "Oppskriftsskårer beregnes fra underliggende data, ikke som naivt snitt av ingrediensskårer.",
  },
];

export default function HomePage() {
  return (
    <div className="space-y-12">
      <section className="space-y-4">
        <h1 className="text-4xl font-bold tracking-tight">Etisk Mat</h1>
        <p className="max-w-2xl text-lg text-gray-600">
          En kildebelagt oppskriftsplattform som standardiserer matoppskrifter til norsk bokmål og
          norske enheter, bygger en ingrediensdatabase, og etter hvert beregner forklarbare skårer
          for blant annet helse, miljø, dyrevelferd, etikk og nytelse.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link
            href="/recipes"
            className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700"
          >
            Se oppskrifter
          </Link>
          <Link
            href="/methodology"
            className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-800 hover:bg-gray-50"
          >
            Les om metoden
          </Link>
        </div>
      </section>

      <section className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-amber-900">
        <h2 className="text-lg font-semibold">Tidlig versjon</h2>
        <p className="mt-1 text-sm">
          Dette er grunnmuren for prosjektet. Skårene du ser er <strong>eksempeldata</strong> og
          representerer ingen reelle helse-, miljø- eller etikkvurderinger ennå.
        </p>
      </section>

      <section className="space-y-4">
        <h2 className="text-2xl font-semibold">Prinsipper</h2>
        <div className="grid gap-6 md:grid-cols-2">
          {principles.map((principle) => (
            <Card key={principle.title} title={principle.title}>
              <p className="text-sm text-gray-700">{principle.body}</p>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
