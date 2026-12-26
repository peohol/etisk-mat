# ADR 0183: Uavhengig nattlig sikkerhetskopi med automatisk gjenopprettingstest

- **Status:** Vedtatt
- **Dato:** 2026-12-09
- **Relatert:** ADR 0047 (Supabase, ett miljø), ADR 0177 (agent-API; krever verifisert sikkerhetskopi
  før trinn D), moderniseringsplanen § 7

## Kontekst

Supabase-prosjektet `etisk-mat-dev` er eneste miljø og det appen kjører mot. Agentene skriver nå
direkte i databasen, og trinn D (agentene får publiseringsmyndighet) krever verifisert sikkerhetskopi
og gjenoppretting. Kartlegging 2026-12-09:

- Organisasjonen har **Pro-plan**. Supabase tar daglige fysiske kopier og beholder de siste **7 dagene**.
  De kan gjenopprettes med ett klikk i dashbordet, men kan ikke lastes ned, overskriver hele prosjektet,
  slettes sammen med prosjektet og tar **ikke med filer i Storage** (93 bilder, ca. 22 MB).
- PITR er ikke slått på (betalt tillegg, ca. 100 USD/mnd); ikke nødvendig ved dagens datamengde (19 MB).
- Det fantes ingen uavhengig kopi og ingen testet gjenoppretting. To workflows sletter data
  (`reset-recipe-catalog`, `reset-and-seed-dev-corpus`) uten kopi først.
- En prøvegjenoppretting avdekket et sikkerhetshull: `pg_dump` skriver bare GRANT-er, så et nytt
  Supabase-prosjekts standardrettigheter ville gitt `anon`/`authenticated` tilgang til alle våre
  server-only funksjoner og prisvisningen etter gjenoppretting.

## Beslutning

1. **Nattlig uavhengig kopi i GitHub Actions** (`backup-supabase-dev.yml`, 03:17 norsk tid):
   `supabase db dump` (roller, skjema, data) og nedlasting av alle Storage-filer med manifest
   (størrelse og sha256). Kun lesing mot prosjektet. Lagres kryptert som artefakt i 30 dager (se
   tillegget under).
2. **Hver kopi testes automatisk:** den gjenopprettes i en midlertidig lokal Supabase-database på
   runneren, og `verify-restore.sh` krever identisk skjema (inkl. rettigheter og RLS), likt radtall i
   hver tabell og at filene stemmer med `storage.objects`. Feil gjør kjøringen rød.
3. **`pre-restore.sql`** nuller standardrettighetene i målet før skjemaet lastes, slik at gjenopprettet
   database får nøyaktig kildens rettigheter. Skjemasammenligningen fanger fremtidige avvik.
4. **Kopi før sletting:** begge slette-workflows kaller sikkerhetskopien først når de faktisk skal
   skrive, og stopper hvis kopien eller testen feiler.
5. Supabase sine egne daglige kopier er førstevalget ved uhell (raskest); GitHub-kopien er reserven
   når prosjektet er borte, kopien er eldre enn 7 dager, eller bare enkelte rader skal hentes tilbake.

## Konsekvenser

- Ingen ny tjeneste eller kostnad: GitHub Actions og artefaktlagring er allerede i bruk (ca. 23 MB per
  kopi). Kopien inneholder brukerkontoer og skal derfor aldri lagres ukryptert.
- Kopien lever 30 dager. Lengre lagring eller kopi utenfor GitHub vurderes når det finnes verdifulle
  brukerdata (plan § 7, dev/prod-skillet).
- Gjenoppretting til et nytt Supabase-prosjekt er dokumentert i
  [runbooken](../runbooks/sikkerhetskopi-og-gjenoppretting.md), men ikke øvd mot et ekte nytt
  prosjekt (det ville kreve et betalt ekstra prosjekt).

## Tillegg 2026-12-26: kryptering før lagring

Artefakter, logger og oppsummeringer i GitHub Actions kan
leses av alle som kan lese repoet, så de skal tåle å være offentlige.

1. **Kopien krypteres på runneren før den lagres**, med [age](https://github.com/FiloSottile/age) og en
   offentlig nøkkel (`scripts/kryptering/mottaker.txt`) som bare kan låse. Den hemmelige nøkkelen finnes
   aldri i repoet eller i GitHub, så verken en workflow eller noen med tilgang til GitHub kan åpne en kopi.
2. **Én vei for artefakter:** `.github/actions/lagre-kryptert`. Den brukes også for testrapporten fra
   e2e-testene, som kan inneholde innloggede økter og sider bare admin skal se. En test avviser workflows
   som laster opp noe utenom. Workflowene som sletter data, kaller samme kopijobb og er dermed dekket.
3. **Gjenopprettingstesten åpner fila som ble lagret.** Hver kjøring lager en engangsnøkkel som bare finnes på
   runneren. Den ukrypterte kopien slettes, den krypterte åpnes, og det er den som gjenopprettes.
4. **Loggen viser aldri innhold:** feil fra Postgres vises bare med linje og feilkode, og filavvik som antall
   per bøtte.

Vurdert og forkastet: et passord som GitHub-hemmelighet (alle workflows kunne åpnet kopiene) og lagring hos en
annen tjeneste (ny leverandør). Mistes den hemmelige nøkkelen, kan ikke tidligere kopier åpnes; da lages en ny
nøkkel og tas en ny kopi, og Supabase sine egne kopier dekker de siste 7 dagene.
