# CLAUDE.md

Permanente instruksjoner for Claude Code-økter i dette repoet. Les hele filen før du gjør endringer.

## Claude Code Projects

Prosjektinnstillingen i Claude er bare én linje som peker til gjeldende instruks på main:

- Etisk mat Dev: `Følg gjeldende instrukser i docs/prosjekter/dev.md på main i peohol/etisk-mat.`
- Etisk mat Kunnskap: `Følg gjeldende instrukser i docs/prosjekter/kunnskap.md på main i peohol/etisk-mat.`

Disse prosjektfilene presiserer ansvar, delegering og uavhengig kontroll. For arbeid i de to
prosjektene betyr «autonom merge» nedenfor at prosjektets uavhengige PR-kontrollør, ikke
arbeidstråden som skrev PR-en eller koordinatoren, merger kontrollert HEAD når vilkårene er
oppfylt. Koordinatoren følger opp til ferdigstillelse. Ordinære innholdsleveranser gjennom
godkjente verktøy er ikke kode-PR-er. De eksisterende Routines beholder dagens mandat og
arbeidsflyt inntil en kontrollert overgang er gjennomført. Øvrige bindende fag-, sikkerhets-,
test- og publiseringsregler i denne fila gjelder fortsatt.

## Hva dette er

Et monorepo for en norsk, kildebelagt oppskriftsplattform drevet av KI-agenter.
Plattformen skal samle matoppskrifter, standardisere dem til norsk bokmål og norske
enheter, bygge en ingrediensdatabase, og etter hvert beregne forklarbare skårer for
helse, miljø, dyrevelferd, etikk og pris. Nytelse/hedonisme skåres bevisst
IKKE (ADR 0036) – smak dekkes av fremtidige brukervurderinger. Tilgjengelighet er også fjernet
(ADR 0089) – vi har ikke data på den.

Vi bygger grunnmur før produkt. Hold endringer små, ryddige og utvidbare.

## Ikke-forhandlelige prinsipper

1. **Provenance:** Ingen oppskrift eller ingrediensvurdering publiseres uten kilde (`SourceMetadata`). Publisering styres av `status` (`draft`/`needs_review`/`published`); `published` krever kilde og kan ikke være eksempeldata (håndheves i domeneskjemaet).
2. **Ingen fri crawling:** Ikke hent data fra tilfeldige nettsider. Kun kilder/domener godkjent i kilderegisteret (se `docs/source-policy/`; for oppskrifts-crawling gjelder ADR 0051).
3. **Validering:** All agent-output valideres mot et eksplisitt Zod-skjema (`packages/domain`) før lagring. Bruk `packages/validation`.
4. **Versjonerte formler:** Alle skåringsformler er versjonerte (se `packages/scoring/src/versions.ts`).
5. **Confidence:** Alle vurderinger har et confidence-/usikkerhetstall i `[0, 1]`. Sett det etter rubrikken i `docs/scoring/principles.md` (kildekvalitet × dekning × samsvar).
6. **Språk:** Brukerrettet tekst skal være på norsk bokmål.
7. **Enheter:** Tillatte visningsenheter er `g`, `ml`, `ts`, `ss`, `stk`. Intern beregning skjer på kanoniske enheter (primært gram/ml). `stk` krever sporbar omregning (standardvekt `gramPerPiece` eller eksplisitt `canonicalQuantity`); se `docs/adr/0006`.
8. **Aggregering:** Oppskriftsnivåskårer beregnes fra underliggende data, ikke som naivt gjennomsnitt av ferdige ingrediensskårer.
9. **Deterministiske tall:** Numeriske fakta (næring, miljø, dyrevelferd, pris, masse/tetthet) hentes alltid fra deterministisk kode mot versjonerte snapshots/kilder – aldri produsert av en LLM. LLM brukes kun til å tolke tekst (ekstraksjon, standardisering, parsing, kanonisering, forklaring). Der en agent uunngåelig leser av et tall fra rå kildetekst (mengde-parsing, ADR 0052 steg 5–6), kryssjekkes tallet deterministisk (ADR 0101). Se ADR 0057/0073/0074/0075/0084 for de deterministiske bevislagene.

## Sikkerhet og avgrensninger (v1)

- **Ikke** legg inn API-nøkler eller hemmeligheter i repoet. Bruk `.env` lokalt (gitignored) og dokumentér via `.env.example` ved behov.
- Eksterne tjenester kobles til kun etter eksplisitt repo-eier-beslutning. I bruk: Supabase
  (dev-prosjekt, ADR 0047). Agent-kjøring skjer via Claude Code Routines på abonnement
  (ADR 0053, fil-håndtrykk + `pnpm pipeline`); den direkte Anthropic-adapteren (ADR 0050)
  ligger sovende til repo-eier ev. tar Console i bruk (nøkkel kun via env/GitHub-secrets).
  Inngest er fortsatt ikke koblet til.
  Retningen videre er agent-API med agentkø i Supabase (ADR 0177). Fil-pipelinen kjøres fra
  2026-12-11 av en planlagt oppgave i Claude-prosjektet som starter en prosjekttråd per kjøring
  (ADR 0192, `docs/runbooks/prosjekt-utforer.md`); Routinen slås av når første kjøring er verifisert.
- Crawling KUN fra domener godkjent for `recipe` i kilderegisteret, etter reglene i ADR 0051
  (robots.txt respekteres, identifiserende User-Agent, rate limits, ingen systematisk tømming av
  enkeltdomener, kun strukturerte fakta – aldri prosa/bilder). All annen scraping er fortsatt forbudt.
- **Ikke** presenter reelle helse-, miljø- eller etikkpåstander uten kilde. Alle skårer i v1 er eksempeldata og skal merkes tydelig (`isExampleData: true`).

## Repo-struktur

Full oversikt over pakker/mapper står i [`README.md`](README.md#struktur) (kanonisk – hold den
oppdatert der). Kort: `apps/web` (brukerflate) + `apps/worker` (agenter), `packages/*` (domain,
scoring, validation, repository, prompts, agents, ui, sources, example-data, matvaretabellen,
density, impact, public-data, recipe-crawler), `data/pipeline` (fil-basert importkø) og `docs/`
(architecture, scoring, source-policy, adr).

## Arbeidsflyt og kommandoer

- Node 22, pnpm workspace. Installer med `pnpm install`.
- `pnpm lint` – ESLint (flat config) for hele repoet.
- `pnpm typecheck` – `tsc --noEmit` i hver pakke.
- `pnpm test` – Vitest.
- `pnpm dev` – kjører web-appen.
- `pnpm kontroll` – kjører lokalt det samme kontrollutvalget som CI velger for endringene dine.

- **Testing og CI er risikobasert (ADR 20261212-d125).** Kjør målrettede tester av det du endrer
  underveis (`pnpm vitest run <sti>`, før PR gjerne `pnpm kontroll`), ikke hele batteriet for
  hver liten endring. CI velger selv kontroller ut fra hele PR-ens endringer og det som avhenger av
  dem (dokumentasjon → ADR-sjekk; stil/bilder → bygg; innhold → tester av det som leser innholdet;
  kode → lint, typecheck og tester av berørte pakker, bygg når appen berøres; database, CI og
  rotoppsett → alt). Sammendraget i CI-kjøringen viser hva som kjørte og hvorfor resten ble utelatt.
  CI bygger web-appen når den berøres, så du trenger ikke kjøre `next build` selv. Full
  regresjonstest kjøres på `main` hver natt. Kjør hele batteriet lokalt bare når risikoen tilsier
  det (felleskode, skåring, publiseringsregler, allergener, sikkerhet, agentfullmakter, database).
  En pakke som leser filer utenfor egen mappe, oppgir dem i `kontrollomfang.leser` i `package.json`.

- **Supabase-migrering (autonomt):** Migrasjoner i `supabase/migrations/` kjøres mot DEV/test **uten
  manuell handling fra repo-eier** ved å trigge GitHub Actions-workflowen `migrate-supabase-development.yml`
  via GitHub MCP (`dry_run=false`, `allow_migrate=true`, `confirm_target=DEV`). Full agent-runbook med
  trigging, oppfølging, verifisering (PostgREST over HTTPS) og feilsøking:
  [`docs/runbooks/migrate-supabase-agent.md`](docs/runbooks/migrate-supabase-agent.md). Viktigst:
  `SUPABASE_DB_URL`-secret-en MÅ være Session pooler-strengen (IPv4) – direct-host er IPv6-only og
  uoppnåelig fra GitHub-runnere. Aldri produksjon; les secrets kun fra miljøet, aldri fra repoet.
- **PR-er:** Opprett PR automatisk når en fases arbeid er committet og pushet – uten å spørre
  først (stående autorisering fra repo-eier). PR-tittel/-tekst på norsk bokmål. **Følg egne PR-er
  automatisk:** abonner på PR-aktiviteten når en PR er opprettet og hold deg på til den er merget
  eller lukket – fiks CI-feil og svar på review-kommentarer underveis (spør først kun ved
  tvetydige eller arkitektonisk vesentlige endringer), uten å spørre om lov til å følge med.
  **Autonom merge er standard:** når CI er grønt og reviews er adressert, merges PR-en uten
  signal fra repo-eier. Eneste unntak: hvis endringen bør testes i UI av repo-eier før merge – da
  ber du repo-eier teste og venter på klarsignal. Merge aldri uten at CI/review-status er verifisert.
  Kontrolløren vurderer endringen uavhengig, men gjentar ikke tester CI har kjørt for samme HEAD.
- **Vercel-bygg (ADR 0186):** Vercel bygger bare `main` (produksjon) og grener under
  `forhandsvisning/`, ikke arbeidsgrenene (`claude/…`), heller ikke med åpen PR. En forhåndsvisning
  for UI-test lages ved å skyve samme commit til en gren under `forhandsvisning/`. På `main` hopper
  Vercel over bygg når ingenting siden siste vellykkede utrulling påvirker appen (ADR 20261212-d125).
- **`TODO.md` MÅ alltid oppdateres som del av arbeidet – i SAMME PR, aldri i en egen oppfølgings-PR.**
  Oppdater `TODO.md` i samme commit/PR som selve endringen (kryss av/fjern fullførte oppgaver og før
  inn nye som dukket opp), slik at `TODO.md` til enhver tid gir et sant bilde av hva som er gjort og
  hva som er neste oppgave. **Opprett ALDRI en separat PR bare for å oppdatere `TODO.md`** – det
  sløser med GitHub Actions-kjøringer og Vercel-deploys. Hold `TODO.md` synkronisert med visjonen i
  `docs/architecture/pipeline-admin-vision.md` til alle punktene der er håndtert.

### Stående arbeidsmåte (repo-eier-preferanser)

Repo-eier er lege, ikke utvikler, og «vibe coder» – overlat det tekniske til Claude og forklar
kort og i klartekst når noe må avgjøres. Anta lite forhåndskunnskap om koding, databaser, agenter
og crawling. Jobb **så autonomt som mulig** og ikke stopp før det faktisk kreves en manuell
handling eller en beslutning bare repo-eier kan ta.

Når du har nok informasjon til å handle, **handle**. Ikke utled på nytt fakta som allerede er
etablert i samtalen, ikke ta opp igjen beslutninger repo-eier allerede har tatt, og ikke bruk
brukerrettede meldinger på å beskrive alternativer du ikke kommer til å velge. Hvis du vurderer
flere muligheter, gi en anbefaling – ikke en uttømmende gjennomgang. Dette gjelder ikke interne
tenkeblokker.

Du opererer autonomt. Repo-eier følger ikke nødvendigvis arbeidet i sanntid og kan ikke forventes
å svare underveis i en oppgave. Spørsmål som «Vil du at jeg skal …?» eller «Skal jeg …?» blokkerer
arbeidet og skal unngås. For reversible handlinger som følger naturlig av den opprinnelige
forespørselen, skal du gå videre uten å spørre. Det er greit å foreslå oppfølgingsarbeid etter at
oppgaven er fullført, men ikke å be om tillatelse til arbeid som allerede er avklart eller naturlig
inngår i oppgaven.

**Manuelle operasjoner:** Når du ber repo-eier om å utføre en manuell handling, forklar i detalj
nøyaktig hva som skal gjøres, steg for steg. Ikke anta at repo-eier vet hvordan systemet eller de
ulike tjenestene fungerer – for eksempel Supabase, GitHub, terminalen eller miljøvariabler. Beskriv
hvor man klikker eller skriver, hva man forventer å se, og hvordan man vet at det gikk bra.

Standard løkke for hver oppgave:

1. **Finn neste naturlige steg** selv (se `TODO.md`) og sett i gang uten å spørre når det kan
   gjøres autonomt. Foretrekk arbeid som ikke krever manuelle operasjoner fra repo-eier.
2. **Verifiser forholdsmessig:** målrettede tester av berørt funksjonalitet; ved UI-endringer også
   faktisk brukerflyt og visuell sjekk. Rene dokumentasjonsendringer trenger ingen apptester eller bygg.
3. **Kritisk selvgjennomgang:** vurder alltid egne kode- og systemendringer kritisk, og let aktivt
   etter **bugs og sikkerhetshull** før du går videre (bruk gjerne `/code-review` og
   `/security-review`).
4. **Oppdater `TODO.md` i samme commit** som endringen (aldri en egen PR for TODO-oppdatering), så
   **commit + push** til arbeidsgrenen. Når alle commits er pushet: **opprett PR automatisk** uten
   å spørre først, og **abonner på PR-aktiviteten** umiddelbart.
5. **Følg faktisk CI- og reviewstatus** (ingen fast ventetid): Codex' statuskommentar i PR-en viser
   om en review pågår (👀) eller er ferdig for gjeldende commit. Adressér CI-feil og review-kommentarer.
6. Når **alt er grønt** (`CI pass`) og reviews er adressert: **merge autonomt som standard** uten
   signal fra repo-eier. **Eneste unntak:** hvis endringen bør testes i UI av repo-eier først. Da
   ber du repo-eier teste og venter på klarsignal før merge. Alt annet merges automatisk.

Spør kun via `AskUserQuestion` ved ekte veivalg, tvetydige reviews eller arkitektonisk vesentlige
endringer – ikke for ting med et fornuftig standardvalg.

Før du avslutter en tur, kontroller siste avsnitt i svaret ditt. Hvis det er en plan, en analyse,
et spørsmål, en liste over neste steg eller et løfte om arbeid du ennå ikke har gjort – for eksempel
«jeg skal …» eller «si fra når …» – skal du gjøre arbeidet nå med tilgjengelige verktøy. Avslutt
først når oppgaven er fullført, eller når du faktisk er blokkert på informasjon eller handling som
bare repo-eier kan gi.

### Admin-flatens UX (ufravikelig)

Admin-brukeren er en **ikke-teknisk innholdsredaktør** som redigerer oppskrifter og ingredienser –
IKKE en systemadministrator, utvikler eller repo-eier, og har **ingenting** med Claude Code, GitHub,
terminalen, Supabase eller pipelinen å gjøre. Alt slikt teknisk skal skje **i bakgrunnen**.

Derfor, for ALT som bygges i `/admin`:

- **Høyt abstraksjonsnivå, dagligdags norsk.** Det skal være klinkende klart for en helt vanlig person
  hvilken **problemstilling** som skal løses og hvilke **valg** man har. Anta null forhåndskunnskap.
- **Ingen sjargong eller interne begreper** i UI-et: ikke «oppslagsnøkkel», «fixtures», «P&N»,
  «dimensjon»-koder, «provenance», «materialisere», «acquire», run-typer, filnavn e.l. Bruk
  menneskelige ord («pris», «klimaavtrykk», «kilde», «foreslått verdi»).
- **Aldri be admin gjøre en teknisk operasjon** – aldri en terminalkommando, et Git-/GitHub-steg, en
  fil å committe, eller «kjør dette skriptet». En handling fullføres med **ett klikk** i UI-et, og
  systemet ordner resten selv.
- **Tydelige handlinger og tilbakemelding:** knapper med klart språk («Godkjenn», «Avvis»), en kort
  forklaring av hva som skjer, og en synlig bekreftelse etterpå.

Bygg admin-flaten som om brukeren er teknisk inkompetent og bare vil ha noe enkelt å forholde seg til.

## Konvensjoner

- TypeScript i `strict`-modus. Unngå `any`.
- **Språk:** Norsk bokmål i brukerrettet tekst, docs og commit-meldinger. Kode-identifikatorer er på engelsk; kommentarer kan være norske. Vær konsistent innen en fil.
- **Merking:** Eksempel-/placeholderdata merkes med `isExampleData: true` (finnes på `Recipe`, `Ingredient` og `Score`) og holdes utenfor status `published`.
- **Tester:** Ny domenelogikk og nye skjemaer bør ha en liten Vitest-test. Seed-/eksempeldata valideres i `apps/web/src/data/*.test.ts`.
- Domenemodeller defineres som Zod-skjemaer i `packages/domain` og eksporteres med utledede typer. Endre datakontrakter HER, ikke ad hoc i appene.
- Interne pakker eksporterer TypeScript-kilde (`./src/index.ts`) og kompileres av konsumentene (Next bruker `transpilePackages`). Ikke innfør et byggesteg uten god grunn.
- Bruk `import type` for type-only import (`verbatimModuleSyntax` er på).
- Når du legger til/endrer en skåringsformel: oppdater versjon i `versions.ts` og dokumentér i `docs/scoring/`.
- Når du tar en arkitektonisk beslutning: skriv en ADR i `docs/adr/` med `pnpm adr:ny "Tittel"`.
  Velg aldri nummer selv – kommandoen gir en konfliktfri ID (`ÅÅÅÅMMDD-xxxx`, ADR 20261211-x4av).

## Slik skal agenter arbeide

1. Hent data kun fra godkjente kilder. Ta vare på `SourceMetadata` for alt.
2. Produser output som JSON.
3. Valider mot riktig domeneskjema (`validateOrThrow`) før noe lagres.
4. Sett `confidence` og knytt `EvidenceItem` til kilder.
5. Marker uferdige/eksempeldata tydelig (`isExampleData`).

## Status: hva som er bygd, og hva som gjenstår

**Nå på plass (oppdatert):**
- **Database/persistens:** Supabase/Postgres er koblet til og i aktiv bruk (52 migrasjoner; kilder,
  bevis, ingredienser, oppskrifter, skårer, provenans, brukervurderinger, handlelister, admin-review).
  Se ADR 0011–0018 m.fl.
- **Auth + brukerkontoer:** Supabase Auth (innlogging, konto, favoritter, handleliste, admin-allowlist).
  Se ADR 0047/0105.
- **Versjonerte, kildeforankrede skåringsformler:** helse (`health@1.3.0`, inkl. kostråd-matgruppe),
  miljø, dyrevelferd, etikk – kalibrert mot kildebelagte referanser (men publiserte eksempel-/
  placeholderskår merkes fortsatt `isExampleData` der det gjelder).
- **Kontrollert datainnhenting** fra godkjente kilder: Matvaretabellen (nutrition/density), SSB (pris),
  Helsedirektoratet (scoring_methodology), Kassalapp (pris). Ingen fri crawling.

**Gjenstår bevisst (krever manuell oppkobling/beslutning):** Inngest-*kjøring* i drift (workflow-
definisjoner finnes i `apps/worker`, men ingen serve-/registrering ennå), agent-kjøring i drift via
modell-tilkobling, søk, bilder og deploy-konfigurasjon. Se `TODO.md` for full liste.
