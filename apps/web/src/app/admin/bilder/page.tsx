import type { Metadata } from "next";
import { loadImageAdminData } from "@/data/image-candidates-admin";
import { ConfirmSubmitButton } from "../_components/ConfirmSubmitButton";
import { EmptyState, PageHeader, Section } from "../_components/admin-ui";
import { disconnectChatGpt } from "./actions";
import { ImageGallery } from "./ImageGallery";

export const metadata: Metadata = {
  title: "Bilder (admin) – Etisk mat",
  robots: { index: false, follow: false },
};

// Forslagene og de midlertidige lenkene hentes per forespørsel.
export const dynamic = "force-dynamic";

const DATE = new Intl.DateTimeFormat("nb-NO", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Europe/Oslo",
});

const EXAMPLE_ORDER =
  "Bruk Etisk mat til å lage og sende inn bilder av de neste ti ingrediensene som mangler bilde.";

/** Bildeforslag fra ChatGPT: se, rett beskrivelsen, og godkjenn eller forkast (#812). */
export default async function AdminImagesPage() {
  const data = await loadImageAdminData();

  return (
    <main className="mx-auto max-w-5xl px-4 py-10">
      <PageHeader
        title="Bilder"
        lede="ChatGPT lager forslagene, og du bestemmer hvilke som skal brukes. Trykk på et bilde for å velge det eller ta det bort, og godkjenn alle de valgte samlet. Godkjente bilder vises på nettsiden med en gang."
      />
      {data === null ? (
        <div className="mt-6">
          <EmptyState>Fikk ikke hentet bildene akkurat nå. Prøv igjen om litt.</EmptyState>
        </div>
      ) : (
        <>
          <Section title="Venter på deg" count={data.cards.length}>
            {data.cards.length === 0 ? (
              <EmptyState>Ingen nye bilder. Bestill flere fra ChatGPT når du vil.</EmptyState>
            ) : null}
            <ImageGallery cards={data.cards} />
          </Section>

          <Section title="Bestill flere">
            <div className="space-y-2 text-sm text-gray-700">
              <p>
                {data.missing.ingredient} ingredienser og {data.missing.recipe} oppskrifter mangler
                bilde og har ikke noe forslag. Skriv for eksempel dette til ChatGPT:
              </p>
              <blockquote className="em-card p-4 text-base text-gray-900">
                {EXAMPLE_ORDER}
              </blockquote>
              <p>
                Et bilde du forkaster, kan ChatGPT lage på nytt. Det du skriver om hva som bør bli
                annerledes, får ChatGPT vite.
              </p>
            </div>
          </Section>

          <Section title="Tilkoblingen til ChatGPT">
            {data.connectedAt === null ? (
              <p className="text-sm text-gray-700">
                ChatGPT er ikke koblet til. Du kobler til fra ChatGPT, og logger inn her når du blir
                bedt om det.
              </p>
            ) : (
              <form
                action={disconnectChatGpt}
                className="flex flex-wrap items-center gap-3 text-sm text-gray-700"
              >
                <p>Koblet til {DATE.format(new Date(data.connectedAt))}.</p>
                <ConfirmSubmitButton
                  className="em-btn em-btn--ghost em-btn--sm"
                  confirmText="Koble fra ChatGPT? Det kan ikke sende flere bilder før du kobler til på nytt."
                >
                  Koble fra
                </ConfirmSubmitButton>
              </form>
            )}
          </Section>
        </>
      )}
    </main>
  );
}
