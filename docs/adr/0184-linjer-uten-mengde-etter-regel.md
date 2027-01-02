# ADR 0184: Linjer uten mengde kan godtas etter en regel fra redaksjonen

- Status: Vedtatt
- Dato: 2026-12-09
- Endrer: ADR 0173 (uklar mengde er den eneste linjeblokkeren). Bygger på ADR 0054, 0181 og 0182.

## Kontekst

Etter ADR 0173 er en linje med uspesifisert mengde (`unspecifiedQuantity`) alltid en blokkerende mangel
(`ill_defined_quantity`). Den eneste veien videre var å sette en mengde (som må stå i oppskriften,
ADR 0181) eller fjerne linjen. I pilot trinn C stoppet derfor «salt og pepper etter smak», olje «til
dryssing», ferske urter uten mengde og valgfritt krydder. Repo-eier svarte 2026-12-09 i «Spørsmål til
deg» (avklaringskøen, ADR 0182) at slike linjer kan publiseres uten mengde, vises slik de står, og ikke
regnes med i skårene.

## Beslutning

1. Ny løsning `accept_unspecified` («Godta uten mengde») for `ill_defined_quantity`. Linjen beholdes
   uten mengde og får markøren `unspecifiedAccepted: true` (bare gyldig sammen med
   `unspecifiedQuantity`). Notatet kan settes til en fast formulering (`UnspecifiedQuantityNote`:
   «etter smak», «til dryssing», «til servering», «til pynt»), aldri fritekst, og bare når linjen ikke
   har et tilberedningsnotat fra før. Markøren settes KUN av `planReviewResolutions`: den fjernes fra
   modellsvaret i `standardizeRecipe` (`withoutModelDecisions`), så en modell aldri kan godta sin
   egen mengdeløse linje.
2. Detektoren flagger ikke en godtatt linje igjen, så den blir ikke en blokker ved neste kjøring. Linjen
   gir ikke massebidrag (som før, `unspecified_quantity`) og teller derfor ikke i skårene.
3. Handlingen er requeue-drevet: gaten vurderer retten på nytt uten blokkeren.
4. **Agenter** kan bare bruke den når en avgjort regel gjelder linjens ingrediens (virkeområdet treffer
   ingrediensen, ingen dimensjon, og oppgavetypen hvis den er satt) OG regelen eksplisitt gir lov til
   det: det valgte svaret har `grants: ["accept_unspecified"]`. Koden tolker aldri svarteksten; at en
   regel finnes, er ikke nok (en regel kan si «anslå» eller «regn ut»). Et fritekstsvar gir ingen
   tillatelse. Den som stiller spørsmålet, setter `grants` på svarvalgene, og redaksjonen velger.
   Ellers avvises forslaget med `no_rule`. Forslaget går som før til uavhengig kontroll, med regelen
   (id, tittel, svar) i kontrolloppgaven. De tre reglene fra 2026-12-09 som sier «uten mengde», fikk
   `grants` med en dataoppdatering bundet til id og valgt svar (migrasjon 20261209960000). Regler for oppskriftsproblemer vises nå også i `claim_task` og `get_task`, fordi
   målet for en `resolve_recipe_issue`-oppgave er ingrediensen på linjen.
5. **Redaktøren** får samme valg i oppskriftsvurderingen («Godta uten mengde»).
6. **Samme mekanisme for ærlige miljøhull (tillegg 2026-12-09).** `grants: ["fill_environment_hole"]`
   på det valgte svaret gir agentene lov til å fylle et dokumentert ærlig miljøhull (ADR 0074) for
   ingrediensene i regelens virkeområde, på samme måte som en redaktørkommentar på hullet. Kategorien
   (her «andre grønnsaker» som stedfortreder) velger agenten etter regelen, og kontrolløren kontrollerer
   fyllingen som før. Regelen om ferske urter (2ee2b97e) fikk `grants` med migrasjon 20261209970000.
   Felles funksjon: `rulesGranting(regler, handling, mål)` i domenet. Målet er hullet som
   `fill_gap`-oppgave, så en regel avgrenset til andre oppgavetyper gir ikke lov.
7. **Antatt tetthet for væsker uten kilde (tillegg 2026-12-09).** `grants: ["assume_water_density"]`
   gir prisutregningen lov til å regne ingrediensen som vann (1 g/ml) når verken ingrediensen selv,
   Matvaretabellen eller FAO har tettheten. Tallet står i koden (`WATER_DENSITY_GRAM_PER_ML`), aldri i
   regelen. En kildebelagt tetthet går alltid foran. Når prisen faktisk er regnet fra volum, får den
   lagrede prisversjonen en fast merknad om antakelsen i begrunnelsen, så den er sporbar på
   ingredienssiden og for kontrolløren. Regelen om vaniljeekstrakt (c2f57179) fikk `grants` med
   migrasjon 20261209980000. Volum i oppskrifter bruker samme antakelse (tillegg
   2026-12-26, #582): vaniljeekstrakt låner tettheten fra vann i registeret over datalån (ADR 0130), så
   nettsiden, pipelinen og agentene regner likt, og lånet vises på ingredienssiden.
8. **Standardporsjon for tilbehør (tillegg 2026-12-09).** Repo-eier valgte «Standardporsjon fra kilde»
   for tilbehør «til servering» (loff, pitabrød). `grants: ["standard_portion"]` gir agenten lov til
   `set_quantity` uten tall i oppskriftsteksten, men bare med nøyaktig mengden koden regner ut:
   `standardServingPortion` (domenet) tar én porsjonsenhet per person fra Matvaretabellens porsjonsmål
   (en telt del som «skive» foran et helt stykke; tvetydig eller manglende vekt gir ingen mengde), og
   mengden settes i gram. Et annet tall avvises med `not_derived_quantity` (opprinnelig `not_standard_portion`), som oppgir kodens tall.
   Kontrolløren får regelen og utregningen (`derivedQuantity`) i kontrolloppgaven. Regel de91d7cf, som
   var avgjort med fritekst uten valgt svar, fikk valgt svar 1 og tillatelsen med migrasjon
   20261209985000.

   **Vekten fra en lagret rad (tillegg 2.1.2027, #1136).** Standardporsjonen bruker de samme vektene som skåringen og
   visningen (`withStoredAndReserveWeights`), også når vekten av et helt stykke bare ligger i den lagrede raden.
   Hamburgerbrød er 80 g, så seks porsjoner er 480 g.

   **Ris og annet uten del eller stykke (tillegg 2026-12-28, #900).** Repo-eier valgte det samme for ris og
   annet tilbehør «til servering». Har varen verken del eller stykke, bruker koden matvarens eget mål
   «porsjon» (ris 55 g tørr). Målet leses bare fra raden ingrediensen selv bruker, aldri fra en
   stedfortreder eller en rad som er lånt for vekten. Har varen del eller stykke, er valget som før.

   **Leseren ser at det er et anslag (tillegg 2026-12-28, #770).** Linjen får notatet «anslått mengde (kilden
   oppgir ingen), én vanlig porsjon per person» (`standardPortionNote`), så mengden vises med «ca.» på
   oppskriftssiden, i matlagingsmodus og til brukerens egen KI-agent. Linjene som fantes, er rettet i filene
   og med migrasjon 20261228140000. Er porsjonen hentet fra en tørr vare (ris, pasta, linser), sier notatet
   «veid tørr», for kokt ris veier omtrent tre ganger så mye.
9. **Relative mengder (tillegg 2026-12-10).** Svaret «La systemet regne ut» på regel 52df4004 gir
   `grants: ["relative_quantity"]` (migrasjon 20261210010000). Agenten foreslår `set_quantity` i gram med
   `relativeToPosition` (linjen mengden er regnet fra; lagres ikke på linjen). Koden leser selv både
   andelen (én verdi mellom 0 og 1 foran «av») og linjen teksten viser til (ingrediensnavnet etter «av»,
   med bøyning: «tomatens» treffer «Tomat») med `relativeQuantityReference`. Ingen eller flere andeler,
   et intervall, eller ingen eller flere linjer som passer, gir ingen mengde, og agentens linje må være
   den samme som kodens. Deretter regner den andre linjens vekt fra kildebelagte vekter (`lineGrams`: gram, tetthet, stykkvekt eller
   delvekt) og krever nøyaktig avrundet produkt. Eksempel: caprese, mozzarella «ca. ¾ av tomatens vekt»,
   1 middels tomat à 95 g (Matvaretabellen) gir 71 g. Andelen leses som ett helt talluttrykk (én
   brøk som «¾» eller «3/4», eller et desimaltall); blandede tall som «1 ¼» eller «1½» og brøker med
   mellomrom gir ingen andel. Har referanselinjen selv et åpent mengde- eller koblingsproblem, eller en
   vedtatt løsning som ikke er innført ennå, avvises forslaget med `reference_unsettled`, og kontrollen
   sjekker det samme på nytt før godkjenning (ellers blir forslaget utdatert og legges i kø igjen).
10. **Godtatt linje er ikke valgfri (tillegg 2026-12-10; endret 2026-12-29: en linje kilden selv kaller valgfri,
    forblir valgfri, [ADR 20261229-st09](20261229-st09-fremgangsmate-utstyr-og-ingredienslinjer-etter-praktisk-nytt.md)
    pkt. 9).** Kontrollen avviste caprese-forslaget for
    «italiensk krydder (eller oregano og pepper)», fordi linjen ble stående som valgfri og uten
    «etter smak». `accept_unspecified` betyr at linjen hører til oppskriften, så den settes nå til
    ikke-valgfri. Et eksisterende notat overskrives fortsatt aldri. Den faste formuleringen erstatter et
    tomt notat eller en annen fast formulering, og ellers settes den foran
    («etter smak, eller oregano og pepper»).
11. **Olje til frityr (tillegg 2026-12-10).** Regel fe7a3524 («Hvor mye olje regner vi med når noe
    stekes i frityr?») er avgjort med «Kildebelagt opptak», og repo-eier valgte kilden Angor 2023 på et
    beslutningskort. Svaret får `grants: ["frying_oil_uptake"]` (migrasjon 20261210020000), og kilden er
    lagt i kilderegisteret som `src-angor-2023-falafel` (CC BY, `density`). For en linje der teksten
    sier «frityr», regner koden ut oljen som det kildebelagte oljeinnholdet i den stekte retten
    (`FRYING_OIL_UPTAKE_STUDIES`, 23,96 % for falafel) ganget med rå vekt av linjene som stekes
    (`friedLines`: alle andre linjer enn oljen, unntatt valgfrie linjer og tilbehør med fast formulering
    som «til servering»; har oppskriften flere seksjoner, f.eks. en egen saus, gir koden ingen mengde).
    Studien må treffe oppskriftens tittel. Hver linje som stekes, må ha kildebelagt vekt (også godkjente
    datalån for tetthet), og ALLE andre linjer må være avklart, også de som ikke telles, fordi et vedtak
    kan gjøre en valgfri linje til noe som stekes (ellers `reference_unsettled`, og kontrollen sjekker
    det samme). Studien oppgir ikke vekt før og etter steking, så koden antar at
    stekt vekt ≈ rå vekt. Antakelsen følger ordrett med i forslaget. Andre retter trenger eget
    opptakstall fra en godkjent kilde.

    **Kildens mengde går foran (tillegg 2026-12-10).** Opptaket kan ikke være større enn oljen
    oppskriften bruker. Oppgir kildens egen ingrediensliste (uthentingen før standardisering) en mengde
    fett til steking, f.eks. «½ cup vegetable oil … for frying», avvises utregningen med
    `source_states_quantity` (`sourceStatesFryingFatQuantity`). Kan kildelinjene ikke leses, gir koden
    ingen mengde. Falafel var et slikt tilfelle: standardiseringen mistet «½ cup» og skrev «til
    frityrsteking», så 173 g ble godkjent. Beslutningen er rettet til kildens 118 ml i migrasjon
    20261210050000.

    **All frityrolje, og lignende rett som stedfortreder (tillegg 2026-12-26, issue #751).** Repo-eier
    valgte «Ja, all frityrolje» (regel 57c79a60): regelen gjelder all olje og alt fett til frityrsteking,
    og finnes ikke retten i kilden, brukes nærmeste lignende rett, tydelig merket. Søtpotetfries bruker
    «Pommes frites, gatekjøkken» fra Matvaretabellen (06.738). Poteter mister mye mer vann enn de tar opp
    olje, så antakelsen stekt vekt ≈ rå vekt gjelder ikke der (16,2 % av rå vekt ville gitt over dobbelt så
    mye). Tallet er derfor regnet om til rå vekt (`basis: "raw"`) med det fettfrie tørrstoffet, som er likt
    før og etter: 20,9 / 44,8 × 16,2 − 0,1 = 7,5 g olje per 100 g rå søtpotet. Kunnskap har
    kontrollregnet tallet. Usikkerheten er stor: målinger av søtpotetfries gir omtrent 4–14 g. De er bare
    brukt som kontroll, for kildene er ikke godkjent. Gjelder tallet
    én råvare (`friedIngredientId`), teller bare linjene med den. Sirup og sukker som tilsettes etter
    stekingen, regnes ikke med, og trenger ikke vekt. Kontrolløren ser hva som er regnet med
    (`friedLines`), hva som er utelatt (`notCounted`) og hvilken rett tallet er hentet fra (`standIn`).
    Leseren ser «ca. 39 g rapsolje» og «anslått mengde ut fra pommes frites».
12. **Vanlig norsk pakke (tillegg 2026-12-26, issue #582).** Repo-eier valgte «Vanlig norsk pakke» for
    linjer der kilden bare sier «1 pakke», «1 boks» eller «1 pose» (regel 553684c7, for alle
    ingredienser). `grants: ["package_weight"]` (migrasjon 20261226180000) lar koden løse en
    `missing_weight`-sak: agenten foreslår linjens mengde uendret, og koden setter vekten av butikkvaren
    prisen bygger på (`packageWeight` i domenet) og notatet leseren ser («vanlig norsk pakke, 450 g»).
    Linjen vises fortsatt som «1 pakke». Vekten er spiselig vekt med samme regel som prisen (#645), avrent
    for varer i lake, og én boks av en flerpakning. Oppgir kilden vekt eller volum, gjelder den
    (`source_states_quantity`). Uten butikkpris, tetthet for en volumvare, kjent spiselig andel eller kjent
    innhold per beholder gir koden ingen vekt (`package_weight_unavailable`). «Glass» er ikke med, fordi det
    også kan være et drikkeglass. Kontrolløren ser varen og vurderer om den er samme type som linjen
    (frossen eller fersk). Er varen byttet eller trukket tilbake før kontrollen godkjenner, er forslaget
    utdatert. Endres prisvaren senere, beholder oppskriften vekten som ble kontrollert.
13. **Smør og olje til steking (tillegg 2026-12-26, issue #728).** Repo-eier valgte «Regn med fett fra
    Matvaretabellen» for smør og olje til steking i panne eller på brød når kilden ikke oppgir mengden
    (regel ede46865, for smør, olivenolje, rapsolje og solsikkeolje). Regelen får
    `grants: ["cooking_fat_estimate"]` (migrasjon 20261226200000), i stedet for `standard_portion`, som
    ikke passer for stekefett. Tallene er fettet maten tar opp: 3 g per 100 g mat stekt i panne, 10 g for
    eggerøre, og 5 g smør per brødskive (`cookingFat` i domenet). De kommer fra Matvaretabellens par
    «stekt i fett» og «stekt uten fett», justert for vanntap med proteininnholdet, og fra målet
    «pr brødskive» for smør. Agenten leser hva fettet brukes til og hvilke linjer det gjelder. Bare det som
    ligger i kontakt med fettet, regnes med, også det som er blandet eller trukket inn i det (melken i arme
    riddere). Fyll og pålegg som strøs på, brettes inn eller tilsettes etterpå, regnes ikke med: i en
    osteomelett teller egget, ikke osten. Koden ganger med den kildebelagte vekten av linjene og deler på
    fettinnholdet i varen (smør 82 %), så det
    er smøret, ikke fettet, som står på linjen. Leseren ser «ca. 9 g smør» og «anslått mengde». Koden gir
    ingen mengde når kilden oppgir den selv, ved frityr (pkt. 11), når noe av det som stekes mangler vekt
    eller er valgfritt, eller når en annen linje også er fett til steking (tallet gjelder alt fettet
    samlet). Annet fett regelen gjelder for, men der linjen ikke sier hva det brukes til, navngis i
    forslaget (`otherFats`): agenten og kontrolløren leser stegene og stopper hvis det går i samme panne.
    Steking i ovn har egen regel (pkt. 18), og fett til å smøre en form er ikke med; det må agenten og
    kontrolløren lese av stegene. Endres mengden av det som stekes etterpå, regnes ikke stekefettet om av seg selv. En linje
    med åpent spørsmål om ingredienskoblingen kan brukes når det lagrede svaret bare bekrefter den
    ingrediensen linjen har (ADR 0117), fordi linjen da ikke endres.

    **Oppskrifter som alt er publisert (tillegg 2026-12-26).** Noen eldre oppskrifter ble publisert med
    stekefett uten mengde, før porten stoppet slike linjer. En uklar mengde kan derfor avgjøres også for en
    publisert oppskrift (`acceptsReviewDecision`), når problemet er lagt åpent i problemlista. Den får da
    vanlig oppgave, uavhengig kontroll og ny kjøring gjennom porten, og går til vurdering hvis porten
    stopper den. Er linjen avgjort før, åpnes problemet med `context.reopenedAt`: beslutninger som er eldre,
    gjelder ikke lenger, og raden erstattes når den nye lagres. Grønnsaksuppe og osteomelett er åpnet slik.
    Senere samme dag fikk alle publiserte oppskrifter sak for hver linje uten avgjort mengde, også lasagne.
14. **«1 bunt», «1 brød» og andre hele salgsenheter (tillegg 2026-12-26).** Repo-eier valgte «Ja, også bunt
    og brød» (regel 4e665527, for alle ingredienser). `grants: ["whole_item_weight"]` (migrasjon
    20261226230000) gir samme behandling som pkt. 12 for bunt, brød, eske, kurv og nett. «Potte» er ikke
    med, fordi vekten av en potteplante også er jord og potte. To ting er nytt, fordi regelen krever at
    varen er av typen kilden beskriver, og prisvaren kan være en annen (loffens prisvare er toastbrød,
    kilden sier italiensk eller fransk brød): agenten kan peke på en annen butikkvare (`wholeItem.lookupKey`),
    og koden henter vekten fra den med samme kontroll som en ny pris. Prisen endres ikke. Mangler linjen
    enheten («1 stk», «helt brød»), kan agenten oppgi den (`wholeItem.countedUnit`) når kildelinjen sier
    det («1 loaf»). Koden krever at linjens antall teller hele varer: «2 slices of baguette» og «1 cup bread
    cubes from a loaf» avvises. Kontrolløren ser varen og vurderer typen.
15. **Vekt lånt fra en lignende matvare (tillegg 2026-12-26, #723).** Repo-eier valgte «Ja, merket som lånt»
    (regel 64783367, for alle ingredienser). Har ingrediensen ingen vekt per volum eller per stykk, foreslår
    én agent en matvare i Matvaretabellen med samme form og oppdeling (`propose_borrowed_weight`), og en
    annen kontrollerer valget (`review_borrowed_weight`). Fullmakten ligger i regelen
    (`grants: ["borrow_weight"]`, migrasjon 20261227000000).
    - Koden leser vekten av matvarens porsjonsmål («1 desiliter = 55 g»). Agenten oppgir aldri tallet, og
      en matvare uten målet avvises. Endrer tallet seg før godkjenning, må forslaget lages på nytt.
    - Bare vekten lånes. Den lagres som en egen rad (`used_for` = `volume_weight` eller `piece_weight`,
      ADR 0185 pkt. 5) når den er godkjent, ikke før. Næring, klima, pris og dyrevelferd er uendret.
    - Ingrediensens egen vekt går alltid foran, også når den kommer senere. Volum og stykk lånes hver for seg.
    - Merkingen følger hvert tall: den lånte vekten vises med matvarens navn og får lavere confidence, mens
      ingrediensens egen vekt vises umerket ved siden av.
    - Oppskriften sier det også: under ingredienslista står hvilke vekter som er lånt, og hvorfra. Det gjelder
      alle lånte vekter (også datalån, pkt. 7) og råvarer i underoppskrifter, men bare når mengden på linjen
      faktisk er regnet om med den lånte vekten (`weightFactsUsed`).
    - Vekt per volum, per helt stykk og per skive kan lånes. En skive er et stykke med samme form og oppdeling, så
      den følger av regelen (tillegg 2026-12-28, #922). Et helt stykke gir aldri en skivevekt, eller omvendt.
      Vekten av andre deler («fedd») vises ikke med egen kilde, så et slikt lån ville vært usynlig for leseren.
    - Bygger en standardporsjon (pkt. 8) på en lånt vekt per skive eller stykk, sier notatet på linjen hvilken matvare den er lånt
      fra, og kontrolløren ser det i `derivedQuantity.borrowedWeight`. Challah låner fra loff: 4 porsjoner × 40 g =
      160 g.
16. **Olje som helles over brød (tillegg 2026-12-26).** Repo-eier valgte «8 g per 100 g brød (anslag)» for olje
    som helles over brød når kilden ikke oppgir mengden (regel e0431b1b, for alle oljer). Tallet er utledet av
    Matvaretabellens bruschetta (05.504): stivelsen viser at den er 30 % brød, og fettet som ikke kommer fra
    brødet, er 2,4 g per 100 g, altså 8 g olje per 100 g brød. Det kan være litt lavt når kilden sier
    «rikelig». Agenten foreslår mengden som i pkt. 13, med `use: "bread_drizzle"` og brødet i `positions`.
    - Regelen har egen tillatelse, `grants: ["bread_oil_estimate"]` (migrasjon 20261227010000). Med
      `cooking_fat_estimate` ville den også gitt lov til å regne ut stekefett for alle oljer.
    - Koden godtar bare brød (`isBread`), ikke pasta, knekkebrød eller salat.
    - Vekten av brødet kan være den linjen har fått fra en vanlig norsk butikkvare (pkt. 14). Den går nå foran
      stykkvekt i alle utregningene som bygger på en annen linjes vekt (`lineGrams`).
    - Leseren ser «ca. 20 g olivenolje» og «anslått mengde». Olje over andre retter følger pkt. 17.
17. **Olje som dryppes over en ferdig rett (tillegg 2026-12-26).** Repo-eier valgte «5 g per porsjon (anslag)»
    for olje som dryppes over en salat eller en annen ferdig rett når kilden ikke oppgir mengden (regel
    92d106c8, for alle oljer). Tallet er et skjønn, omtrent en teskje. Vi fant ingen godkjent kilde, og det
    står i forslaget kontrolløren ser. Uten oljen viste caprese rundt en tredel for få kalorier.
    - Agenten foreslår mengden med `use: "dish_drizzle"`, uten `positions`. Koden ganger med antall porsjoner.
      Er antallet et anslag som ikke er godkjent, venter linjen. Endres anslaget senere, regnes oljen om, slik
      som en standardporsjon (`gramPerServing`).
    - Regelen har egen tillatelse, `grants: ["dish_oil_estimate"]` (migrasjon 20261227050000).
    - Den går foran regel 6b54d4c1 for olje: `accept_unspecified` avvises når linjen sier at oljen dryppes,
      ringles eller drysses over, og en regel lar koden regne den ut. Salt, pepper og eddik kan fortsatt stå
      uten mengde, og det samme kan olje «etter smak».
    - Caprese var publisert med oljen uten mengde. Problemet er åpnet på nytt (`context.reopenedAt`), så linjen
      får vanlig oppgave, kontroll og ny kjøring.

18. **Olje og smør på mat som stekes i ovnen (tillegg 2026-12-28, #900).** Repo-eier valgte 3 g per 100 g mat,
    det samme som for stekepanne (pkt. 13). Tallet er målt i panne og er mer usikkert for ovn, og det står i
    forslaget. Regelen får en egen tillatelse, `grants: ["oven_fat_estimate"]`, og agenten bruker
    `use: "oven_baking"` med maten i `positions`. Uten tillatelsen avvises forslaget med `no_rule`; regelen for
    stekepanne gir ikke lov. Den gjelder fett som smøres på eller blandes med maten, ikke fett til å smøre en
    form, og ikke olje over en ferdig rett (pkt. 17). Resten er som i pkt. 13. Nytt for begge:
    - Er maten panert, må melet, det som er blandet i det, og strøet være med, og bare det som fester seg,
      teller (#869, ADR 20261228-v9z5), som i næringen. Er andelen ukjent, er fettet ukjent. Er det ikke
      avgjort hva som er panering, venter forslaget (`reference_unsettled`).
    - Fett som er blandet i melet eller strøet, er en del av paneringen og ikke stekefett. Det teller med i vekten av
      maten, og fettet utenpå regnes i tillegg (#919).
    - En linje som er godkjent uten mengde (sitronsaft), holdes utenfor og vises i `notCounted`. En linje
      uten mengde som ikke er godkjent, gir fortsatt ingen mengde.

    Eksempel: 672 g laks med 96 g mel, salt, pepper og panko som fester seg, er 768 g. 768 × 3 % / 0,99 = 23 g
    olivenolje.

19. **Kyllingfilet i stykk, salat som tilbehør og urter i blader (tillegg 2026-12-29, #957).** Repo-eier valgte
    «Ja, alle tre» på et kort i prosjektet Kunnskap 29.12.2026 kl. 08:22 UTC. Hver har sin egen tillatelse, og uten
    en avgjort regel med den stopper linjen som før. Oppgir kilden en vekt, brukes den.
    - **Hel kyllingfilet, `chicken_fillet_weight`:** Matvaretabellens «porsjon» for rå filet uten skinn (03.205,
      195 g). Agenten foreslår linjens mengde uendret, og koden leser vekten av raden ingrediensen selv bruker.
      4 fileter er 780 g. Kildens ord avgjør om antallet teller hele fileter (`countsWholeChickenFillets`): små
      fileter, halve og doble fileter, strimler, biter, lårfilet, fileter med skinn eller bein og andre fugler gjør
      det ikke. En amerikansk «whole chicken breast» er ofte to fileter og avvises. Oppgir kilden vekten («4
      kyllingfileter à 150 g»), avvises forslaget med `source_states_quantity`, som for pakker (pkt. 12). Notatet sier «anslått vekt», ikke «anslått mengde», for
      antallet er kildens.
    - **Salat som tilbehør, `side_salad_portion`:** 100 g per person, porsjonen Helsedirektoratet oppgir for «en
      liten bolle med salat». Matvaretabellen har bare vekten av en desiliter. Mengden følger antallet porsjoner
      (`gramPerServing`). Gjelder grønn salat, ikke salat til pynt. Dressing uten mengde er ikke med, og notatet
      sier det. Regelen for standardporsjon (pkt. 8) gir ikke lov, for den viser til Matvaretabellen.
    - **Urter i blader, `herb_leaves_without_weight`:** «12 blad basilikum» vises med antallet og teller ikke i
      skårene. Leseren får vite det under vurderingene. Gjelder krydder og urter der `countedUnit` er blad, ikke
      gram, ss, bunt eller kvist, og ikke bladgrønnsaker. Virker som hele krydder (ADR 0190 pkt. 8), med samme
      kode: `uncountedLineKind`.

20. **Kokebanan og svarte bønner ved siden av, timiankvister og safrantråder (tillegg 2027-01-02, #1140).**
    Repo-eier valgte «Ja, også fremover» på et kort i prosjektet Kunnskap 2.1.2027 kl. 04:48 UTC.
    - **Kokebanan og svarte bønner som tilbehør, `side_vegetable_portion`:** 50 g av hver per person når kilden ikke
      oppgir mengden. Helsedirektoratets grønnsaksporsjon er 100 g, og delingen i to er repo-eiers valg. Linjen eller
      stegene må si at varen serveres ved siden av (`isServedAlongside`). Varer i selve retten, til pynt eller med
      mengde i kilden får ikke 50 g. Mengden følger antallet porsjoner og merkes som et anslag. Porsjonene for tilbehør
      (også salat, pkt. 19) står i én tabell, `SIDE_PORTIONS`, så en ny avgjort porsjon er en ny rad.
    - **Timiankvister og safrantråder:** «4 kvister timian» og «8 tråder safran» vises med antallet og teller ikke i
      skårene. Leseren får vite det under vurderingene. De følger regelen for hele krydder
      (`counted_spice_without_weight`, ADR 0190 pkt. 8). Hakket timian, knust safran og begge i skje, bunt eller klype
      trenger fortsatt vekt, og det gjør også andre urter i kvister.

## Konsekvenser

- En oppskrift kan publiseres med linjer uten mengde når redaksjonen har bestemt det. Prinsipp 9 holder:
  ingen tall settes.
- Markøren ligger i oppskriften i fil-køen, der problemene oppdages. I den publiserte lesemodellen i
  Supabase er en mengdeløs linje som før bare NULL-paret (ADR 0054); den trenger ikke markøren, fordi
  publiserte oppskrifter ikke vurderes på nytt derfra.
- Mengder som skal regnes ut (relative mengder, frityrolje, avrent vekt) og standardporsjoner for
  tilbehør er egne kodeendringer.
