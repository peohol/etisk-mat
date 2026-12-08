# Foreløpig plan for gjenopptakelse og modernisering av Etisk mat

**Dato:** 2026-12-08. **Status:** Foreløpig plan, ikke vedtatt implementeringsspesifikasjon.

## Formål og avgrensning

Overfør erfaringer fra Nanomol (utviklingsorganisering og praktisk drift), Antidep (kunnskapsarkitektur) og Slaids (designsystem og produktaksept). Målet er et nyttig, pålitelig og vedlikeholdbart system som faktisk brukes. Ikke start nye funksjoner eller endre arkitektur før kartleggingen. Eksisterende ADR-er, kildepolicy og sikkerhetsregler gjelder inntil en uttrykkelig beslutning endrer dem. Samordne med [produksjonsklargjøring](produksjonsklargjoring.md), [pipeline-/admin-visjonen](../architecture/pipeline-admin-vision.md) og [veikartet](../../TODO.md); dette er ikke en parallell implementeringsplan.

En kort dokumentgjennomgang viser at mye allerede er på plass: CLAUDE.md, autonom PR-flyt, Zod-validering, kildeprovenans, deterministiske tall, versjonerte skårer, Supabase, autentisering, agentkjøring via Routines, admin-review og søk. TODO beskriver dessuten bilder, redigering direkte på innholdssidene og dekningskontroll. README og deler av CLAUDE.md fremstår eldre enn TODO. Ingen fullstendig kode-, drifts- eller databasegjennomgang er gjort. Den tidligere observasjonen om 17/17 feilede nattlige Playwright-tester må verifiseres mot nåværende CI, ikke antas å være gjeldende. TODO oppgir at nettstedet er stengt for andre enn admin (ADR 0166); ikke gjenåpne som del av denne planen.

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
- Vurder egne, avgrensede MCP-verktøy for kildeoppdagelse, ekstraksjon, kunnskapshull og validerte leveranser (Antidep-modellen). Vurder nytte mot eksisterende Routine-/filflyt; ikke innfør ny infrastruktur eller eksterne tjenester uten begrunnet behov og gjeldende godkjenning. Minste nødvendige tilgang; ingen direkte ukontrollert publisering.

### 2.1. Claude Code Projects som foretrukket modell for omfattende kunnskapsarbeid

**Tillegg 2026-12-08:** Erfaringen fra Nanomol tilsier at en Claude Code-prosjektkoordinator med parallelle arbeidstråder kan gi langt høyere effektivitet enn dagens planlagte, sekvensielle agentkjøringer (tidligere Claude Code Routines). Dette er foretrukket retning for en pilot, ikke en beslutning om å avvikle Routines før ny løsning er verifisert.

- Opprett et eget kunnskapsprosjekt, adskilt fra utviklingsprosjektet, med kort prosjektinstruks som peker til en autoritativ arbeidsinstruks i repoet. Koordinatoren prioriterer arbeid, fordeler avgrensede oppgavepakker parallelt, håndterer avhengigheter, omfordeler og følger opp resultatene. Den skal ikke selv måtte prosessere eller godkjenne hver leveranse.
- Eksempel på oppgavepakker: finne nye oppskrifter fra godkjente kilder, ekstrahere og standardisere ulike oppskriftsgrupper, kanonisere ingredienser, fylle avgrensede kunnskapshull, uavhengig kontroll og korrigering. Paralleliser uavhengige objekter og grupper; behold nødvendig rekkefølge innen samme oppskrift og ved delte avhengigheter.
- Bruk én varig, felles arbeidskø med oppgave-ID, status, ansvarlig kjøring, tidsbegrenset reservasjon, avhengigheter, resultat og feil. En oppgave skal kunne tas opp igjen etter avbrudd uten dobbeltarbeid. Gjenbruk eksisterende kø og pipeline der egnet; kartlegg særlig fil-håndtrykket, delte JSON-filer og Supabase før valg av løsning. Ikke innfør komplisert infrastruktur hvis enkel reservasjon og validering er tilstrekkelig.
- Forebygg de reelle konfliktene ved parallellisering: unngå at flere agenter oppretter samme oppskrift/ingrediens eller samtidig overskriver delte data. Bruk kanoniske identiteter, deduplisering, samordning av delte ingrediensbehov og kontrollerte, gjentakbare innleveringer. Unngå samtidige ukontrollerte endringer av samme fil eller databaseobjekt. Agentene leverer strukturerte forslag; eksisterende maskinelle validerings-, kilde- og publiseringsregler håndheves uansett hvilken agentmodell som kjører.
- Koordinatoren skal kunne se fremdrift, avvik, dekningshull, ferdigstilte oppgaver og hva som faktisk krever faglig vurdering. Arbeidsstatus skal overleve agentbytte, avbrudd og nye prosjektøkter. Ikke gjør samtalehistorikk til eneste arbeidskø.
- Vurder begrensede MCP-verktøy eller eksisterende CLI for å hente/reservere oppgaver og levere validerte resultater; ingen agent skal trenge direkte, ubegrenset databasetilgang. Behold deterministiske beregninger, kildepolicy og gjeldende publiseringskontroll.
- Planlagte kjøringer kan fortsatt være hensiktsmessige for periodisk kildeoppdatering, vedlikehold, dekningskontroll og oppfølging når ingen koordinatorøkt kjører. Ikke anta at Projects gir kontinuerlig bakgrunnsdrift. Samme kø og innleveringsregler skal brukes dersom begge modeller beholdes; unngå parallelle konkurrerende systemer.

**Pilot og beslutningskriterier:** Kartlegg eksisterende Routine-pipeline (inkl. kostnad, gjennomstrømning, feil og manuelt arbeid). Kjør deretter et avgrenset representativt parti med flere koordinerte parallelle tråder, med eksisterende publiseringskontroller og uten å endre gjeldende tilgang til nettstedet. Sammenlign antall ferdige godkjente oppskrifter/ingredienser per time, agent-/abonnementsressursbruk, kildekvalitet, feil og dobbeltarbeid, kunnskapshull og behov for manuell oppfølging. Test også gjenopptakelse etter avbrudd og samtidige behov for samme ingrediens. Skaler gradvis hvis kvalitet og sporbarhet minst opprettholdes og effektiviteten bedres. Avvikle eller begrens overlappende rutiner først etter vellykket overgang; behold mulighet for tilbakeføring.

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
| 4. Kunnskapsarkitektur | Gap-analyse mot Antidep-modellen; kartlegg og pilotér koordinerte parallelle Projects-tråder etter § 2.1; avklar faglige/normative beslutninger og behov for MCP før full overgang. |
| 5. Produktaksept | Realistiske bruker- og adminoppgaver på mobil/desktop, med dokumenterte funn; ingen offentlig åpning uten beslutning. |
| 6. Ny utviklingsplan | Ett samordnet og prioritert veikart (nytte, risiko, innsats, avhengighet, akseptansekriterier). Repo-eier tar kun stilling til reelle produkt- og verdivalg. |

**Neste oppgave når moderniseringen startes:** fase 1, en kode- og driftsforankret kartlegging. Ingen nye funksjoner før denne er fullført. Denne planen er en ramme for kartleggingen, ikke en ordre om å implementere alle forslag.
