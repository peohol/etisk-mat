# ADR 0105: Robusthet for auth – retry på forbigående getUser-nettverksfeil

Status: akseptert
Dato: 2026-06-26

## Kontekst

Det ble rapportert en konkret feil: etter vellykket innlogging viste `/konto`-siden fortsatt
innloggingsskjemaet (som om man var utlogget), selv om økten var gyldig – mens route handleren
`/api/meg/admin` samtidig så brukeren (`isAdmin:true`). Begge kaller samme
`getAuthenticatedUser()` → `createSupabaseAuthClient().auth.getUser()`.

### Hva feilsøkingen faktisk fant (live mot dev-Supabase)

Reproduksjonen ble kjørt nøyaktig som beskrevet: forhåndsbekreftet testbruker via `service_role`,
ekte nettleser-innlogging (Playwright), alle fire miljøvariablene satt (inkl. `ADMIN_EMAILS`), og
midlertidig logging i `getAuthenticatedUser()`. **Feilen reproduserte ikke i koden slik den står.**
I alle scenarier viste `/konto` riktig innlogget tilstand:

| Scenario | `/api/meg/admin` | `/konto` (Server Component) |
| --- | --- | --- |
| Fersk øktcookie (curl, «hard reload») | `isAdmin:true` | innlogget ✓ |
| Ekte nettleser-innlogging (dev) | `isAdmin:true` | innlogget ✓ |
| Ekte nettleser-innlogging (produksjonsbygg) | `isAdmin:true` | innlogget ✓ |
| Utløpt access-token (tvinger token-refresh) | `isAdmin:true` | innlogget ✓ |

De prioriterte hypotesene ble avkreftet:

- **Swallowed error i RSC:** loggen viste at Server Component-renderingen så brukeren (`error: null`).
- **Refresh kan ikke skrive cookie i RSC:** kildekoden i `auth-js` bekrefter at `getUser()`
  returnerer brukeren så snart refresh lykkes i minnet – den er ikke avhengig av at `setAll`
  (cookie-skriving) lykkes. Verifisert empirisk med en cookie med utløpt access-token.
- **Publishable-key (`sb_publishable_…`) × `@supabase/ssr@0.12.0`:** nøkkelen fungerer i begge
  kontekster i testene; ingen inkompatibilitet funnet.
- **Next.js-cache:** `force-dynamic` + hard reload + produksjonsbygg ga samme korrekte resultat.

Den lokale grenen fra forrige økt (`claude/supabase-admin-live-test-fteme6`) finnes ikke på remote.
Den mest sannsynlige forklaringen på den opprinnelige observasjonen er lokale, ucommittede endringer
på den grenen, eller en forbigående nettverks-/byggcache-tilstand.

### Den reelle latente svakheten

Feilsøkingen avdekket likevel én ekte, om enn sjelden, skjørhet uavhengig av den rapporterte
hendelsen: `getUser()` validerer øktstokenet mot Supabase Auth over nettverk, og dette kallet prøves
**ikke** på nytt internt i `auth-js` (kun token-refresh og auto-refresh-ticken er `retryable`). Et
enkelt nettverksblaff (tjeneste kortvarig utilgjengelig, 5xx, tidsavbrudd) gir en
`AuthRetryableFetchError`, og siden den gamle koden returnerte `null` ved enhver feil, ville en
faktisk innlogget bruker da fått innloggingsskjemaet under en sideredering.

## Beslutning

`getAuthenticatedUser()` prøver `getUser()` på nytt et fåtall ganger (`GET_USER_RETRIES = 2`, med
kort backoff) **kun** ved forbigående nettverksfeil (`AuthRetryableFetchError`). Endelige
auth-tilstander – «ingen økt» (utlogget) og ugyldig/utløpt token uten gyldig refresh – er ikke
retrybare og gir `null` med en gang, så utloggede brukere får ingen ekstra ventetid.

Dette endrer ikke auth-kontrakten (samme inn/ut: bruker eller `null`, samme sikkerhet – en ekte
auth-feil gir fortsatt `null`), kun robustheten mot et nettverksblaff i RSC-renderingen.

## Konsekvenser

- En innlogget bruker mister ikke (visuelt) økten på `/konto` ved et enkelt nettverksblaff mot
  Supabase Auth under sideredering.
- Maksimal ekstra ventetid ved vedvarende feil er liten (to nye forsøk med 150/300 ms backoff) og
  rammer bare den sjeldne feilstien – ikke den vanlige innloggede eller utloggede stien.
- Dekket av enhetstester i `apps/web/src/lib/supabase/server.test.ts`.
