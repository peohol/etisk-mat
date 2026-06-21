# CLAUDE.md

Permanente instruksjoner for Claude Code-økter i dette repoet. Les hele filen før du gjør endringer.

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
- Crawling KUN fra domener godkjent for `recipe` i kilderegisteret, etter reglene i ADR 0051
  (robots.txt respekteres, identifiserende User-Agent, rate limits, ingen systematisk tømming av
  enkeltdomener, kun strukturerte fakta – aldri prosa/bilder). All annen scraping er fortsatt forbudt.
- **Ikke** presenter reelle helse-, miljø- eller etikkpåstander uten kilde. Alle skårer i v1 er eksempeldata og skal merkes tydelig (`isExampleData: true`).

## Repo-struktur

```
apps/
  web/         Next.js (App Router) – brukerflate
  worker/      Agent-workflows + AnthropicModelClient-adapteren (ADR 0050); Inngest ikke koblet til
packages/
  domain/      Zod-domenemodeller (kilde til sannhet for datakontrakter)
  example-data/ Eksempeloppskrifter/-ingredienser (delt av web-appen og dev-seeden; fjernes når ekte data tar over)
  matvaretabellen/ Kontrollert Matvaretabellen-testimport (snapshot-fixture + mapping)
  sources/     Kilderegisteret (SourceRecord-data + vurderinger) – delt av web og worker (ADR 0055)
  scoring/     Versjonerte skåringsfunksjoner (placeholder i v1)
  validation/  Validering av data mot domeneskjemaer før lagring
  repository/  Lagringsuavhengig repository-lag (validerer før lagring)
  prompts/     Versjonerte agent-prompter (bygger kun tekst, ingen API-kall)
  agents/      Frakoblet agent-kjøringslag: ModelClient-port + runAgent (selve adapteren bor i apps/worker)
  ui/          Delte presentasjonskomponenter
data/
  pipeline/    Fil-basert kandidatkø for oppskriftsimporten (ADR 0053; kjøres av Routine + pnpm pipeline)
docs/
  architecture/  Arkitektur
  scoring/       Skåringsprinsipper
  source-policy/ Kildepolicy
  adr/           Architecture Decision Records
```

## Arbeidsflyt og kommandoer

- Node 22, pnpm workspace. Installer med `pnpm install`.
- `pnpm lint` – ESLint (flat config) for hele repoet.
- `pnpm typecheck` – `tsc --noEmit` i hver pakke.
- `pnpm test` – Vitest.
- `pnpm dev` – kjører web-appen.

CI (GitHub Actions) kjører lint, typecheck og test på pull requests.

- **PR-er:** Opprett PR automatisk når en fases arbeid er committet og pushet – uten å spørre
  først (stående autorisering fra repo-eier). PR-tittel/-tekst på norsk bokmål. **Følg egne PR-er
  automatisk:** abonner på PR-aktiviteten når en PR er opprettet og hold deg på til den er merget
  eller lukket – fiks CI-feil og svar på review-kommentarer underveis (spør først kun ved
  tvetydige eller arkitektonisk vesentlige endringer), uten å spørre om lov til å følge med. Ingen
  autonom merge uten at CI/review-status er verifisert.

### Stående arbeidsmåte (repo-eier-preferanser)

Repo-eier er lege, ikke utvikler, og «vibe coder» – overlat det tekniske til Claude og forklar
kort og i klartekst når noe må avgjøres. Anta lite forhåndskunnskap om koding, databaser, agenter
og crawling. Jobb **så autonomt som mulig** og ikke stopp før det faktisk kreves en manuell
handling eller en beslutning bare repo-eier kan ta.

Standard løkke for hver oppgave:

1. **Finn neste naturlige steg** selv (se `TODO.md`) og sett i gang uten å spørre når det kan
   gjøres autonomt. Foretrekk arbeid som ikke krever manuelle operasjoner fra repo-eier.
2. **Bygg, verifiser** (`pnpm lint`/`typecheck`/`test`, og `next build` ved web-endringer).
3. **Kritisk selvgjennomgang:** vurder alltid egne kode- og systemendringer kritisk, og let aktivt
   etter **bugs og sikkerhetshull** før du går videre (bruk gjerne `/code-review` og
   `/security-review`).
4. **Commit + push** til arbeidsgrenen, **opprett PR** og **abonner** på PR-aktiviteten.
5. **Vent på reviews:** sett en timer på ca. **5 minutter** for å la andre agenter (f.eks. Codex)
   rekke å reviewe, og adressér tilbakemeldingene.
6. Når **alt er grønt** (CI) og reviews er adressert: **squash-merge** og gå videre til neste
   naturlige steg. Ingen merge før CI/review-status er verifisert.

Spør kun (via `AskUserQuestion`) ved ekte veivalg, tvetydige reviews eller arkitektonisk vesentlige
endringer – ikke for ting med et fornuftig standardvalg.

## Konvensjoner

- TypeScript i `strict`-modus. Unngå `any`.
- **Språk:** Norsk bokmål i brukerrettet tekst, docs og commit-meldinger. Kode-identifikatorer er på engelsk; kommentarer kan være norske. Vær konsistent innen en fil.
- **Merking:** Eksempel-/placeholderdata merkes med `isExampleData: true` (finnes på `Recipe`, `Ingredient` og `Score`) og holdes utenfor status `published`.
- **Tester:** Ny domenelogikk og nye skjemaer bør ha en liten Vitest-test. Seed-/eksempeldata valideres i `apps/web/src/data/*.test.ts`.
- Domenemodeller defineres som Zod-skjemaer i `packages/domain` og eksporteres med utledede typer. Endre datakontrakter HER, ikke ad hoc i appene.
- Interne pakker eksporterer TypeScript-kilde (`./src/index.ts`) og kompileres av konsumentene (Next bruker `transpilePackages`). Ikke innfør et byggesteg uten god grunn.
- Bruk `import type` for type-only import (`verbatimModuleSyntax` er på).
- Når du legger til/endrer en skåringsformel: oppdater versjon i `versions.ts` og dokumentér i `docs/scoring/`.
- Når du tar en arkitektonisk beslutning: skriv en ADR i `docs/adr/`.

## Slik skal agenter arbeide

1. Hent data kun fra godkjente kilder. Ta vare på `SourceMetadata` for alt.
2. Produser output som JSON.
3. Valider mot riktig domeneskjema (`validateOrThrow`) før noe lagres.
4. Sett `confidence` og knytt `EvidenceItem` til kilder.
5. Marker uferdige/eksempeldata tydelig (`isExampleData`).

## Bevisst ikke implementert i v1

Se `TODO.md` for full liste. Kort: ingen database, ingen auth, ingen Inngest-kjøring,
ingen reelle skåringsformler, ingen datainnhenting.
