# Runbook: Agent-API og agentkø (ADR 0177)

For agenttråder i Claude Code Projects og for Dev. Repo-eier trenger ikke denne siden.

## Hva det er

Én lukket handlingsliste (`packages/agent-api`) som agentene bruker til å lese innhold og jobbe i
agentkøen. Den kjører som `POST /api/agent` i web-appen (Vercel) og brukes fra trådene med CLI-en:

```bash
pnpm kall describe                                  # handlingene nøkkelen din har, med skjema
pnpm kall overview                                  # rolle, kø og innhold i tall
pnpm kall search '{"query":"feta"}'                 # søk før du oppretter noe
pnpm kall get_ingredient '{"ingredient":"feta"}'    # bevis per dimensjon
pnpm kall claim_task '{"kinds":["fill_gap"]}'        # ta én oppgave med leie (15 min)
pnpm kall claim_task '{"kinds":["fill_gap"],"subjectDetails":["price"]}'   # bare prishull
pnpm kall heartbeat_task '{"taskId":"…","claimToken":"…"}'
pnpm kall release_task '{"taskId":"…","claimToken":"…","reason":"could_not_complete","note":"Prøvde …"}'
pnpm kall complete_task '{"taskId":"…","claimToken":"…","result":{"summary":"…","attempts":[],"references":[]}}'
```

Nøkkelen leses fra `ETISK_MAT_AGENT_KEY` eller fila i `ETISK_MAT_AGENT_KEY_FILE` (standard:
`/mnt/project-files/.hemmelig/etisk-mat-agent.nokkel`). Adressen kan overstyres med
`ETISK_MAT_AGENT_URL`. Nøkkelen skal aldri skrives ut, committes eller limes inn i en melding.

## Regler som håndheves i kode/database

- Rollen følger nøkkelen (`les`, `kunnskap`, `kontroll`, `koordinator`, `bilder`), aldri forespørselen.
- Ukjente felt avvises. Køavvisninger (`stale_claim`, `lease_expired` …) er tilstand med forklaring.
- Én aktiv oppgave per gjenstand og type; uttak med `FOR UPDATE SKIP LOCKED`; nytt håndtak per uttak.
- Hvert uttak teller mot maks forsøk (standard 3), og deretter blokkeres oppgaven. Unntaket er
  `not_attempted` (ikke prøvd, eller må vente litt): da får oppgaven forsøket tilbake. `could_not_complete`
  = prøvd uten hell, `out_of_time` = påbegynt, `blocked` = venter på avklaring. En oppgave som legges
  tilbake, går bakerst blant oppgavene med samme prioritet.
- `overview` viser i `ready` hva rollen din kan ta ut nå. For kontrolløren er det kontrollene som venter;
  køen sender ingen varsler, så start hver kontrollrunde der.
- Alle kall logges i `agent_task_events` (append-only), uten nøkler eller kildetekst.

## Utstede en nøkkel (krever repo-eiers ja)

```bash
pnpm --filter @etisk-mat/agent-api run ny-nokkel -- --label "Kunnskap" --role kunnskap \
  --fil /mnt/project-files/.hemmelig/etisk-mat-agent.nokkel
```

Nøkkelen skrives bare til fila (rettigheter 600; på nettverksmappen `/mnt/project-files` blir det 644, og mappen deles bare i prosjektet). SQL-en som skrives ut inneholder kun hashen og legges
i en migrasjon, slik at utstedelsen er sporbar. Trekk tilbake ved å sette `revoked_at`.

## Nøklene i piloten

| Nøkkel | Rolle | Brukes til |
|---|---|---|
| Kunnskap – arbeid (connector) | `koordinator` | Legge hull i køen, ta ut og fylle oppgaver |
| Kunnskap – kontroll (connector) | `kontroll` | Kontrollere fyllinger med `review_fill` |
| ChatGPT – bilder (innlogging, ikke utstedt nøkkel) | `bilder` | Se hva som mangler bilde og sende inn private forslag ([ADR 20261226-jks2](../adr/20261226-jks2-bilder-fra-chatgpt-som-private-forslag-med-innlogging.md)) |

De to nøklene for Kunnskap er to separate connectorer, så kontrollen er en annen identitet enn den som fyller.
Nøklene ligger bare i `/mnt/project-files/.hemmelig/`, aldri i git eller i chat.

## Nettverk (CLI)

Trådenes miljø må kunne nå web-appens domene. Er det blokkert av miljøets nettverksregler, feiler
`pnpm kall` med en proxy-feil; da må domenet legges til i miljøets tillatelsesliste, eller trådene
bruke MCP-endepunktet når det er på plass (plan steg 5).

## Tilkoblingen til ChatGPT

ChatGPT bruker `https://www.etiskmat.no/api/mcp` med OAuth. Repo-eier legger adressen til i ChatGPT, logger inn og
godkjenner på `/admin/koble-til`. Tilkoblingen er en rad i `agent_keys` med `oauth_client_id`; den kobles fra på
`/admin/bilder` eller ved å sette `revoked_at`. En ny tilkobling erstatter den forrige.

Feilsøking: `/.well-known/oauth-protected-resource/api/mcp` og `/.well-known/oauth-authorization-server/api/oauth`
skal svare 200, og de samme adressene uten sti skal svare 404. Får ChatGPT beskjed om at siden må åpnes fra ChatGPT,
har OpenAI trolig endret klient-id eller tilbakeadresse; se `lib/agent-api/oauth.ts` i `apps/web`.

## MCP (for Claude-connectorer og andre MCP-klienter)

Samme handlinger finnes som MCP-verktøy (uten tilstand, JSON-svar):

- `POST /api/mcp` med `Authorization: Bearer <nøkkel>`, eller
- `POST /api/mcp/<nøkkel>` for klienter som bare tar imot en adresse (egendefinert connector i
  Claude). Adressen er da en hemmelighet: den gir samme tilgang som nøkkelen. Den kan havne i
  serverens forespørselslogger, så bruk en egen nøkkel per connector og trekk den tilbake
  (`revoked_at`) ved mistanke om lekkasje.

Støttet: `initialize`, `ping`, `tools/list` (bare verktøyene rollen har) og `tools/call`. En avvisning
(ugyldig input, feil rolle, utdatert håndtak) kommer som verktøyresultat med `isError: true` og en
forklaring, slik at agenten kan rette seg. Mangler nøkkelen, eller er den ukjent eller trukket tilbake,
svarer endepunktet på alle metoder, også `initialize`, så en connector med feil nøkkel feiler med en
gang i stedet for å se ut til å virke: HTTP 401 (`WWW-Authenticate: Bearer`) med nøkkel i headeren, og
HTTP 403 med nøkkel i adressen. 403 er bevisst: claude.ai tolker 401 som at connectoren krever
OAuth-innlogging og markerer den som «koble til på nytt». Av samme grunn svarer
`/.well-known/oauth-*` med 404 selv om siden er stengt.

**Rekkefølge ved ny connector:** registrer nøkkelen i databasen (migrasjonen kjørt mot DEV) før
connectoren legges til i claude.ai. Ble den lagt til for tidlig, fjern den og legg den til på nytt.

Connectorer når endepunktet uavhengig av miljøets
nettverksregler, så dette er den anbefalte veien fra Claude Code Projects.

## «Fyll hull» (pilot, trinn A)

Første skrivetype for agenter (ADR 0177, adminavvikling trinn A). Gjelder klima/miljø, dyrevelferd,
næring (som datalån fra en ingrediens med egne Matvaretabellen-tall, se under) og pris (se «Pris» under).
Hull koden vet at agenter ikke kan fylle forsvarlig: ærlige miljøhull etter ADR 0074 (krydder, urter, salt,
vann) og dyrevelferd for utenlandske meieriprodukter (f.eks. parmesan), vises med `agentCanFill: false` og en
forklaring. Slike hull legges aldri i køen, og
`fill_gap` avviser dem med `ineligible`; en redaktør kan fortsatt avgjøre dem på ingredienssiden. Et ærlig
miljøhull kan agenter bare fylle når en avgjort regel gir lov med `fill_environment_hole`. `get_ingredient`
godtar `subjectId` fra oppgaven, slug og databasens UUID, og svarer med den samme `id`-en som hull og oppgaver
bruker (`databaseId` er bare lagring, ADR 20261226-ggqg).

1. Koordinatoren legger åpne hull i køen med `enqueue_gap_tasks` (idempotent). Samme kall avbryter ledige oppgaver der hullet er borte. Hullene måles med nøyaktig samme dekningsberegning som ingredienssiden, også for oppskrifter som er til vurdering eller holdt tilbake av manglende ingrediensdata.
2. En kunnskapstråd tar ut en oppgave (`claim_task` med `kinds: ["fill_gap"]`), ser på ingrediensen
   (`get_ingredient`) og henter lovlige valg med `gap_options` (P&N-produktkategorier med tall, kildedyr
   eller utlånere for næring; kodens forslag er bare et startpunkt).
3. `fill_gap` med `taskId`, `claimToken`, `lookupKey` og en begrunnelse. Koden bekrefter uttaket, måler
   dekningen på nytt (et hull som er fylt i mellomtiden overskrives aldri), bygger tallene deterministisk
   fra snapshotet og lagrer dem med de samme vaktene som admin-godkjenningen (f.eks. aldri velferd for
   planter eller utenlandsk meieri). En `quality_check` bestilles før oppgaven leveres med valget i
   resultatet. Treffer et nytt forsøk et hull som alt er fylt, bestilles kontrollen likevel (idempotent).
4. Avvises valget, beholder agenten oppgaven og kan prøve et annet oppslag eller gi den fra seg med
   `release_task` (`blocked` hvis det trengs en faglig avklaring).

5. En kontrollør (rolle `kontroll`) tar ut `quality_check`-oppgaven og kaller `review_fill` med
   `approve` eller `reject` og en begrunnelse. `reject` fjerner fyllingen via samme vei som admin og
   legger hullet tilbake i køen som ny `fill_gap` med begrunnelsen, slik at neste forsøk velger annerledes.
   Den sletter bare når det som er lagret fortsatt er nøyaktig agentens fylling (samme oppslag og
   begrunnelse); er det endret eller lagt inn av andre, svarer den `changed_since_fill`, og en
   kontrolloppgave uten kjent valg avvises med `unknown_origin`. Da gis oppgaven fra seg med `blocked`.
   Med `block: true` (bare sammen med `reject`) legges hullet ikke ut på nytt: koden fjerner fyllingen på
   samme måte, men oppretter en **blokkert** `fill_gap` (`blockedReason: rejected_by_review`) med
   begrunnelsen. Bruk det når et nytt forsøk trolig gjør samme feil, eller spørsmålet trenger en faglig
   avgjørelse. Hullet venter da i avklaringskøen (se under). Står det allerede en ledig `fill_gap` på
   hullet, blokkeres den. Har en agent reservert hullet akkurat nå, avvises kallet med `fill_in_progress`
   før noe fjernes; gi da fra deg kontrolloppgaven (`not_attempted`) og prøv igjen senere.
   Tallene som er lagret nå, står i `get_ingredient`: `nutrition`, `price`, `environment` og `welfare`, de to
   siste med kilde, confidence og begrunnelse (kildedyret står i `welfare.classification`). `unavailable` betyr lesefeil, ikke at tallene mangler.
   `mass` viser vekten som gjør ts, ss, dl og stk om til gram, med kilde, porsjonsmål og om den er lest av en
   stedfortreder. Se der før du melder at en vekt mangler (#700).

**Miljø: `<kategori>+agb:<kode>`** (ADR 20261226-r8cf pkt. 7–9). Poore & Nemecek gir klima, areal, vann,
forsuring og overgjødsling, men ikke økotoksisitet. Velg kategorien fra `gap_options` og raden for samme vare
fra `environment_candidates`, for eksempel `Cheese+agb:19590` for mozzarella. Finnes ikke varen, bruk den
nærmeste og skriv i begrunnelsen at den er en stedfortreder. Kategorien alene avvises. Avskogingsrisikoen setter
koden selv; mangler rubrikken en regel, står det i oppsummeringen.

**Bare AGRIBALYSE** (ADR 0107 og 20261226-r8cf). Har Poore & Nemecek ingen forsvarlig kategori, søk
med `environment_candidates` på engelsk eller fransk («maple syrup», «miel») og bruk `lookupKey`
(`agb:<kode>`) i `fill_gap`. Bruk også AGRIBALYSE når den nærmeste beslektede ingrediensen alt gjør det, så
like varer måles likt. Tallene lagres med lavere sikkerhet (0,5). Sammenlign med nære rader før du velger:
ett tall som avviker mye, må vurderes og nevnes i begrunnelsen.

**Samme matvare eller stedfortreder.** `fill_gap` for næring krever `match`. Bruk `same_food` når matvaren er
samme råvare med samme bearbeiding, eventuelt under et annet navn. Ellers er den en stedfortreder (`proxy`),
for eksempel «Sirup» for lønnesirup. Koden setter sikkerheten: `same_food` beholder kildens, `proxy` får 60 %
av den og aldri over 0,4, og ingredienssiden sier hvilken matvare som er brukt. Er du i tvil, bruk `proxy`.
Kontrolløren ser valget i `payload.match`.

**Næring som datalån.** For næring er `lookupKey` id-en til en korpus-ingrediens med egne
Matvaretabellen-tall (`gap_options` gir `lenders` med id og navn). Koden lagrer et næringslån i
`ingredient_data_borrows` med nøyaktig de samme vaktene som datalånet på ingredienssiden (`storeDataBorrow`),
og tallene kopieres deterministisk fra utlånerens bevis i snapshotet i repoet; ingen ny kildedata hentes, så
det trengs ikke noe nytt DB-snapshot. Oppskriftsskåringen leser lånene fra databasen, så de virker uten
deploy. Låner ingrediensen alt næring, er hullet `agentCanFill: false`. Låner den bare vekt, avvises et
nytt lån (det ville erstattet vektlånet), men en matvare (`mvt:` eller `fdc:`) kan brukes. Velg bare en utlåner som er lik nok i
næringsinnhold; finnes ingen, gi fra deg oppgaven med `blocked` og forklar hvorfor (et ærlig hull er bedre
enn feil tall). En underkjenning fjerner lånet bare hvis det fortsatt er agentens (samme utlåner og
begrunnelse, ikke utvidet med vekt).

**Næring fra USDA** (ADR 20261229-364k). Bare når Matvaretabellen mangler matvaren og ingen stedfortreder der er
god nok. Søk først med flere ord i `nutrition_candidates`, så med `source: "usda"` og engelske ord («hot sauce»), og
gi `fdc:<id>` som `lookupKey` i `fill_gap`. `attempts` må si hva du søkte på i Matvaretabellen og hvorfor treffene
ikke passet. Velg helst en vanlig, uberiket vare, ikke en merkevare. Kontrolløren ser søkene i `payload.attempts`,
leter selv i Matvaretabellen og sammenligner tallene med kilden eller en varedeklarasjon. USDA brukes aldri til
vekt eller spiselig andel.

Fjerner en redaktør en automatisk klimaverdi eller pris på ingredienssiden, legges hullet ut på nytt som
`fill_gap` hvis det er åpent og agenter kan fylle det. `payload.rejected` har valget som ble fjernet og
eventuelt redaktørens kommentar, på samme form som ved en underkjenning.

Fyllingen lagres direkte og vises med en gang; det er en uttrykkelig beslutning for piloten (ADR 0177,
tillegg). Agenten produserer aldri tall selv; den tolker og velger, og alt spores i oppgaveresultatet og
hendelsesloggen.

## Pris (ADR 0179)

Pris fylles på samme måte, men valget er varer i Kassalapp i stedet for en fast liste:

1. `price_candidates` med ingrediens (id eller slug). Uten `query` søkes det på navnet, søkeordet
   gjeldende pris ble funnet med, og ingrediensens registrerte synonymer og søkeord (høyst seks ord per
   kall; `note` sier fra om resten). Med `query` søker du på dine egne ord: stavemåter, produktnavn og
   pakningsstørrelser. `searches` viser antall treff per ord, og `matchedTerms` hvilke ord som fant hver
   vare. Svaret har én kandidat per strekkode, og én per butikk for varer uten strekkode, med pakning, butikkene og
   prisene deres, kodens kr/kg (butikken i midten) og flagg for varer som ikke er vanlige hverdagsvarer
   (økologisk, barnemat, pris fra grossist …). Hverdagsvarer står først, varer med flagg sist. «Uvanlig kilopris» betyr at
   varen ligger mer enn 20 ganger over eller under de andre treffene, oftest fordi kilden har feil
   pakningsstørrelse. Varer der pakningsvekten strider mot navnet, eller prisen er en plassholder
   (nøyaktig 1000 kr), får ingen kr/kg, og `notConvertibleReason` sier hvorfor.
   Koden henter opptil 100 treff og søker i tillegg i varekategorien med samme navn når det finnes flere.
   `productsFound`, `moreInKassalapp` og `note` sier om lista er kuttet. `category` avgrenser til
   Kassalapps varekategorier (f.eks. «grønnsaker»), men mange varer mangler kategori og faller da ut.
   Varer uten pris vises ikke. `lookupCode` er koden varen velges med: strekkoden, ellers Kassalapps id og
   butikken (`5103@JOKER_NO`). `shortCode` er butikkens korte kode, bare til opplysning.
   `priceDate` er når Kassalapp sist så prisen. Butikker med pris over 90 dager teller ikke med i
   butikken i midten når en annen butikk har fersk pris. Er alle eldre, teller de inntil 90 dager eldre enn den nyeste. Har varen fersk pris i dagligvare, teller heller ikke grossister, restsalg og
   spesialbutikker (`storeType`). `notCountedReason` sier hvorfor en butikk ikke teller med. Flagget «ingen fersk pris i
   dagligvare» betyr at prisen er fra en annen type butikk: let etter en tilsvarende vare uten flagget
   ([ADR 20270101-vjbr](../adr/20270101-vjbr-dagligvarepris-foran-grossist-og-restsalg-i-prissoket.md)). Flagget «gammel pris» betyr at ingen butikk har
   fersk pris: let først etter en tilsvarende vare med ferskere pris. Finnes ingen, bruk varen likevel;
   koden justerer da prisen med SSBs prisindeks. En vare med «for gammel pris» (over tre år) kan ikke være
   hovedvare, og utelates fra «typisk spenn».
2. `fill_gap` (hull) eller `update_price` (ny versjon av en eksisterende pris) med `lookupKey` = 1–10
   varer skilt med komma, hver merket `:hel` eller `:renset`, f.eks.
   `2000403200005:hel,2000403100008:hel`. Den første er hovedvaren; resten er sammenlignbare hverdagsvarer
   som gir «typisk spenn». Koden henter varene på nytt og regner ut tallene; agenten oppgir aldri tall.
   `hel` betyr at noe i pakningens vekt vanligvis ikke spises (skall, stein, skrell, bein, stilk);
   `renset` at alt i pakningen kan spises. Koden deler da prisen på hele varer på spiselig andel fra
   Matvaretabellen ([ADR 20261226-v3f7](../adr/20261226-v3f7-pris-per-spiselig-kilo.md)). Skriv i
   begrunnelsen hva merket bygger på.
   Varer uten strekkode, som løsvekt, oppgis med `lookupCode`. Selges samme vare under flere koder, skill
   dem med `+`, f.eks. `5251@JOKER_NO+10265@SPAR_NO:hel`, så velges butikken i midten blant de ferske. Slå
   bare sammen samme slags vare, med høyst én kode per butikk; et oppslag har høyst ti koder. En vare med
   strekkode velges alltid med strekkoden. Kontrolløren sjekker merkene; `get_ingredient` viser dem i
   `price.lookupKey`, med prisen per spiselig kilo i `nokPerEdibleKg`.
   Oppgi ordet som fant varen i `searchTerm`, så neste oppdatering starter der.
   Mangler en butikk pakningsstørrelsen, brukes den andre butikker er enige om for samme strekkode
   (`weightSource: other_store`). Oppgir én rad avrent vekt, gjelder den for alle butikkene. Er butikkene klart
   uenige om vekten, ofte med og uten lake, avvises varen, og kandidaten viser begge vektene (ADR 0191). Velg da
   en annen vare. Svaret nevner butikker som ikke teller med, og hvorfor.
   Hermetikk i væske regnes uten væsken, med andelen i ingredienslisten når avrent vekt ikke er oppgitt. Mangler
   begge, avvises varen. Er ingrediensen ferdig kraft, regnes prisen av hvor mye kraft pakningen gir («Klar 4l»),
   aldri av vekten på terningene. `packageWeightNote` på kandidaten sier når dette gjelder
   ([ADR 20261228-zez8](../adr/20261228-zez8-pakningsvekten-er-den-maten-oppskriften-bruker.md)).
   `update_price` virker bare på ingredienser som har Kassalapp-pris (aldri over en redaktørs pris), og
   avvises med `review_pending` mens forrige prisendring for ingrediensen venter på kontroll.
   `price_candidates` er begrenset til 40 kall mot Kassalapp i minuttet (hvert søkeord bruker ett eller to, og
   hvert søk opptil ti oppslag på strekkode). Kandidater med `storesComplete: false` er bare regnet av
   søketreffene, så kiloprisen kan bli en annen når prisen lagres, og en vare uten kilopris kan likevel være brukbar.
   Er grensen nådd, sier svaret hvor mange sekunder du må vente.
3. Resultatet lagres som en ny, uforanderlig rad i `ingredient_price_snapshots` og vises straks.
   `review_fill` med `reject` trekker tilbake nettopp agentens versjon, slik at forrige versjon (eller den
   committede fila) gjelder igjen. En underkjent `update_price` legger ikke noe nytt hull i køen.

Priser som bør fornyes, står i `list_prices_to_renew` (eldste først, med grunn): eldre enn `olderThanDays`
(standard 90) hos kilden, uten lagret prisdato, eller valgt med den eldre metoden. Forny dem med `update_price`.

Butikkpriser over 90 døgn justeres med SSBs prisindeks og vises som «anslått»; priser over tre år brukes ikke
([ADR 20261226-8ene](../adr/20261226-8ene-gamle-butikkpriser-justeres-med-ssbs-prisindeks.md)). I
`get_ingredient` er `nokPerKg` alltid butikkprisen, `nokPerEdibleKg` prisen oppskriftene regner med (null når
butikkprisen er for gammel), og `ageNote` forklaringen. En ingrediens med for gammel pris er et prishull og kan
fylles med både `fill_gap` og `update_price`.

Krever `KASSALAPP_API_TOKEN` i nettappens miljø (Vercel). Uten den viser `list_gaps` prishull med
`agentCanFill: false`, og `price_candidates` svarer `unavailable`. Vann prises aldri (ADR 0139).

## Avklaringskøen (blokkerte oppgaver)

En oppgave blir blokkert når en agent gir den fra seg med `blocked` (`needs_clarification`), når den har
brukt opp forsøkene (`max_attempts`), eller når kontrolløren underkjenner og blokkerer en fylling
(`rejected_by_review`). En blokkert oppgave tas aldri ut, og hullet legges ikke i kø på nytt mens den står.

1. `list_blocked_tasks` (koordinator, kontroll, les) viser de blokkerte oppgavene med hvorfor de står
   (`why`), siste merknad og en eventuell underkjenning (`rejected`).
2. `answer_blocked_task` (bare koordinator) med `taskId` og et konkret `answer`. Svaret legges til i
   `payload.clarifications` (med hvem, når, forrige grunn og merknad), forsøkene nullstilles og oppgaven
   blir ledig igjen. Neste agent leser svaret i payload. Er oppgaven ikke blokkert lenger, svarer den
   `not_blocked`.

Kan svaret utledes forsvarlig av gjeldende regler, ADR-er eller vedtatt metode, svarer koordinatoren
selv med `answer_blocked_task` og nevner regelen eller vedtaket. Bare nye faglige prinsipper, normative
vekter og metodeendringer stilles som spørsmål til repo-eier (under), og svaret blir en regel (ADR 0182;
se «Mandat og godkjenning» i AGENTS.md).

## Spørsmål til repo-eier og regler

1. Sjekk først `list_clarifications` (standard: åpne; med `statuses: ["decided"]` gjeldende regler,
   filtrer på `ingredient` og/eller `dimension`). Finnes svaret alt, følg regelen og svar oppgaven med
   `answer_blocked_task`.
2. `raise_clarification` (koordinator eller kontroll): `title`, `question`, `background` (hva er prøvd,
   hvilke kilder finnes), `recommendation`, 2–4 `options` (`label` + `consequence`, dvs. regelen agentene
   følger ved det valget), `recommendedOption`, `scope` og `taskIds` (blokkerte oppgaver som venter).
   Skriv for en ikke-tekniker. `scope` har `ingredients` (bruk slug), `categories`, `dimensions` og/eller
   `taskKinds`; minst ett må være satt. Samme åpne tittel samler oppgavene i ett spørsmål.
   Velg det bredeste forsvarlige virkeområdet (for eksempel kategori + område for «tørket krydder,
   klima»), ikke bare ingrediensen som utløste spørsmålet: en avgjørelse skal gjelde alle lignende
   ingredienser, også nye (ADR 0190).
3. Repo-eier svarer i appen (Admin → «Spørsmål til deg», ett trykk) eller til koordinatoren, som
   registrerer svaret med `decide_clarification` (`chosenOption` og/eller `comment` med repo-eiers ord,
   `decidedBy` = hvem og hvor). Registrer bare svar repo-eier faktisk har gitt. `scope` kan bare snevres
   inn (ellers `scope_wider`), og en merknad kan være høyst 1400 tegn.
4. Svaret blir en gjeldende regel. Tilknyttede oppgaver som fortsatt er blokkert, blir ledige med svaret i
   `payload.clarifications`. Regelen følger med `claim_task`, `get_task` og `get_ingredient` (`rules`)
   der virkeområdet treffer; agentene skal følge den. En kontroll får de samme reglene som arbeidet den
   kontrollerer. `get_ingredient` viser ikke regler som bare er avgrenset til oppgavetyper.
5. `close_clarification` trekker et åpent spørsmål som ikke trengs lenger, eller avvikler en regel.

## «Ikke aktuelt» for hull

Hull der bidraget er null eller ubetydelig (klima for salt i spormengder, dyrevelferd eller pris for vann)
merkes «ikke aktuelt» i stedet for å stå åpne (ADR 0178). Når merkingen er godkjent, teller ingrediensen som
dekket med bidrag 0 i summene for energi, næring, klima og pris, og summen vises som fullstendig (#884).
For sauser og smakstilsetninger gjelder det næring bare opptil 1 ss (15 ml eller 15 g) per oppskrift; over
det vises næringen som ufullstendig (#890), og hullet står åpent i den oppskriften (#938): oppskriften er ikke
publiseringsklar, og `list_gaps` viser hullet som `fillable` med oppskriftene i `openInRecipes`, også når merkingen
er godkjent. Da må næringen fylles med `fill_gap`.
Skårene endres ikke. Merkingen kan derfor bare brukes når dette gjelder i alle oppskriftene ingrediensen
brukes i. At data mangler eller ikke finnes i kildene, er ikke grunn nok: da skal hullet stå åpent.

1. `list_gaps` gir hvert hull en `state`: `fillable` (fyll med `fill_gap`), `needs_human` (agenter kan
   ikke fylle; `whyNot` forklarer), `awaiting_review` (merket, venter på kontroll) og `not_applicable`
   (godkjent; vises bare med `states: ["not_applicable"]`). `counts` teller alle.
2. En kunnskapstråd merker et `needs_human`-hull med `mark_not_applicable` (`ingredient` = slug,
   `dimension`, `reason` `not_relevant` eller `negligible`, og en konkret `rationale`). Fyllbare hull
   avvises med `fillable`. Gjentatt merking er idempotent og beholder den første begrunnelsen.
3. Merkingen bestiller en `quality_check` med `payload.reviewWith = "review_not_applicable"`. En
   kontrollør avgjør den med `review_not_applicable` (`approve` eller `reject` og en begrunnelse).
   Forkast når vilkåret over ikke er oppfylt; `reject` fjerner merkingen. Er merkingen endret siden
   kontrollen ble bestilt, svarer den `changed_since_mark` og endrer ingenting; gi da fra deg oppgaven med
   `blocked`.


## Nye ingredienser (trinn B)

Nye ingrediensutkast fra pipelinen avgjøres i agentkøen (ADR 0180).
Dedup håndheves i kode; ingenting lagres før en uavhengig kontrollør har godkjent.

1. `enqueue_new_ingredient_tasks` (koordinator) legger utkast uten beslutning inn som
   `review_ingredient`-oppgaver. Idempotent; utkast som venter på kontroll hoppes over. Handlingen
   overfører først nye ingredienser fra siste sammenslåtte kjøring til databasen
   (ADR 20261226-gh79); `fromPipeline` i svaret viser hvilke. Er `fromPipeline.remaining` over 0, kall
   den igjen. Kall den når kjørings-PR-en er rullet ut.
2. En kunnskapstråd tar oppgaven (`claim_task` med `kinds: ["review_ingredient"]`) og ser på
   `new_ingredient_candidates` (`ingredient` = slug eller id fra payload): `exactMatches` (samme navn,
   da er `create_new` ulovlig), `nearMatches` (rangerte nære treff, til vurdering), `createNewAllowed` og
   `canBeTarget` per kandidat. Nære treff bygger på navn, felles orddel («chiliflak»/«chilipulver») og hva
   Matvaretabellen kaller matvaren (lasagneplater er «Pasta, naturell, tørr»); `why` sier hvilken. Rene
   synonymer fanges ikke, så søk videre med `search` og `nutrition_candidates`.
3. Avgjør med `decide_new_ingredient`: `choice` `merge` (med `target`), `alias` (med `target`, og
   eventuelt `alias`; standard er utkastets navn) eller `create_new`, og en `rationale`. Har utkastet feil
   kategori eller «annet», oppgi riktig `category` sammen med `create_new`. Avvist valg
   (`duplicate_exists`, `duplicate_pending`, `invalid_target`, `alias_known`, `alias_taken`,
   `invalid_category`): du beholder
   oppgaven og kan velge annerledes. Usikker, eller ikke en ekte ingrediens: `release_task` med `blocked`
   og en forklaring; oppgaven havner i avklaringskøen.
4. Valget blir en `quality_check` med `payload.reviewWith = "review_new_ingredient"`. Kontrolløren
   avgjør med `review_new_ingredient` (`approve`/`reject`, `reason`, eventuelt `block: true`). `approve`
   kjører dedup på nytt og lagrer beslutningen i `ingredient_review_decisions` og aliaset i
   `ingredient_aliases`. En foreslått kategori (`payload.proposedCategory`) lagres samtidig, men
   overskriver aldri en redaktørs valg (`categoryStored: false`). Er utkastet allerede avgjort, svarer den
   `already_decided` og endrer ingenting. `reject` legger utkastet tilbake i køen med begrunnelsen.
5. Neste oppskriftskjøring tar beslutningene i bruk i fil-køen (`pnpm pipeline resume-held-back`).
6. En ny ingrediens får hullene sine (næring, klima, dyrevelferd, pris) i køen som andre
   (`enqueue_gap_tasks`). Oppskrifter som var holdt tilbake, tas med i neste `request_recipe_reruns` når
   næringen er fylt eller avklart som «ikke aktuelt» (`dataComplete` i svaret, ADR 20261226-z9zq).
7. Når oppskriften er på `main`, får ingrediensen egenskaper for praktiske mengder i `data/quantities/`
   ([slik gjøres det](../product/praktiske-mengder.md#legge-til-en-ny-oppskrift)). Det går ikke gjennom køen.

## Andre navn på ingredienser

En ingrediens kan ha to slags andre navn (ADR 20261226-zbfb), og `get_ingredient` viser dem hver for seg:

- **Synonym** (`aliases`): et annet navn på nøyaktig samme ingrediens, som «cayennepepper» for
  kajennepepper. Brukes i `search`, i prissøket og når nye ingredienser kobles til eksisterende.
- **Søkeord** (`searchTerms`): et ord som bare finner egnede varer i butikkene, som «rødvinseddik» for
  vineddik. Brukes bare i `price_candidates`. Er du i tvil, velg søkeord.

Navnene legges inn med en gjennomgått migrasjon. Finner du et ord som mangler, skriv det i saken om
prissøket med ingrediensen, varen ordet fant, og om det er synonym eller søkeord.

## Spørsmål på oppskrifter (trinn C)

Problemer pipelinen fant i oppskrifter som venter på vurdering (uklar mengde, valgfri ingrediens, ubrukt
utstyr, feilplassert steg …) løses i agentkøen i stedet for i `/admin/pipeline/[id]` (ADR 0181).
Ingenting lagres før en uavhengig kontrollør har godkjent.

1. `list_recipe_issues` viser åpne problemer med lovlige handlinger (`allowedActions`). Datahull
   (miljø, pris, dyrevelferd, næring) står ikke her; de fylles med `fill_gap`.
2. `enqueue_recipe_issue_tasks` (koordinator) legger dem inn som `resolve_recipe_issue`-oppgaver
   (`subjectId` = kandidat, `subjectDetail` = problemets id). Blokkerende problemer får prioritet 10.
   En blokkert oppgave åpnes igjen når linjen har fått vekt. Er problemet ikke åpent lenger (avgjort, kjørt på
   nytt eller hentet på nytt fra kilden), avbrytes oppgaven, med mindre en agent har reservert den.
3. En kunnskapstråd tar oppgaven (`claim_task` med `kinds: ["resolve_recipe_issue"]`), leser
   `get_recipe_issue` (hele oppskriften med linjeposisjoner, utstyr og steg) og foreslår med
   `resolve_recipe_issue`: `resolution` er én av `set_quantity` (`displayQuantity`, `displayUnit`
   g/ml/ts/ss/stk, valgfri `note`), `remove`, `edit_steps` (`steps`, valgfri `equipment`),
   `choose_match` (`matchedIngredientId`; velg linjens egen ingrediens for å bekrefte at en usikker
   kobling er riktig, og ta med `variety` når kilden navngir en sort ingrediensen ikke har i navnet, f.eks.
   `serrano`), `add_ingredient` (bare for `missing_ingredient`: `ingredientId`, `section`, `sourceText` =
   kildens ord ordrett, `displayQuantity`, `displayUnit`, `countedUnit` når kilden teller
   fedd, skiver eller pakninger, valgfri `note` og `cookingFat`; sier kilden at maten stekes, men ikke i hva,
   siteres de ordene, og fettet er et nøytralt fett som ikke alt står i samme del;
   ADR 20261226-csfr), `link_subrecipe` (`subRecipeId`), `dismiss`, `requeue`,
   `set_edible_weight` (bare for `uncertain_edible_weight`, ADR 20261228-7bss: `lookupKey` = `mvt:<kode>` for
   matvaren med samme stykningsdel når vekten er med bein eller skall, strekkoden til en vanlig norsk butikkvare av
   samme slag når vekten er med væsken i boksen (#910), eller `allEdible: true` når alt spises;
   er linjen vann (`cookingWater`, #1121): `pouredOff: true` når kokevannet helles av, `allEdible: true` når det blir igjen;
   `nutrition_candidates` viser andelen i `ediblePercent`),
   `set_coating` (bare for `uncertain_coating`, ADR 20261228-v9z5: linjenumrene for maten som paneres
   (`coated`), melet (`flour`), det som er blandet i melet (`mixedInFlour`), strøet (`crumbs`) og det som er blandet
   i strøet, også olje (`mixedInCrumbs`, #919), eller
   `notCoating: true`. Koden regner ut hvor mye som fester seg. For fisk kreves en avgjort regel med
   `grants: ["coating_adherence"]`, ellers `no_rule`; for annen mat teller alt),
   `correct_from_source` (bare for `source_deviation`, et avvik Dev har registrert, ADR 20261228-8nc8: `note`,
   `displayQuantity` med `displayUnit`, og/eller `steps`, samlet i ett forslag. Tallene må følge av kildens ord i
   problemets `context.sourceText`, ellers `not_in_source`)
   `set_quantity` med `measuredAs` (`cooked` eller `dry`) og linjens mengde uendret for `uncertain_cooked_amount`: ris
   eller pasta som kan være målt før eller etter koking (#932), ellers `measured_form_required`,
   eller `set_servings` (`servings`), pluss en `rationale`. Mengden må stå i oppskriftens tekst for linjen (mengden linjen har, notatet
   eller problemets kontekst); ellers avvises den med `quantity_not_in_source`, og oppgaven skal gis fra
   seg som `blocked` (et anslag er et menneskelig valg). Et problem av typen `missing_weight` (linjen har
   en mengde, men ingen vekt, f.eks. «1 pakke spinat») krever en mengde som gir vekt, ellers
   `weight_still_missing` (ADR 0190 pkt. 10). Sier kilden bare «1 pakke» eller «1 boks», foreslås
   linjens mengde uendret, og koden henter vekten av butikkvaren prisen bygger på (ADR 0184 pkt. 12);
   mangler prisen, fylles den først. Det samme gjelder «1 bunt», «1 brød» og andre hele salgsenheter
   (pkt. 14): legg ved `wholeItem` med `lookupKey` når prisvaren er en annen type enn kilden beskriver, og
   `countedUnit` når linjen mangler enheten. Hele kyllingfileter uten vekt foreslås også med linjens mengde
   uendret når en regel har `chicken_fillet_weight`; koden henter vekten per filet fra Matvaretabellen. Urter oppgitt i
   blader trenger ikke vekt når en regel har `herb_leaves_without_weight`: foreslå `requeue`. Salat som tilbehør uten
   mengde regnes ut per person når en regel har `side_salad_portion` (alle tre: ADR 0184 pkt. 19). Det samme gjelder
   kokebanan og svarte bønner ved siden av retten med `side_vegetable_portion` (50 g per person), og timiankvister og
   safrantråder trenger ikke vekt når en regel har `counted_spice_without_weight`: foreslå `requeue` (pkt. 20). Mangler ingrediensen vekt per volum eller stykk (`mass` i
   `get_ingredient`), kan den lånes fra en matvare i Matvaretabellen med samme form og oppdeling (pkt. 15):
   finn den med `nutrition_candidates` (`portions` viser målene), kall `propose_borrowed_weight` med
   `ingredient`, `measure` (`volume`, `piece` for et helt stykk eller `slice` for en skive; ikke andre deler som fedd), `lookupKey` (`mvt:<kode>`) og `rationale`, og gi
   oppgaven for linjen fra deg som `blocked`. Kontrolløren tar `quality_check`-oppgaven og svarer med
   `review_borrowed_weight` (`approve`/`reject`). Etter godkjenning åpner `enqueue_recipe_issue_tasks`
   oppgaven for linjen igjen. Er «ingrediensen» en egen rett vi har en publisert oppskrift på
   («2 ss pico de gallo»), brukes `link_subrecipe` med `subRecipeId`: koden regner ut vekten fra oppskriften, og
   råvarene teller i skårene (ADR 0120/0121). Mangler noe i den oppskriften vekt, løses det der først. Er den
   holdt tilbake, kan den kobles, men retten kan ikke gjøres synlig før den er klar (ADR 0157).
   Mel eller strø uten mengde, som fisk vendes i, regner koden ut av det som fester seg når en regel har
   `coating_adherence` (#1125): legg ved `coatedFish` med `positions` (linjene med fisken), og `overFlour: true` på
   strøet når fisken vendes i mel først.
   Smør og olje til steking i panne, i eggerøre eller på brød regner koden
   ut når kilden ikke oppgir mengden: legg ved `cookingFat` med `use` (`pan_frying`, `scrambled_eggs` eller
   `bread_spread`) og `positions` (linjene som stekes i fettet eller smøres, ikke fyll og pålegg som strøs
   på, brettes inn eller tilsettes etterpå); `not_derived_quantity` oppgir tallet
   (ADR 0184 pkt. 13). Olje som helles over brød, regnes ut på samme måte med `use: "bread_drizzle"` og
   brødet i `positions` (pkt. 16). Olje som dryppes over en salat eller en annen ferdig rett, er 5 g per
   porsjon: `use: "dish_drizzle"` uten `positions` (pkt. 17). Slik olje godtas ikke uten mengde. Olje eller
   smør som smøres på eller blandes med mat som stekes i ovnen, regnes som i panne med `use: "oven_baking"`,
   men krever en regel med `oven_fat_estimate` (pkt. 18). Er maten panert, tas også melet, strøet og
   det som er blandet i dem, med i `positions`; koden regner bare det som fester seg. Olje blandet i strøet er
   ikke stekefett, så olje dryppet over regnes i tillegg. Olje til frityr regner koden ut fra opptaket i retten eller nærmeste lignende rett
   (`FRYING_OIL_UPTAKE_STUDIES`); mangler tallet for retten, gis oppgaven fra seg som `blocked` med et Issue
   til Dev med kilde og regnestykke per 100 g rå vekt (ADR 0184 pkt. 11). Blokkerende
   problemer kan ikke avvises. `set_servings` brukes når kilden ikke oppgir antall porsjoner
   (`missing_servings`, #674): agenten anslår antallet ut fra retten og `recipe.servingsBasis` (hele
   rettens vekt og energi), og kontrolløren gjør sitt eget anslag før godkjenning. Leseren ser
   «ca. 4 porsjoner (anslått)». Oppgir kilden et intervall («6–8»), regner koden ut antallet, og
   `recipe.servingsRange` viser intervallet: da skal det ikke anslås. Linjer med `gramPerServing`
   (én standardporsjon per person) regnes om av koden til det nye antallet. `set_portions` brukes for
   `unreviewed_portions` (ADR 20270101-h4x4): standardporsjonen er ikke vurdert, eller har et nytt avvik. Problemet
   kommer i køen når de andre problemene i oppskriften er avgjort, og `recipe.portionBasis` viser kildens ord og energien
   med beslutningene regnet inn. Kildens antall beholdes når porsjonen er innenfor
   [referansene](../scoring/portion-reference-1.0.0.md), ellers velges det nærmeste som er det. Koden avviser et antall som
   ikke følger regelen, og avvik som ikke er godtatt ved navn. Koden viser hva løsningen gjør med oppskriften (samme forhåndsvisning som
   admin) og avviser en løsning som ikke ville endret noe (`not_applied`). Usikker: `release_task` med
   `blocked`.
4. Forslaget blir en `quality_check` med `payload.reviewWith = "review_recipe_issue"` og forhåndsvisningen
   i `payload.preview`. Kontrolløren avgjør med `review_recipe_issue` (`approve`/`reject`, `reason`,
   eventuelt `block: true`). Er oppskriften eller de lagrede løsningene for den endret siden forslaget
   (fingeravtrykket i `payload.fingerprint`), svarer `approve` med `verdict: "stale"`, lagrer ingenting og
   legger problemet tilbake i køen. Ellers lagrer `approve` løsningen i `review_resolutions` (samme tabell som admin,
   bare hvis problemet ikke er avgjort fra før: ellers `already_resolved` eller `not_open`), skriver
   revisjonsloggen. `reject` legger problemet tilbake i køen.
5. Når runden er ferdig, ber koordinatoren om ÉN samlet kjøring med `request_recipe_reruns` (alle
   oppskrifter med godkjente løsninger som ikke er tatt i bruk). Ikke kall den per løsning: hver kjøring
   blir en egen PR. Oppskrifter med en kjøring som ikke er ferdig, er låst til kjørings-PR-en er merget
   (eller i 12 timer): de kommer ikke med (`runningRecipes`), problemene deres vises ikke i køen, og en
   godkjenning imens lagres ikke (`stale`, `rerun_in_progress`). Kjøringen
   (`apply-review-issues` og pipelinen) tar løsningene i bruk og kjører oppskriftene gjennom gaten.

**Kildesiden er endret (#786, ADR 20261226-n31x).** Koordinatoren bestiller ny henting med `request_recipe_reruns`
og `refetchSource: { candidateIds }` (høyst ti). Oppskriften leses på nytt fra siden med samme id og går gjennom
hele kontrollen. Svarer handlingen `not_refetchable`, står grunnen i meldingen: ukjent eller forkastet
oppskrift, en kilde crawleren ikke kan hente, eller en redaktørendring som må fjernes først, eller en
beslutning om oppskriften som en vanlig kjøring må ta i bruk først. Tidligere løsninger
og beslutninger på oppskriften gjelder ikke lenger, så nye spørsmål må avgjøres på nytt. Er siden uendret, endres
ingenting, med mindre `codeFixPullRequest` er oppgitt i `refetchSource`: PR-en som rettet en feil i koden som leser
kilden (#862). Da leses oppskriften på nytt uansett. Dagens versjon på nettstedet står til en redaktør gjør den nye synlig.

**Eieren har svart på en egen oppskrift (#978, ADR 20261229-tgz1).** Svaret skal ikke løses i køen. Det legges inn i
kildeteksten, og den samme `refetchSource` tar det i bruk. Slik gjøres det: [egne oppskrifter](egne-oppskrifter.md).

**Bare nye steg (ADR 20261229-st09).** `stepsOnly: { candidateIds }` i `request_recipe_reruns` skriver fremgangsmåten og
utstyret på nytt uten ny skåring, gjerne fra et ferdig utkast. Slik gjøres det: [stegutkast](stegutkast.md).

## Oppskrifter til vurdering (trinn D)

ADR 0187. Gjelder oppskrifter i `needs_review` og tilbakeholdte (`blocked_on_ingredients`).
Agentene kan bare foreslå å **forkaste**; publisering skjer bare når en ny kjøring består gaten.

1. Koordinatoren: `enqueue_recipe_decision_tasks` (bare oppskrifter uten beslutning, uten pågående
   kjøring, uten problemer trinn C kan løse, og ikke beholdt (`keep`) på de samme filene).
   `list_recipe_decisions` viser alle, med `readyForDecision`, `keptUnchanged` og `awaitingReview`.
2. Kunnskap: `claim_task` (`review_recipe`) → `get_recipe_decision` → `propose_recipe_decision` med
   `keep` eller `reject` + fast grunn (`no_quantities`, `duplicate` med `duplicateOfRecipeId`,
   `not_a_recipe`, `source_unusable`, `unsuitable`). Koden sjekker «ingen mengder» og duplikat.
   Bør oppskriften publiseres tross gaten: `raise_clarification`, ikke en beslutning.
3. Kontroll: `claim_task` (`quality_check`, `reviewWith: review_recipe_decision`) →
   `review_recipe_decision` (`approve` lagrer forkastingen i `recipe_review_decisions` hvis ingen
   beslutning finnes og oppskriften er uendret; `reject`/`block` legger den tilbake).
4. Koordinatoren: én `request_recipe_reruns` etter runden. Utføreren kjører `apply-recipe-reviews`,
   som forkaster oppskriften og arkiverer den.

## Opplysninger om retter til menyene

Tid, vanskelighet, hovedråvare, kjøkken og rester (`RecipeMenuFacts`, ADR 20270101-jzmf). Alt er anslag, og nettstedet viser bare
det en kontrollør har godkjent.

1. `list_recipe_menu_facts` viser tilstanden for alle publiserte oppskrifter: `missing`, `outdated` (oppskriften er endret siden),
   `awaiting_review` eller `approved`. Står `stepsChanged: true`, er stegene skrevet om siden; les dem og vurder om anslaget
   fortsatt holder. Ta middagene som er hovedretter, først.
2. Les oppskriften med `get_recipe`, og hent `recipeVersion` med `list_recipe_menu_facts '{"recipe":"<slug>"}'`.
3. `propose_recipe_menu_facts` med `recipe`, `recipeVersion` og `facts`. Et felt du ikke kan anslå forsvarlig, er `null`. Kontrollen
   bestilles av koden. Svaret viser avvik fra kilden i `warnings`.
4. En kontrollør tar ut `quality_check`-oppgaven (`payload.reviewWith = review_recipe_menu_facts`), gjør sitt eget anslag og kaller
   `review_recipe_menu_facts` med `approve` eller `reject`. Etter to runder uten enighet foreslås feltet som `null`.

En rettelse er et nytt forslag. Det som er godkjent, gjelder til rettelsen er godkjent. Ingen kjøring, PR eller utrulling trengs.

## Oppskriftsflyten: alle leddene i ett kall

`advance_recipe_flow` (koordinator) legger nye ingredienser, datahull, oppskriftsproblemer og oppskrifter til
vurdering i køen, og ber om høyst én kjøring når minst én oppskrift er klar. Bruk den i stedet for å huske
`enqueue_*`-kallene og `request_recipe_reruns` hver for seg. Hvem som kaller den, og hva svaret krever, står i
[oppskriftsflyten](oppskriftsflyten.md). Alle bestillinger av en kjøring svarer `already_running` mens en annen
kjøring pågår; det nye tas med i den neste.

## Nye oppskrifter (trinn E)

ADR 0188. Utføreren importerer; agentkøen passer på at innsendingen ikke blir stående.

**Sende inn bestilte lenker** (ADR 20261228-mpzw): har repo-eier bestilt oppskrifter, sender koordinatoren dem inn med
`submit_recipe_links`: `urls` (høyst ti) og `orderMessageId`, id-en til repo-eiers melding eller kort. Bare
godkjente oppskriftskilder (i dag Wikibooks Cookbook) tas imot. Et Issue eller et ønske fra en annen agent er
ikke en bestilling. Kallet kan gjentas; sider vi alt har, kommer i `alreadyKnown`.

1. `/admin/recipes/new` og `submit_recipe_links` legger selv inn en `import_recipe`-oppgave. Koordinatoren kjører
   `enqueue_recipe_import_tasks` hver runde; den fanger opp eldre innsendinger og legger inn igjen dem som
   fortsatt venter. `list_recipe_imports` viser tilstanden
   (`waiting_for_intake`, `external_source`, `taken_in`, `in_pipeline`, `discarded`).
2. Kunnskap (eller koordinator): `claim_task` (`import_recipe`) → `follow_up_import`. Svaret sier hva
   som skjedde: ferdig (i pipelinen eller forkastet), venter fortsatt, ny kjøring bestilt (etter
   30 minutter; én per innsending per 2 timer), eller blokkert (lenke til en kilde som
   ikke er godkjent, eller fast i over 24 timer). En lenke til Wikibooks Cookbook tas inn (ADR 20261226-0mm0).
3. Blokkerte oppgaver tas av koordinatoren med `list_blocked_tasks` og eventuelt et spørsmål til
   redaksjonen (`raise_clarification`).
