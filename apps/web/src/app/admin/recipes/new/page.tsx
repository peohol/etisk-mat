import type { Metadata } from "next";
import { loadRecipeSubmissions } from "@/lib/supabase/recipe-submission";
import { Banner, PageHeader } from "../../_components/admin-ui";
import { FormBusyIndicator } from "../../_components/FormBusyIndicator";
import { parseSubmissionId } from "@/lib/form-draft/draft";
import { FormDraftKeeper } from "@/lib/form-draft/FormDraftKeeper";
import { SUBMISSION_STATUS_LABEL } from "../../_components/labels";
import type { PillTone } from "../../_components/labels";
import { createRecipeSubmission } from "./actions";

export const metadata: Metadata = {
  title: "Ny oppskrift (admin) – Etisk mat",
  robots: { index: false, follow: false },
};

// Leser admin-innboksen fra Supabase per forespørsel – kan ikke være statisk.
export const dynamic = "force-dynamic";

const STATUS_BANNER: Record<string, { tone: PillTone; text: string }> = {
  ok: {
    tone: "success",
    text: "Oppskriften er lagt i innboksen. Den blir behandlet automatisk i et senere steg.",
  },
  ok_sent: {
    tone: "success",
    text: "Oppskriften er lagt i innboksen, og agenten er varslet om å starte snart. Resultatet dukker opp under «Oppskrifter og data» når den er ferdig.",
  },
  ok_waiting: {
    tone: "success",
    text: "Oppskriften er lagt i innboksen. En behandling er alt i gang, så denne blir tatt med i den neste.",
  },
  ok_unconfigured: {
    tone: "warning",
    text: "Oppskriften er lagt i innboksen og blir behandlet ved neste planlagte agent-kjøring. (Automatisk «start nå»-varsling er ikke slått på i dette miljøet ennå – den er valgfri; oppskriften går ikke tapt.)",
  },
  ok_failed: {
    tone: "warning",
    text: "Oppskriften er lagt i innboksen, men «start nå»-varselet til agenten kom ikke fram (feil adresse eller tilgang i oppsettet). Oppskriften behandles uansett ved neste planlagte kjøring.",
  },
  empty: {
    tone: "warning",
    text: "Lim inn oppskriften, eller en lenke til Wikibooks Cookbook. Ingenting ble lagret.",
  },
  external: {
    tone: "warning",
    text: "Lenken går til en kilde som ikke er godkjent, så ingenting ble lagret. Er oppskriften din egen, fjerner du lenken og legger den inn på nytt.",
  },
  invalid: {
    tone: "warning",
    text: "Noe i skjemaet var ugyldig (sjekk at kilde-URL er en gyldig adresse).",
  },
  nostore: {
    tone: "warning",
    text: "Databasen er ikke tilgjengelig i dette miljøet – innsendingen ble ikke lagret.",
  },
  error: {
    tone: "danger",
    text: "Klarte ikke å lagre innsendingen. Prøv igjen.",
  },
};

function formatDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleString("nb-NO", { dateStyle: "short", timeStyle: "short" });
}

export default async function NewRecipePage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; utkast?: string }>;
}) {
  const { status, utkast } = await searchParams;
  const banner = status ? STATUS_BANNER[status] : undefined;
  const submissions = await loadRecipeSubmissions();

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <PageHeader
        title="Ny oppskrift"
        lede="Lim inn en oppskrift, eller bare en lenke til en oppskrift i Wikibooks Cookbook. Resten skjer automatisk, og resultatet dukker opp under «Oppskrifter og data»."
      />

      {banner ? <Banner tone={banner.tone}>{banner.text}</Banner> : null}

      <form id="ny-oppskrift" action={createRecipeSubmission} className="mt-6 space-y-4">
        <FormBusyIndicator />
        {/* Teksten overlever feil, utløpt innlogging og navigasjon til innsendingen er bekreftet. */}
        <FormDraftKeeper
          formId="ny-oppskrift"
          storageKey="admin-ny-oppskrift"
          confirmedSubmission={status?.startsWith("ok") ? parseSubmissionId(utkast) : undefined}
        />
        <div>
          <label htmlFor="rawText" className="block text-sm font-medium text-gray-900">
            Oppskrift (tekst eller lenke)
          </label>
          <textarea
            id="rawText"
            name="rawText"
            rows={14}
            placeholder={
              "Tittel\n\nIngredienser\n- 2 egg\n- 3 dl melk\n...\n\nFremgangsmåte\n1. ..."
            }
            className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 font-mono text-sm shadow-sm focus:border-gray-500 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="sourceTitle" className="block text-sm font-medium text-gray-900">
              Tittel/kilde (valgfri)
            </label>
            <input
              id="sourceTitle"
              name="sourceTitle"
              type="text"
              className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-gray-500 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="sourceUrl" className="block text-sm font-medium text-gray-900">
              Lenke til kilden (valgfri)
            </label>
            <input
              id="sourceUrl"
              name="sourceUrl"
              type="url"
              placeholder="https://en.wikibooks.org/wiki/Cookbook:…"
              aria-describedby="sourceUrl-hjelp"
              className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-gray-500 focus:outline-none"
            />
            <p id="sourceUrl-hjelp" className="mt-1 text-xs text-gray-600">
              Går lenken til Wikibooks Cookbook, henter systemet oppskriften derfra og bruker ikke
              teksten over. Andre nettsteder er ikke godkjent som kilde.
            </p>
          </div>
        </div>

        <div>
          <label htmlFor="note" className="block text-sm font-medium text-gray-900">
            Notat (valgfri)
          </label>
          <input
            id="note"
            name="note"
            type="text"
            className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-gray-500 focus:outline-none"
          />
        </div>

        <button
          type="submit"
          className="rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700"
        >
          Legg i innboks
        </button>
      </form>

      <section className="mt-10">
        <h2 className="text-lg font-semibold text-gray-900">Innboks ({submissions.length})</h2>
        {submissions.length === 0 ? (
          <p className="mt-3 text-sm text-gray-500">Ingen innsendte oppskrifter ennå.</p>
        ) : (
          <ul className="mt-3 em-card divide-y divide-gray-200">
            {submissions.map((submission) => {
              const preview = submission.rawText.replace(/\s+/g, " ").slice(0, 120);
              return (
                <li key={submission.id} className="px-4 py-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <span className="font-medium text-gray-900">
                      {submission.sourceTitle ?? preview}
                    </span>
                    <span className="text-xs text-gray-400">
                      {SUBMISSION_STATUS_LABEL[submission.status] ?? submission.status} ·{" "}
                      {formatDate(submission.createdAt)}
                    </span>
                  </div>
                  {submission.sourceTitle && submission.rawText !== submission.sourceUrl ? (
                    <p className="mt-1 text-xs text-gray-500">{preview}…</p>
                  ) : null}
                  {submission.sourceUrl && /^https?:\/\//i.test(submission.sourceUrl) ? (
                    <a
                      href={submission.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-block text-xs text-gray-500 hover:underline"
                    >
                      {submission.sourceUrl}
                    </a>
                  ) : submission.sourceUrl ? (
                    <span className="mt-1 inline-block text-xs text-gray-500">
                      {submission.sourceUrl}
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}
