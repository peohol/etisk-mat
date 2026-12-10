import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { loadAdminDashboard } from "@/data/admin-dashboard";

export const metadata: Metadata = {
  title: "Admin – Etisk mat",
  robots: { index: false, follow: false },
};

// Leser admins beslutninger (Supabase) + pipeline-køen per forespørsel for ferske tall.
export const dynamic = "force-dynamic";

/** Et kort for noe som venter på admin – med tydelig handling. */
function AttentionCard({
  count,
  title,
  description,
  href,
  cta,
  tone,
}: {
  count: number;
  title: string;
  description: string;
  href: string;
  cta: string;
  tone: "action" | "review";
}) {
  const accent = tone === "action" ? "border-amber-300 bg-amber-50" : "border-blue-200 bg-blue-50";
  const badge = tone === "action" ? "bg-amber-200 text-amber-900" : "bg-blue-200 text-blue-900";
  return (
    <Link
      href={href}
      className={`block rounded-xl border p-5 transition hover:shadow-sm ${accent}`}
    >
      <div className="flex items-center gap-3">
        <span
          className={`inline-flex h-9 min-w-9 items-center justify-center rounded-full px-2 text-base font-semibold ${badge}`}
        >
          {count}
        </span>
        <span className="text-base font-semibold text-gray-900">{title}</span>
      </div>
      <p className="mt-2 text-sm text-gray-700">{description}</p>
      <p className="mt-3 text-sm font-medium text-gray-900">{cta} →</p>
    </Link>
  );
}

/** En enkel telle-statistikk i oversikten. */
function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div className="em-card p-4">
      <div className="text-2xl font-semibold text-gray-900">{value}</div>
      <div className="mt-1 text-sm text-gray-600">{label}</div>
    </div>
  );
}

function ToolLink({
  href,
  title,
  description,
}: {
  href: string;
  title: string;
  description: string;
}) {
  return (
    <li>
      <Link href={href} className="block em-card p-4 transition hover:shadow-md">
        <span className="font-medium text-gray-900">{title}</span>
        <span className="mt-1 block text-sm text-gray-600">{description}</span>
      </Link>
    </li>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-10">
      <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

/**
 * Admin-forsiden (ADR 0152): hva som venter, litt statistikk, og veien inn. Selve endringene gjøres
 * ikke lenger i admin-flaten – de gjøres direkte på oppskrifts- og ingredienssidene; admin-flaten
 * holder oversikten og sender deg dit.
 */
export default async function AdminLandingPage() {
  const d = await loadAdminDashboard();
  const nothingWaiting =
    d.openQuestions === 0 &&
    d.pendingIngredientReviews === 0 &&
    d.needsReviewRecipes === 0 &&
    d.inboxItems === 0 &&
    d.openReviewIssues === 0;

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-2xl font-semibold text-gray-900">Admin</h1>
      <p className="mt-2 text-sm text-gray-600">
        Her ser du hva som venter på deg. Selve endringene gjør du direkte på oppskrifts- og
        ingredienssidene – som administrator får du egne redigeringsknapper der.
      </p>

      <Section title="Trenger oppmerksomhet">
        {d.openQuestions > 0 ? (
          <div className="mb-3">
            <AttentionCard
              tone="action"
              count={d.openQuestions}
              title="Spørsmål til deg"
              description="Faglige spørsmål agentene ikke kan avgjøre selv. Hvert spørsmål har en anbefaling, og du svarer med ett trykk."
              href="/admin/sporsmal"
              cta="Svar på dem"
            />
          </div>
        ) : null}
        {!d.available ? (
          <p className="rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm text-gray-600">
            Fant ikke oppgavekøen i dette miljøet, så det er ingenting å vise her ennå.
          </p>
        ) : nothingWaiting ? (
          <p className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-800">
            Ingenting venter akkurat nå. 🎉 Køene er tomme.
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {d.pendingIngredientReviews > 0 ? (
              <AttentionCard
                tone="action"
                count={d.pendingIngredientReviews}
                title="Nye ingredienser"
                description="Nye ingredienser systemet har funnet. Godkjenn som ny, slå sammen med en eksisterende, eller avvis."
                href="/admin/ingredients"
                cta="Ta stilling til dem"
              />
            ) : null}
            {d.needsReviewRecipes > 0 ? (
              <AttentionCard
                tone="review"
                count={d.needsReviewRecipes}
                title="Oppskrifter til vurdering"
                description="Nye oppskrifter som venter på at problemene løses eller at agentkontrollen vurderer dem. De publiseres av seg selv. Du trenger ikke gjøre noe, men du kan se hva som er avgjort."
                href="/admin/gaps"
                cta="Se dem"
              />
            ) : null}
            {d.openReviewIssues > 0 ? (
              <AttentionCard
                tone="action"
                count={d.openReviewIssues}
                title="Spørsmål til avgjørelse"
                description="Konkrete spørsmål systemet fant i oppskriftene (uklar mengde, ubrukt utstyr, feilplassert steg …) som venter på svar fra deg."
                href="/admin/gaps"
                cta="Se oppskriftene"
              />
            ) : null}
            {d.inboxItems > 0 ? (
              <AttentionCard
                tone="review"
                count={d.inboxItems}
                title="Innboks – ikke startet"
                description="Oppskrifter du har lagt inn, som venter på å bli behandlet av systemet. Du trenger ikke gjøre noe."
                href="/admin/recipes/new"
                cta="Se innboksen"
              />
            ) : null}
          </div>
        )}
      </Section>

      <Section title="Oversikt">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat value={d.publishedRecipes} label="Publiserte oppskrifter" />
          <Stat value={d.inProgressCandidates} label="Under arbeid" />
          <Stat value={d.needsReviewRecipes} label="Til vurdering" />
          <Stat value={d.rejectedCandidates} label="Forkastet" />
        </div>
      </Section>

      <Section title="Verktøy">
        <ul className="space-y-3">
          <ToolLink
            href="/admin/recipes/new"
            title="Ny oppskrift"
            description="Lim inn en oppskrift i fritekst. Den legges i innboksen og behandles automatisk."
          />
          <ToolLink
            href="/admin/ingredients"
            title="Nye ingredienser"
            description="Godkjenn nye ingredienser, slå dem sammen med eksisterende, eller avvis dem."
          />
          <ToolLink
            href="/admin/gaps"
            title="Mangler og forslag"
            description="Alt som venter på deg: oppskrifter til vurdering, forslag du kan godkjenne med ett klikk, og data som mangler – med lenker rett dit endringen gjøres."
          />
          <ToolLink
            href="/admin/sources"
            title="Kilder"
            description="Kildene vi henter tall og fakta fra, med status og hva hver kilde kan brukes til."
          />
        </ul>
        <p className="mt-4 text-sm text-gray-600">
          Vil du endre en oppskrift eller ingrediens? Gå til{" "}
          <Link href="/oppskrifter" className="font-medium text-gray-900 underline">
            oppskriften
          </Link>{" "}
          eller{" "}
          <Link href="/ingredienser" className="font-medium text-gray-900 underline">
            ingrediensen
          </Link>{" "}
          det gjelder – som administrator kan du redigere alt direkte på siden.
        </p>
      </Section>
    </main>
  );
}
