# ADR 0177: Agent-API (CLI + MCP) og agentkø i Supabase som arbeidsform for kunnskapsarbeid

- Status: Akseptert
- Dato: 2026-12-08
- Relaterte: [moderniseringsplanen](../plans/modernisering-2026-12.md),
  [kartlegging 2026-12](../architecture/kartlegging-2026-12.md), ADR 0053 (Routine + fil-håndtrykk),
  ADR 0102/0103 (review-issues), ADR 0141–0143 (web leser oppskrifter live), ADR 0147 (fyll hull),
  ADR 0155/0158 (hendelsestrigget Routine), ADR 0156/0157 (fil-kø vs. projeksjon).

## Kontekst

Kartleggingen viser at dagens arbeidsform gir svært lav gjennomstrømning og mye menneskelig drift:
ti Routine-kjøringer i juli ga tre live oppskrifter, og flere av dem var omkjøringer av samme oppskrift
for å få inn små rettelser (Gresk salat fire ganger). Årsakene er strukturelle, ikke enkeltfeil:

1. **To sannheter.** Innholdsbeslutninger ligger dels i git (fil-køen `data/pipeline/`, utvalgsfiler i
   `packages/*/src/fixtures/acquired-*.json`, `*.generated.json`) og dels i Supabase (oppskrifter,
   næringsbevis, overlegg, admins beslutninger). Hver endring krever PR → merge → seed før den er live,
   og admin-flaten leser fil-køen slik den var ved bygging.
2. **Sekvensiell agentkjøring.** Én Routine tømmer alle køer i ett løp via fil-håndtrykk, uten
   reservasjon, uten parallellitet og uten mulighet til å prøve en annen fremgangsmåte enn den ene
   prompten.
3. **Mennesket som kø-operatør.** Alt agenten ikke klarer i første forsøk blir et review-kort til
   repo-eier.

Samtidig har vi et sterkt fundament som skal bevares: Zod-domenet, repository-laget, deterministiske
bevislag, versjonerte formler og publiseringsgaten.

## Beslutning

1. **Supabase er eneste sannhet for innholdsbeslutninger og arbeidsstatus.** Git beholder kode,
   versjonerte kildesnapshots (Matvaretabellen, P&N, FAO, SSB m.fl.) og fil-køen som frosset historikk
   og testfixturer. Nye innholdsbeslutninger (oppskrifter, kilderad-valg, kildedyr, datalån,
   produktkoblinger) skrives til databasen, etter mønsteret «DB vinner over seed» som allerede finnes for
   kildedyr og datalån. Ordinære innholdsleveranser trenger ingen PR.

   Dette gjelder også **nyinnhentede kildedata**. I dag skriver `acquire-gaps`/`gap-fill` nye
   kilderader til git-fixturer, og `impact` (`pooreNemecek.ts`) og `public-data`
   (`kassalapp/priceList.ts`, `ingredientMap.ts`) leser utvalget statisk fra git. Fremover lagres nye
   kildedata som uforanderlige, versjonerte snapshot-rader i databasen med full kildemetadata
   (eksisterende `source_snapshots`/`evidence_items` der de passer), og skåringen leser utvalg og
   kilderader fra databasen med de committede fixturene som fallback («DB vinner»). Før denne
   leseveien er bygd for en dimensjon, er påstanden «synlig uten PR/deploy» **ikke** oppfylt for den
   dimensjonen; da går den fortsatt via dagens løype. Omleggingen gjøres dimensjon for dimensjon,
   med tester som viser at skårene er uendret for eksisterende data.
2. **Én handlingsliste, to innganger.** Agentenes grensesnitt mot innholdet er én tjenestekjerne
   (`packages/agent-api`) med en lukket handlingsliste: ett Zod-skjema per handling (ukjente felt
   avvises), og handlere som er tynne omslag rundt eksisterende kode (repository, domeneskjemaer,
   deterministiske innhentere, skåring, publiseringsgate). Ingen fri SQL, ingen tall fra modellen,
   ingen publisering utenom gaten. Kjernen eksponeres først som et HTTP-endepunkt i web-appen på Vercel
   (`/api/agent`) med en CLI (`pnpm agent kall <handling> '<json>'`) som Claude Code-trådene bruker, og
   deretter som MCP (`/api/mcp`) med de samme handlingene for klienter som trenger en connector.
   Dette er mønsteret som er bevist å virke fra Claude Code Projects i Nanomol; ingen av referanse-
   prosjektene bruker `.mcp.json`. Databasehemmeligheten blir på Vercel; trådene har bare en agentnøkkel.
   Nøkkelen lagres kun som hash, og **rollen følger nøkkelen**, aldri en parameter.
3. **Agentkø med leie (Antidep-mønsteret).** En tabell for agentoppgaver (oppgave-ID, type, gjenstand,
   status, ansvarlig nøkkel/tråd, leie med utløp, forsøk, avhengigheter, resultat, feil) erstatter fil-
   køen og de separate admin-køene som arbeidsliste. Uttak skjer i databasen med `FOR UPDATE SKIP
   LOCKED`, standard leie 15 minutter; håndtaket byttes ved hvert uttak. Frigivelse har lukkede grunner
   (`blocked`, `could_not_complete`, `out_of_time`). En unik nøkkel på aktiv gjenstand hindrer at to
   tråder jobber med samme oppskrift/ingrediens samtidig. Alle skrivekall er idempotente (`clientId`;
   gjentak gir «allerede lagret»), og innlevering går gjennom samme valideringsvei som eksisterende
   import.
4. **Revisjonslogg og avklaringskø.** Hver handling logges i en append-only hendelsestabell (aktør,
   handling, gjenstand, utfall – aldri nøkler). Skriveoperasjoner logger i tillegg begrunnelse, før/etter
   og kilde. Spørsmål som krever repo-eiers faglige/normative vurdering registreres i en
   avklaringskø; svaret lagres som en avgrenset, gjenbrukbar regel med virkeområde.
5. **Selvstendig skjønn innen faste porter.** Agenten velger fremgangsmåte selv (alternative søk,
   synonymer, andre godkjente kilder, datalån etter gjeldende metode) og forsøker på nytt. Portene er
   uendret: kildepolicy, Zod-validering, deterministiske tall (prinsipp 9), mengde-kryssjekk,
   confidence og publiseringsgate. Mislykkede forsøk logges, slik at neste tråd ikke gjentar dem.
6. **Tilgang trappes opp.** Trinn 1: kun lesing. Trinn 2: forslag og oppgaver (ingen publisering).
   Trinn 3: publisering gjennom gaten etter verifisert pilot. Agenter i prosjekttrådene skal ikke skrive
   innhold via Supabase-connectoren; den brukes bare til lesing og feilsøking i Dev.
7. **Overgang uten brudd.** Routinen «Agent-kjøring (etisk-mat)» og admin-flatene virker uendret til
   piloten er verifisert. Deretter oppretter admin-innsending en agentoppgave i stedet for å trigge
   Routinen, og avviklingen skjer trinnvis etter planen.

## Konsekvenser

- Repo-eier blir produkteier og faglig beslutningstaker; agentene eier køen.
- Rettelser blir synlige med en gang de har passert validering og gate, uten PR og deploy.
- Ett nytt vedlikeholdsansvar: `packages/agent-api`. Den skal ikke duplisere domenelogikk; logikk som i dag
  bare finnes i `apps/web/src/data` (dekning/hull, visningsmodeller) flyttes til en pakke når et
  verktøy trenger den.
- Én database for app og agenter krever verifisert sikkerhetskopi og gjenoppretting før trinn 3.

## Tillegg 2026-12-08: MCP først for Claude Code Projects

Kartleggingen av miljøene viste at prosjekttrådene kjører i et miljø uten nettverkstilgang til
appens domene, mens connectorer (MCP) nås uavhengig av miljøets nettverksregler. MCP-inngangen
(`/api/mcp`, med nøkkelen enten som Bearer eller i adressen for egendefinerte connectorer) er derfor
den anbefalte veien fra Projects; CLI-en beholdes for miljøer med nettverkstilgang. Begge går gjennom
samme `dispatch` og samme handlingsliste.

## Tillegg 2026-12-08: «Fyll hull» skriver direkte i piloten

Pkt. 6 sier at trinn 2 ikke publiserer. «Fyll hull» for klima/miljø og dyrevelferd er et bevisst og
avgrenset unntak: `fill_gap` lagrer verdien direkte i de samme tabellene som admin-godkjenningen, så den
vises med en gang. Begrunnelse:

- Siden er stengt for andre enn admin (ADR 0166), så ingen utenforstående ser verdien før piloten er vurdert.
- Det gjelder bare tomme hull. Dekningen måles på nytt rett før lagring, og eksisterende data overskrives aldri.
- Tallene bygges deterministisk fra versjonerte snapshots i repoet; agenten velger bare oppslaget.
- Hver fylling får en uavhengig kontrolloppgave bestilt før oppgaven leveres. Kontrolløren kan
  underkjenne med `review_fill`, som fjerner fyllingen via samme vei som admin og legger hullet tilbake i
  køen med begrunnelsen.

Unntaket gjelder ikke oppskrifter, publiseringsstatus eller andre dimensjoner. Det revurderes før siden
åpnes igjen.

**Utvidet 2026-12-09 til næring som datalån.** Et næringshull fylles ved at agenten velger en
korpus-ingrediens å låne næringsinnhold fra (ADR 0130/0131); lånet lagres i den samme DB-tabellen og med
de samme vaktene som admin-datalånet, og tallene kopieres deterministisk fra Matvaretabellen-snapshotet i
repoet. Ingen ny kildedata hentes, så kravet om DB-snapshot for nyinnhentede kildedata (pkt. 1) utløses
ikke; oppskriftsskåringen leser allerede lånene fra databasen («DB vinner»). Et eksisterende lån
overskrives aldri av en agent. Næring for en matvare som ikke finnes i korpuset (ny innhenting fra
Matvaretabellen) er fortsatt utenfor unntaket til den lagres som DB-snapshot.

## Tillegg 2026-12-09: Avklaringskø, del 1

Første del av pkt. 4: blokkerte oppgaver får en vei tilbake. Koordinatoren lister dem
(`list_blocked_tasks`) og svarer (`answer_blocked_task`); svaret legges til i oppgavens
`payload.clarifications`, forsøkene nullstilles og oppgaven blir ledig igjen. Bare rollen `koordinator`
kan svare, og det håndheves i databasefunksjonen. Kontrolløren kan i tillegg underkjenne og blokkere
(`review_fill` med `block`): fyllingen fjernes som ved vanlig underkjenning, men hullet får en blokkert
`fill_gap` med begrunnelsen i stedet for å legges ut på nytt, så samme feil ikke gjentas. Gjenbrukbare
regler med virkeområde kommer i en senere del. Faglige/normative spørsmål avgjøres fortsatt av repo-eier.

## Tillegg 2026-12-09: Avklaringskø, del 2

Spørsmål til repo-eier og svar som gjenbrukbare regler med virkeområde er beskrevet i ADR 0182.

## Tillegg 2026-12-26: Egen rolle for bilder fra ChatGPT

Repo-eier bestilte et avgrenset forsøk med overføring av bildefiler fra ChatGPT. ChatGPT får en egen nøkkel med
rollen `bilder`, som bare har handlingen `test_image_upload`: ingen lesing av innhold, ingen kø og ingen lagring.
Køfunksjonene i databasen kjenner ikke rollen og avviser nøkkelen. Handlinger kan nå oppgi MCP-metadata og et
strukturert svar (`mcp` i handlingslista), og hva hendelsesloggen skal ha med (`auditDetail`). Mekanisme, kilder og
resultater: [chatgpt-bildeoverforing.md](../architecture/chatgpt-bildeoverforing.md).

Testverktøyet og nøkkelen er senere erstattet av private bildeforslag og innlogging, se
[ADR 20261226-jks2](20261226-jks2-bilder-fra-chatgpt-som-private-forslag-med-innlogging.md).

## Bevisst ikke kopiert fra referanseprosjektene

Git-gren-håndtrykk som kø (tregt og skjørt, slik dagens fil-håndtrykk også er), flerarkitekt-
maskineri for etiketter/assignee, ChatGPT som kontrollør og én app per agentledd. Se
[referanser-nanomol-antidep-2026-12.md](../architecture/referanser-nanomol-antidep-2026-12.md) for belegg.

## Åpne punkter

- Når agentnøkler utstedes er det en ny fullmakt: repo-eier godkjenner første utstedelse.
- Egen databaserolle eller token-autentiserte databasefunksjoner (Antidep) i stedet for service-role
  bak endepunktet, når skrivehandlingene kommer.
