import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Om – Etisk Mat",
};

export default function AboutPage() {
  return (
    <article className="prose-sm max-w-2xl space-y-4">
      <h1 className="text-3xl font-bold">Om prosjektet</h1>
      <p className="text-gray-700">
        Etisk Mat er en oppskriftsplattform under utvikling. Målet er å samle matoppskrifter,
        standardisere dem til norsk bokmål og norske enheter, bygge en ingrediensdatabase, og etter
        hvert beregne forklarbare skårer for helse, miljø, dyrevelferd, etikk, pris, tilgjengelighet
        og nytelse.
      </p>
      <h2 className="text-xl font-semibold">Prinsipper vi ikke fraviker</h2>
      <ul className="list-inside list-disc space-y-1 text-gray-700">
        <li>Ingenting publiseres uten kilde (provenance).</li>
        <li>Ingen fri crawling av tilfeldige nettsider.</li>
        <li>All agent-output valideres mot eksplisitte skjemaer før lagring.</li>
        <li>Alle skåringsformler er versjonerte.</li>
        <li>Alle vurderinger har et confidence-/usikkerhetstall.</li>
        <li>Brukerrettet tekst er på norsk bokmål.</li>
      </ul>
      <h2 className="text-xl font-semibold">Status</h2>
      <p className="text-gray-700">
        Dette er en tidlig versjon. Skårene som vises er eksempeldata og representerer ingen reelle
        vurderinger. Se <strong>Metode</strong> for hvordan skåring er tenkt å fungere.
      </p>
    </article>
  );
}
