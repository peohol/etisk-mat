import type { Metadata } from "next";
import type { SourceDimension } from "@etisk-mat/domain";
import { assessedSources, isApprovedForFullUse } from "@etisk-mat/sources";
import { PageHeader } from "../_components/admin-ui";
import { SourcesBrowser, type SourceCardView } from "./SourcesBrowser";

export const metadata: Metadata = {
  title: "Kilder (admin) – Etisk mat",
  robots: { index: false, follow: false },
};

/*
 * Kildeoversikten for admin (ADR 0152): hvilke kilder appen henter tall og fakta fra, hva hver kilde
 * brukes til, og hvilke som er under vurdering – i dagligdags norsk, uten tekniske statuskoder.
 * Selve kilderegisteret vedlikeholdes av utviklerne (etter kildepolicyen); denne siden er lesning.
 */

/** Dagligdagse etiketter for hva en kilde brukes til. */
const DIMENSION_LABELS: Record<SourceDimension, string> = {
  recipe: "Oppskrifter",
  nutrition: "Næringsinnhold",
  price: "Priser",
  environment: "Klima og miljø",
  animal_welfare: "Dyrevelferd",
  scoring_methodology: "Metode og referanseverdier",
  density: "Vekt og volum",
  shelf_life: "Holdbarhet",
};

const DATE_FORMAT = new Intl.DateTimeFormat("nb-NO", { dateStyle: "long" });

/** «12. juni 2026» fra et ISO-tidsstempel/dato, eller undefined når datoen ikke kan tolkes. */
function formatDate(iso: string | undefined): string | undefined {
  if (!iso) return undefined;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? DATE_FORMAT.format(new Date(parsed)) : undefined;
}

/** Bygger visningsmodellene: test-fixturer utelates (de er ikke reelle kilder). */
function buildSourceCards(): { cards: SourceCardView[]; testOnlyCount: number } {
  let testOnlyCount = 0;
  const cards: SourceCardView[] = [];

  for (const { record, assessment } of assessedSources) {
    if (assessment.testOnly) {
      testOnlyCount += 1;
      continue;
    }

    const statusKey: SourceCardView["statusKey"] =
      record.approvalStatus === "approved"
        ? isApprovedForFullUse(record)
          ? "in_use"
          : "limited"
        : record.approvalStatus === "restricted"
          ? "limited"
          : record.approvalStatus === "rejected"
            ? "rejected"
            : "in_review";

    // «Brukes til»: for godkjente kilder gjelder de godkjente bruksområdene; for øvrige viser vi hva
    // kilden er AKTUELL for (vurderingen), så det er tydelig hvorfor den er interessant.
    const dimensions: readonly string[] =
      record.allowedForDimensions.length > 0
        ? record.allowedForDimensions
        : assessment.relevantDimensions;
    const usedFor = [
      ...new Set(
        dimensions.map((dimension) => DIMENSION_LABELS[dimension as SourceDimension] ?? dimension),
      ),
    ];

    const reviewedAt = formatDate(assessment.lastReviewedAt);
    const nextReview = formatDate(assessment.nextReviewDueAt);
    const reviewedLine = reviewedAt
      ? `Sist vurdert ${reviewedAt}${nextReview ? ` · neste gjennomgang ${nextReview}` : ""}`
      : undefined;

    const details: SourceCardView["details"] = [
      { label: "Kvalitet", text: assessment.qualityNotes },
      { label: "Lisens og bruksrett", text: assessment.licenseNotes },
      ...(assessment.copyrightNotes
        ? [{ label: "Opphavsrett", text: assessment.copyrightNotes }]
        : []),
      ...(assessment.whyNotApproved
        ? [{ label: "Hvorfor ikke i bruk", text: assessment.whyNotApproved }]
        : []),
      ...(assessment.whatIsMissing && assessment.whatIsMissing.length > 0
        ? [{ label: "Mangler før den kan tas i bruk", text: assessment.whatIsMissing.join(" · ") }]
        : []),
      ...(record.notes ? [{ label: "Notat", text: record.notes }] : []),
    ];

    cards.push({
      id: record.id,
      title: record.title,
      ...(record.publisher ? { publisher: record.publisher } : {}),
      ...(record.url ? { url: record.url } : {}),
      statusKey,
      usedFor,
      summary: assessment.qualityNotes,
      ...(reviewedLine ? { reviewedLine } : {}),
      caveats: assessment.caveats,
      details,
      searchText: [record.title, record.publisher ?? "", ...usedFor, assessment.qualityNotes]
        .join(" ")
        .toLowerCase(),
    });
  }

  cards.sort((a, b) => a.title.localeCompare(b.title, "nb"));
  return { cards, testOnlyCount };
}

export default function AdminSourcesPage() {
  const { cards, testOnlyCount } = buildSourceCards();
  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <PageHeader
        title="Kilder"
        lede="Alle tall og fakta i appen – næringsinnhold, priser, klima- og miljøtall, dyrevelferd – hentes fra kildene under. Nye kilder vurderes grundig av utviklerne før de tas i bruk; her ser du hva hver kilde brukes til og hvilke som er under vurdering. Du trenger ikke gjøre noe på denne siden – den er til oppslag."
      />
      <div className="mt-6">
        <SourcesBrowser sources={cards} />
      </div>
      {testOnlyCount > 0 ? (
        <p className="mt-8 text-xs text-gray-400">
          I tillegg finnes {testOnlyCount} rene testkilder som bare brukes av utviklingsmiljøet – de
          vises ikke her.
        </p>
      ) : null}
    </main>
  );
}
