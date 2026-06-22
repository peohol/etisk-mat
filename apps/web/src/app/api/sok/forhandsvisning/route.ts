import { NextResponse } from "next/server";
import { loadSearchPreviewData } from "@/lib/search-preview-loader";

/**
 * Forhåndsvisningsindeksen for søkefeltet i toppbaren: synlige oppskrifter, ingredienser (statiske +
 * live fra databasen) og innlogget brukers favoritter. Klienten henter den ÉN gang når feltet tas i
 * bruk, og filtrerer deretter lokalt mens man skriver (samme substring-matching som /sok).
 *
 * Leser brukerspesifikke favoritter + databaseingredienser per forespørsel → aldri statisk/cachet.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  const data = await loadSearchPreviewData();
  // Favorittene er brukerspesifikke: aldri delt/mellomlagret respons.
  return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
}
