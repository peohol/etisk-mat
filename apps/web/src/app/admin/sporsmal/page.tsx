import type { Metadata } from "next";
import { CLARIFICATION_COMMENT_MAX, type Clarification } from "@etisk-mat/domain";
import { ingredientNameById } from "@/lib/recipe-data";
import { loadAdminClarifications } from "@/lib/supabase/clarifications";
import { Banner, EmptyState, PageHeader, Pill, Section } from "../_components/admin-ui";
import { FormBusyIndicator } from "../_components/FormBusyIndicator";
import { describeClarificationScope, type PillTone } from "../_components/labels";
import { answerClarification } from "./actions";

export const metadata: Metadata = {
  title: "Spørsmål til deg (admin) – Etisk mat",
  robots: { index: false, follow: false },
};

// Leser spørsmålene fra Supabase per forespørsel – kan ikke være statisk.
export const dynamic = "force-dynamic";

const STATUS_BANNER: Record<string, { tone: PillTone; text: string }> = {
  ok: { tone: "success", text: "Takk! Svaret er lagret, og agentene følger det fra nå." },
  empty: { tone: "warning", text: "Velg et av svarene, eller skriv svaret ditt i feltet." },
  toolong: { tone: "warning", text: "Merknaden er for lang. Kort den ned og prøv igjen." },
  gone: { tone: "neutral", text: "Dette spørsmålet er allerede besvart eller trukket tilbake." },
  nostore: {
    tone: "warning",
    text: "Databasen er ikke tilgjengelig i dette miljøet, så svaret ble ikke lagret.",
  },
  error: { tone: "danger", text: "Klarte ikke å lagre svaret. Prøv igjen." },
};

const DATE = new Intl.DateTimeFormat("nb-NO", { day: "numeric", month: "long", year: "numeric" });

function formatDate(iso: string | null): string {
  return iso ? DATE.format(new Date(iso)) : "";
}

function ScopeLines({ item }: { item: Clarification }) {
  return (
    <ul className="mt-1 text-sm text-gray-600">
      {describeClarificationScope(item.scope, ingredientNameById).map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );
}

function Labeled({ title, children }: { title: string; children: string }) {
  if (!children.trim()) return null;
  return (
    <div className="mt-3">
      <h4 className="text-sm font-medium text-gray-900">{title}</h4>
      <p className="mt-1 whitespace-pre-line text-sm text-gray-700">{children}</p>
    </div>
  );
}

function OpenQuestion({ item }: { item: Clarification }) {
  return (
    <li className="em-card p-4 sm:p-5">
      <h3 className="text-base font-semibold text-gray-900">{item.title}</h3>
      <p className="mt-2 whitespace-pre-line text-sm text-gray-800">{item.question}</p>
      <Labeled title="Hva agentene har prøvd">{item.background}</Labeled>
      <Labeled title="Anbefaling">{item.recommendation}</Labeled>
      <div className="mt-3">
        <h4 className="text-sm font-medium text-gray-900">Svaret ditt gjelder for</h4>
        <ScopeLines item={item} />
      </div>

      <form action={answerClarification} className="mt-4 space-y-3">
        <input type="hidden" name="clarificationId" value={item.id} />
        <FormBusyIndicator />
        <div className="grid gap-2">
          {item.options.map((option, index) => {
            const recommended = item.recommendedOption === index;
            return (
              <button
                key={index}
                type="submit"
                name="option"
                value={String(index)}
                className={`rounded-lg border p-3 text-left transition hover:shadow-sm ${
                  recommended
                    ? "border-green-300 bg-green-50 hover:bg-green-100"
                    : "border-gray-300 bg-white hover:bg-gray-50"
                }`}
              >
                <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-gray-900">
                  {option.label}
                  {recommended ? <Pill tone="success">Anbefalt</Pill> : null}
                </span>
                <span className="mt-1 block text-sm text-gray-700">{option.consequence}</span>
              </button>
            );
          })}
        </div>
        <label className="block text-sm text-gray-700">
          Vil du legge til noe, eller svare med egne ord? (valgfritt)
          <textarea
            name="comment"
            rows={2}
            maxLength={CLARIFICATION_COMMENT_MAX}
            className="mt-1 block w-full rounded border border-gray-300 px-2 py-1 text-sm"
          />
        </label>
        <button
          type="submit"
          name="option"
          value=""
          className="rounded border border-gray-300 px-3 py-1 text-sm font-medium text-gray-800 hover:bg-gray-50"
        >
          Svar med egne ord
        </button>
      </form>
    </li>
  );
}

function DecidedRule({ item }: { item: Clarification }) {
  return (
    <li className="em-card p-4">
      <h3 className="text-sm font-semibold text-gray-900">{item.title}</h3>
      <p className="mt-1 text-sm text-gray-800">{item.answer}</p>
      <ScopeLines item={item} />
      <p className="mt-2 text-xs text-gray-500">
        Avgjort {formatDate(item.decidedAt)} · {item.decidedBy}
      </p>
    </li>
  );
}

/**
 * Spørsmål til deg (ADR 0182): faglige spørsmål agentene ikke kan avgjøre selv, med anbefaling og
 * svarvalg. Ett trykk gir svaret; det blir en avgjørelse agentene følger for de samme ingrediensene og
 * områdene senere, så spørsmålet ikke kommer igjen. Du kan også svare koordinatoren i Claude-prosjektet.
 */
export default async function AdminQuestionsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; "satt-i-gang"?: string }>;
}) {
  const params = await searchParams;
  const banner = params.status ? STATUS_BANNER[params.status] : undefined;
  const resumed = Number(params["satt-i-gang"] ?? 0);
  const { available, open, decided } = await loadAdminClarifications();

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <PageHeader
        title="Spørsmål til deg"
        lede="Agentene løser det meste selv. Her er spørsmålene der de trenger din faglige vurdering. Trykk på svaret du vil gå for. Agentene følger svaret fra nå, også for lignende saker senere."
      />
      {banner ? (
        <Banner tone={banner.tone}>
          {banner.text}
          {params.status === "ok" && resumed > 0
            ? ` ${resumed === 1 ? "Én sak" : `${resumed} saker`} som ventet på svaret, er satt i gang igjen.`
            : ""}
        </Banner>
      ) : null}

      {!available ? (
        <div className="mt-6">
          <EmptyState>
            Fant ikke spørsmålene i dette miljøet, så det er ingenting å vise.
          </EmptyState>
        </div>
      ) : (
        <>
          <Section title="Venter på svar" count={open.length}>
            {open.length === 0 ? (
              <EmptyState>Ingen spørsmål venter på deg akkurat nå. 🎉</EmptyState>
            ) : (
              <ul className="space-y-4">
                {open.map((item) => (
                  <OpenQuestion key={item.id} item={item} />
                ))}
              </ul>
            )}
          </Section>

          <Section
            title="Avgjørelser agentene følger"
            count={decided.length}
            description="Svarene dine. Vil du endre en avgjørelse, si fra til koordinatoren i Claude-prosjektet."
          >
            {decided.length === 0 ? (
              <EmptyState>Ingen avgjørelser ennå.</EmptyState>
            ) : (
              <ul className="space-y-3">
                {decided.map((item) => (
                  <DecidedRule key={item.id} item={item} />
                ))}
              </ul>
            )}
          </Section>
        </>
      )}
    </main>
  );
}
