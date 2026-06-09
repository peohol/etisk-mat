import Link from "next/link";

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
      <section className="em-hero">
        <h1 className="em-hero__title">Etisk Mat</h1>
        <p className="em-hero__lede">
          En kildebelagt oppskriftsplattform som standardiserer matoppskrifter til norsk bokmål og
          norske enheter, bygger en ingrediensdatabase, og etter hvert beregner forklarbare skårer
          for blant annet helse, miljø, dyrevelferd, etikk og nytelse.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href="/recipes" className="em-btn em-btn--primary">
            Se oppskrifter
          </Link>
          <Link href="/methodology" className="em-btn em-btn--ghost">
            Les om metoden
          </Link>
        </div>
      </section>

      <section className="em-caveat em-caveat--warn">
        <div>
          <strong>Tidlig versjon.</strong> Dette er grunnmuren for prosjektet. Skårene du ser er
          eksempeldata og representerer ingen reelle helse-, miljø- eller etikkvurderinger ennå.
        </div>
      </section>

      <section className="space-y-4">
        <div className="em-sechead">
          <h2>Prinsipper</h2>
        </div>
        <div className="grid gap-6 md:grid-cols-2">
          {principles.map((principle) => (
            <div key={principle.title} className="em-card em-card--pad">
              <h3 className="em-cardtitle">{principle.title}</h3>
              <p style={{ marginTop: 6, fontSize: 14, lineHeight: 1.5, color: "var(--em-ink-2)" }}>
                {principle.body}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
