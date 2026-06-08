import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import type { EvidenceValueUnit } from "@etisk-mat/domain";
import {
  havregrynDemo,
  importSummary,
  ingredientReviews,
  environmentGate,
  nutritionGate,
  provenancePanel,
  provenanceRunView,
} from "@/data/matvaretabellen-import";

export const metadata: Metadata = {
  title: "Matvaretabellen-testimport (dev) – Etisk Mat",
};

function Badge({ children, className }: { children: ReactNode; className: string }) {
  return (
    <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${className}`}>
      {children}
    </span>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="inline font-medium text-gray-500">{label}: </dt>
      <dd className="inline text-gray-800">{children}</dd>
    </div>
  );
}

/** Fysisk enhet for visning av en tallverdi. */
function unitSuffix(unit: EvidenceValueUnit): string {
  if (unit === "kcal") return "kcal";
  if (unit === "kJ") return "kJ";
  return "g";
}

function formatNumber(value: number | undefined): string {
  return value === undefined ? "—" : String(value);
}

export default function MatvaretabellenImportPage() {
  return (
    <div className="space-y-8">
      <header className="space-y-2">
        <h1 className="text-3xl font-bold">Matvaretabellen-testimport (admin/dev)</h1>
        <p className="text-gray-600">
          Intern review-side for den <strong>kontrollerte testimporten</strong> fra Matvaretabellen.
          Her kan vi kontrollere mapping, kilder, næringsverdier og publiserbarhetsstatus før vi
          bygger videre. Ingen produktdesign – kun lesbar admin-styling.
        </p>
      </header>

      <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
        <p className="font-semibold">Dette er testimport – ikke publiserte ingredienser.</p>
        <p className="mt-1">
          Ingrediensene har status <code>needs_review</code> og er <strong>ikke</strong>{" "}
          <code>published</code>. Dataene er en liten, lokal snapshot-fixture (ikke en fullimport),
          uten DB-persistens og uten live API-kall. Matvaretabellen er godkjent <strong>kun</strong>{" "}
          for <code>nutrition</code>. Se{" "}
          <code>docs/source-policy/reviews/matvaretabellen.md</code>.
        </p>
      </div>

      {/* Oversikt */}
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Oversikt</h2>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
          <Field label="Importerte ingredienser">{importSummary.ingredientCount}</Field>
          <Field label="EvidenceItem">{importSummary.evidenceCount}</Field>
          <Field label="AttributeProvenance">{importSummary.attributeProvenanceCount}</Field>
          <Field label="Kilde">{importSummary.source}</Field>
          <Field label="sourceRecordId">
            <code>{importSummary.sourceRecordId}</code>
          </Field>
          <Field label="retrievedAt">{importSummary.retrievedAt}</Field>
          <Field label="Fullimport">
            <Badge className="bg-gray-100 text-gray-700">
              {importSummary.isFullImport ? "ja" : "nei"}
            </Badge>
          </Field>
          <Field label="Kildegate (nutrition)">
            {nutritionGate.publishable ? (
              <Badge className="bg-green-100 text-green-900">publishable</Badge>
            ) : (
              <Badge className="bg-red-100 text-red-900">ikke publishable</Badge>
            )}{" "}
            <span className="text-gray-600">
              ({nutritionGate.approvedCount}/{nutritionGate.total} bevis)
            </span>
          </Field>
        </dl>
      </section>

      {/* Ingrediensliste + næringspaneler */}
      <section className="space-y-4">
        <h2 className="text-xl font-semibold">Ingredienser ({ingredientReviews.length})</h2>
        <ul className="space-y-5">
          {ingredientReviews.map((ingredient) => (
            <li key={ingredient.ingredientId} className="rounded-lg border border-gray-200 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="mr-2 text-lg font-semibold">{ingredient.canonicalName}</h3>
                <Badge className="bg-blue-100 text-blue-900">{ingredient.status}</Badge>
                <Badge className="bg-gray-100 text-gray-700">{ingredient.category}</Badge>
                <Badge className="bg-gray-100 text-gray-700">
                  isExampleData: {String(ingredient.isExampleData)}
                </Badge>
              </div>

              <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
                <Field label="Matvaretabellen-navn">{ingredient.matvaretabellenName}</Field>
                <Field label="Matvarekode">
                  <code>{ingredient.foodId}</code>
                </Field>
                <Field label="Ingredient-id">
                  <code>{ingredient.ingredientId}</code>
                </Field>
                <Field label="retrievedAt">{ingredient.retrievedAt}</Field>
                <div className="sm:col-span-2">
                  <dt className="inline font-medium text-gray-500">snapshotHash: </dt>
                  <dd className="inline break-all font-mono text-xs text-gray-700">
                    {ingredient.snapshotHash}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="inline font-medium text-gray-500">Mapping-begrunnelse: </dt>
                  <dd className="inline text-gray-700">{ingredient.rationale}</dd>
                </div>
              </dl>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-gray-200 text-left text-gray-500">
                      <th className="py-1 pr-3 font-medium">Næringsstoff</th>
                      <th className="py-1 pr-3 font-medium">Per 100 g</th>
                      <th className="py-1 pr-3 font-medium">EvidenceItem</th>
                      <th className="py-1 pr-3 font-medium">Kildekode</th>
                      <th className="py-1 pr-3 font-medium">Confidence</th>
                      <th className="py-1 pr-3 font-medium">AttrProvenance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ingredient.nutrients.map((nutrient) => (
                      <tr key={nutrient.valueUnit} className="border-b border-gray-100">
                        <td className="py-1 pr-3 text-gray-800">
                          {nutrient.label}{" "}
                          <span className="text-gray-400">({nutrient.valueUnit})</span>
                        </td>
                        <td className="py-1 pr-3 text-gray-800">
                          {formatNumber(nutrient.valuePer100g)} {unitSuffix(nutrient.valueUnit)}
                        </td>
                        <td className="py-1 pr-3 font-mono text-xs text-gray-600">
                          {nutrient.evidenceId ?? "—"}
                        </td>
                        <td
                          className="py-1 pr-3 text-gray-600"
                          title={nutrient.mvtSourceDescription ?? undefined}
                        >
                          <code>{nutrient.mvtSourceId}</code>
                        </td>
                        <td className="py-1 pr-3 text-gray-800">
                          {nutrient.confidence === undefined ? "—" : nutrient.confidence.toFixed(2)}
                        </td>
                        <td className="py-1 pr-3">
                          {nutrient.hasAttributeProvenance ? (
                            <span className="text-green-700">✓</span>
                          ) : (
                            <span className="text-red-700">mangler</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* Kilde/provenance */}
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Kilde og provenance</h2>
        <div className="rounded-lg border border-gray-200 p-4">
          <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            <Field label="Tittel">{provenancePanel.title}</Field>
            <Field label="Utgiver">{provenancePanel.publisher}</Field>
            <Field label="Lisens">{provenancePanel.license}</Field>
            <Field label="Attribusjon">{provenancePanel.attribution}</Field>
            <Field label="retrievalMethod">{provenancePanel.retrievalMethod}</Field>
            <Field label="reliabilityTier">{provenancePanel.reliabilityTier}</Field>
            <Field label="sourceVersion">{provenancePanel.sourceVersion}</Field>
            <Field label="Endepunkt">
              <code className="break-all">{importSummary.endpoint}</code>
            </Field>
          </dl>
          {provenancePanel.caveats.length > 0 ? (
            <div className="mt-3">
              <p className="text-sm font-medium text-gray-500">Caveats (kildevurdering):</p>
              <ul className="mt-1 list-inside list-disc text-sm text-gray-600">
                {provenancePanel.caveats.map((caveat, index) => (
                  <li key={`caveat-${index}`}>{caveat}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </section>

      {/* Provenance-kjøring */}
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Provenance-kjøring (sporing)</h2>
        <p className="text-sm text-gray-600">
          Importen kan spores som én <code>ProvenanceRun</code> av den generelle typen{" "}
          <code>{provenanceRunView.runType}</code>. Bygges her kun for visning – persistens skjer i
          repository-laget (ingen DB-kobling på siden).
        </p>
        <div className="rounded-lg border border-gray-200 p-4">
          <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            <Field label="Run-id">
              <code>{provenanceRunView.id}</code>
            </Field>
            <Field label="Type">{provenanceRunView.runType}</Field>
            <Field label="Status">{provenanceRunView.status}</Field>
            <Field label="createdBy">{provenanceRunView.createdBy}</Field>
            <Field label="Bevis i kjøring">{provenanceRunView.evidenceCount}</Field>
            <Field label="Kilder i kjøring">{provenanceRunView.sourceCount}</Field>
            <div className="sm:col-span-2">
              <dt className="inline font-medium text-gray-500">inputHash: </dt>
              <dd className="inline break-all font-mono text-xs text-gray-700">
                {provenanceRunView.inputHash ?? "—"}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="inline font-medium text-gray-500">outputHash: </dt>
              <dd className="inline break-all font-mono text-xs text-gray-700">
                {provenanceRunView.outputHash ?? "—"}
              </dd>
            </div>
          </dl>
        </div>
      </section>

      {/* Gate-demo */}
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Kildegate-demo (assessEvidenceSourceApproval)</h2>
        <p className="text-sm text-gray-600">
          Samme bevis vurderes mot kilderegisteret for to dimensjoner. Gaten krever{" "}
          <code>approved</code> + <code>allowedUse = full</code> og at dimensjonen er blant kildens{" "}
          <code>allowedForDimensions</code>.
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm">
            <p className="font-semibold text-green-900">
              nutrition → publishable: {String(nutritionGate.publishable)}
            </p>
            <p className="mt-1 text-green-900">
              {nutritionGate.approvedCount}/{nutritionGate.total} bevis godkjent. Matvaretabellen er
              <code> approved + full</code> for <code>nutrition</code>.
            </p>
          </div>
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm">
            <p className="font-semibold text-red-900">
              environment → publishable: {String(environmentGate.publishable)}
            </p>
            <p className="mt-1 text-red-900">
              0/{environmentGate.total} bevis godkjent. Kilden er ikke godkjent for{" "}
              <code>environment</code> (ikke blant <code>allowedForDimensions</code>).
            </p>
          </div>
        </div>
      </section>

      {/* Aggregator-demo */}
      {havregrynDemo ? (
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">Næringsaggregator-demo (sanity check)</h2>
          <p className="text-sm text-gray-600">
            {havregrynDemo.grams} g havregryn, {havregrynDemo.servings} porsjon, via{" "}
            <code>estimateRecipeNutrientsPerServing</code>. Per-porsjon-verdiene skal tilsvare
            per-100g-verdiene. <code>complete: {String(havregrynDemo.complete)}</code>. Dette er en
            intern sanity check, ikke en brukerrettet oppskrift.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-gray-200 text-left text-gray-500">
                  <th className="py-1 pr-3 font-medium">Næringsstoff</th>
                  <th className="py-1 pr-3 font-medium">Per 100 g</th>
                  <th className="py-1 pr-3 font-medium">Per porsjon</th>
                </tr>
              </thead>
              <tbody>
                {havregrynDemo.rows.map((row) => (
                  <tr key={row.valueUnit} className="border-b border-gray-100">
                    <td className="py-1 pr-3 text-gray-800">
                      {row.label} <span className="text-gray-400">({row.valueUnit})</span>
                    </td>
                    <td className="py-1 pr-3 text-gray-800">
                      {formatNumber(row.per100g)} {unitSuffix(row.valueUnit)}
                    </td>
                    <td className="py-1 pr-3 text-gray-800">
                      {formatNumber(row.perServing)} {unitSuffix(row.valueUnit)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <footer className="border-t border-gray-100 pt-4 text-sm text-gray-500">
        <Link href="/admin/sources" className="text-gray-400 hover:text-gray-600">
          ← Kildevurdering (dev)
        </Link>
      </footer>
    </div>
  );
}
