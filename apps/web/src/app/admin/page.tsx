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
      <Link
        href={href}
        className="block em-card p-4 transition hover:shadow-md"
      >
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

export default async function AdminLandingPage() {
  const d = await loadAdminDashboard();
  const nothingWaiting =
    d.pendingIngredientReviews === 0 &&
    d.needsReviewRecipes === 0 &&
    d.inboxItems === 0 &&
    d.openReviewIssues === 0;

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-2xl font-semibold text-gray-900">Admin</h1>
      <p className="mt-2 text-sm text-gray-600">
        Her styrer du innholdet på plattformen. Øverst ser du hva som venter på deg; under finner du
        en oversikt og verktøyene. Ikke lenket fra appen – nås kun via adressen.
      </p>

      <Section title="Trenger oppmerksomhet">
        {!d.available ? (
          <p className="rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm text-gray-600">
            Fant ikke pipeline-køen i dette miljøet, så det er ingenting å vise her ennå.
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
                title="Ingredienser til review"
                description="Nye ingredienser pipelinen har funnet. Godkjenn som ny, slå sammen med en eksisterende, eller avvis."
                href="/admin/ingredients"
                cta="Gå til reviewkøen"
              />
            ) : null}
            {d.needsReviewRecipes > 0 ? (
              <AttentionCard
                tone="review"
                count={d.needsReviewRecipes}
                title="Oppskrifter til vurdering"
                description="Holdt tilbake av publiseringsgaten – som regel for tynt datagrunnlag (lav sikkerhet eller manglende kilder). Godkjenn for publisering eller forkast."
                href="/admin/pipeline"
                cta="Vurder dem"
              />
            ) : null}
            {d.openReviewIssues > 0 ? (
              <AttentionCard
                tone="action"
                count={d.openReviewIssues}
                title="Problemer til avgjørelse"
                description="Konkrete problemer pipelinen fant i oppskriftene (uklar mengde, mengde i notat, ubrukt utstyr, feilplassert steg …) som venter på en beslutning."
                href="/admin/pipeline"
                cta="Se oppskriftene"
              />
            ) : null}
            {d.inboxItems > 0 ? (
              <AttentionCard
                tone="review"
                count={d.inboxItems}
                title="Innboks – ikke startet"
                description="Råkilder som er lagt i innboksen, men ennå ikke kjørt gjennom pipelinen."
                href="/admin/pipeline"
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
            title="Ingrediens-review"
            description="Godkjenn nye ingredienser, slå dem sammen med eksisterende, eller avvis dem."
          />
          <ToolLink
            href="/admin/ingredient-registry"
            title="Ingrediensregister"
            description="Alle ingrediensene i databasen. Slett ingredienser som ikke er i bruk i noen oppskrift."
          />
          <ToolLink
            href="/admin/pipeline"
            title="Oppskriftspipeline"
            description="Full status for alle oppskrifter i innboksen og under prosessering – og vurdér dem som venter på review."
          />
          <ToolLink
            href="/admin/recipes"
            title="Oppskrifter"
            description="Skjul oppskrifter (reversibelt) eller slett dem permanent fra appen."
          />
          <ToolLink
            href="/admin/substitutions"
            title="Substitusjoner"
            description="Legg inn hva en ingrediens kan byttes ut med. Vises på oppskriftssiden og i matlagingsmodus."
          />
          <ToolLink
            href="/admin/gap-fill"
            title="Fyll hull – agent-forslag"
            description="Agentenes forslag til å fylle manglende data (næring/miljø/pris). Se oppslaget + den deterministiske kandidaten, og kjør kommandoen for å materialisere og lukke hullet."
          />
          <ToolLink
            href="/admin/data-borrow"
            title="Datalån"
            description="La en ingrediens som mangler egne tall låne næring/vekt fra en svært lik ingrediens (f.eks. limesaft fra sitronsaft)."
          />
          <ToolLink
            href="/admin/sources"
            title="Kilderegister"
            description="Vurderte kilder med godkjenningsstatus og tillatt bruk (referanse)."
          />
          <ToolLink
            href="/admin/matvaretabellen-import"
            title="Matvaretabellen-import"
            description="Kontrollert nærings­korpus: importerte ingredienser, bevis og publiseringsgater (dev)."
          />
        </ul>
      </Section>
    </main>
  );
}
