import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ConsentForm } from "@/components/oauth/ConsentForm";
import { authorizationQuery } from "@/lib/oauth/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { maySeeClosedSite } from "@/lib/supabase/admin-allowlist";
import { isCalendarOpenToAgents } from "@/lib/supabase/feature-switch";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { isUserAgentAccessEnabled } from "@/lib/supabase/user-agent";
import { userOAuth } from "@/lib/user-agent/oauth";
import { answerUserConnection } from "./actions";

export const metadata: Metadata = {
  title: "Koble til KI-assistenten din – Etisk mat",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

async function isOpen(): Promise<boolean> {
  const client = createSupabaseAdminClient();
  if (!client) return false;
  try {
    return await isUserAgentAccessEnabled(client);
  } catch (cause) {
    console.error("Bryteren for KI-agenter kunne ikke leses.", cause);
    return false;
  }
}

/** Hit sendes brukeren fra KI-tjenesten sin for å logge inn og godkjenne tilkoblingen (#838). */
export default async function ConnectAgentPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = authorizationQuery(await searchParams);
  const outcome = userOAuth.parseAuthorizationRequest(query);
  if (outcome.kind === "redirect") redirect(outcome.url);

  let problem: string | null = null;
  let user: Awaited<ReturnType<typeof getAuthenticatedUser>> = null;
  if (outcome.kind === "unknown_client") {
    problem =
      "Denne siden åpnes fra KI-tjenesten du vil bruke, for eksempel ChatGPT. Start tilkoblingen derfra.";
  } else {
    user = await getAuthenticatedUser();
    if (!user) redirect(`/konto?neste=${encodeURIComponent(`/konto/koble-til?${query}`)}`);
    if (!maySeeClosedSite(user.email)) {
      problem = "Etisk mat er ikke åpnet for alle ennå, så du kan ikke koble til en KI-assistent.";
    } else if (!(await isOpen())) {
      problem = "Tilkobling av KI-assistenter er stengt akkurat nå. Prøv igjen senere.";
    }
  }
  const calendarOpen = problem === null && (await isCalendarOpenToAgents());
  const name = outcome.kind === "ok" ? outcome.request.clientName : "KI-assistenten din";

  return (
    <div className="emd-page" style={{ maxWidth: 576 }}>
      <div
        className="em-card em-card--pad"
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 16,
          fontSize: 14.5,
        }}
      >
        <h1 className="em-display" style={{ fontSize: 21 }}>
          Koble til {name}
        </h1>
        {problem !== null ? (
          <p style={{ margin: 0 }}>{problem}</p>
        ) : (
          <>
            <p style={{ margin: 0 }}>
              {name} kan da hjelpe deg med å planlegge måltider. Du er logget inn som{" "}
              <strong>{user?.email}</strong>.
            </p>
            <PermissionList
              title={`${name} får se`}
              items={[
                "oppskriftene våre, med skårer, næring og pris",
                "hva du unngår, også allergener",
                "bytteregler og faste filtre",
                "varene du har krysset av for at du har hjemme",
              ]}
            />
            <PermissionList
              title={`${name} kan ikke`}
              items={["endre valgene dine", "se e-postadressen din"]}
            />
            <p className="em-muted" style={{ margin: 0, fontSize: 13 }}>
              Det {name} henter, behandles etter vilkårene du har der. Du kan koble fra når som
              helst på kontosiden.
            </p>
            <ConsentForm
              onAnswer={answerUserConnection.bind(null, query.toString())}
              {...(calendarOpen
                ? {
                    extra: {
                      label: `La ${name} se og endre kalenderen min`,
                      detail:
                        "Også det du har laget før. Du ser hva som er endret, og kan angre det. Du kan slå dette på og av på kontosiden.",
                    },
                  }
                : {})}
            />
          </>
        )}
      </div>
    </div>
  );
}

function PermissionList({ title, items }: { title: string; items: readonly string[] }) {
  return (
    <div>
      <h2 style={{ fontSize: 14.5, margin: 0 }}>{title}</h2>
      <ul style={{ margin: "4px 0 0", paddingLeft: 20, listStyle: "disc" }}>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}
