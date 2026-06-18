import type { Metadata } from "next";
import Link from "next/link";
import { loadCompletionReview } from "@/data/ingredient-completions";
import { saveCompletionDecision } from "./actions";

export const metadata: Metadata = {
  title: "Vurder ufullstendig ingrediens (admin) – Etisk mat",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

const STATUS_BANNER: Record<string, { tone: string; text: string }> = {
  saved: { tone: "bg-green-50 text-green-800 border-green-200", text: "Beslutningen er lagret i fil-køen. Kjør «complete-ingredients --ingredient <id> --apply» for å realisere." },
  notemplate: { tone: "bg-amber-50 text-amber-800 border-amber-200", text: "Fant ingen mal å lagre til." },
  nostore: { tone: "bg-amber-50 text-amber-800 border-amber-200", text: "Fil-køen er ikke skrivbar i dette miljøet (kjør verktøyet lokalt)." },
};

const DECISION_OPTIONS = [
  { value: "", label: "– la stå –" },
  { value: "fritekst", label: "Fritekst (KI standardiserer)" },
  { value: "ikke_mulig", label: "Ikke mulig å fylle ut" },
];

export default async function CompletionReviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ status?: string }>;
}) {
  const { id } = await params;
  const { status } = await searchParams;
  const template = loadCompletionReview(id);
  const banner = status ? STATUS_BANNER[status] : undefined;

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <p className="text-sm text-gray-500">
        <Link href="/admin/ingredienser/ufullstendige" className="hover:underline">
          ← Ufullstendige ingredienser
        </Link>
      </p>

      {banner ? <p className={`mt-4 rounded-lg border p-3 text-sm ${banner.tone}`}>{banner.text}</p> : null}

      {!template ? (
        <>
          <h1 className="mt-2 text-2xl font-semibold text-gray-900">{id}</h1>
          <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            Ingen beslutnings-mal funnet. Generér den først med:
            <code className="mt-2 block rounded bg-white/70 px-2 py-1 text-xs">
              pnpm pipeline complete-ingredients --ingredient {id}
            </code>
          </p>
        </>
      ) : (
        <form action={saveCompletionDecision} className="mt-2">
          <input type="hidden" name="ingredientId" value={template.ingredientId} />
          <h1 className="text-2xl font-semibold text-gray-900">{template.name}</h1>
          <p className="mt-1 text-xs text-gray-400">{template.ingredientId}</p>

          {template.task.blockedRecipeIds.length > 0 ? (
            <p className="mt-2 text-sm text-gray-600">
              Holder tilbake: {template.task.blockedRecipeIds.join(", ")}
            </p>
          ) : null}

          {/* Ernæring: radio-valg av Matvaretabellen-kandidat (eller «Annet» → fritekst per felt). */}
          <section className="mt-6">
            <h2 className="text-lg font-semibold text-gray-900">Ernæring</h2>
            <p className="mt-1 text-sm text-gray-600">
              Velg en Matvaretabellen-kandidat (fyller alle næringsfeltene), «Annet» for å skrive
              fritekst per felt nedenfor, eller la stå.
            </p>
            <div className="mt-3 space-y-2">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="nutritionChoice"
                  value=""
                  defaultChecked={template.nutritionChoiceFoodId === null}
                />
                <span className="text-gray-700">Ingen / la stå</span>
              </label>
              {template.task.candidates.map((candidate) => (
                <label key={candidate.foodId} className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="nutritionChoice"
                    value={candidate.foodId}
                    defaultChecked={template.nutritionChoiceFoodId === candidate.foodId}
                  />
                  <span className="text-gray-800">
                    {candidate.foodName}{" "}
                    <span className="text-gray-400">
                      ({candidate.foodId}, score {candidate.score})
                    </span>
                  </span>
                </label>
              ))}
              <label className="flex items-center gap-2 text-sm">
                <input type="radio" name="nutritionChoice" value="annet" />
                <span className="text-gray-700">Annet (fritekst per næringsfelt)</span>
              </label>
            </div>
            <input
              type="text"
              name="nutritionChoiceRationale"
              defaultValue={template.nutritionChoiceRationale ?? ""}
              placeholder="Begrunnelse for valget (valgfritt)"
              className="mt-2 w-full rounded border border-gray-300 px-2 py-1 text-sm"
            />
          </section>

          {/* Per-felt: fritekst (kilde) eller «ikke mulig». */}
          <section className="mt-8">
            <h2 className="text-lg font-semibold text-gray-900">Manglende felt</h2>
            <ul className="mt-3 space-y-4">
              {template.task.fields
                .filter((field) => field.status === "mangler")
                .map((field) => {
                  const current = template.fieldEntries.find((entry) => entry.key === field.key);
                  return (
                    <li key={field.key} className="rounded-lg border border-gray-200 p-3">
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        <span className="font-medium text-gray-900">{field.label}</span>
                        <span className="rounded bg-gray-100 px-2 py-0.5 text-xs text-gray-600">
                          {field.dimension}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <select
                          name={`decision_${field.key}`}
                          defaultValue={current?.decision ?? ""}
                          className="rounded border border-gray-300 px-2 py-1 text-sm"
                          aria-label={`Beslutning for ${field.label}`}
                        >
                          {DECISION_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <textarea
                        name={`freeText_${field.key}`}
                        defaultValue={current?.freeText ?? ""}
                        placeholder="Fritekst: data + kilde + forklaring (KI standardiserer)"
                        rows={2}
                        className="mt-2 w-full rounded border border-gray-300 px-2 py-1 text-sm"
                      />
                      <input
                        type="text"
                        name={`rationale_${field.key}`}
                        defaultValue={current?.rationale ?? ""}
                        placeholder="Begrunnelse (særlig ved «ikke mulig»)"
                        className="mt-1 w-full rounded border border-gray-300 px-2 py-1 text-sm"
                      />
                    </li>
                  );
                })}
            </ul>
          </section>

          {/* Udefinerte enheter (ADR 0099 §6): admin definerer g ELLER ml. */}
          {template.task.unknownUnits.length > 0 ? (
            <section className="mt-8">
              <h2 className="text-lg font-semibold text-gray-900">Udefinerte enheter</h2>
              <ul className="mt-3 space-y-3">
                {template.task.unknownUnits.map((unknown, index) => {
                  const current = template.unitEntries[index];
                  return (
                    <li key={unknown.unit} className="rounded-lg border border-gray-200 p-3">
                      <span className="font-medium text-gray-900">«{unknown.unit}»</span>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <select
                          name={`unit_${index}_canonical`}
                          defaultValue={current?.canonicalUnit ?? ""}
                          className="rounded border border-gray-300 px-2 py-1 text-sm"
                          aria-label={`Kanonisk enhet for ${unknown.unit}`}
                        >
                          <option value="">– g eller ml –</option>
                          <option value="g">g</option>
                          <option value="ml">ml</option>
                        </select>
                        <input
                          type="number"
                          step="any"
                          name={`unit_${index}_amount`}
                          defaultValue={current?.amount ?? ""}
                          placeholder="mengde"
                          className="w-24 rounded border border-gray-300 px-2 py-1 text-sm"
                        />
                        <input
                          type="text"
                          name={`unit_${index}_rationale`}
                          defaultValue={current?.rationale ?? ""}
                          placeholder="kilde/begrunnelse"
                          className="flex-1 rounded border border-gray-300 px-2 py-1 text-sm"
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          <button
            type="submit"
            className="mt-8 rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            Lagre beslutning
          </button>
        </form>
      )}
    </main>
  );
}
