import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import type { SourceApprovalStatus } from "@etisk-mat/domain";
import { assessedSources, isApprovedForFullUse } from "@etisk-mat/sources";
import { AnimatedDetails } from "@/components/AnimatedDetails";

export const metadata: Metadata = {
  title: "Kildevurdering (dev) – Etisk mat",
};

const STATUS_STYLE: Record<SourceApprovalStatus, string> = {
  candidate: "bg-amber-100 text-amber-900",
  approved: "bg-green-100 text-green-900",
  restricted: "bg-orange-100 text-orange-900",
  rejected: "bg-red-100 text-red-900",
};

function Badge({ children, className }: { children: ReactNode; className: string }) {
  return (
    <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${className}`}>
      {children}
    </span>
  );
}

export default function AdminSourcesPage() {
  return (
    <div className="emd-page space-y-6">
      <header className="space-y-2">
        <h1 className="text-3xl font-bold">Kildevurdering (admin/dev)</h1>
        <p className="text-gray-600">
          Vurderingsgrunnlag for kilder. Dette er <strong>fixture-/eksempeldata</strong> for en
          manuell vurderingsflyt – ingen database, ingen import, ingen crawling.
        </p>
        <p className="text-sm">
          <Link href="/admin/matvaretabellen-import" className="text-blue-700 hover:underline">
            Se Matvaretabellen-testimport →
          </Link>
        </p>
      </header>

      <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
        <p className="font-semibold">Reelle kilder er godkjent – hver kun for sin dimensjon.</p>
        <p className="mt-1">
          Menneskelig godkjent (<code>approved</code> + <code>allowedUse = full</code>):{" "}
          <strong>Matvaretabellen</strong> &amp; <strong>Fineli</strong> (<code>nutrition</code>),{" "}
          <strong>Poore &amp; Nemecek 2018</strong>, <strong>AGRIBALYSE</strong> &amp;{" "}
          <strong>DeDuCE</strong> (<code>environment</code>),{" "}
          <strong>Veterinærinstituttets Fiskehelserapport</strong> &amp;{" "}
          <strong>Animalia (Kjøttets tilstand)</strong> (<code>animal_welfare</code>),{" "}
          <strong>NNR 2023-bakgrunnsartikler</strong> &amp; <strong>Helsedirektoratet</strong>{" "}
          (kostråd/referanseverdier) (<code>scoring_methodology</code>) og <strong>SSB</strong> (
          <code>price</code>). Godkjenningen er avgrenset per dimensjon.{" "}
          <strong>Ikke-kommersielle</strong> kilder (GBD/IHME, PhyFoodComp) er{" "}
          <code>restricted</code> – kun metode-/valideringsreferanse, ikke innebygd data. Øvrige
          reelle kilder (inkl. BarentsWatch, Open Food Facts, Mattilsynets data) er{" "}
          <strong>ikke</strong> godkjent ennå. Henting fra de godkjente API-ene
          (Helsedirektoratet/SSB) krever i tillegg at vertene legges i miljøets egress-allowlist.
          «TEST ONLY»-kilder er ikke reelle kilder. Se{" "}
          <code>docs/source-policy/source-approval-policy.md</code>.
        </p>
      </div>

      <ul className="space-y-4">
        {assessedSources.map(({ record, assessment }) => {
          const publishable = isApprovedForFullUse(record);
          return (
            <li key={record.id} className="rounded-lg border border-gray-200 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="mr-2 text-lg font-semibold">{record.title}</h2>
                <Badge className={STATUS_STYLE[record.approvalStatus]}>
                  {record.approvalStatus}
                </Badge>
                <Badge className="bg-gray-100 text-gray-700">allowedUse: {record.allowedUse}</Badge>
                {assessment.testOnly ? (
                  <Badge className="bg-purple-100 text-purple-900">TEST-FIXTURE – ikke reell</Badge>
                ) : null}
              </div>

              <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
                <div>
                  <dt className="inline font-medium text-gray-500">Type: </dt>
                  <dd className="inline text-gray-800">{record.sourceType}</dd>
                </div>
                <div>
                  <dt className="inline font-medium text-gray-500">Geografi: </dt>
                  <dd className="inline text-gray-800">{assessment.geographicRelevance}</dd>
                </div>
                <div>
                  <dt className="inline font-medium text-gray-500">Dimensjoner (domene): </dt>
                  <dd className="inline text-gray-800">
                    {record.allowedForDimensions.length > 0
                      ? record.allowedForDimensions.join(", ")
                      : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="inline font-medium text-gray-500">Relevans (vurdert): </dt>
                  <dd className="inline text-gray-800">
                    {assessment.relevantDimensions.length > 0
                      ? assessment.relevantDimensions.join(", ")
                      : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="inline font-medium text-gray-500">Sikkerhet: </dt>
                  <dd className="inline text-gray-800">{assessment.confidence.toFixed(2)}</dd>
                </div>
                <div>
                  <dt className="inline font-medium text-gray-500">Pålitelighet: </dt>
                  <dd className="inline text-gray-800">{record.reliabilityTier}</dd>
                </div>
                <div>
                  <dt className="inline font-medium text-gray-500">Vurdert: </dt>
                  <dd className="inline text-gray-800">
                    {assessment.reviewedBy ?? "—"}
                    {assessment.lastReviewedAt
                      ? ` (${assessment.lastReviewedAt.slice(0, 10)})`
                      : ""}
                  </dd>
                </div>
                <div>
                  <dt className="inline font-medium text-gray-500">Neste revurdering: </dt>
                  <dd className="inline text-gray-800">{assessment.nextReviewDueAt ?? "—"}</dd>
                </div>
              </dl>

              <p
                className={`mt-3 rounded px-3 py-2 text-sm ${
                  publishable ? "bg-green-50 text-green-900" : "bg-red-50 text-red-900"
                }`}
              >
                {publishable
                  ? assessment.testOnly
                    ? "Publiserbar (full) – men dette er en TEST-FIXTURE og må aldri brukes som reell kilde."
                    : "Publiserbar (full bruk)."
                  : "Ikke publiserbar for full bruk (krever approved + allowedUse = full)."}
              </p>

              {assessment.caveats.length > 0 ? (
                <ul className="mt-2 list-inside list-disc text-sm text-gray-600">
                  {assessment.caveats.map((caveat, index) => (
                    <li key={`${record.id}-caveat-${index}`}>{caveat}</li>
                  ))}
                </ul>
              ) : null}

              <AnimatedDetails
                className="mt-3 text-sm"
                summaryClassName="cursor-pointer text-gray-600 hover:text-gray-900"
                summary="Detaljer (lisens, kvalitet, hva som mangler)"
              >
                <div className="space-y-2 text-gray-700">
                  {assessment.reviewDoc ? (
                    <p>
                      <span className="font-medium">Vurderingsdossier: </span>
                      <code>{assessment.reviewDoc}</code>
                    </p>
                  ) : null}
                  <p>
                    <span className="font-medium">Lisensnotater: </span>
                    {assessment.licenseNotes}
                  </p>
                  {assessment.copyrightNotes ? (
                    <p>
                      <span className="font-medium">Opphavsrett: </span>
                      {assessment.copyrightNotes}
                    </p>
                  ) : null}
                  <p>
                    <span className="font-medium">Kvalitet: </span>
                    {assessment.qualityNotes}
                  </p>
                  {record.notes ? (
                    <p>
                      <span className="font-medium">Notat: </span>
                      {record.notes}
                    </p>
                  ) : null}
                  {assessment.whyNotApproved ? (
                    <p>
                      <span className="font-medium">Hvorfor ikke approved: </span>
                      {assessment.whyNotApproved}
                    </p>
                  ) : null}
                  {assessment.whatIsMissing && assessment.whatIsMissing.length > 0 ? (
                    <div>
                      <span className="font-medium">Mangler før godkjenning:</span>
                      <ul className="list-inside list-disc">
                        {assessment.whatIsMissing.map((item, index) => (
                          <li key={`${record.id}-missing-${index}`}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              </AnimatedDetails>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
