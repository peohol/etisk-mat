import type { Metadata } from "next";
import { CaveatBox, Icon } from "@etisk-mat/ui";
import {
  arePasskeysEnabled,
  createSupabaseAuthClient,
  getAuthenticatedUser,
  isSupabaseAuthConfigured,
} from "@/lib/supabase/server";
import { loadIngredientSearchItems } from "@/lib/search-data";
import { toServerPreferences } from "@/lib/preferences/types";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isFeatureEnabled } from "@/lib/supabase/feature-switch";
import { isCalendarOpenToAgents } from "@/lib/supabase/feature-switch";
import { loadUserAgentConnections } from "@/lib/supabase/user-agent";
import { AuthChangeBeacon } from "./AuthChangeBeacon";
import { ConnectedAgents, type ConnectedAgentView } from "./ConnectedAgents";
import { DeleteAccount } from "./DeleteAccount";
import { LoginForm } from "./LoginForm";
import { MyData } from "./MyData";
import { Passkeys, type PasskeyView } from "./Passkeys";
import { QuantitySetting } from "./QuantitySetting";
import { SubstitutionPreferences } from "./SubstitutionPreferences";
import { ThemeSetting } from "./ThemeSetting";
import { loadPreferences } from "./preferences-actions";
import { signOut, signOutEverywhere } from "./actions";

export const metadata: Metadata = {
  title: "Konto – Etisk mat",
};

// Auth leser cookies per forespørsel – siden kan ikke prerendres statisk.
export const dynamic = "force-dynamic";

/** Null når passkeys ikke er slått på i Supabase, så skjules delen i stedet for å feile. */
async function loadPasskeys(): Promise<PasskeyView[] | null> {
  const client = await createSupabaseAuthClient();
  const { data } = client ? await client.auth.passkey.list() : { data: null };
  return (
    data?.map((passkey) => ({
      id: passkey.id,
      name: passkey.friendly_name || "Passkey",
      detail: `Lagt til ${DATE.format(new Date(passkey.created_at))}`,
    })) ?? null
  );
}

/** Tom når ingen er koblet til, så delen vises bare for dem som bruker det. */
async function loadConnectedAgents(userId: string): Promise<ConnectedAgentView[]> {
  const client = createSupabaseAdminClient();
  if (!client) return [];
  try {
    const [connections, calendarOpen] = await Promise.all([
      loadUserAgentConnections(client, userId),
      isCalendarOpenToAgents(),
    ]);
    return connections.map((agent) => ({
      id: agent.id,
      name: agent.name,
      detail: [
        `Koblet til ${DATE.format(new Date(agent.connectedAt))}.`,
        agent.lastUsedAt === null
          ? "Ikke brukt ennå."
          : `Sist brukt ${DATE.format(new Date(agent.lastUsedAt))}.`,
      ].join(" "),
      calendarAccess: calendarOpen ? agent.calendarAccess : null,
    }));
  } catch (cause) {
    // Resten av kontosiden skal virke selv om denne delen ikke gjør det.
    console.error("Tilkoblede KI-agenter kunne ikke hentes.", cause);
    return [];
  }
}

const DATE = new Intl.DateTimeFormat("nb-NO", { dateStyle: "long", timeZone: "Europe/Oslo" });

export default async function KontoPage({
  searchParams,
}: {
  searchParams: Promise<{
    feil?: string;
    slettet?: string;
    neste?: string;
  }>;
}) {
  const configured = isSupabaseAuthConfigured();
  const user = configured ? await getAuthenticatedUser() : null;
  const { feil, slettet, neste } = await searchParams;

  const [passkeys, agents, hasCalendar] = user
    ? await Promise.all([
        loadPasskeys(),
        loadConnectedAgents(user.id),
        isFeatureEnabled("meal_calendar"),
      ])
    : [null, [], false];

  // Globale bytteregler lagres i brukerpreferansene (Supabase for innloggede).
  const userPrefs = user ? await loadPreferences() : null;
  // Ingrediens-søket i bytteregel-plukkeren vises bare for innloggede.
  const searchIngredients = user ? await loadIngredientSearchItems("published") : [];
  const serverInitial = toServerPreferences(userPrefs);

  return (
    // Smal, midtstilt side: skjema/kontokort trenger ikke full sidebredde. Vi snevrer inn HELE
    // sida (tittel + kort sammen) så innholdet står symmetrisk midt på siden, ikke mot venstre.
    // 576 = ~520px innhold + sidens vannrette padding (border-box).
    <div className="emd-page" style={{ maxWidth: 576 }}>
      {/* Varsler AppShell ved inn-/utlogging, så «Admin»-menyvalget oppdateres uten full nylasting.
          Ligger utenfor det betingede innholdet under, så instansen består når økten endres. */}
      <AuthChangeBeacon signedIn={Boolean(user)} />
      <div className="emd-pagehead">
        <div>
          <h1 className="emd-h1">
            <Icon name="user" size={26} />
            Konto
          </h1>
          <p className="em-muted" style={{ fontSize: 14, marginTop: 6, maxWidth: 560 }}>
            Favoritter, kalender, handleliste og preferanser lagres på kontoen din og følger deg på
            alle enheter.
          </p>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        {feil === "bekreftelse" ? (
          <CaveatBox warn icon="alert">
            Lenken virket ikke (utløpt eller allerede brukt). Logg inn med en ny kode under.
          </CaveatBox>
        ) : null}
        {slettet === "1" ? (
          <CaveatBox icon="check">
            Kontoen din er slettet. Takk for at du prøvde Etisk mat.
          </CaveatBox>
        ) : null}

        {!configured ? (
          <CaveatBox warn>
            Innlogging er ikke konfigurert i dette miljøet ennå (mangler SUPABASE_URL /
            SUPABASE_ANON_KEY).
          </CaveatBox>
        ) : user ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <div
              className="em-card em-card--pad"
              style={{ display: "flex", flexDirection: "column", gap: 12 }}
            >
              <p style={{ fontSize: 14.5 }}>
                Du er logget inn som <strong>{user.email}</strong>. Du holder deg innlogget på denne
                enheten til du logger ut.
              </p>
              <form style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                <button formAction={signOut} className="em-btn em-btn--ghost em-btn--sm">
                  Logg ut
                </button>
                <button formAction={signOutEverywhere} className="em-btn em-btn--ghost em-btn--sm">
                  Logg ut på alle enheter
                </button>
              </form>
            </div>

            <ThemeSetting />

            <QuantitySetting serverInitial={serverInitial} />

            {passkeys ? <Passkeys passkeys={passkeys} /> : null}

            {agents.length > 0 ? <ConnectedAgents agents={agents} /> : null}

            <SubstitutionPreferences
              serverInitial={serverInitial}
              ingredients={searchIngredients}
            />

            <MyData hasCalendar={hasCalendar} />

            <DeleteAccount />
          </div>
        ) : (
          <>
            <LoginForm next={neste} passkeys={await arePasskeysEnabled()} />
            <div
              style={{
                maxWidth: 420,
                marginInline: "auto",
                width: "100%",
                display: "flex",
                flexDirection: "column",
                gap: 18,
              }}
            >
              <ThemeSetting />
              <QuantitySetting serverInitial={null} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
