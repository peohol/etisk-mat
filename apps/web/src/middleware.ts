import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { contentSecurityPolicy, createNonce, NONCE_HEADER } from "@/lib/content-security-policy";
import { isPublicWhenSiteClosed, maySeeClosedSite } from "@/lib/supabase/admin-allowlist";
import { getSessionUser } from "@/lib/supabase/session-user";

const CSP_HEADER = "Content-Security-Policy";

/** Gir hver side sin egen CSP. Next leser nonce-en fra forespørselen og setter den på skriptene sine. */
export async function middleware(request: NextRequest) {
  const nonce = createNonce();
  const policy = contentSecurityPolicy(nonce, {
    storageUrl: process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL,
    development: process.env.NODE_ENV === "development",
  });
  request.headers.set(NONCE_HEADER, nonce);
  request.headers.set(CSP_HEADER, policy);
  const response = await guardSite(request);
  response.headers.set(CSP_HEADER, policy);
  return response;
}

/**
 * Fornyer Supabase-økten (utløpte tokens) på hver forespørsel, slik @supabase/ssr anbefaler, og
 * gjerder inn HELE siden (lag 0): siden er inntil videre stengt for visning – kun innloggede admins
 * (e-post i `ADMIN_EMAILS`) slipper gjennom. Alle andre sendes til innloggingssiden. Unntaket er
 * selve innloggings-/auth-flyten (se `isPublicWhenSiteClosed`), ellers kunne ingen logge inn.
 *
 * No-op når Supabase ikke er konfigurert i miljøet (appen virker da som før, uten innlogging –
 * åpen for lokal utvikling siden ingenting sensitivt er tilkoblet). Admin Server Actions har i
 * tillegg sin egen vakt (assertAdminAction), så middleware er ikke eneste forsvarslinje.
 */
async function guardSite(request: NextRequest): Promise<NextResponse> {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return NextResponse.next({ request });

  let response = NextResponse.next({ request });
  const client = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });
  // Validerer tokenet mot Supabase og utløser fornyelse ved behov.
  const user = await getSessionUser(client);

  // Hele siden er inntil videre stengt: i et konfigurert Supabase-miljø kreves innlogget admin for
  // alt utenom innloggings-/auth-flyten. Andre sendes til innloggingssiden med `neste` satt, så de
  // kommer tilbake dit de var på vei etter innlogging.
  const { pathname } = request.nextUrl;
  if (!isPublicWhenSiteClosed(pathname) && !maySeeClosedSite(user?.email)) {
    const loginUrl = new URL("/konto", request.url);
    loginUrl.searchParams.set("neste", `${pathname}${request.nextUrl.search}`);
    const redirect = NextResponse.redirect(loginUrl);
    // Ble økten nettopp fornyet, må den nye følge med. Den gamle er brukt opp, og brukeren ville blitt logget ut.
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    return redirect;
  }

  return response;
}

export const config = {
  // Hopp over statiske filer/bilder; alt annet får økt-fornyelse.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
