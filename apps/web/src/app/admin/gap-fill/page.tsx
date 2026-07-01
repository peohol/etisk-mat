import type { Metadata } from "next";
import Link from "next/link";
import {
  buildGapFillReviewItems,
  gapKey,
  loadAgentGapFillEntries,
} from "@/data/agent-gap-fill-suggestions";
import { loadActiveAdminEvidenceByIngredientId } from "@/lib/supabase/ingredient-admin-evidence";
import { loadIngredientGapHints } from "@/lib/supabase/ingredient-gap-hint";
import { PageHeader, Section } from "../_components/admin-ui";
import { GapFillReview } from "./GapFillReview";

export const metadata: Metadata = {
  title: "Forslag til manglende data (admin) – Etisk mat",
  robots: { index: false, follow: false },
};

// Leser live-tilstand (godkjente verdier + skjulte hull) per forespørsel – kan ikke være statisk.
export const dynamic = "force-dynamic";

/**
 * Admin-oversikt over forslag til manglende data (ADR 0147), i KLARTEKST. Systemet har funnet en pris
 * eller klima- og miljøtall for en ingrediens som mangler det; admin godkjenner med ett klikk, og verdien
 * legges inn og vises umiddelbart. Alt teknisk skjer i bakgrunnen (CLAUDE.md: ikke-teknisk admin).
 *
 * Allerede godkjente (verdien finnes live) eller skjulte forslag faller av lista automatisk.
 */
export default async function AdminGapFillPage() {
  const [adminEvidence, hints] = await Promise.all([
    loadActiveAdminEvidenceByIngredientId(),
    loadIngredientGapHints(),
  ]);

  // Allerede lagt inn: det finnes et admin-bevis for ingrediensen i den dimensjonen.
  const approvedKeys = new Set<string>();
  for (const [ingredientId, evidence] of adminEvidence) {
    for (const item of evidence) {
      if (item.dimension) approvedKeys.add(gapKey(ingredientId, item.dimension));
    }
  }
  // Skjult: hint markert «dismissed».
  const dismissedKeys = new Set<string>();
  for (const hint of hints) {
    if (hint.status === "dismissed") dismissedKeys.add(gapKey(hint.ingredientId, hint.dimension));
  }

  const items = buildGapFillReviewItems(loadAgentGapFillEntries(), approvedKeys, dismissedKeys);

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <PageHeader
        title="Forslag til manglende data"
        lede="Noen ingredienser mangler pris eller klima- og miljøtall. Systemet har lett i godkjente kilder og funnet et forslag. Se over hvert forslag og trykk «Godkjenn og legg inn» hvis det ser riktig ut – da vises verdien for ingrediensen med en gang. Du trenger ikke gjøre noe teknisk."
      />

      <Section
        title="Til gjennomgang"
        count={items.length}
        description={
          <>
            Se også <Link href="/admin/gaps" className="underline">Mangler</Link> for en full oversikt
            over hva som mangler data.
          </>
        }
      >
        <GapFillReview items={items} />
      </Section>
    </main>
  );
}
