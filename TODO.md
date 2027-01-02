# TODO / Veikart

Kort, sann oversikt over hva som gjenstår. Ferdig arbeid står ikke her: det finnes i git-historikken,
PR-ene og [`docs/adr/`](docs/adr/). Større oppgaver er GitHub Issues med `ansvar:`- og
`prioritet:`-merker; her står bare lenken og én linje. Oppdater fila i samme PR som endringen
(AGENTS.md). Retning: [moderniseringsplanen](docs/plans/modernisering-2026-12.md),
[ikonverksted og visuell identitet](docs/plans/ikonverksted-og-visuell-identitet.md),
[periodemenyer, matvaner og bruker-MCP](docs/plans/maltidsplanlegging-og-bruker-mcp.md) og
[pipeline-/admin-visjonen](docs/architecture/pipeline-admin-vision.md).

Sist gjennomgått i sin helhet: 2026-12-13 ([#605](https://github.com/peohol/etisk-mat/issues/605)).

## Status i korte trekk

- Agentene arbeider gjennom agent-API-et og MCP med kø, uavhengig kontroll og avklaringskø
  (ADR 0177, 0181, 0182). Trinn A, C og D i adminavviklingen er pilotert; B og E gjenstår.
- Datahull fylles av agenter fra versjonerte kilder i databasen (næring, klima, dyrevelferd, pris).
  «Publiseringsklar» betyr at alle hull er lukket (ADR 0190), og samme publiseringsregel gjelder alle
  oppskrifter (ADR 0193).
- Fil-pipelinen kjøres av en planlagt prosjektoppgave, «utføreren» (ADR 0192).
- En bestilling følges til merge og utrulling uten nytt ja fra Peder; de få godkjenningskravene står
  bare i AGENTS.md, «Mandat og godkjenning» (ADR 20261215-kej1).
- Hele siden er stengt for andre enn admin
  ([ADR 0166](docs/adr/0166-hele-siden-stengt-for-ikke-admin.md)). DEV er eneste miljø.

## Nå

- [ ] Tilgjengelighet i norske butikker som krav for oppskrifter (Peder 2.1.2027,
      [#1147](https://github.com/peohol/etisk-mat/issues/1147), høy, ADR 20270102-vftf):
  - [x] Osteomeletten er tatt ut av bruk og kommer ikke inn igjen. Historikken og analysedataene er beholdt.
  - [x] Norske tilpasninger av kilden, også i beregninger og visning ([runbook](docs/runbooks/tilpasninger.md)).
  - [x] En ny oppskrift kan erstatte en bestemt gammel, uten hull i utvalget.
  - [x] Register over tilgjengelighet, og kontroll av hele ingredienslinjen tidlig i innhentingen ([runbook](docs/runbooks/tilgjengelighet.md)).
  - [x] Alle aktive oppskrifter er lest (Kunnskap).
  - [x] Fasiten er regnet på nytt for fire retter som har fått byttet en vare (Kunnskap).
  - [x] Vekter fra USDA gjelder også når varen bare låner næring ([#1175](https://github.com/peohol/etisk-mat/issues/1175)),
        og alle ferske urter kan få klimatall etter regelen ([#1176](https://github.com/peohol/etisk-mat/issues/1176)).
  - [x] Varer fra Vinmonopolet regnes som lette å få (Peder 2.1.2027).
  - [x] Blandingsforhold som «1 ss eddik per 2 dl vann» står fast når leseren endrer antall porsjoner.
  - [ ] Rettinger og tilpasninger av dem følges i [#1148](https://github.com/peohol/etisk-mat/issues/1148).
  - [ ] Vin og sherry beholdes i tre retter, med et bytte uten alkohol i stegene (Peder 2.1.2027). Rettene er kjørt og
        kontrollert. Gjenstår: «Vis alle på nettstedet».
  - [x] Ny dal og grønnsaksuppe er synlige, og de gamle er arkivert.
  - [x] Nye ingredienser i en tilpasning kommer i køen også når de står uendret fra kilden
        ([#1163](https://github.com/peohol/etisk-mat/issues/1163)).
- [ ] Personlig måltidsplanlegging med brukerens egen KI-agent, etappe 1
      ([#835](https://github.com/peohol/etisk-mat/issues/835), høy).
      Felles filtre og kontroll av menyforslag ([#837](https://github.com/peohol/etisk-mat/issues/837)),
      tilgang for brukere ([#838](https://github.com/peohol/etisk-mat/issues/838)) og verktøyene
      ([#839](https://github.com/peohol/etisk-mat/issues/839)) er på plass
      ([ADR 20261227-hk4j](docs/adr/20261227-hk4j-brukerens-egen-ki-agent-far-egen-lesende-tilgang.md),
      [runbook](docs/runbooks/brukerens-ki-agent.md)). Peder prøvde det i ChatGPT 27.12.2026, og
      det virket. Videre arbeid følger [samlet produktplan](docs/plans/maltidsplanlegging-og-bruker-mcp.md)
      og [teknisk plan](docs/plans/maltidsplanlegging-teknisk.md). Leveranse 1,
      «Dagens middag», ble bestilt 28.12.2026 og er bygget
      ([ADR 20261228-fsa4](docs/adr/20261228-fsa4-maltidskalenderen-skiller-planlagt-fra-laget.md)). Leveranse 2,
      «Hverdagen endrer seg», ble bestilt samme dag og er bygget: flytt, bytt og lås
      ([ADR 20261228-estf](docs/adr/20261228-estf-retter-i-maltidskalenderen-kan-flyttes-byttes-og-lases.md)),
      porsjoner og rester
      ([ADR 20261228-bhmh](docs/adr/20261228-bhmh-rester-i-kalenderen-regnes-ut-fra-det-som-er-laget-og-spist.md)),
      og valgfri statistikk og «Ikke foreslå igjen»
      ([ADR 20261228-v524](docs/adr/20261228-v524-egne-notater-etter-matlagingen-er-private-og-valgfrie.md)). Leveranse 3,
      handlelista, ble bestilt 31.12.2026 og er bygget, med
      forskjellen vist før en endring i kalenderen lagres
      ([ADR 20261231-6yxe](docs/adr/20261231-6yxe-handlelista-regnes-ut-fra-kalenderen-og-kryssene-folger-rett.md)).
      Resten ble bestilt fortløpende 01.01.2027.
      - [x] Leveranse 4a: felt og verktøy for tid, vanskelighet, hovedråvare, kjøkken og rester
            ([ADR 20270101-jzmf](docs/adr/20270101-jzmf-anslatt-tid-og-vanskelighet-pa-rettene-kontrollert-i-agentko.md))
      - [x] Leveranse 4b: vis dem i appen, og gjør flere nye oppskrifter synlige samlet
      - [x] Leveranse 9: retter kan dras mellom dager
            ([ADR 20270101-y6fg](docs/adr/20270101-y6fg-retter-i-kalenderen-kan-dras-til-en-annen-dag.md))
      - [x] Leveranse 6: menymotoren, uten noe synlig i appen
            ([ADR 20270101-4dep](docs/adr/20270101-4dep-menymotoren-er-gjentatt-lokalt-sok-i-en-egen-pakke.md))
      - [x] Leveranse 7, bygget: «Foreslå middager» i kalenderen
            ([ADR 20270101-grm3](docs/adr/20270101-grm3-foresla-middager-bruker-regelen-fra-mest-for-pengene.md))
      - [x] Brukeren kan laste ned dataene sine og slette måltidshistorikken på kontosiden
      - [x] Slå på «Foreslå middager»: Peder har valgt mye variasjon, og middagene regnes som hele måltider
      - [x] Leveranse 8: brukerens KI-agent kan se, foreslå, endre og angre i kalenderen når brukeren har gitt lov
            ([ADR 20270101-djdk](docs/adr/20270101-djdk-brukerens-ki-agent-kan-endre-kalenderen-nar-brukeren-har-git.md))
      - [x] Leveranse 10, del 1: «Foreslå middager» regner med åpnede pakker ([ADR 20270101-vmzd](docs/adr/20270101-vmzd-apnede-pakker-teller-som-penger-i-menyforslag.md)). Virker når varene får holdbarhet
      - [x] Leveranse 10: holdbarhet og pakninger for varene som oftest blir til overs (Kunnskap, [#1068](https://github.com/peohol/etisk-mat/issues/1068))
      - [ ] Kunnskap: dager etter åpning for kokosmelk, fersk mozzarella, kremfløte og crème fraîche, som fortsatt mangler kilde vi har lest
      - [x] Leveranse 10, del 2: handlelista bruker rester på tvers av handleturene, viser hva som blir til overs, og kjøper en pakke til når den første ikke holder
      - [x] Leveranse 11, del 1: oppsummering av de siste 30 dagene, nederst i kalenderen ([ADR 20270101-b7xm](docs/adr/20270101-b7xm-oppsummeringen-av-maltidene-regnes-av-det-som-er-laget-og-sp.md)). Vises når ti måltider er registrert
      - [ ] Leveranse 11, del 2, når det finnes en måned med historikk (ca. 28.01.2027): se over tallene, ernæring over tid, skårer og hvilke retter som bidrar mest
      - [ ] Leveranse 12: egne tidsanslag, når noen har notert tiden minst fem ganger
      - [ ] Neste endring i `apply_calendar_changes`: bygg `after` bare av radene funksjonen selv endret (kontrollen av #1066)
      - [ ] Brukerens KI-agent: registrere som laget, porsjoner og valgt tilbehør, hvis noen savner det
      - [x] Tilbehøret med i kontrollen av menyen for brukerens KI-agent (`check_menu`: pris, varer og allergener)
      - [x] Menyforslag: ønske om fiskemiddager og prisgrense per middag
      - [x] Tilbehøret følger det faste kostholdet: en veganer får pitabrød eller ris til linsesuppen, ikke loff
      - [ ] Menyforslag: beskjed om lite protein (reglene er klare: docs/plans/hele-maltider.md, del 1)
      - [ ] Vurder å la «egnet som rest» gjelde retten uten det som kokes nytt. Nå står gryter med ris som ukjent
            (ønske fra Kunnskap)
      - [ ] Kunnskap fyller ut og kontrollerer alle middagene, så resten
- [x] Egen ikonstil: Naturhåndbok, valgt av Peder, er innført i hele appen
      ([formspråk](design/ikonverksted/formsprak.md)).
- [x] Illustrasjoner: Naturhåndbok i trykk, valgt av Peder, står på sju steder i appen
      ([regler](design/illustrasjoner/formsprak.md)).
- [x] Teksturer på flatene (stein, papir, keramikk og filmkorn) er prøvd og valgt bort av Peder
      ([hvorfor](design/materialer.md)).
- [x] Ny typografi: Naturhåndbok (Literata og Source Sans 3), valgt av Peder, er innført i hele appen
      ([regler](design/typografi.md)).
- [x] «Mest for pengene», bestilt av Peder, erstatter de fire sorteringene på skår per krone
      ([modell og simulering](docs/scoring/value-for-money-1.0.0.md)). P50 er i 2026-kroner og vurderes på nytt når
      matprisene har steget merkbart.
- [ ] Et bedre porsjonssystem, bestilt av Peder: [utredning, simulering og plan](docs/plans/porsjonssystem/README.md)
      er vedtatt og innføres steg for steg.
  - [x] Steg 1: USDA som reserve for vekt, og tolv rettede mengder
        ([ADR 20261231-d6v7](docs/adr/20261231-d6v7-usda-som-reserve-for-vekt.md)). Fasiten er regnet på nytt for de ni
        rettene der antallet eller en vekt er endret
  - [x] Steg 2: referanser, lagring og kontroll av standardporsjonen
        ([ADR 20270101-h4x4](docs/adr/20270101-h4x4-standardporsjoner-ved-siden-av-kildens-antall.md)). Ingen tall på
        nettstedet er endret
  - [x] Steg 3: standardporsjoner i de 38 rettene på nettstedet, ti med nytt antall, og samme regel for tilbehør i alle
        retter. De 15 nye versjonene er vist på nettstedet
  - [x] Agentene vurderer porsjonene i nye oppskrifter, og en oppskrift publiseres ikke før det er gjort
  - [x] Agentene kan velge et annet antall enn kilden i nye oppskrifter når kildens gir en uvanlig porsjon (Peders ja
        01.01.2027)
  - [x] Anbefalt tilbehør senker ikke lenger kravet til hovedretten når antallet kontrolleres (#1106)
  - [ ] Etter ti nye oppskrifter: stemmer kodens forslag med Kunnskaps vurdering for minst åtte? De ni oppskriftene i
        filene som ikke er på nettstedet, vurderes når de eventuelt skal vises
  - [x] Steg 4: kcal-målet gjelder hele måltidet, og virker likt i oppskrift, matlaging, oversikt, handleliste og for
        brukerens KI-agent ([ADR 20270101-wq7m](docs/adr/20270101-wq7m-kcal-malet-gjelder-hele-maltidet.md))
  - [x] Steg 5: publisering krever vurdert porsjon, og menyplanen bruker `completeFor`
  - [ ] Opprydding: de gamle feltene for anslått antall, og kildesjekk av vekten til varianter (#1034)
- [x] Skårene vises som ringer med tall, godkjent av Peder ([regler og åpne faglige spørsmål](design/skarer.md)). Ikke
      prøvd i Safari.
- [x] Mørk modus på hele nettstedet, bestilt av Peder. Teksturene fra materialverkstedet tas ikke i bruk
      ([regler](design/farger.md)). Ikke prøvd i Safari.
- [x] Ny layout: «Din blanding», godkjent av Peder, er innført i hele appen ([regler](design/layout.md)). Ikke prøvd i
      Safari på iPhone.
- [x] Uavhengig fasit for beregninger på hele oppskrifter
      ([#603](https://github.com/peohol/etisk-mat/issues/603), høy): fasit for tzatziki, gresk salat og
      speilegg (Kunnskap, [#602](https://github.com/peohol/etisk-mat/issues/602)) og gram for falafel og
      rød linsesuppe testes i [`docs/scoring/fasit/`](docs/scoring/fasit/README.md). Dev-avvikene
      (#620, #621, #622) og [#628](https://github.com/peohol/etisk-mat/issues/628) er rettet: eldre
      redaktørpriser skjuler ikke lenger prishull, og fasittesten regner med prisradene og klimabevisene
      fra databasen (`pnpm fasit:prisgrunnlag`, `pnpm fasit:klimagrunnlag`,
      [#635](https://github.com/peohol/etisk-mat/issues/635)). Ingen `knownDeviation` står igjen. Alle
      linjer i de tre oppskriftene har pris, og kroner per porsjon med spenn er regnet inn i fasiten
      ([#623](https://github.com/peohol/etisk-mat/issues/623)). Speilegg er regnet med pepper og
      havsalt, som på nettstedet. `get_recipe` viser oppskriften med redaktørendringer, og fasittesten
      krever at linjene er de leseren får (`pnpm fasit:sjekk`,
      [#649](https://github.com/peohol/etisk-mat/issues/649)). Kunnskap har prøvd testen og lukket saken.
      Testen bruker også næring, vekt og «ikke aktuelt» fra databasen (`pnpm fasit:ingrediensgrunnlag`), og
      «ikke aktuelt» teller som dekket med bidrag 0 i energi, næring, klima og pris
      ([#884](https://github.com/peohol/etisk-mat/issues/884)).
- [x] Fullfør adminavviklingen ([#607](https://github.com/peohol/etisk-mat/issues/607), middels).
      Spørsmålskort, innebakte forslag og hull-hint er fjernet (ADR 20261226-14sp), og den gamle
      Routinen er avslått. «Ny oppskrift» tar imot lenke til Wikibooks Cookbook
      (ADR 20261226-0mm0). Pilot B, pilot E og første bestilling til utføreren er gjennomført
      (resultater i ADR 0180, 0188 og 0192), nye ingredienser når agentkøen (ADR 20261226-gh79), og
      `/admin/ingredients` og «Send til ny kjøring» er fjernet. Tilbakeholdte oppskrifter går videre
      når dataene er på plass (ADR 20261226-z9zq), vist i PR #690.
- [ ] Gjøre om en beslutning om en ny ingrediens gjennom agentkøen
      ([#688](https://github.com/peohol/etisk-mat/issues/688), lav).
- [ ] Stegene etter en kjøring går av seg selv ([#696](https://github.com/peohol/etisk-mat/issues/696),
      høy): `advance_recipe_flow` fører oppskriftene videre, og det bestilles høyst én kjøring om gangen
      (ADR 20261226-d56f). Fastlåste oppgaver åpnes igjen når årsaken er borte,
      og en oppskrift kan kjøres på nytt når bare koden er rettet (#726). Prøven med de fire
      pilotoppskriftene er ferdig. Gjenstår: et helt løp fra ny innsending til vurdering uten kall for hånd,
      i den store piloten. Timesvakten har Peders ja (26.12) bare for den.
  - [x] Funn i den store piloten: duplikatkontrollen ser alle oppskriftene, «1 (heaping) tbsp» leses som en
        spiseskje, og en feil i uthentingen kan rettes uten å starte på nytt (#1109). Testene tåler nye oppskrifter
        (#1108, #1131), og stegene kan dele en mengde når delene blir hele (#1108). Mel får kategori og miljøtall etter råvaren,
        og ghee regnes som smør og ikke planteolje (#1112). «2 toppede ss» følger porsjonene, og naturris og malt
        ingefær vises ikke lenger som glutenholdige (#1120). Kokevann som helles av, regnes ikke med i vekt
        og skår (#1121, `recipe-mass@1.9.0`). Vekten av et stykke leses når den er et intervall (#1124), og mel uten
        mengde, som fisk vendes i, regnes av det som fester seg (#1125). Hamburgerbrød og andre varer med vekten i en
        lagret rad får standardporsjon (#1136). Timiankvister og safrantråder vises uten å telle i skårene, og
        kokebanan og svarte bønner ved siden av retten får 50 g per person (#1140). Testene av måltider og porsjoner
        bruker rettene leserne ser, ikke nye versjoner som venter på «Gjør synlig» (#1147).
- [x] Kikertgryten har fått tiden «5–10 minutter» tilbake ([#862](https://github.com/peohol/etisk-mat/issues/862)).
- [x] Vekt oppgitt med bein eller skall regnes om til det som spises, likt i næring, klima, dyrevelferd og etikk,
      og prisen følger vekten man kjøper ([#868](https://github.com/peohol/etisk-mat/issues/868),
      [ADR 20261228-7bss](docs/adr/20261228-7bss-vekt-oppgitt-med-bein-regnes-om-til-det-som-spises.md)).
- [x] Hermetikk oppgitt med boksens vekt regnes uten væsken, med andelen fra en butikkvare
      ([#910](https://github.com/peohol/etisk-mat/issues/910), tillegg i samme ADR, `recipe-mass@1.3.0`), også når
      bare fremgangsmåten sier at væsken helles av ([#1078](https://github.com/peohol/etisk-mat/issues/1078)).
      Nettsiden og brukernes KI-agenter sier det samme om vekten.
- [x] Gamle priser på kalvekjøtt, hvitvin og 41 andre varer justeres med varegruppen Kunnskap har valgt
      ([#951](https://github.com/peohol/etisk-mat/issues/951)).
- [x] Av panering på fisk regnes bare det som fester seg, og prisen av alt
      ([#869](https://github.com/peohol/etisk-mat/issues/869),
      [ADR 20261228-v9z5](docs/adr/20261228-v9z5-av-panering-regnes-bare-det-som-fester-seg.md)). For kjøtt og
      annen mat mangler en kilde, så der teller alt.
- [x] Ris og annet tilbehør «til servering» får kildens porsjon per person, og olje på mat i ovnen regnes ut etter
      egen tillatelse ([#900](https://github.com/peohol/etisk-mat/issues/900), ADR 0184 pkt. 8 og 18). Leseren ser
      at en standardporsjon er et anslag ([#770](https://github.com/peohol/etisk-mat/issues/770)).
- [x] Avvik fra kilden registreres av Dev og rettes av agentene med uavhengig kontroll
      ([#881](https://github.com/peohol/etisk-mat/issues/881),
      [ADR 20261228-8nc8](docs/adr/20261228-8nc8-avvik-fra-kilden-registreres-av-dev-og-rettes-gjennom-agentk.md)).
      Laksen og kikertgryten er registrert. Kontrollen av ferdige oppskrifter godtar andelen koden har regnet ut.
- [x] Kylling uten skinn prises etter varen man kjøper, med skinn
      ([#886](https://github.com/peohol/etisk-mat/issues/886), `recipe-price@1.4.0`).
- [x] Næring «ikke aktuelt» for sauser og smakstilsetninger gjelder bare opptil 1 ss per oppskrift
      ([#890](https://github.com/peohol/etisk-mat/issues/890)). Sjekken for publiseringsklar bruker samme grense
      ([#938](https://github.com/peohol/etisk-mat/issues/938)). Laks med chilisaus holdes tilbake til sausen har
      næring ([#941](https://github.com/peohol/etisk-mat/issues/941)).
- [x] Næring kan hentes fra USDA når Matvaretabellen mangler matvaren
      ([ADR 20261229-364k](docs/adr/20261229-364k-naering-fra-usda-nar-matvaretabellen-mangler-matvaren.md)).
- [x] USDAs tabell (SR Legacy, 5099 matvarer) er lagt inn.
- [x] Hele kyllingfileter, salat som tilbehør og urter i blader kan regnes eller vises uten vekt i kilden
      (ADR 0184 pkt. 19, [#957](https://github.com/peohol/etisk-mat/issues/957)). Kunnskap registrerer reglene og
      løser de tre linjene.
- [x] Mengder repo-eier oppgir til egne oppskrifter, retter kildeteksten
      ([#978](https://github.com/peohol/etisk-mat/issues/978),
      [ADR 20261229-tgz1](docs/adr/20261229-tgz1-svar-fra-eieren-retter-teksten-til-egne-oppskrifter.md)).
- [x] Kontrollen av kildens mengder godtar vekten når linjen har både volum og vekt («4 ss misopaste (70 g)»,
      ADR 0101, tillegg, [#978](https://github.com/peohol/etisk-mat/issues/978)).
- [ ] Lasagnen kjøres på nytt med svarene, også 300 g (anslag) for de 16 lasagneplatene
      ([#978](https://github.com/peohol/etisk-mat/issues/978)).
- [x] Et svar fra eieren kan gjelde én av to like linjer, og en godkjent pakkevekt beholdes på uendrede linjer når
      kilden leses på nytt ([#985](https://github.com/peohol/etisk-mat/issues/985), ADR 20261226-n31x, tillegg).
- [ ] Kunnskap fyller sterk chilisaus med `fdc:174527`
      ([#941](https://github.com/peohol/etisk-mat/issues/941)).
- [x] Tørket basilikum er en egen ingrediens, og linjer med «tørket» bruker den når den finnes
      ([#887](https://github.com/peohol/etisk-mat/issues/887)).
- [x] Databasetestene går ikke lenger ut på tid når GitHub-maskinen er treg: importen skriver uavhengige rader
      samtidig ([#783](https://github.com/peohol/etisk-mat/issues/783)).
- [x] Store og små stykker får kildens vekt for størrelsen når oppskriften oppgir den
      ([#918](https://github.com/peohol/etisk-mat/issues/918), `recipe-mass@1.4.0`). Fiskegryten må kjøres på nytt.
- [x] Olje og annet som er blandet i strøet, teller med samme andel som strøet
      ([#919](https://github.com/peohol/etisk-mat/issues/919), `recipe-mass@1.5.0`).
- [x] Brød uten egen skivevekt (challah) kan låne den fra et lignende brød, merket som lånt
      ([#922](https://github.com/peohol/etisk-mat/issues/922)).
- [x] Databasen har de samme linjefeltene som oppskriftsfilene, og et spørsmål som er åpnet på nytt, forsvinner ikke i
      neste kjøring ([#924](https://github.com/peohol/etisk-mat/issues/924)).
- [x] Bare egget i challah teller i dyrevelferden, og leseren får vite det når en sammensatt vare teller som helt
      animalsk ([#928](https://github.com/peohol/etisk-mat/issues/928)).
- [x] Pepperkorn, kanelstang og kardemommekapsler i stykk kjennes igjen på linjen og trenger ikke vekt
      ([#933](https://github.com/peohol/etisk-mat/issues/933)). Risen med tofu må kjøres på nytt.
- [x] Kokt ris: «2 cups cooked rice» regnes om til tørr vekt i koden, så retten får 384 kcal fra risen og ikke 1 300
      ([#932](https://github.com/peohol/etisk-mat/issues/932), `recipe-mass@1.6.0`). «Kokt ris» slås sammen med «Ris»,
      og ris med svarte bønner er kjørt på nytt. Andre kokte kornvarer og belgvekster legges til når en rett
      trenger dem.
- [x] En avgjørelse gjelder bare ingrediensen den ble tatt for, også når linjer er fjernet eller lagt til
      ([#943](https://github.com/peohol/etisk-mat/issues/943), ADR 0117). Frikadellene er kjørt på nytt.
- [x] Brukernes egne KI-agenter får de veiledede stegene, så de ikke nevner en ingrediens som er tatt ut
      ([#773](https://github.com/peohol/etisk-mat/issues/773)). Den eldre stegteksten i admin rettes for seg.
- [x] Cashewnøtter har forhøyet avskogingsrisiko, og rosiner lav
      ([#935](https://github.com/peohol/etisk-mat/issues/935)).
- [x] Hermetisk mais er en egen ingrediens fra Matvaretabellen 06.736, og en hermetisk linje får den hermetiske varen
      når begge finnes ([#913](https://github.com/peohol/etisk-mat/issues/913)).
- [x] Funn fra kjøringen av de neste middagene (PR 909): innhentingen lager ikke lenger en ny ingrediens med
      samme navn som et utkast, britisk gassmerke regnes om til celsius, cherrytomat får klimatallet for tomat,
      og fiskeslag som lysing gir allergenet fisk (ukjente fiskeslag får «ukjent innhold»).
- [x] Koordinatoren sender inn lenker til oppskrifter repo-eier har bestilt, bare fra godkjente kilder
      ([ADR 20261228-mpzw](docs/adr/20261228-mpzw-agenter-sender-inn-oppskriftslenker-repo-eier-har-bestilt.md)).
- [x] Agentkøen for nye ingredienser etter pilot B
      ([#684](https://github.com/peohol/etisk-mat/issues/684), høy): nære slektninger foreslås, kontrolløren
      ser klima og dyrevelferd, type hull kan velges, og en oppgave som ikke er prøvd, beholder forsøkene.
- [x] En riktig, usikker ingredienskobling kan bekreftes i agentkøen med uavhengig kontroll, og kommer
      ikke tilbake ved neste kjøring ([#713](https://github.com/peohol/etisk-mat/issues/713), ADR 0117).
- [x] Ingen umerkede anslag i importerte oppskrifter ([#674](https://github.com/peohol/etisk-mat/issues/674),
      høy). Antall porsjoner må være belagt i kilden, ellers holdes oppskriften tilbake; vekt per del
      kommer fra Matvaretabellen, og innhentingen finner riktig variant og kategori (ADR 20261226-a2bw).
      Et anslått antall foreslås og kontrolleres av agenter og vises som «ca. 4 porsjoner (anslått)».
- [x] Oppgir kilden et intervall av porsjoner («6–8»), ser leseren hele, og koden regner med midten, rundet
      opp (#674, avklaring 4e3b0f5f). Gjelder caprese, arme riddere og grønnsaksuppe. Alle tre er skåret slik.
- [x] Tider, grader og mengder i importerte oppskrifter må stå i kilden
      ([#689](https://github.com/peohol/etisk-mat/issues/689), ADR 20261226-hp95). Mangler samlet tid i
      kilden, står den tom.
- [x] Mengder kilden ikke oppgir, er rettet i ti eldre oppskrifter
      ([#695](https://github.com/peohol/etisk-mat/issues/695)). Tre varer mangler kildebelagt vekt for
      målet kilden bruker (helt brød, bunt persille og hakket fersk tomat).
- [x] Forny 76 gamle priser og fyll ti prishull med prisdato og merket hel eller renset
      ([#702](https://github.com/peohol/etisk-mat/issues/702)). Fasiten for tzatziki, gresk salat og
      speilegg er regnet på nytt med de nye prisene.
- [x] Amerikanske pannekaker og tabbouleh har kildens antall porsjoner, 3 og 8
      ([#681](https://github.com/peohol/etisk-mat/issues/681)).
- [x] Én ingrediensidentitet: id, kategori og katalog likt i korpus, database, søk, agent-API og
      skåring, og sletting kan angres ([#608](https://github.com/peohol/etisk-mat/issues/608),
      [#653](https://github.com/peohol/etisk-mat/issues/653), ADR 20261226-ggqg).
- [x] Prisen tar hensyn til skall, stein og skrell
      ([#645](https://github.com/peohol/etisk-mat/issues/645), ADR 20261226-v3f7): butikkprisen for en hel
      vare deles på spiselig andel fra Matvaretabellen, og hver vare er merket hel eller renset.
- [x] Prissøket kjenner butikkenes navn på ingrediensene, som «cayennepepper»
      ([#638](https://github.com/peohol/etisk-mat/issues/638), ADR 20261226-zbfb).
      Nye navn legges inn med en gjennomgått migrasjon; agentene har ingen fullmakt til det (Peder 26.12.2026).
- [x] Bare ferske butikkpriser teller, og gamle priser kan listes og fornyes
      ([#640](https://github.com/peohol/etisk-mat/issues/640)).
- [x] Gamle butikkpriser justeres med SSBs prisindeks og vises som «anslått», og priser over tre år brukes
      ikke ([#730](https://github.com/peohol/etisk-mat/issues/730), ADR 20261226-8ene). Indeksen hentes på nytt
      hver måned.
- [x] Prissøket varsler om barnemat, økologiske varer, grossistpriser og urter i potte, og velger dagligvarepris når
      varen har det ([#641](https://github.com/peohol/etisk-mat/issues/641),
      [#665](https://github.com/peohol/etisk-mat/issues/665)). En butikkpris over 90 dager slår aldri en fersk
      (ADR 0179).
- [x] Løsvekt og andre varer uten strekkode kan velges som pris
      ([#639](https://github.com/peohol/etisk-mat/issues/639), ADR 0179).
- [x] Sikkerhetsherding ([#611](https://github.com/peohol/etisk-mat/issues/611), middels):
  - [x] Pakkene er oppdatert, GitHub-kjøringene er festet til commit-SHA, og Dependabot holder begge ved like.
  - [x] Bare appens egne skript kan kjøre på sidene (CSP med nonce).
  - [x] Engangskoden utløper, og resten av innstillingene i Supabase er i orden.
  - [x] Zod 4, uten det kjente hullet i versjon 3 ([#1089](https://github.com/peohol/etisk-mat/issues/1089)).
- [x] Innlogging med engangskode på e-post i stedet for passord (Peder 26.12.2026, ADR 0047).
- [x] Innlogging med passkey og med QR-kode som skannes med mobilen (Peder 27.12.2026, ADR 20261227-te5c).
- [x] Engangskoden logger inn av seg selv når alle sifrene er skrevet eller limt inn (Peder 31.12.2026).
- [x] Sikkerhetskopier og testrapporter krypteres før de lagres i GitHub (ADR 0183, tillegg 26.12.2026).
- [x] En ingrediens uten vekt («1 pakke spinat») stopper publisering som en egen sak, går til agentene
      og navngis i vurderingene, også i publiserte oppskrifter
      ([#582](https://github.com/peohol/etisk-mat/issues/582), ADR 0190 pkt. 10–11), og
      «1 pakke» får vekten av en vanlig norsk pakke (Peder 26.12.2026, ADR 0184 pkt. 12).
- [ ] «1 bunt» og «1 brød» får vekten av en vanlig norsk butikkvare av typen kilden beskriver (Peder
      26.12.2026, ADR 0184 pkt. 14). Gjenstår: Kunnskap legger inn persillen i tabbouleh og brødet i
      bruschetta.
- [ ] En ingrediens uten vekt per volum eller stykk kan låne den fra en lignende matvare, merket som
      stedfortreder ([#723](https://github.com/peohol/etisk-mat/issues/723), Peder 26.12.2026, ADR 0184
      pkt. 15). Vekten er lagt inn for hvitløk, lime og tomat, og oppskriften viser hvilke vekter som er
      lånt. Gjenstår: guacamole og pico de gallo kjøres på nytt.
- [ ] Et steg som nevner en ingrediens som er tatt ut av oppskriften, blir en sak som holder publisering tilbake
      (ADR 0102, tillegg 26.12.2026). Gjenstår: tabbouleh kjøres på nytt uten oliven i stegene.
- [ ] En egen rett brukt som ingrediens kobles til oppskriften på den, med vekt regnet ut derfra
      ([#758](https://github.com/peohol/etisk-mat/issues/758), ADR 0120/0121), og vekt som mangler inne i en
      underoppskrift, navngis i saken ([#748](https://github.com/peohol/etisk-mat/issues/748)). Gjenstår: Kunnskap
      kobler pico de gallo i guacamole når tomaten har fått vekt, og guacamole kjøres på nytt.
- [x] En rett kan ikke gjøres synlig før underoppskriften er klar
      ([#775](https://github.com/peohol/etisk-mat/issues/775), høy, ADR 0157 tillegg 26.12.2026). Admin viser
      hvilken oppskrift den venter på, og full seed følger samme regel.
- [x] Den manuelle seed-kjøringen viser ikke oppskrifter som mangler data, og sier hvilke den hoppet over
      ([#742](https://github.com/peohol/etisk-mat/issues/742), ADR 0190 pkt. 12). Den måler med samme regel som
      «Gjør synlig».
- [x] Et klimatall som mangler, vises som hull også når ingrediensen har andre miljødata
      ([#750](https://github.com/peohol/etisk-mat/issues/750), ADR 20261214-0rc7 pkt. 6–9). Smør er fylt og regnet
      med i de publiserte rettene i katalogen.
- [x] Et klimatall fra databasen fjerner ikke lenger de andre miljøtallene ingrediensen har i filene, og
      pipelinen og nettstedet bruker samme regel ([#764](https://github.com/peohol/etisk-mat/issues/764)).
      Ferdige oppskrifter kan kjøres på nytt etter en koderettelse (`codeFix`), og bananbrød er kjørt på nytt.
- [x] En ny kjøring starter fra oppskriften, så kildelinjer og rettede ingredienser ikke går tapt
      ([#798](https://github.com/peohol/etisk-mat/issues/798), ADR 20261226-d56f pkt. 8).
- [x] Økotoksisitet og avskogingsrisiko mangler ikke lenger for ingredienser med klimatall, og hull i
      økotoksisiteten vises ([#801](https://github.com/peohol/etisk-mat/issues/801), ADR 20261226-r8cf pkt. 7–9).
- [x] Banan, avokado, brunt sukker, honning og sju andre varer har fått avskogingsrisiko
      ([#805](https://github.com/peohol/etisk-mat/issues/805), ADR 20261226-r8cf pkt. 10–11).
- [x] En ferdig oppskrift som bare regnes ut på nytt, beholder plassen sin på eller utenfor den offentlige
      katalogen (ADR 0157, tillegg).
- [x] Olje som dryppes over en ferdig rett uten oppgitt mengde, regnes som 5 g per porsjon og vises som anslag
      (ADR 0184 pkt. 17). Caprese har fått oppgave.
- [x] To oppskrifter som sendes inn samtidig, overskriver ikke lenger hverandres kjøringslogg.
- [x] Smør og olje til steking i panne eller på brød regnes ut når kilden ikke oppgir mengden, og vises som
      «ca.» og «anslått mengde» ([#728](https://github.com/peohol/etisk-mat/issues/728), høy, ADR 0184
      pkt. 13). Smøret er med i arme riddere, grønnsaksuppe og osteomelett. Lasagne har fått
      oppgaver.
- [ ] Ti eldre oppskrifter har fått oppgaver for porsjonsanslag og linjer uten mengde som ingen har avgjort
      (bruschetta, guacamole, pico de gallo, tabbouleh, salsa, bananbrød, gulrotsuppe, potetmos, pannekaker og
      lasagne; ADR 20261226-a2bw). Ingen av dem er synlige på nettstedet. Gjenstår: Kunnskap avgjør dem.
- [x] Olje som helles over brød, regnes ut med 8 g per 100 g brød når kilden ikke oppgir mengden (Peder
      26.12.2026, ADR 0184 pkt. 16). Bruschetta har fått 20 g.
- [x] Feil ingrediens på en linje og stekefett som mangler på listen, blir saker agentene kan rette
      ([#787](https://github.com/peohol/etisk-mat/issues/787),
      [#769](https://github.com/peohol/etisk-mat/issues/769), ADR 20261226-csfr). Oljen i gazpacho og
      chilien i salsa er rettet, og begge er kjørt på nytt.
- [ ] Caprese bruker fersk mozzarella som egen ingrediens
      ([#802](https://github.com/peohol/etisk-mat/issues/802)). Næring, klima, dyrevelferd og
      pris er på plass. Gjenstår: caprese kjøres på nytt.
- [x] Prisen på varer i lake bygger på vekten uten lake når Kassalapp oppgir den, og varer der butikkene er klart
      uenige om vekten, avvises ([#807](https://github.com/peohol/etisk-mat/issues/807),
      [#810](https://github.com/peohol/etisk-mat/issues/810), ADR 0191 pkt. 6–8). Prissøket viser samme kilopris
      som lagringen.
- [x] Hermetikk i væske prises uten væsken, og ferdig kraft etter hvor mye kraft pakningen gir
      ([#870](https://github.com/peohol/etisk-mat/issues/870),
      [#871](https://github.com/peohol/etisk-mat/issues/871), ADR 20261228-zez8).
- [x] Retter med parmesan og andre oster med animalsk løpe får forbehold i stedet for «Vegetarisk»
      ([#880](https://github.com/peohol/etisk-mat/issues/880), ADR 20261226-s80c pkt. 8).
- [x] Flyten avbryter oppgaver om nye ingredienser som ingen oppskrift bruker lenger (ADR 20261226-d56f pkt. 10).
- [x] Kilden kan hentes på nytt for en oppskrift vi alt har, når siden er endret
      ([#786](https://github.com/peohol/etisk-mat/issues/786), ADR 20261226-n31x). Potetmos er hentet på nytt og
      kontrollert. Oppgaver om problemer som er borte, avbrytes av seg selv.
- [x] Olje til frityr regnes ut for søtpotetfries, med pommes frites som tydelig merket stedfortreder
      ([#751](https://github.com/peohol/etisk-mat/issues/751), ADR 0184 pkt. 11).
- [x] Forhåndsvisningen i admin og vekten agentene ser når de anslår porsjoner, bruker databasen på samme måte
      som nettsiden ([#708](https://github.com/peohol/etisk-mat/issues/708),
      [#755](https://github.com/peohol/etisk-mat/issues/755)).
- [x] Dijonsennep har vekt per teskje: tettheten lånes fra «Sennep» i Matvaretabellen, næringen ikke
      ([#718](https://github.com/peohol/etisk-mat/issues/718)). En ingrediens som bare låner bort vekt og
      ikke er i noen oppskrift, vises ikke som datahull.
- [x] Sterk chilisaus har vekt per ml, lånt fra eplecidereddik, så prisen kan fylles
      ([#738](https://github.com/peohol/etisk-mat/issues/738)).
- [ ] Følg opp risikobasert CI (ADR 20261212-d125) rundt 19.12: sjekk at nattlig full kjøring ikke
      har funnet feil som PR-utvalget slapp gjennom, og at Vercel-hoppene ikke har holdt tilbake en
      nødvendig utrulling.

## Små åpne punkter

- [ ] Redaktøren kan ikke fjerne en hentet Matvaretabellen-rad for næring på ingredienssiden
      (kontrollen kan underkjenne den). Legg den til i den felles fjerningsmodulen.
- [ ] Eget felt for antatt tetthet på prisversjonen (i dag sporbart bare i begrunnelsesteksten).
- [ ] Mulig innstramming: la en regel med `fill_environment_hole` også bære stedfortreder-kategorien,
      så koden (ikke bare kontrollen) sikrer at agenten velger kategorien redaksjonen bestemte.
- [x] Agentene kan velge AGRIBALYSE-rader for klima, merke næring som samme matvare eller stedfortreder og
      rette kategorien på nye ingredienser (#683, ADR 20261226-r8cf).
- [x] `get_ingredient` og ingrediensside viser vekten som faktisk brukes (tetthet, vekt per stykk) med
      kilde, også fra lagrede rader (#700), og honning regnes ikke lenger for tung per skje, heller ikke i
      databasens kopi (#694).
- [x] Honning, majones og andre animalske varer utenfor de animalske kategoriene gir ikke lenger «Vegansk»
      eller dyrevelferd 100, og usikre varer som loff får forbehold (#714, ADR 20261226-s80c).
- [x] Allergener som varierer mellom merker (loff) eller er ukjente (krydderblanding), vises på oppskriften og
      tas med i allergenfilteret, og sulfitt i eddik og saft på flaske og sennep i majones er med. Sterk og søt chilisaus er
      egne ingredienser (#722).
- [x] Nye varer i sauser og «annet» som navneregelen ikke kjenner, står som ukjente til de er vurdert, og en
      animalsk hovedingrediens uten mengde gir «Ikke vurdert» dyrevelferd (#714).
- [x] Storfekjøtt har egen vurdering av dyrevelferd (51,75), melkeku avvises for alt kjøtt, og medianen for kjøtt
      er regnet på nytt (49,45) (#760, ADR 20261226-rch8).
- [x] Villfanget fisk har egen vurdering av dyrevelferd (48,25; oppdrettslaks 38,46), og leseren får vite at
      fisken sjelden bedøves (#1013, ADR 20261231-gx7y).
- [x] Et allergen eller et annet valg går ikke lenger tapt når leseren går videre med en gang: det skrives på
      enheten straks og ligger der til kontoen har det (#737).
- [x] Oppskriftskortene viser også dyrevelferd: de samme fire skårene som oppskriftssiden. Lista kan
      sorteres og filtreres på dyrevelferd og på kosthold (Alle, Vegetar, Vegansk), også i søket til brukerens
      egen KI-agent.
- [ ] Slår leseren av «Husk» og går videre før kontoen har svart, kan de lagrede valgene bli liggende på kontoen.
- [x] Svarer ikke databasen, sier siden fra i stedet for å vise oppskrifter som ikke er gjort synlige (#721,
      ADR 20261226-h56t).
- [x] Mangler en ingrediens velferdsdata, får retten likevel skår: uten ingrediensen når utslaget er lite,
      ellers lånt fra lignende dyr, med merknad til leseren. I majones teller bare eggeplommen, og hullet
      stopper ikke «Gjør synlig» (#756, ADR 20261226-vn22).
- [ ] Står honning bare som pynt uten mengde, er den ikke med i skåren, men velferdshullet stopper fortsatt
      «Gjør synlig», og ingen kan fylle det (#756).

## Senere

- [ ] Pipeline-funn: kanonisering, DB-aliaser og regler pipelinen ikke leser
      ([#610](https://github.com/peohol/etisk-mat/issues/610), lav).
- [x] En synlig oppskrift kan skjules og vises igjen fra admin, med historikk
      ([#612](https://github.com/peohol/etisk-mat/issues/612), ADR 0085 tillegg).
- [x] En gammel godkjenning publiserer ikke en ny versjon av oppskriften
      ([#794](https://github.com/peohol/etisk-mat/issues/794), ADR 20261226-n31x tillegg).
- [x] Alle 31 oppskriftene er kategorisert etter måltid, serveringsrolle og rettstype, med faglige kriterier i
      [oppskriftskategorier](docs/product/oppskriftskategorier.md) (#826).
- [x] Utstyr i kategorier med ikoner, på oppskriftssiden og i matlagingsmodus, der oversikten kan skjules
      (#613, ADR 20261226-yheh).
- [x] Oppskrifter har måltid, serveringsrolle og rettstype, med eget filter for hver
      ([#825](https://github.com/peohol/etisk-mat/issues/825), ADR 20261226-j4cn).
- [x] Alt som publiseres, må ha serveringsrolle, også ved overstyring i admin
      ([#825](https://github.com/peohol/etisk-mat/issues/825)).
- [x] Revisjon av fremgangsmåte, utstyr og ingredienslinjer
      ([#959](https://github.com/peohol/etisk-mat/issues/959), ADR 20261229-st09):
  - [x] Visningen: bare nyttig utstyr og nye ferdighetstegn, én «Tilbereding», egenskaper ved varen på linjen, og
        beregningsanslag som ikke ser ut som mengder å måle opp.
  - [x] Nye regler for agentene som skriver og kontrollerer stegene, og filformat for ferdige utkast.
  - [x] Løp som bare skriver stegene på nytt, også fra ferdige utkast.
  - [x] Kildens skjemål og brøker, gresk salat i nytt format, og én knapp for nye versjoner av synlige oppskrifter.
  - [x] De eksisterende oppskriftene kjørt med nye steg og vist på nettstedet.
- [x] Praktiske mengder ved endret porsjonstall
      ([#998](https://github.com/peohol/etisk-mat/issues/998), høy, ADR 20261231-jedn):
  - [x] Motoren, filformatet med kontroll, og rapporten over alle publiserte oppskrifter.
  - [x] Kunnskap: egenskaper for ingrediensene og unntak for oppskriftene i `data/quantities/`.
  - [x] Oppskriftssiden, matlagingsmodusen, notater, steg, næring, miljø, pris og brukerens KI-agent bruker de praktiske
        mengdene, og leseren kan velge nøyaktige mengder under Konto.
  - [x] Handlelisten viser hele pakninger og stykker.
  - [x] Kunnskap: pakning for kokosmelk og fersk mozzarella, og fremgangsmåte for nye ingredienser og oppskrifter.
  - [x] Pakningene for kokosmelk og fersk mozzarella virker, også på handlelisten.
  - [x] Felles evaluering av alle oppskriftene og kort rapport til Peder.
- [x] Rolig og forutsigbar arbeidsflyt i fremgangsmåten (ADR 20261231-h4rj):
  - [x] Nye regler for klargjøring, beholdere, steg og tilbehør, praktisk kontroll og riktig antall boller.
  - [x] Matlagingsmodus: flere timere samtidig, som tåler at siden lastes på nytt, og egen timer for ris og pasta.
  - [x] Alle 38 oppskriftene gjennomgått, og nye steg skrevet til de 17 som trengte det (#959).
  - [x] Oppskriftene med tungvint arbeidsflyt kjørt med nye steg og vist på nettstedet.
- [x] Vekt per stykk fra kildene ([#1064](https://github.com/peohol/etisk-mat/issues/1064), høy, del av #613):
  - [x] Stilk, bukett, blad og filet leses fra Matvaretabellen (ADR 0123, tillegg).
  - [x] Store stykker, små hoder og saften av en lime fra USDA (ADR 20261231-d6v7).
  - [x] Grønnsaker i volum vises i antall (ADR 20261231-jedn).
  - [x] Kunnskap: squash har sin egen vekt per volum fra USDA i stedet for agurkens.
- [ ] Matlagingsmodus og mengder: gjenstående ønsker
      ([#613](https://github.com/peohol/etisk-mat/issues/613), middels).
  - [x] Kunnskap: stykkvektene er kartlagt og sammenlignet med USDA, og små stykker av åtte varer har fått egen vekt
        ([vekt per stykk](docs/product/vekt-per-stykk.md), #1060).
  - [x] Dev: store stykker, stilk, bukett, blad og filet, og antall i stedet for volum for grønnsaker (#1064).
  - [x] Dev: volum når antallet er mer enn 20 % unna, og limesaft i skje i stedet for gram (#1099).
  - [x] Forberedelsene kan skjules og vises i matlagingsmodusen, og valget huskes på enheten.
- [ ] Rekkefølge, timere og bruk av ventetid i matlagingsmodus
      ([#1059](https://github.com/peohol/etisk-mat/issues/1059), høy, ADR 20270101-6wx4):
  - [x] Modellen for rekkefølge, aktiv tid og tilsyn, reglene for råd, og kommando for eksisterende oppskrifter.
  - [x] Kunnskap: rekkefølge på ti pilotretter.
  - [x] Pause, justering og tydelig beskjed på hver timer.
  - [x] Vise om neste steg kan gjøres nå eller må vente, og foreslå noe i ventetiden.
  - [x] Vurdere nytten i piloten før resten av oppskriftene.
  - [x] Kunnskap: rekkefølge på sju retter til med ventetid å bruke (se ADR-en).
  - [ ] Kunnskap: del siste steg i kylling i folie, så den også kan få rekkefølge
        ([#1093](https://github.com/peohol/etisk-mat/issues/1093), lav).
- [ ] Driftsklar før åpning: gjenopprettingsøvelse, dev/prod-skille og Mattilsynet-gaten
      ([#614](https://github.com/peohol/etisk-mat/issues/614), lav).
- [ ] Kilde- og provenance-gaten i faktisk bruk
      ([#615](https://github.com/peohol/etisk-mat/issues/615), lav).
- [x] Mengdeintervaller («2–3 skiver») regnes med høyeste verdi og vises i sin helhet
      ([ADR 0101](docs/adr/0101-deterministic-numbers-and-quantity-cross-check.md) pkt. 5, #616).
- [x] Kunnskap: små faglige oppfølginger fra pilotene (intervall i antall porsjoner, spennvarer for ferske urter)
      ([#616](https://github.com/peohol/etisk-mat/issues/616)).
- [x] Ingredienssiden viser godkjent «ikke aktuelt» med grunn i stedet for manglende data
      ([#1057](https://github.com/peohol/etisk-mat/issues/1057)).
- [x] Enklere fremgangsmåte og riktige ingredienslinjer i 37 oppskrifter
      ([#959](https://github.com/peohol/etisk-mat/issues/959)). Tekstene ligger i `data/pipeline/step-drafts/`.
      Stegene er på plass (#971, #973, #975), og Kunnskap har kontrollert visningen.
- [ ] Vurder Turborepo/Nx hvis antall oppgaver og pakker vokser, og byggesteg for pakker hvis rene
      Node-konsumenter trenger kompilat.

## Venter på faglig grunnlag

Avgjøres av repo-eier med Kunnskap før Dev bygger noe.

- Miljødata for mat kjøpt i Norge: [utredning](docs/scoring/miljorevisjon/norske-data.md) levert, med tre valg til
  Peder ([#1146](https://github.com/peohol/etisk-mat/issues/1146)). Ingen tall i appen er endret.
- Ernæring over tid og bruk av skårene sammen: [forslag 09](docs/scoring/proposals/09-ernaeringsdekning-over-tid.md)
  og regneeksempler levert, og valgene er vedtatt ([ADR 20261227-6v9h](docs/adr/20261227-6v9h-ernaering-over-tid-og-bruk-av-skarene-sammen.md)).
  Bygges i etappe 5 og 6, etter at Peder har evaluert piloten.
- Holdbarhet og oppbevaring: [prøvegrunnlag](docs/product/holdbarhet-og-oppbevaring.md) levert. Kilder og regel
  for rester er vedtatt. Kildene legges i registeret i etappe 4 ([#836](https://github.com/peohol/etisk-mat/issues/836)).
- Pakninger, spiselig andel og svinn: [prøvegrunnlag](docs/product/pakninger-spiselig-andel-og-svinn.md) levert.
  Spiselig andel for fersk spinat i pose gjenstår ([#836](https://github.com/peohol/etisk-mat/issues/836)).
- Hele måltider (leveranse 5): [reglene](docs/plans/hele-maltider.md) er vedtatt ([ADR 20270101-ws1v](docs/adr/20270101-ws1v-hele-maltider-tilbehor-teller-nar-maltider-sammenlignes-og-a.md)) og prøvd på ti nye middager uten uenighet om mengdegrensene. Retten kan ha ett
  standardtilbehør for hver del av måltidet og flere godkjente alternativer, og de tolv rettene som trenger det, har fått tilbehør. «Mest for pengene» og «Foreslå middager» sammenligner hele måltider. Tilbehøret vises i kalenderen, handlelista og matlagingen, og kan
  byttes eller fjernes der. Mengde eller andel i skårene vurderes senere i [#1050](https://github.com/peohol/etisk-mat/issues/1050).
- Revisjon av miljøskåringen ([#1146](https://github.com/peohol/etisk-mat/issues/1146)): [rapport og
  anbefaling](docs/scoring/miljorevisjon/README.md) levert. Gjenstår: Peders svar på spørsmålene i del 8. Formel, vekter og sammenligningsgrunnlag endres ikke før
  han har svart.
- Kunnskapsgrunnlag for menymotoren: [plan](docs/plans/kunnskapsgrunnlag-menymotor.md) og
  [testmenyer](docs/scoring/fasit/menymotor/README.md) levert. Prøvepartiet på fire middager
  ([#857](https://github.com/peohol/etisk-mat/issues/857)) er ferdig, regnet for hånd
  ([fasit](docs/scoring/fasit/README.md)) og [målt](docs/plans/kunnskapsgrunnlag-menymotor.md#10-målt-i-prøvepartiet).
  [Menyopplysninger](docs/product/menyopplysninger-provepartiet.json) er kontrollert, men ikke tatt i bruk.
  De 12 neste middagene er bestilt og i arbeid ([#908](https://github.com/peohol/etisk-mat/issues/908)); alle er regnet
  for hånd ([fasit](docs/scoring/fasit/README.md)). Partiet er
  [målt](docs/plans/kunnskapsgrunnlag-menymotor.md#11-målt-i-partiet-på-tolv).
  [Menyopplysningene](docs/product/menyopplysninger-tolv-middager.json) for alle tolv er skrevet, men ikke tatt i bruk.
- Egen normalisert helseskår per porsjon (bevisst utsatt i ADR 0021; krever terskler og
  valideringsgrunnlag).
- Kalibrering av helseformelen mot kildebelagte næringsdata, og flere variabler som energitetthet.
- Normaliserte prisskårer, når metodikk og terskler finnes.

## Bevisst ikke i drift

Revurderes enkeltvis etter beslutning fra repo-eier; ingen sletting nå (moderniseringsplanen).

- Direkte modelltilkobling (Anthropic-adapteren, ADR 0050) og Inngest. Fil-pipelinen kjøres av
  utføreren (ADR 0192).
- KI-generering av bilder med OpenAIs bilde-API
  ([ADR 0150](docs/adr/0150-entitetsbilder-storage-og-ki-generering.md)). Bilder lastes opp manuelt, eller lages i
  ChatGPT og godkjennes i admin ([ADR 20261226-jks2](docs/adr/20261226-jks2-bilder-fra-chatgpt-som-private-forslag-med-innlogging.md)).
