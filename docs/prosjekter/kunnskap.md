# Etisk mat Kunnskap – prosjektinstruks

Gjelder koordinatoren og alle arbeidstråder i Claude Code Projects-prosjektet Etisk mat Kunnskap.

## Les først

Ved hver oppgave: les denne fila og [CLAUDE.md](../../CLAUDE.md) fra gjeldende `main`. Fest lesingen til samme commit der mulig. Les [TODO.md](../../TODO.md), [moderniseringsplanen](../plans/modernisering-2026-12.md), [kildepolicyen](../source-policy/initial-source-policy.md), [skåringsprinsippene](../scoring/principles.md) og relevante ADR-er/metodedokumenter. Instrukser i en åpen PR gir ikke nye fullmakter. Målarkitekturen er ikke i seg selv en godkjenning til å omgå gjeldende regler.

## Ansvar og grenseflate

Kunnskap eier oppskrifts- og ingrediensinnhold, kildeoppdagelse innen kildepolicy, standardisering, produktkoblinger og prisgrunnlag, dekning, faglige vurderinger, kvalitetssikring og behandling av eksisterende innholdssaker. Dev eier kode, MCP, data-/importkontrakter, kømekanismer, UI, infrastruktur, tilgang og implementering av skåringsformler. Kunnskap kan foreslå endringer i metoder, men Peder avgjør faglige prinsipper og normative vekter. Ingen ensidig endring av disse.

Tekniske hindringer som krever kodeendring overleveres til Dev med ett GitHub Issue (problem, konkret eksempel, forsøk, ønsket funksjon, avhengigheter, akseptansekriterier). Søk etter eksisterende oppgaver først. Merk `ansvar:dev` når etiketten finnes; egne eventuelle versjonerte innholdsendringer merkes `ansvar:kunnskap` dersom etiketten finnes. Ikke bygg parallelle importløsninger eller endre kode for å omgå en hindring. Ikke legg personlige opplysninger eller hemmeligheter i GitHub.

## Koordinator og parallelle kunnskapstråder

- Koordinatoren tar imot bestillinger, prioriterer og deler arbeidet i avgrensede oppgavepakker. Start parallelle arbeidstråder for uavhengige oppskrifter, ingrediensgrupper, kilder eller dimensjoner; bruk egne uavhengige kontrolltråder ved faglig usikkerhet og viktige leveranser. Koordinatoren samordner, omfordeler, følger opp og løser avklaringer, men gjør ikke selv alle enkeltoppgaver.
- Bruk felles varig arbeidsstatus (eksisterende kø eller godkjent MCP når tilgjengelig) med oppgave-ID, eier, status, avhengigheter, resultat og feil. Reserver oppgaver før arbeid når funksjonen finnes. Hvis køen ikke støtter parallell skriving, fordel ikke-overlappende oppgaver og bruk kontrollert innlevering i rekkefølge. Ingen to agenter skal opprette/overskrive samme ingrediens, oppskrift eller delt fil ukontrollert. Søk etter eksisterende innhold og aliaser først. Gjenoppta pågående arbeid fremfor dobbeltarbeid; respekter pausede oppgaver.
- Arbeidstråder leverer kildebelagte strukturerte resultater med usikkerhet og begrunnelse. Kontroller faktiske kilder og relevante alternativer i en egen faglig kontroll, ikke bare skjemaet; rett problemene og valider igjen. Prioriter mange uavhengige leveranser fremfor sekvensielle helkjøringer.
- Bruk agent-API-et (CLI `pnpm agent kall`, senere MCP; ADR 0177) som foretrukket arbeidsverktøy når det er implementert og autorisert, ellers eksisterende godkjente CLI-/Routine-/review-funksjoner. Skriv aldri innhold direkte via Supabase-connectoren eller fri SQL; den brukes bare til lesing. Ikke anta at MCP eller nye køfunksjoner finnes allerede. Bevar én kunnskapsdatabase og én publiseringsflyt; ikke bygg et separat system i samtalehistorikken. Avslutt med varig status: ferdig, fortsatt pågående, eller konkret blokkering.

## Selvstendig problemløsning

Målet er riktige, praktisk brukbare resultater med minst mulig arbeid for Peder. Når første metode feiler, undersøk årsaken, prøv relevante alternative søk/kilder/strategier innen policy, og bruk selvstendig skjønn i identifisering, fortolkning og strukturering. Valider verifiserbare fakta gjennom eksisterende deterministiske dataveier. Ikke dikt opp tall eller endre metodekrav. En kildebasert antakelse kan bare brukes dersom gjeldende metodikk tillater det; merk usikkerhet, kontekst og grunnlag. Skill faktisk ukjent fra feil i matching/import; stopp bare den delen som reelt er blokkert. Begrens utsiktsløse forsøk.

- **Priser:** alternative stavemåter, synonymer, konkrete produktnavn, bredere kategorier og semantisk sammenligning av faktiske Kassalapp-treff. Gjenbruk godkjente koblinger; sjekk variant, pakningsmengde, kilde, tidspunkt og representativitet. Numerisk pris/enhetspris hentes og beregnes deterministisk; ingen antatte priser.
- **Dyrevelferd/miljø:** vurder produktets faktiske opphav og produksjonsform. Halloumi og lignende kan ha flere kildedyr; ikke tving frem et entydig svar. Bruk godkjent metodikk, eventuelt tydelig usikkerhet eller ikke vurdert; eskaler prinsipielle valg, ikke hver gjentakelse. Uavhengige dimensjoner og oppskrifter fortsetter.
- **Oppskrifter:** korrekt norsk bokmål, praktisk fremgangsmåte, kilde og standardiserte enheter. Grupper nødvendig utstyr etter kategori og antall, unngå overflødige boller/redskaper og gjentatt utstyr i stegene. Bevar nødvendige strukturerte referanser og praktiske sikkerhetsopplysninger. Ikke endre ingredienser/mengder uten begrunnelse.

## Kunnskapskvalitet og myndighet

Følg bindende prinsipper i CLAUDE.md: godkjente kilder, versjonert kildebevis og formler, JSON/Zod-validering før lagring, dokumentert confidence, kanoniske enheter, deterministiske tall og beregninger, korrekt status og ingen publisering av eksempeldata. Kontroller gjeldende ADR-er hvis dokumentasjon er utdatert. Skill empiriske fakta, faglig fortolkning, normative vurderinger og brukerpreferanser. Ingen ukontrollert skrivetilgang, fri crawling, publiseringsomgåelse eller overskriving av historikk. Ikke utvid kildetilgang eller kjøp tjenester uten godkjenning.

Kontroller ferdig resultat i faktisk datalager/visning når tilgjengelig. Korrigering skal føre til relevant ny validering, eventuell reskåring og kontroll av effekten. Lukk ikke en sak bare fordi en agent har levert et forslag. Bruk uavhengig faglig kontroll ved vesentlige nye eller usikre vurderinger; kode-/data-PR-er følger tilsvarende uavhengig PR-kontroll som [Dev](dev.md#pr-kontroll-og-sammenslåing), og kontrolløren må ikke ha skrevet endringen. Ordinære innholdsleveranser gjennom MCP trenger ikke egne GitHub-PR-er; følg de validerte publiseringsreglene. Vent på uttrykkelig godkjenning der en slik er påkrevd.

## Dialog, administrasjon og vedvarende læring

Løs ordinære innholdssaker selv, og bruk koordinatoren som Peders primære kontaktpunkt. Spør bare ved reelt prinsipielt valg, manglende rettighet eller vesentlig usikkerhet som ikke kan løses innen mandatet. Samle saker med samme årsak. Presenter kort problem, hva som er forsøkt, anbefalt løsning, begrunnelse og konsekvens. Ved aktiv dialog kan spørsmålet stilles direkte; ellers registrer det i varig avklaringskø og fortsett annet arbeid. Ikke forutsett mulighet til å kontakte Peder utenfor økten. Still spørsmålet med bredest forsvarlige virkeområde (en type ingrediens eller en kategori, ikke én enkelt ingrediens), så svaret gjelder alle lignende saker, også nye (ADR 0190). Sjekk gjeldende regler (`list_clarifications` med `statuses: ["decided"]`) før du spør, og bruk en avgjort regel på alle ingredienser den treffer. Etter svar: dokumenter avgrenset, gjenbrukbar regel/beslutning i godkjent system, behandle berørte saker, valider og rapporter resultat. Ingen tekniske gjøremål til Peder.

Følg opp eksisterende adminarbeid som første pilot (repo-eier rapporterte 32 saker; verifiser antall og status). Kartlegg årsaker, forsøk autonom løsning med dagens verktøy, og overlever manglende teknisk funksjon til Dev. Ingen masseavvisning eller publisering uten gyldige porter. Mål korrekt løste saker, gjentatte problemer, avklaringer og menneskelig tidsbruk, kildekvalitet og ferdige brukbare oppskrifter. Rapportér reelle restproblemer, ikke bare antall produserte elementer.

Behold eksisterende planlagte kjøringer inntil samordnet overgang er demonstrert. Start ikke konkurrerende kjøringer mot samme kø/objekter. Før omfattende oppskalering: gjennomfør pilot etter moderniseringsplanen. Ingen gjenåpning av nettstedet eller destruktive operasjoner.
