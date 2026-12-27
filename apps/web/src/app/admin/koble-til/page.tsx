import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ConsentForm } from "@/components/oauth/ConsentForm";
import { imageOAuth } from "@/lib/agent-api/oauth";
import { authorizationQuery } from "@/lib/oauth/server";
import { Banner, PageHeader } from "../_components/admin-ui";
import { answerConnection } from "./actions";

export const metadata: Metadata = {
  title: "Koble til ChatGPT (admin) – Etisk mat",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/** Samtykket når ChatGPT vil kobles til (#812). Admin-layouten krever at en administrator er logget inn. */
export default async function ConnectPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = authorizationQuery(await searchParams);
  const outcome = imageOAuth.parseAuthorizationRequest(query);
  if (outcome.kind === "redirect") redirect(outcome.url);

  return (
    <main className="mx-auto max-w-xl px-4 py-10">
      <PageHeader title="Koble til ChatGPT" />
      {outcome.kind === "unknown_client" ? (
        <Banner tone="warning">
          Denne siden åpnes fra ChatGPT når du kobler til Etisk mat. Gå tilbake til ChatGPT og prøv
          å koble til derfra.
        </Banner>
      ) : (
        <div className="em-card mt-4 space-y-4 p-5 text-gray-800">
          <div>
            <h2 className="font-semibold">ChatGPT får lov til å</h2>
            <ul className="mt-1 list-disc pl-5">
              <li>se hvilke ingredienser og oppskrifter som mangler bilde</li>
              <li>sende inn bildeforslag som bare du ser</li>
            </ul>
          </div>
          <div>
            <h2 className="font-semibold">ChatGPT får ikke lov til å</h2>
            <ul className="mt-1 list-disc pl-5">
              <li>godkjenne bilder eller vise dem på nettsiden</li>
              <li>endre oppskrifter, ingredienser eller noe annet</li>
            </ul>
          </div>
          <p className="text-sm text-gray-600">
            Var ChatGPT koblet til fra før, blir den gamle tilkoblingen erstattet. Du kan koble fra
            når som helst under Admin, Bilder.
          </p>
          <ConsentForm onAnswer={answerConnection.bind(null, query.toString())} />
        </div>
      )}
    </main>
  );
}
