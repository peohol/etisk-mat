# Foreløpig plan for gjenopptakelse og modernisering av Etisk mat

**Dato:** 2026-12-08. **Status:** Fase 1 (kartlegging) er gjennomført; retningen for agentarbeidet er vedtatt i [ADR 0177](../adr/0177-agent-api-og-agentkoe.md). Seksjonen «Beslutninger etter kartleggingen» under er gjeldende veikart for moderniseringen; resten av planen er rammen den bygger på.

## Formål og avgrensning

Overfør erfaringer fra Nanomol (utviklingsorganisering og praktisk drift), Antidep (kunnskapsarkitektur) og Slaids (designsystem og produktaksept). Målet er et nyttig, pålitelig og vedlikeholdbart system som faktisk brukes, med minst mulig administrativ belastning for repo-eier. Reduksjon av manuelt etterarbeid er høyeste produktprioritet. Ikke start nye funksjoner eller endre arkitektur før kartleggingen. Eksisterende ADR-er, kildepolicy og sikkerhetsregler gjelder inntil en uttrykkelig beslutning endrer dem. Samordne med [produksjonsklargjøring](produksjonsklargjoring.md), [pipeline-/admin-visjonen](../architecture/pipeline-admin-vision.md) og [veikartet](../../TODO.md); dette er ikke en parallell implementeringsplan.

En kort dokumentgjennomgang viser at mye allerede er på plass: CLAUDE.md, autonom PR-flyt, Zod-validering, kildeprovenans, deterministiske tall, versjonerte skårer, Supabase, autentisering, agentkjøring via Routines, admin-review og søk. TODO beskriver dessuten bilder, redigering direkte på innholdssidene og dekningskontroll. README og deler av CLAUDE.md fremstår eldre enn TODO. Ingen fullstendig kode-, drifts- eller databasegjennomgang er gjort. Den tidligere observasjonen om 17/17 feilede nattlige Playwright-tester må verifiseres mot nåværende CI, ikke antas å være gjeldende. TODO oppgir at nettstedet er stengt for andre enn admin (ADR 0166); ikke gjenåpne som del av denne planen.

## Beslutninger etter kartleggingen (2026-12-08)

Grunnlag: [kartleggingen](../architecture/kartlegging-2026-12.md) (kode, DB og drift) og funnene fra
[Nanomol/Antidep](../architecture/referanser-nanomol-antidep-2026-12.md). Hovedfunn: arbeidsformen, ikke
domenemodellen, er flaskehalsen. Innholdsbeslutninger ligger både i git og i databasen, hver rettelse
går gjennom Routine → PR → merge → seed, én Routine tømmer alle køer sekvensielt, og alt agenten ikke
får til i første forsøk havner hos Peder. Resultat i juli: ti agentkjøringer og tre live oppskrifter, der flere kjøringer bare var omkjøringer for små rettelser.

**Vedtatt retning (ADR 0177):**

1. **Supabase er eneste sannhet** for innholdsbeslutninger og arbeidsstatus. Git beholder kode,
   versjonerte kildesnapshots og fil-køen som frosset historikk/testfixturer. Innholdsleveranser
   trenger ingen PR.
2. **Én handlingsliste (`packages/agent-api`), to innganger:** HTTP-endepunkt i web-appen med CLI for
   Claude Code-trådene først, deretter MCP med de samme handlingene. Rollen følger agentnøkkelen;
   databasehemmeligheten blir på Vercel.
3. **Agentkø med leie** i Postgres (Antidep-mønsteret), idempotente skrivekall og append-only
   hendelseslogg. Erstatter fil-håndtrykket og admin-køene som arbeidsliste.
4. **Avklaringskø** for det som faktisk krever Peders faglige/normative vurdering; svar lagres som
   gjenbrukbare regler med virkeområde.
5. **Selvstendig skjønn innen faste porter:** agenten velger og varierer fremgangsmåte; kildepolicy,
   validering, deterministiske tall, confidence og publiseringsgate håndheves i kode, ikke i prosa.

**Hva som skjer med det eksisterende:**

| Del | Avgjørelse |
|---|---|
| Domene, repository, bevislag, skåring, publiseringsgate, kildepolicy | Beholdes uendret; agent-API-et bygger på dem |
| Prompter i `packages/prompts` | Beholdes som arbeidsinstruks/sjekkliste, ikke som tvungne fil-håndtrykk |
| Fil-kø + `pnpm pipeline` | Beholdes; kjøres av utføreren, en planlagt prosjektoppgave (ADR 0192). Den gamle Routinen er avslått |
| `sync:*-suggestions` og `*.generated.json` for forslag | Fjernet (ADR 20261226-14sp) |
| `apply-*`, `intake-submissions` | Del av fil-pipelinen, kjøres av utføreren (ADR 0192) |
| Admin-køer | Erstattet av agentkøen + avklaringskøen (tabell under). `/admin/ingredients` er fjernet; `/admin/gaps` og `/admin/pipeline/[id]` er innsyn, med «Gjør synlig», forkasting og overstyring |
| Redigering på innholdssidene (ADR 0152), kilderegister, bildeopplasting | Beholdes som frivillig, enkel redigering og innsyn |
| Sovende spor (direkte Anthropic-adapter, Inngest, KI-bilder) | Ikke videreutvikles; revurderes enkeltvis, ingen sletting nå |
| Utstyrsregler (R8/R13, navngitte beholdere) | Forenkles etter § 6.1; faglig/produktendring med egen ADR |

**Gradvis avvikling av adminflaten** (hvert trinn først når erstatningen er demonstrert):

| Trinn | Adminfunksjon | Erstatning | Vilkår for avvikling |
|---|---|---|---|
| A | «Fyll hull» (pris/miljø/næring/velferd) og forslag til datalån | Agentoppgaver som henter, vurderer og leverer kildebelagte verdier via agent-API-et | Pilot: ventende hint løst korrekt uten Peder |
| B | Nye ingredienser (godkjenn/slå sammen/avvis) | Agentoppgave med søk i eksisterende ingredienser/aliaser og deterministisk dedup | Ingen duplikater i pilot; usikre tilfeller i avklaringskøen |
| C | Spørsmål på oppskrifter (uklar mengde, utstyr, steg osv.) | Agenten retter selv og leverer ny versjon gjennom gaten | Gaten består uten menneskelig svar i de fleste tilfeller |
| D | «Oppskrifter til vurdering» (ja/nei) | Uavhengig agentkontroll + publiseringsgate; Peder ser resultatet i appen | Etter trinn A–C og verifisert sikkerhetskopi |
| E | `/admin/recipes/new` (lim inn oppskrift) | Beholdes, men oppretter en agentoppgave og varsler utføreren (ADR 0188/0192) | Når køen er i drift |
| Igjen | Admin-forside som innsyn (hva agentene gjør, hva som venter på Peder), kilderegister, redigering på sidene | – | – |

**Parallelle tråder i Claude Code Projects:**

- *Dev* bygger agent-API, kø og avvikling i små PR-er; én arbeidstråd per avgrenset del og en egen
  uavhengig kontrollørtråd per PR (dev.md).
- *Kunnskap* kjører piloten: koordinatoren fordeler oppgaver fra køen til parallelle tråder; hver tråd
  tar ut én oppgave av gangen med leie, leverer, og tar neste. Køen, ikke samtalen, er sannheten om
  hva som er gjort. Uavhengig faglig kontroll er egen rolle/nøkkel.

**Gjennomføring nå:**

| Steg | Leveranse | Status |
|---|---|---|
| 1 | Kartlegging, ADR 0177, oppdatert plan | Ferdig (#518) |
| 2 | `packages/agent-api`: handlingsliste, lese-handlinger, kø-tabeller med leie og hendelseslogg (migrasjon), HTTP-endepunkt, CLI, tester ([#519](https://github.com/peohol/etisk-mat/issues/519)) | Ferdig (#521) |
| 3 | Peder godkjenner utstedelse av agentnøkler (ny fullmakt) | Ferdig (godkjent 2026-12-08; #524, #525) |
| 4 | Første skrivetype: «fyll hull» som agentoppgave (trinn A), inkludert lagring av nyinnhentede kildedata som versjonerte DB-snapshots og DB-først-lesing i skåringen for den dimensjonen; pilot i Kunnskap | Del 1 (miljø og dyrevelferd fra snapshots i repoet, med uavhengig kontroll som kan underkjenne) bygd; agentene skriver direkte i piloten etter uttrykkelig beslutning (ADR 0177, tillegg); pilot del 1 kjørt 2026-12-09 (4 fylt, 1 underkjent og fjernet av kontrollen, ærlige hull riktig stoppet; funn rettet i #526); admin-«Godkjenn» for miljø og dyrevelferd erstattet av innsyn «Fylles automatisk» i `/admin/gaps`, og redaktøren retter på ingredienssiden (kildedyr, eller fjerne automatiske klimatall); del 2: næring bygd (#527); pris med versjonerte DB-rader bygd (ADR 0179), gjort robust (#535) og prøvd i pilot med kontroll 2026-12-09; admin-«Godkjenn» er avviklet for alle fire (miljø, dyrevelferd, næring, pris), og redaktøren kan fjerne automatiske klimatall og priser på ingredienssiden |
| 5 | MCP-endepunkt med samme handlinger (ferdig, #522); avklaringskø; trinn B–C | Avklaringskø del 1 bygd (#534), del 2 med regler og «Spørsmål til deg» (ADR 0182); trinn B bygd og pilotert (ADR 0180); trinn C bygd og pilotert (ADR 0181, 2026-12-09) |
| 6 | Avvikling av Routine-trigger og admin-køer trinnvis; verifisert sikkerhetskopi før trinn D | Sikkerhetskopi verifisert (ADR 0183); Routinen sender ikke lenger «fyll hull» til avviklet admin-godkjenning (#574); trinn D bygd og pilotert (ADR 0187; admin-«Godkjenn» for oppskrifter erstattet med innsyn, menneskelig overstyring består, ADR 0189); trinn E første del bygd (ADR 0188: nye oppskrifter fra admin får en oppfølgingsoppgave i agentkøen, Routinen importerer fortsatt). **Avgjort 2026-12-10 (repo-eier):** Routinen beholdes som utfører av fil-pipelinen, bestilt fra agentkøen; alle innholdsbeslutninger ligger i køen. Midlertidig: kan erstattes av en prosjekttråd når prosjektmiljøet har nøklene og en prøverunde er minst like god. **2026-12-11 (ADR 0192):** utføreren er flyttet til en planlagt oppgave i prosjektet som starter en prosjekttråd per kjøring; den gamle Routinen har vært avslått siden da. **2026-12-26 (ADR 20261226-14sp):** spørsmålskortene, de innebakte forslagene og hull-hintene er fjernet. Pilot B, pilot E og første bestilling til utføreren er gjennomført, og `/admin/ingredients` og «Send til ny kjøring» er fjernet (#607; resultater i ADR 0180, 0188 og 0192) |

## 1. Organisering og utviklingsarbeid (Nanomol)

- Én autoritativ kilde til prosjektinstrukser i repoet. Hold eksterne Claude-prosjektinstrukser så korte som mulig: bare henvisning til riktig Markdown-fil. Unngå å gjenta eller manuelt synkronisere de samme reglene mellom tjenester.
- Tydelig rollefordeling: prosjektkoordinator, implementeringsagenter, faglige kunnskapsagenter, uavhengig kontroll og repo-eiers produkt-/verdivalg. Koordinatoren fordeler avgrensede, uavhengige oppgaver i parallelle tråder der nyttig; samordner avhengigheter og unngår overlapp.
- Ordinære PR-er håndteres autonomt av utviklingsagentene: opprett, følg CI og review, rett reelle problemer, og merge når kriteriene er oppfylt. Ingen egen obligatorisk ChatGPT-review eller merking av PR bare for å koordinere arbeidet. UI-endringer som krever menneskelig produktaksept følger eksisterende unntak.
- Planer, begrunnelser, ADR-er, akseptansekriterier, arbeidsstatus og kjente restoppgaver lagres i repoet, ikke bare i samtaler. Oppdater TODO sammen med endringene. Rydd foreldet dokumentasjon og unngå flere konkurrerende veikart.
- Repo-eier skal ta stilling til reelle faglige, normative og produktmessige valg, ikke rutinemessige tekniske detaljer. Agenter håndterer reversible tekniske valg selv.

## 2. Kunnskapsarbeid (Antidep)

Ønsket arbeidsflyt: kildeoppdagelse → strukturert ekstraksjon → uavhengig kontroll → dekningskontroll → deterministisk beregning → publisering. Undersøk hvordan eksisterende pipeline kan videreutvikles, ikke bygg en ny parallell pipeline.

- Avgrensede oppdrag med eksplisitte datakontrakter, kildekrav og dokumentert resultat. Maskinell validering før lagring, menneskelig/faglig review ved reell usikkerhet.
- Bevar kildeidentitet, utdrag/bevis, versjon, kontekst, enheter og usikkerhet; ingen overskriving uten historikk. Skille kandidat, godkjent kunnskap og publisert innhold.
- Registrer kunnskapshull eksplisitt. Ikke erstatt manglende kunnskap med plausible tall, nullverdier eller falsk presisjon. Kontroller faktisk dekning, samsvar og overførbarhet før ny innhenting.
- Numeriske fakta og skåringsberegninger følger eksisterende deterministiske prinsipp. KI tolker tekst, standardiserer, foreslår og forklarer; kildedata og formler styrer tallene.
- Arbeidskø, status, valideringsfeil og beslutningshistorikk skal være varige og tilgjengelige på tvers av agentøkter. Oppdater bare endret kunnskap og berørte beregninger.
- Bygg egne, avgrensede MCP-verktøy for kildeoppdagelse, ekstraksjon, kunnskapshull og validerte leveranser (Antidep-modellen), etter kartlegging og pilotdesign i § 2.2. Gjenbruk eksisterende Routine-/filflyt der egnet; ikke innfør ny infrastruktur eller eksterne tjenester uten begrunnet behov og gjeldende godkjenning. Minste nødvendige tilgang; ingen direkte ukontrollert publisering.

### 2.1. Claude Code Projects som foretrukket modell for omfattende kunnskapsarbeid

**Tillegg 2026-12-08:** Erfaringen fra Nanomol tilsier at en Claude Code-prosjektkoordinator med parallelle arbeidstråder kan gi langt høyere effektivitet enn dagens planlagte, sekvensielle agentkjøringer (tidligere Claude Code Routines). Dette er foretrukket retning for en pilot, ikke en beslutning om å avvikle Routines før ny løsning er verifisert.

- Opprett et eget kunnskapsprosjekt, adskilt fra utviklingsprosjektet, med kort prosjektinstruks som peker til en autoritativ arbeidsinstruks i repoet. Koordinatoren prioriterer arbeid, fordeler avgrensede oppgavepakker parallelt, håndterer avhengigheter, omfordeler og følger opp resultatene. Den skal ikke selv måtte prosessere eller godkjenne hver leveranse.
- Eksempel på oppgavepakker: finne nye oppskrifter fra godkjente kilder, ekstrahere og standardisere ulike oppskriftsgrupper, kanonisere ingredienser, fylle avgrensede kunnskapshull, uavhengig kontroll og korrigering. Paralleliser uavhengige objekter og grupper; behold nødvendig rekkefølge innen samme oppskrift og ved delte avhengigheter.
- Bruk én varig, felles arbeidskø med oppgave-ID, status, ansvarlig kjøring, tidsbegrenset reservasjon, avhengigheter, resultat og feil. En oppgave skal kunne tas opp igjen etter avbrudd uten dobbeltarbeid. Gjenbruk eksisterende kø og pipeline der egnet; kartlegg særlig fil-håndtrykket, delte JSON-filer og Supabase før valg av løsning. Ikke innfør komplisert infrastruktur hvis enkel reservasjon og validering er tilstrekkelig.
- Forebygg de reelle konfliktene ved parallellisering: unngå at flere agenter oppretter samme oppskrift/ingrediens eller samtidig overskriver delte data. Bruk kanoniske identiteter, deduplisering, samordning av delte ingrediensbehov og kontrollerte, gjentakbare innleveringer. Unngå samtidige ukontrollerte endringer av samme fil eller databaseobjekt. Agentene leverer strukturerte forslag; eksisterende maskinelle validerings-, kilde- og publiseringsregler håndheves uansett hvilken agentmodell som kjører.
- Koordinatoren skal kunne se fremdrift, avvik, dekningshull, ferdigstilte oppgaver og hva som faktisk krever faglig vurdering. Arbeidsstatus skal overleve agentbytte, avbrudd og nye prosjektøkter. Ikke gjør samtalehistorikk til eneste arbeidskø.
- Bruk begrensede MCP-verktøy (gjenbruk eksisterende CLI der egnet) for å hente/reservere oppgaver og levere validerte resultater; ingen agent skal trenge direkte, ubegrenset databasetilgang. Behold deterministiske beregninger, kildepolicy og gjeldende publiseringskontroll.
- Planlagte kjøringer kan fortsatt være hensiktsmessige for periodisk kildeoppdatering, vedlikehold, dekningskontroll og oppfølging når ingen koordinatorøkt kjører. Ikke anta at Projects gir kontinuerlig bakgrunnsdrift. Samme kø og innleveringsregler skal brukes dersom begge modeller beholdes; unngå parallelle konkurrerende systemer.

**Pilot og beslutningskriterier:** Kartlegg eksisterende Routine-pipeline (inkl. kostnad, gjennomstrømning, feil og manuelt arbeid). Kjør deretter et avgrenset representativt parti med flere koordinerte parallelle tråder, med eksisterende publiseringskontroller og uten å endre gjeldende tilgang til nettstedet. Sammenlign antall ferdige godkjente oppskrifter/ingredienser per time, agent-/abonnementsressursbruk, kildekvalitet, feil og dobbeltarbeid, kunnskapshull og behov for manuell oppfølging. Test også gjenopptakelse etter avbrudd og samtidige behov for samme ingrediens. Skaler gradvis hvis kvalitet og sporbarhet minst opprettholdes og effektiviteten bedres. Avvikle eller begrens overlappende rutiner først etter vellykket overgang; behold mulighet for tilbakeføring.

### 2.2. Selvstendig problemløsning og MCP som hovedgrensesnitt

**Tillegg 2026-12-08 – repo-eiers erfaringer:** Prosjektet stoppet delvis fordi det krevde for mye manuelt arbeid: manglende relevante Kassalapp-treff, agenter som stoppet ved enkle velferds-/miljøproblemer, unødig kompliserte utstyrslister og en uoversiktlig adminflate (32 ventende saker oppgitt av repo-eier). Dette er sentrale regresjons- og akseptansescenarioer, ikke verifiserte nåtidstall. Det overordnede målet er derfor **minst mulig menneskelig administrasjon**, ikke bare størst mulig gjennomstrømning.

**Prinsipp:** Deterministisk kvalitetssikring og beregning er ikke det samme som deterministisk kunnskapsinnhenting. Agenter skal kunne velge alternative metoder når en import eller matching feiler, innen godkjent kildepolicy, tilgang og faglige rammer. De skal forsøke å forstå årsaken, prøve relevante alternativer, kontrollere resultatet og fortsette selvstendig. Ikke opprett en menneskelig oppgave bare fordi første strategi feiler. Begrens forsøk når ytterligere søk har liten nytte; registrer reell usikkerhet og fortsett uavhengig arbeid. Ingen frie, uverifiserte tall, omgåelse av publiseringskrav eller endring av normative vekter. Eventuelle endringer i prinsipp 9/ADR-er skal besluttes eksplisitt; etabler heller en validert, kildeforankret alternativ innleveringsvei for fakta som dagens import ikke dekker.

**MCP er ønsket målarkitektur**, etter mønster fra Antidep: ett avgrenset tjenestegrensesnitt mot eksisterende datamodell og validerings-/beregningskode. Kartlegg eksisterende funksjoner før implementering. Første verktøy bør dekke:
- Les/søk i oppskrifter, ingredienser, aliaser, kilder, bevis, skårer og kunnskapshull; finn relevante eksisterende koblinger og beslutninger.
- Hent, reserver og følg opp oppgaver; lever strukturerte oppskrifts-/ingrediensforslag, kildebevis, rettelser og begrunnede faglige vurderinger.
- Søk i godkjente produktdata (Kassalapp), inspiser kandidater med produkt-ID, mengde, pris, butikk/kilde og tidspunkt, og lever/valider koblinger.
- Forhåndsvis konsekvensene av en rettelse; kjør eksisterende validering, reskåring og publiseringsgate via kontrollerte operasjoner. Ikke gi agenten vilkårlig SQL, selvstendig endring av skåringsmekanisme eller ubegrenset publiseringsmyndighet.
- Hent/registrer avklaringsbehov, agentenes forsøk, forslag med begrunnelse, beslutning og etterfølgende effekt. Gjenbruk regel/avgjørelse når den er relevant; knytt den til konkret virkeområde og unngå overgeneralisering. MCP er leverandøruavhengig; samme regler uansett agent-/UI-klient.

**Kassalapp-priser:** Bruk fleksibel agentstyrt søking (synonymer, alternative stavemåter, produktnavn, kategorier, pakningsstørrelser og bredere søk), semantisk kandidatvurdering og gjenbruk av godkjente produktkoblinger. Bevar skillet mellom valgt vare og ingrediens; sjekk faktisk produktvariant, mengde/enhet, kilde/tid og representativitet. Priser og enhetspris må komme fra verifiserte produktdata og deterministiske beregninger. Ikke oppfinn priser eller erstatt manglende treff med vilkårlige varer. Test på konkrete tidligere mislykkede treff der relevante varer faktisk finnes; samle og dokumenter årsaker til falske negative/positive treff.

**Dyrevelferd/miljø:** Halloumi illustrerer at en ingrediens kan ha flere mulige kildedyr eller produksjonsformer. Agenten undersøker først eksisterende data, produktspesifikk dokumentasjon og relevante kilder. Bruk produktets faktiske sammensetning hvis kjent; ellers skill mellom kjent fakta, kildebasert estimat/antakelse (bare hvis metodisk tillatt og tydelig merket), alternative scenarier og reelt ukjent. Ikke tving frem et saue-/geitesvar. Uvisshet i én dimensjon skal ikke stanse uavhengig arbeid; behold gjeldende regler for hva som kan publiseres og hva som vises som ikke vurdert. Koordinatoren kan samle prinsipielle avklaringer og gjøre vedtatte svar til gjenbrukbare regler.

### 2.3. Agentdialog erstatter mest mulig av adminflaten (høyeste produktprioritet)

Målet er at repo-eier primært kommuniserer med kunnskapskoordinatoren i Claude Code Projects. Agentene skal selv løse ordinære innholdsproblemer, og koordinatoren skal bare involvere repo-eier når en vesentlig faglig/normativ beslutning, uakseptabel usikkerhet eller reell rettighets-/produktbeslutning gjenstår. Agentene må kunne gjøre andre oppgaver mens de venter på avklaring. Når repo-eier er til stede i prosjektøkten, kan koordinatoren stille korte konkrete spørsmål direkte; uten aktiv dialog lagres avklaringer i en felles kø for neste kontakt, uten å forutsette at Projects kan kontakte brukeren utenfor en økt.

- Første pilot: les og klassifiser de 32 rapporterte admin-sakene (verifiser faktisk antall og status), grupper gjentakende årsaker, løs det agentene selv kan løse, og lag forslag til varige forbedringer. Ikke blindt avvis eller masselukk saker. Mål hvor mange som faktisk løses korrekt og forblir løst.
- Ved eskalering: forklar problemstilling i vanlig norsk, hva agenten har forsøkt, hvilke relevante kilder som finnes, anbefalt løsning med begrunnelse, konsekvens av beslutningen og hva som skjer videre. Bruk ett enkelt spørsmål, samle saker med samme prinsipielle årsak, og registrer svaret varig. Koordinatoren følger opp til faktisk løsning og rapporterer bekreftet resultat eller konkret restproblem, ikke bare at en sak er sendt videre.
- Gjennomgå eksisterende adminfunksjoner og skill mellom operativ agentarbeidskø, menneskelige beslutninger og frivillig redigering/innsyn. Flytt agentarbeidskøen til MCP/koordinatoren; behold enkel, valgfri redigering på innholdssidene, nødvendige privilegerte kontroller, historikk, status/innsyn og mulighet for korrigering/tilbakeføring. Ikke slett adminfunksjoner før erstatningen er demonstrert og nødvendig funksjonalitet er bevart.
- Ikke bygg en ny omfattende adminflate for å styre agentene; eksisterende UI bør forenkles/avvikles trinnvis. Hvis en menneskelig handling fortsatt skjer i appen, gi tydelig bekreftelse om hva som skjer nå, hva som skjer automatisk, fremdrift og faktisk resultat.
- Akseptanse: langt færre menneskelige avklaringer og mindre tidsbruk per ferdig oppskrift/ingrediens, mindre voksende kø, færre gjentatte problemer, høyere andel korrekt autonom løsning. Mål også kildekvalitet, feil, gjenåpnede saker og etterarbeid slik at mindre admin ikke oppnås ved å skjule problemer. Dette er et viktigere kriterium enn rå produksjonshastighet.

## 3. Epistemisk og normativ arkitektur

Skill konsekvent mellom:
1. Empiriske data (f.eks. utslipp, næringsinnhold og dyrevelferdsindikatorer).
2. Faglig fortolkning (relevans, generaliserbarhet og usikkerhet).
3. Normative verdivalg (hva som anses viktig og hvordan hensyn vektes).
4. Personlige preferanser (brukerens prioriteringer av etikk, helse, pris, smak og praktiske hensyn).

Vis metoden, kildegrunnlaget, usikkerheten og hvilke forutsetninger som ligger bak skårene. En agent skal ikke selvstendig endre normative vekter. Kvalitetssikre at et samlet skårtall ikke fremstilles som et objektivt moralsk faktum; vurder hvordan alternative prioriteringer kan vises uten å skjule underliggende dimensjoner. Behold eksisterende vedtatte formler og ADR-er inntil særskilt faglig beslutning. Ikke gjeninnfør smaksskår (ADR 0036) eller tilgjengelighet (ADR 0089) uten ny beslutning.

## 4. Pragmatisk kvalitetssikring

Prioriter feilaktige skårer, ingrediens-/enhetskonverteringer, allergeninformasjon, datatap, publiseringsfeil, tilgangskontroll, personvern og reelle brukerproblemer. Vurder sannsynlighet, konsekvens, oppdagbarhet og kostnad ved å forebygge en feil. Ikke la hypotetiske, ubetydelige kanttilfeller eller fremtidig stor skala drive unødvendig kompleksitet. Dette fritar ikke fra sikkerhetskritiske kontroller. Forenkle dobbel logikk, overflødige lag og foreldet kode bare når konkrete funn tilsier det; dokumenter risiko og test at atferd bevares.

## 5. Teststrategi

- Raske, deterministiske enhetstester av skåringsformler, enheter, datalån, aggregering, oppskriftsmengder og publiseringsregler ved relevante PR-er.
- Integrasjonstester av database, validering, tilgangskontroll og agentgrensesnitt ved relevante endringer.
- Lite, stabilt sett kritiske ende-til-ende-tester før merge: innlogging, søk, oppskrift, handleliste, admin-review og publiseringsgrense etter konkret kartlegging.
- Bredere nettleser-/enhetstester ved vesentlige endringer og planlagt kjøring. Undersøk og reparer nattlige Playwright-feil; skill reelle produktfeil fra testmiljøproblemer. Ikke svekk testene bare for å få grønt.
- Menneskelig produktaksept ved vesentlige funksjonelle endringer; mobil og desktop med realistiske arbeidsoppgaver. Dokumenter resultat og gjenstående feil.

## 6. Design og brukeropplevelse (Slaids/Nanomol)

Mobil først: handling, matlaging og raske valg. Samordnet designsystem med delte komponenter og konsekvent navigasjon, redigering, filtrering, informasjonsvisning og tilbakemelding. Vis det viktigste først; åpne kildegrunnlag, skåringsforklaring og detaljer ved behov. Gi umiddelbar, forståelig respons; kontekstuell hjelp; begrens unødvendige modaler, toasts og avbrytelser. Ivareta tastatur, lesbarhet og berøringsmål. Bevar prinsippet om admin som ikke-teknisk redaktør: ingen GitHub-/database-/pipeline-sjargong eller manuelle tekniske operasjoner. Underliggende kunnskapskompleksitet skal ikke gjøre brukerflaten kompleks. Gjenbruk eksisterende komponenter fremfor en ukritisk redesign.

### 6.1. Oppskrifter utformet for praktisk matlaging

Utstyr og steg må tilpasses kokkens faktiske arbeidsflyt, ikke en formell pipeline som krever gjentakelse av opplysninger.

- Vis én organisert utstyrsliste før oppskriften, gruppert etter relevante kategorier med gjenkjennelige ikoner (redskaper, måleutstyr, boller/skåler, gryter/panner osv.). Vis bare nødvendige kategorier. Bruk generelle navn og antall (f.eks. «3 små boller» i stedet for tre separate beskrivelser av hvilken ingrediens hver bolle brukes til), når gjenstandene faktisk er ombyttbare. Behold størrelse/type når den har praktisk betydning. Ikke list opp valgfrie redskaper som nødvendige; unngå overdrevent utstyr.
- Behold strukturerte utstyrsreferanser i datamodellen der de trengs for planlegging, redigering og kontroll, men ikke vis «Utstyr: stor salatbolle» på hvert steg. Nevn utstyr naturlig i fremgangsmåten når det faktisk hjelper (særlig ved førstegangsbruk, overføring mellom beholdere, relevant størrelse eller uvanlig utstyr). Ikke gjenta en liste som allerede er forståelig. Skjul eventuell ekstra stegvis utstyrsinfo som standard. Agenten skal kontrollere om oppskriften er lett å følge i praksis, ikke bare at alle felt er utfylt.
- Bruk vannmelon-/feta-salaten fra repo-eiers tilbakemelding som konkret test. Eksempel på gruppering: Redskaper – kniv, skjærefjøl, dørslag; Måleutstyr – kjøkkenvekt, måleskjeer, målebeger hvis faktisk nødvendig; Boller/skåler – salatbolle, inntil tre små boller dersom arbeidsflyten krever det. Slikkepott bare dersom nødvendig. Vurder om færre boller er nok fremfor å påtvinge mise en place. Eksempel på naturlig steg: «Skjær vannmelonen i biter og ha dem i salatbollen.» Ingen separat gjentakelse av salatbollen. Bevar praktisk viktig informasjon og ingrediensmengder.
- Oppdater utstyrsstandard, agentinstrukser, validering (ikke krev unødvendige synlige utstyrsannotasjoner) og UI samordnet. Test flere oppskriftstyper i mobilvisning og ved faktisk matlaging; kvalitetssikre at forenkling ikke utelater nødvendig utstyr, sikkerhet eller instruksjoner.

## 7. Infrastruktur og drift

- Behold eksisterende teknologi med mindre konkrete problemer tilsier utskifting. Kartlegg Next.js/Vercel, Supabase/Postgres, autentisering, migrasjoner og agentkjøring.
- Vurder passordfri innlogging (e-postkode, ved behov passkeys), vedvarende innlogging og installerbar PWA ut fra reelle brukerbehov; sjekk hva som allerede finnes.
- Undersøk serverfunksjoners region og databaseplassering; Stockholm er kandidat dersom det faktisk gir lavere latenstid.
- Kontroller uavhengige automatiserte sikkerhetskopier av relevante data/filer (og repo ved behov), dokumentert og testet gjenoppretting. Hold migrasjoner versjonerte og test dem. Verifiser dev/prod-forholdet: tidligere beslutning om ett miljø må revurderes før verdifulle brukerdata eller destruktive operasjoner; ingen automatisk miljøflytting.
- Klart skille mellom bruker, innholdsredaktør, agent og administrator/systemansvarlig. Minste privilegium; hemmeligheter utenfor repo; forståelig sentral logging og oversikt over feil. Ikke innfør infrastruktur for hypotetisk stor trafikk.
- Ingen aktivering av nye betalte tjenester, produksjonsmigrering, sletting eller gjenåpning av appen gjennom denne foreløpige planen.

## 8. KI-kostnader og ressursbruk

Skill utviklingsarbeid (Claude Code/Codex), avgrenset kunnskapsarbeid (spesialiserte agenter), ordinær funksjonalitet (konvensjonell kode) og brukerinitiert KI (eventuell import av kvitteringer, private oppskrifter eller bilder). Bevar og gjenbruk versjonerte resultater når kilde og metode er uendret; inkrementell oppdatering og målrettet reskåring. Kartlegg kostnad, tidsbruk og kvalitet per leveranse; bruk eksisterende abonnement/Projects og Routines der egnet og unngå unødvendige API-kall. Ikke send private brukerdata til modell uten nødvendig avklaring.

## 9. Disiplinert produktutvikling

Prioriter faktisk nytte, pålitelighet og bruk. Gjør avgrensede områder helt ferdige før nye funksjoner. Vurder oppskrifts-/ingrediensdatabase, etiske vurderinger, byttealternativer, priser, handleliste, ukesmenyer og bildebasert import etter reelle behov, ikke som en forpliktelse til å bygge alt. Et lite system i ukentlig bruk er bedre enn et stort ubrukt system. Prioriter kvalitet og forklarbarhet fremfor volum.

## Foreløpig gjennomføringsrekkefølge

| Fase | Leveranse / akseptansekriterium |
|---|---|
| 1. Kartlegging (først) | Les kode, ADR-er, planer, TODO, åpne PR-er/issues, CI, agentløype og driftsoppsett. Kartlegg faktisk funksjonalitet, datagrunnlag, sikkerhet, tester og dokumentasjonsavvik. Merk hvert tiltak som allerede implementert, delvis, mangler eller ikke relevant, med belegg. |
| 2. Arbeidsflyt | Samordne instrukser, rollefordeling og autonom PR-flyt; oppdater dokumentasjon uten duplisering. |
| 3. Teknisk opprydding | Risikoprioritert, konkret liste over testfeil, vedlikehold, sikkerhet, backup og ytelse. Reparasjoner i små PR-er, med verifisering. |
| 4. Kunnskapsarkitektur | Gap-analyse mot Antidep-modellen; kartlegg og pilotér koordinerte parallelle Projects-tråder etter § 2.1; bygg avgrenset MCP som felles grensesnitt (§ 2.2), pilotér autonom problemløsning og avlastning av admin (§ 2.3); avklar faglige/normative beslutninger før full overgang. |
| 5. Produktaksept | Realistiske matlagingsoppgaver (§ 6.1) og gjenværende redaktøroppgaver på mobil/desktop, med dokumenterte funn; ingen offentlig åpning uten beslutning. |
| 6. Ny utviklingsplan | Ett samordnet og prioritert veikart (nytte, risiko, innsats, avhengighet, akseptansekriterier). Repo-eier tar kun stilling til reelle produkt- og verdivalg. |

**Status 2026-12-08:** fase 1 er fullført ([kartlegging](../architecture/kartlegging-2026-12.md)). Fase 2–4 gjennomføres nå etter tabellen «Gjennomføring nå» øverst.
