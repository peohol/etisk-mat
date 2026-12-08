# Funn fra Nanomol og Antidep – grunnlag for moderniseringen av Etisk mat

Skrevet 2026-12-08 i tråden «Undersøke Nanomol-erfaringer for Etisk mat». Kun lesing:
`peohol/nanomol` @ `debde29`, `peohol/antidep` @ `2e74ab0`. Stier under er relative til
hvert repo. Ingen endringer er gjort i noen av repoene.

**Kortversjon (anbefaling):**

1. **Kopier Antideps agentkø-mønster** (DB-leie med `FOR UPDATE SKIP LOCKED`, lukkede
   verktøyskjemaer, rolle bundet til legitimasjonen, én skrivevei som også recovery-veien bruker,
   spor i en append-only tabell). Ikke kopier omfanget/dokumentasjonsstilen.
2. **Kopier Nanomols organisering**: én-linjes prosjektinstruks som peker til `docs/prosjekter/*.md`
   på `main`; koordinator / arbeidstråd / egen PR-kontrollør-tråd; ett sett «handlinger» definert
   én gang og eksponert både som HTTP/CLI og som MCP; idempotente skrivekall; regler som håndheves
   i DB/kode, ikke i prosa.
3. **Tilkobling fra Claude Code Projects:** Nanomol kobler *Claude-trådene* til via et CLI-skript
   (`npm run kurator -- kall <handling>`) med en agentnøkkel i `/mnt/project-files/.hemmelig/`, ikke
   via MCP. MCP-endepunktet brukes av ChatGPT. Antideps MCP er bare for ChatGPT Workspace Agents
   (OAuth). Ingen av repoene har `.mcp.json`. Anbefalt for Etisk mat: én tjenestekjerne, først
   eksponert som CLI (raskest, virker i Projects i dag), deretter som hostet MCP på Vercel (samme
   handlinger) når en connector/OAuth trengs.
4. **Ikke kopier:** git-gren-håndtrykk som kø (Nanomols kurateringskø, og Etisk mats nåværende
   fil-håndtrykk), flerarkitekt-maskineriet (assignee/etikett-sjekk «Prosjektansvar»), ChatGPT som
   uavhengig kontrollør, Antideps seks separate apper per ledd (et ChatGPT-særtrekk).

---

## 1. Prosjektinstrukser, koordinator og parallelle tråder (Nanomol)

### Slik er det gjort

- **Én-linjes prosjektinstruks** i Claude: «Følg gjeldende instrukser i docs/prosjekter/dev.md på
  main i peohol/nanomol.» (`docs/prosjektinstrukser.md`). Endringer gjelder straks de er merget.
  Etisk mat har allerede tatt dette i bruk (`docs/prosjekter/dev.md`, `kunnskap.md`).
- **Les fra `main` med SHA-regel** (`AGENTS.md`, «Lesing av instruksene»): ved hver oppgave hentes
  blob-SHA for `AGENTS.md`, prosjektfila og kontrollstandarden; tekst gjenbrukes bare ved lik SHA.
  Instrukser på en gren gir *ingen* nye fullmakter. → **Kopier.** Billig og hindrer at tråder
  arbeider etter foreldede regler.
- **Kun `AGENTS.md`, ingen `CLAUDE.md`** («den skygger for AGENTS.md»), og regelen «her hører bare
  korte, varige regler … planer og fremdrift hører i GitHub Issues». → **Kopier prinsippet.** Etisk
  mats `CLAUDE.md` er lang og blander status, plan og regler.
- **Roller** (`docs/prosjektansvar.md` §4):

  | Rolle | Gjør | Gjør ikke |
  | --- | --- | --- |
  | Koordinator | Tar imot bestillinger, finner/lager Issue, fordeler til arbeidstråder, holder oversikt (PR, tråd, status, sist kontrollerte SHA, neste handling), starter én PR-kontrollør per PR | Implementerer, kontrollerer eller merger ikke |
  | Arbeidstråd | Implementerer, tester, lager PR, retter funn | Merger aldri |
  | PR-kontrollør | Egen tråd som ikke skrev endringen; én samlet vurdering; merger kontrollert HEAD | Retter ikke koden selv |
  | Codex | Automatisk review som supplement | Ingen sperre/fullmakt |

- **Oppgavestatus uten nye verktøy** (§5): status leses av eksisterende GitHub-felt. Ledig = åpent
  Issue uten assignee; Pågår = Issue med assignee; Til kontroll = åpen ikke-draft PR; Pauset =
  etiketten `status:pauset` (eneste statusetikett); Ferdig = lukket via «Closes #N».
- **Reservasjon/overlevering mellom tråder:** «Se etter åpne Issues og PR-er om det samme … lag
  ingen konkurrerende implementering» (AGENTS.md). Overlevering mellom *prosjekter* skjer som Issue
  med mottakerens etikett, fordi prosjekter ikke kan sende meldinger til hverandre (§5).
- **Kontrollflyt** (§6.7): arbeidstråden melder koordinatoren «PR #N er klar til kontroll (HEAD
  <sha>)» → koordinatoren starter kontrollør → kontrolløren skriver én samlet vurdering i PR-en
  *og* gir arbeidstråden direkte beskjed («fordi en GitHub-kommentar ikke alltid vekker en tråd»)
  → «Ny versjon <sha> er klar» → squash-merge bundet til kontrollert SHA (`pr-kontrollstandard.md` §7).
  Stoppregel: samme funn etter to rettingsrunder, eller tre runder uten konvergens → eskaler (§8).

### Vurdering for Etisk mat

- **Kopier:** koordinator/arbeidstråd/kontrollør-rollene, SHA-bundet merge, «direkte beskjed i
  tillegg til GitHub-kommentar», stoppregelen, `status:pauset`, Issue som enhet for planlagt arbeid.
- **Ikke kopier:** `.github/prosjektansvar.json` + `scripts/prosjektansvar.mjs` + to workflows for
  etikett/assignee-kontroll. Det løser et problem med *to* systemarkitekter og fire prosjekter.
  Etisk mat har én eier og to prosjekter; en etikett per prosjekt holder.
- **Vær obs:** Nanomols `docs/prosjektansvar.md` er ~40 kB. Det fungerer, men er tungt å lese for
  hver tråd. Hold Etisk mats tilsvarende til ett kort dokument.

## 2. Agentgrensesnitt og MCP

### 2a. Nanomol: kurateringsgrener (HTTP + MCP over samme handlingsliste)

- **Kjerne i databasen:** alle handlinger går gjennom to funksjoner, `public.kuratering_agent(nokkel,
  handling, data)` (agenter, kun via server/tjenesterolle) og `public.kuratering_admin(handling,
  data)`. Skjemaet `kuratering` er stengt for API-rollene. Roller og statusoverganger håndheves i
  databasen (`docs/kurateringsgrener.md`, «Inngangene»).
- **Én handlingsliste, tre innganger:** `kuratering.handlingsliste` i DB ↔ `AGENTHANDLINGER` i
  `src/kuratering/handlinger.ts` (en test holder dem i takt). Eksponert som
  `POST /api/kuratering` (JSON), `POST /api/kuratering-mcp` (MCP JSON-RPC, håndskrevet i
  `src/kuratering/endepunkt.ts`, 400 linjer, ingen SDK) og CLI `npm run kurator|kontrollor -- kall <handling>`.
- **Verktøy (granularitet = domeneoperasjoner, ikke tabeller):** `oversikt`, `apne`, `les`,
  `status` (billig, ingen fagtekst), `skriv` (liste av endringer med `forventet_revisjon`),
  `aktivitet`, `dokument`, `les_dokument`, `til_kontroll`, `trekk_fra_kontroll`, `vurder`,
  `oppdater_grunnlag`, `publiser`, `forkast`, `kommentarer`, `kommenter`, `lukk_kommentar`,
  `gjenapne_kommentar`, pluss MCP-only `instruks` (gir instruksfila fra repoet, bakt inn i
  funksjonen via `includeFiles` i `vercel.json`).
- **Autentisering:** agentnøkkel (Bearer, eller `?nokkel=` for klienter uten headere), lagret kun
  som SHA-256 i `kuratering.agenter` med rolle `kurator`/`kontrollor`. Nøkler lages med
  `npm run kurator -- nye-nokler` → nøkkelfil i `/mnt/project-files/.hemmelig/` + migrasjon med
  kun hash; PR-en krever Peders ja (`docs/kuratering-prosjekt.md`, «Oppsettet»).
- **Validering/skrivegrenser:** JSON-skjema per verktøy med `additionalProperties: false`;
  optimistisk låsing (`forventet_revisjon`, `PT409`); hver lagring *prøvepubliseres* i en
  tilbakerullet deltransaksjon mot produksjonens kontroller; `til_kontroll` avvises til
  dokumentene (evidensjournal, dekningsmatrise, selvtest) består en formkontroll i DB; en agent kan
  aldri godkjenne egen gren; godkjenning bundet til eksakt revisjon + fingeravtrykk.
- **Sporbarhet:** append-only hendelser/revisjoner; én logglinje per MCP-kall uten nøkkel eller
  innhold (`loggKall`); endringslogg per side med navngitt KI-agent som aktør
  (`docs/innholdsendringer.md`, `intern.endring_start('<agent>', …)` kreves av CI i
  innholdsmigrasjoner).
- **Idempotens (lært av feil):** `klient_id` på `kommenter`/`lukk_kommentar`, `alt_lagret: true`
  ved gjentatte `vurder`/`til_kontroll`/`publiser`, og `runde` på `vurder` så en forsinket vurdering
  ikke lander i en ny runde (`docs/kurateringsgrener-fremdrift.md`, logg 2026-10-18).
- **Deploy:** Vercel serverless (`api/kuratering-mcp.ts` er 10 linjer som kaller kjernen).

### 2b. Antidep: agentkø over MCP (det viktigste enkeltfunnet)

Kilde: `docs/CHATGPT_WORKSPACE_AGENT.md`, `docs/DATABASE_ARCHITECTURE.md` (avsnittene om
`agent_runner`), `src/mcp/tools.ts`, `src/mcp/entries.ts`, `src/mcp/gateway.ts`, `AGENTS.md`.

- **Fem verktøy, og ikke ett til** (`src/mcp/tools.ts`):

  | Verktøy | Gjør |
  | --- | --- |
  | `list_pending_agent_tasks` | Hva venter i *eget* ledd; ugjennomsiktig `task_ref`, aldri kildetekst; `blocked_count` for det som venter på menneske |
  | `claim_agent_task` | Tar én oppgave med leie (`lease_seconds` 30–86400, standard 900); svarer `{"claimed": false, "reason": "no_work"}` uten feil; hvert uttak teller som forsøk |
  | `get_agent_task` | Hele oppgaven: rolle, regler, grenser, forventet svarform, bindingsverdier som skal kopieres uendret, materialet (merket som DATA) |
  | `submit_agent_answer` | Ett svar mot uttaket; går gjennom *samme* DB-funksjon som manuell import (`workflow.record_agent_handoff_answer`); samme svar to ganger registrerer ingenting nytt |
  | `release_agent_task` | Gi fra seg med grunn: `blocked_by_task` \| `could_not_complete` \| `out_of_time` |

- **Leie/reservasjon i databasen:** `api.claim_agent_task` tar ut med `FOR UPDATE SKIP LOCKED` og
  sjekker utførbarhet på nytt etter låsen; håndtaket *er* leienøkkelen og byttes ved hvert uttak;
  `runner_connection_id` på jobben mens leien løper (CHECK-håndhevet). Trekkes en kjører tilbake,
  frigjøres alle uttakene i samme transaksjon.
- **Roller:** seks agentledd (`source_discovery`, `source_quality_assessment`,
  `evidence_extraction`, `claim_synthesis`, `evidence_assessment`, `monograph_answer`). **Rollen er
  aldri en parameter** – den følger legitimasjonen. Generator og kontrollør er ulike identiteter;
  ingen kan godta eget arbeid.
- **Validering:** lukkede skjemaer overalt («et ukjent felt er en misforståelse»); deterministisk
  forhåndskontroll i MCP-laget (`agent_task_precheck`), autoritativ kontroll i DB. En avvisning
  returneres som tilstand (ikke unntak), så sporet ikke rulles tilbake.
- **Sporbarhet:** `workflow.agent_runner_events` – én rad per kall (verktøy, jobb, rolle,
  utfallsklasse), aldri kildetekst/modellsvar/token; skiller rader skrevet i samme transaksjon som
  arbeidet fra selvrapporterte.
- **Kjeden går av seg selv:** triggere på tabellene legger neste ledd i køen i samme transaksjon
  (funn → ekstraksjonskontroll → syntese → kildestøttekontroll → evidensvurdering → kandidat). Ingen
  orkestrator som kan falle ned mellom ledd.
- **Søk er deterministisk kode, ikke agentens:** agenten fikk opprinnelig beskjed om å søke uten å
  ha søkeverktøy; den frigjorde ærlig med `could_not_complete`. Løsning: Antidep kjører søkene selv
  (planlagt workflow), agenten vurderer resultatene og kan be om flere søk strukturert
  (`search_requests`). Svært relevant for Etisk mats prinsipp 9 (deterministiske tall).
- **Autentisering/hosting:** Vercel (`api/mcp.ts` + rewrites `/mcp` og `/mcp/:entry` i
  `vercel.json`). OAuth 2.1 + PKCE, token bundet til ressursadressen (RFC 8707). MCP-serveren holder
  **ingen databasehemmelighet** – den videresender tokenet, og token-autentiserte `api.*`-funksjoner
  (gitt til `anon`) avgjør alt. Ingen service-role-nøkkel. Kobles til med en tilkoblingskode
  (10 min, én gang) som hentes fra flaten.
- **Tilkobling:** kun ChatGPT Workspace Agents (planlagte). Én app per ledd fordi ChatGPT knytter én
  OAuth-forbindelse til én app – et plattformsærtrekk, ikke en designdyd. Manuell nedlast/opplast
  (`npm run ops:agents -- export-task|import-answer`) består som recovery.
- **Advarsel:** Antidep er ekstremt grundig, men har per `docs/ROADMAP.md` ikke gjennomført sin
  faglige pilot; ingen monografi er publisert. `AGENTS.md` er tusenvis av ord prosa. Kopier
  mekanismene, ikke ambisjonsnivået for dokumentasjon og hardening.

### 2c. Hvordan agentene kobles til fra Claude Code Projects

| Repo | Claude-tråder | ChatGPT |
| --- | --- | --- |
| Nanomol | CLI `npm run kurator -- kall …` (HTTP til `/api/kuratering`), nøkkel i `/mnt/project-files/.hemmelig/<rolle>.nokkel` (delt mappe, utenfor repo, lesbar bare for eier) + Supabase-MCP (`execute_sql`, skrivebeskyttet) for lesing | Custom MCP med nøkkel i adressen |
| Antidep | Ingen dokumentert Claude-runtime-vei | OAuth-app per ledd |

Ingen av dem har `.mcp.json`. Det som er **bevist å virke i Projects** er Nanomols CLI + nøkkelfil i
prosjektmappen. En hostet MCP med OAuth kan legges til som custom connector, men da må OAuth-flyten
bygges (Antidep viser hvordan) – og ingen av repoene har prøvd det fra Claude.

**Anbefaling for Etisk mat:** én tjenestekjerne (`packages/agent-api` el.l.) med en
handlingsliste (Zod-skjema per handling, gjenbruk `packages/domain`/`validation`), eksponert som
(1) CLI `pnpm agent -- kall <handling> '<json>'` med agentnøkkel i
`/mnt/project-files/.hemmelig/` → umiddelbart brukbar fra Kunnskap-trådene, og (2) Vercel-rute
`/api/mcp` som serverer de samme handlingene, med Bearer-nøkkel først og OAuth senere ved behov.
Nøkkel lagres kun som hash; rolle følger nøkkelen.

## 3. Admin-/manuelt arbeid erstattet av agentarbeid

**Det som fungerte:**

- **Grener i appen, ikke i GitHub, for faglig arbeid** (`docs/kurateringsgrener-visjon.md` §1):
  isolert arbeidsversjon per side, kontroll og kommentarer i DB bak innlogging, atomisk publisering
  av eksakt godkjent revisjon. GitHub brukes bare til kode. Admin-flaten ble en *innsynsflate*
  («Kurateringer» grupperer grener etter hvem som har neste handling) og nøkkelutstedelse.
- **Kurator og uavhengig kontrollør som faste tråder i eget prosjekt** («Nanomol Fag»,
  `docs/kuratering-prosjekt.md`): egne nøkler, egne arbeidsmapper (`/mnt/project-files/kurator/`,
  `/kontrollor/`), delt mappe kun for kopier av publiserte kilder med SHA256SUMS, koordinatoren gir
  bare nøytrale signaler («<stoff> (gren <id>) er sendt til kontroll»), hver tråd har en
  timekjøring som backup «så ingenting står stille om et signal uteblir».
- **Idéer → oppgaver i appen → Claude utfører** (`.claude/skills/utfor-oppgaver/SKILL.md`):
  systemarkitekten skriver prompt i appen; Claude leser via Supabase-MCP (read-only), setter status
  `haandteres`/`utfort` via migrasjon. Gir eier én kort kommando («/utfor-oppgaver»).
- **Tekniske jobber i GitHub Actions** for det agenten ikke kan/skal gjøre med hemmeligheter
  (`docs/kuratorjobber.md`): funksjonstest som innlogget testbruker, nedlasting av SPC-PDF-er.
  Hemmelighet i GitHub-environment som bare `main` får bruke.
- **Agentprotokoll + «Erfaringer fra kontrollen»** (`docs/kuratorprotokoll.md`): funn fra kontrollen
  generaliseres til regler, og kuratoren retter samme feil i ventende grener før kontrolløren
  kommer dit.

**Det som fungerte dårlig (konkrete hendelser):**

| Problem | Hva skjedde | Løsning |
| --- | --- | --- |
| ChatGPT som kontrollør | Fagansvarlig fant den for upålitelig (2026-10-19); OpenAI blokkerte skrivekall fra planlagte oppgaver («blocked by OpenAI's safety checks») | Egen Claude-kontrollørtråd i eget prosjekt |
| Regler bare i prosa | «Buffer hos kontrolløren» og «rettinger først» ble ikke fulgt | Flyttet inn i køens kode (`maks_til_kontroll`, `holdes_tilbake`) |
| Tapte svar / dobbeltlagring | Gjentatte kall etter timeout | `klient_id`, `alt_lagret`, `runde` |
| Kontrolløren tok alt halvveis | Delkontroll av 9 grener, ingen ferdige | Instruks: én gren ferdig før neste |
| Klient husker gammel verktøyliste | ChatGPT cacher `tools/list`/`initialize` | Instruksen legges først i svaret på `oversikt` |
| Git-gren-kø er treg og skjør | Kurateringskøen svarer via commit på øktgren, 1–5 min, fallback «Run workflow» etter 10 min; tråder kan ikke slette grener | Krever egne oppryddings-workflows. **Ikke kopier** – bruk DB-leie som Antidep |
| Kunstige revisjoner | Kontrollrunde uten endringer krevde ny revisjon | Ny runde med samme revisjon tillatt |

## 4. PR-kontroll, merge og tester

- **Kontrollstandard** `docs/pr-kontrollstandard.md`: les hele diffen, PR-teksten er en påstand ikke
  bevis, grønne tester er nødvendige ikke tilstrekkelige, «påstå aldri at noe er testet når det
  ikke er det», samle alle vesentlige funn i én runde, kontrollspørsmål «Er dette det vi skulle
  lage, er det faglig riktig, og kan brukeren faktisk bruke det uten unødig arbeid?».
- **Merge:** squash via merge-API med `sha` = kontrollert HEAD; ingen forhåndsaktivert auto-merge;
  ruleset «Påkrevde kontroller på main» krever CI-jobben «Migrasjoner, tester og bygg» (+
  «Prosjektansvar»), uten unntak.
- **Peders ja kreves** for: destruktive migrasjoner (merket `-- destruktiv-godkjent: …`, ellers
  stopper utrullingen), nøkler, kliniske regler, endring av fullmakter/regelsett/kontrollmandat.
  Ordinære, testede migrasjoner rulles ut ved merge uten eget ja (`supabase/AGENTS.md`).
- **Tester:** alle migrasjoner kjøres i en Postgres i minnet i `npm test`
  (`src/__tests__/faginnhold.test.ts`); tester holder handlingsliste DB ↔ kode ↔ MCP i takt; CI
  stopper innholdsmigrasjoner uten agent-erklæring.
- **Sikkerhet i workflows** (både Nanomol og Antidep): workflows med secrets kjøres bare fra `main`
  (`workflow_run`/environment-regel), aldri `pull_request_target`/`workflow_dispatch` mot valgt gren.

**For Etisk mat:** Kopier kontrollstandardens kjerne (kort), SHA-bundet squash-merge, «destruktiv
migrasjon krever merket godkjenning», og testen som holder handlingslisten i takt. Etisk mats
`CLAUDE.md` sier i den generelle arbeidsflyten at agenten «merger selv», og presiserer bare i
innledningen at dette i Projects betyr den uavhengige kontrolløren – det bør stå ett sted, kort.

## 5. Konkrete anbefalinger til planen (prioritert)

1. **Agentkø i Postgres etter Antidep-mønsteret**, erstatter fil-håndtrykket (ADR 0053) gradvis:
   `agent_tasks` (type, subjekt, status, leie, forsøk, rolle), `claim` med `SKIP LOCKED`, `submit`
   som kaller *eksisterende* valideringsvei (`validateOrThrow` + repository), `release` med lukkede
   grunner, append-only `agent_task_events`. Behold `pnpm pipeline` som recovery inntil ny vei er
   prøvd.
2. **Én handlingsliste, to innganger** (CLI nå, MCP på Vercel deretter), rolle bundet til nøkkel,
   nøkkel som hash, ingen service-role i MCP-laget hvis mulig (Antidep: DB-funksjoner avgjør).
3. **Deterministisk I/O utenfor agenten:** henting fra godkjente kilder, beregninger og tall gjøres av
   kode/workflows; agenten tolker og foreslår, og kan be om mer data strukturert.
4. **Idempotens fra dag én:** `client_id` på alle skrivekall, `already_recorded` ved gjentak,
   optimistisk låsing med forventet revisjon.
5. **Admin → innsyn + beslutninger:** adminflaten viser «hvem har neste handling» og tar bare
   menneskelige beslutninger (godkjenn/avvis med ett klikk); operativt arbeid går til agentkøen.
6. **Uavhengig kontroll som egen tråd/rolle** for innhold som publiseres, med nøytrale signaler fra
   koordinatoren og timekjøring som backup.
7. **Hold instruksene korte**; planer og status i Issues/`TODO.md`, ikke i `CLAUDE.md`.
