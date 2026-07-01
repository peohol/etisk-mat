import type { Metadata } from "next";
import Link from "next/link";
import {
  loadAgentGapFillEntries,
  resolveGapFillSuggestions,
} from "@/data/agent-gap-fill-suggestions";
import { EmptyState, PageHeader, Pill, Section } from "../_components/admin-ui";

export const metadata: Metadata = {
  title: "Fyll hull – agent-forslag (admin) – Etisk mat",
  robots: { index: false, follow: false },
};

// Leser de innebakte forslagene; ingen runtime-I/O, men holdes dynamisk for konsistens med resten av admin.
export const dynamic = "force-dynamic";

/**
 * Admin-oversikt over agentens «fyll hull»-forslag (ADR 0147). Hvert forslag viser hvilken ingrediens/
 * dimensjon det gjelder, admins hint, agentens valgte OPPSLAGSNØKKEL (ren tekst-tolkning) og den
 * DETERMINISTISKE kandidaten (kilde-match/tall fra kode mot en godkjent kilde – aldri modell-produsert).
 *
 * Godkjenning/materialisering kjøres deterministisk i worker-steget (`pnpm agent gap-fill approve`,
 * slice 4a): web skriver aldri kildebelagte fixtures. Denne siden viser derfor den nøyaktige kommandoen
 * å kjøre for å materialisere og lukke hullet. (Interaktive godkjenn/avvis-knapper: slice 4b-ii.)
 */
export default function AdminGapFillPage() {
  const suggestions = resolveGapFillSuggestions(loadAgentGapFillEntries());

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <PageHeader
        title="Fyll hull – agent-forslag"
        lede="Agentene har tolket admins hint til en oppslagsnøkkel og hentet en deterministisk kandidat (kilde-match eller tall) fra en godkjent kilde. Gå gjennom forslagene under og kjør den viste kommandoen for å materialisere dataen og lukke hullet. Tallet kommer alltid fra kode mot kilden, aldri fra modellen."
      />

      <Section
        title="Forslag til vurdering"
        count={suggestions.length}
        description={
          <>
            Se også <Link href="/admin/gaps" className="underline">Mangler</Link> for hullene som ennå
            ikke har et agent-forslag.
          </>
        }
      >
        {suggestions.length === 0 ? (
          <EmptyState>
            Ingen agent-forslag ennå. Kjør «pnpm agent gap-fill list/start/submit» og
            «pnpm sync:gap-fill-suggestions», og commit den genererte fila.
          </EmptyState>
        ) : (
          <ul className="space-y-3">
            {suggestions.map((s) => (
              <li key={s.key} className="em-card p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-gray-900">{s.ingredientName}</span>
                  <Pill>{s.dimensionLabel}</Pill>
                  <span className="text-xs text-gray-500">
                    konfidens {Math.round(s.confidence * 100)} %
                  </span>
                </div>

                <dl className="mt-2 space-y-1 text-sm text-gray-700">
                  <div>
                    <dt className="inline font-medium">Oppslag: </dt>
                    <dd className="inline">«{s.lookupKey}»</dd>
                  </div>
                  <div>
                    <dt className="inline font-medium">Kandidat: </dt>
                    <dd className="inline">{s.candidateSummary}</dd>
                  </div>
                  <div>
                    <dt className="inline font-medium">Begrunnelse: </dt>
                    <dd className="inline">{s.rationale}</dd>
                  </div>
                  {s.adminComment ? (
                    <div>
                      <dt className="inline font-medium">Admins hint: </dt>
                      <dd className="inline">«{s.adminComment}»</dd>
                    </div>
                  ) : null}
                  {s.adminSourceUrl ? (
                    <div>
                      <dt className="inline font-medium">Admins kilde-lenke: </dt>
                      <dd className="inline break-all">
                        {s.adminSourceUrl}
                        {s.adminSourceApproved === false ? (
                          <span className="ml-1 text-amber-700">
                            (ikke godkjent domene – crawles aldri, kandidat til kilde-review)
                          </span>
                        ) : null}
                      </dd>
                    </div>
                  ) : null}
                </dl>

                <div className="mt-3">
                  <p className="text-xs text-gray-500">
                    Materialisér + lukk hullet (kjøres i terminalen – web skriver aldri kildebelagte
                    fixtures):
                  </p>
                  <code className="mt-1 block overflow-x-auto rounded-md bg-gray-900 px-3 py-2 text-xs text-gray-100">
                    {s.approveCommand}
                  </code>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </main>
  );
}
