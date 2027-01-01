# Holdbarhet og oppbevaring: faglig prøvegrunnlag

27. desember 2026 · Del A av [#836](https://github.com/peohol/etisk-mat/issues/836) · Status: kilder og regel for
rester er vedtatt av Peder 27. desember 2026, resten er forslag

Grunnlag for etappe 4 i [planen for måltidsplanlegging](../plans/maltidsplanlegging-og-bruker-mcp.md). Dagene for
enkeltvarer er ført i `data/quantities/` (se under). **Alle dager er anslag for planlegging, aldri en garanti for at maten er trygg.**

## Kort svar

- **Rester:** Mattilsynet gir et tall, 2–4 dager i kjøleskap. Det brukes for hele kategorien. Planlegg
  innen dag 2. Dag 3–4 krever «sjekk maten først». Etter dag 4 foreslås maten ikke.
- **Tint mat:** Mattilsynet sier at den brukes samme dag og varmebehandles.
- **Åpnet yoghurt:** Ingen kilde vi har lest, oppgir dager regnet fra åpning. EFSA finner at åpning normalt ikke gjør yoghurt utrygg
  før datoen. Vi foreslår derfor at den kan planlegges til og med «best før», med «se, lukt og
  smak først».
- **Fersk spinat:** Vi har ikke noe kontrollert tall. Appen må avstå.
- **Tørrvarer:** Ingen dager etter åpning. Datoen på pakken og tørr, lukket oppbevaring er det vi kan bygge på.
- **Datoen på pakken gjelder bare uåpnet vare.** Etter åpning kan grensen bli kortere, men aldri lengre.

## Slik leses tabellen

- **Dag 0** er dagen hendelsen i «teller fra» skjer. «2–4 dager» for en rett laget mandag betyr at anslaget
  går ut en gang mellom onsdag og fredag. Retten kan spises fra dag 0.
- **Dager lav** er det forsiktige anslaget for siste dag, ikke den første dagen maten kan spises.
- **Gjelder** skiller `trygghet` (kan gjøre deg syk) fra `kvalitet` (smak og konsistens). De skal ikke blandes.
- **Kildestatus:** `lest` = vi har lest originalen. `gjengitt` = tallet er bare sett i søketreff eller hos andre
  som gjengir kilden, og må kontrolleres i originalen før bruk.
- Tom celle med strek betyr at kilden mangler. Det betyr aldri 0 dager.
- Confidence følger [rubrikken](../scoring/principles.md). Forslag, ikke vedtatt: anslag
  under 0,5 styrer ikke en plan.

## De fire eksemplene

| Vare | Tilstand | Oppbevaring | Teller fra | Dager lav | Dager høy | Gjelder | Kilde | Kildestatus | Confidence |
|---|---|---|---|---:|---:|---|---|---|---:|
| Fersk spinat | uåpnet eller løs | kjøleskap, under 4 °C | kjøpt | 3 | 5 | kvalitet | K1 | gjengitt, spriker | 0,3 |
| Fersk spinat | åpnet | kjøleskap, under 4 °C | åpnet | – | – | – | ingen funnet | – | – |
| Spinat | fryst hjemme | −18 °C eller lavere | fryst | 90 | 365 | kvalitet | M1 (all mat) | lest | 0,5 |
| Spinat | tint | brukes med en gang | tint | 0 | 0 | trygghet | M2 (all mat) | lest | 0,7 |
| Yoghurt naturell | uåpnet | 4 °C eller kaldere | – | dato | dato | kvalitet | datoen på pakken | – | – |
| Yoghurt naturell | åpnet | 4 °C eller kaldere | åpnet | – | – | kvalitet | E1, V1: ingen dager oppgitt | lest | – |
| Yoghurt naturell | fryst eller tint | – | – | – | – | – | ingen norsk funnet | – | – |
| Bulgur, tørr | uåpnet | tørt, under 25 °C | – | dato | dato | kvalitet | datoen på pakken, M1 | lest | 0,7 |
| Bulgur, tørr | åpnet | tørt, lukket, under 25 °C | åpnet | – | – | kvalitet | M1 gir vilkår, ikke dager | lest | – |
| Tilberedt rest | tilberedt | kjøleskap, under 4 °C, tett boks | tilberedt | 2 | 4 | trygghet | M1 | lest | 0,7 |
| Tilberedt rest | fryst | −18 °C eller lavere | fryst | 90 | 365 | kvalitet | M1 (all mat) | lest | 0,5 |
| Tilberedt rest | tint | brukes med en gang | tint | 0 | 0 | trygghet | M2 (all mat) | lest | 0,7 |

90 og 365 dager er Mattilsynets «3–12 månader» regnet om. Kvaliteten avtar **etter** så lang tid, avhengig av varen.
Det er ikke en grense for trygghet. Kilden sier at frosset mat kan være trygg «i årevis».

### Forbehold per vare

**Spinat.** Hele, ferske grønnsaker trenger ikke datomerking (M2), så brukeren har ofte ingen dato å oppgi. Matvett
skriver at ferdig oppkuttet salat holder kortere og er merket «siste forbruksdag», mens hel salat holder et par uker
(V2). Spinat i pose er ikke nevnt, og tallene for salat kan ikke lånes. Tallene vi har sett gjengitt for spinat,
spriker (1–2, 3–5 og 3–7 dager) og skal ikke brukes. Frossen spinat er en annen vare enn fersk: i dag dekker
`ing-spinat` begge, og prisen er hentet fra frossen (450 g). Holdbarhet må derfor knyttes til vareform, ikke bare til
ingrediensen.

**Yoghurt.** Er merket «best før» (M2). I EFSAs eksempel med yoghurt (pH 4,3) kan grensen etter åpning følge datoen
på pakken, hvis ikke kvaliteten krever kortere tid (E1). Matvett skriver at åpnet yoghurt nesten sikkert får andre
bakterier, mugg eller gjær i seg, men at det tar tid (V1). Synlig mugg betyr at hele begeret skal kastes (M4). Dette
gjelder ikke melk, fløte eller myk ost. For langtidsholdbar melk som er pakket
sterilt, finner EFSA at grensen må være kortere etter åpning.

**Bulgur.** Er merket «best før», som mel, ris og pasta (M2). Fukt er det som ødelegger tørrvarer (M1). Matvett
skriver at korn kan brukes i årevis etter datoen hvis det lukter godt (V3). Kokt bulgur er ikke en tørrvare, men en
tilberedt rest.

**Tilberedt rest.** Mattilsynet sier både at det ikke går å gi en generell holdbarhet for hjemmelaget mat, og at
restemat holder seg to til fire dager. Vi tolker 2–4 dager som en tommelfingerregel når vilkårene er fulgt: kjølt
fra 60 til 10 °C på høyst to timer, tett emballasje og kaldt nok kjøleskap. Appen kan ikke kontrollere dette.
Matvett er mindre streng: gryter og supper opptil en uke, kjøtt og fisk kortere (V4). Vi følger Mattilsynet.

**Kokt ris og pasta (forslag).** Giftstoffet kan ikke luktes, smakes eller kokes bort, og Mattilsynet råder til å
koke bare det man trenger (M1, M3). Appen foreslår derfor aldri å koke ekstra for å få rester. Har brukeren likevel
en rest, gjelder 2–4 dager bare når brukeren bekrefter at den ble kjølt raskt og satt i kjøleskap. Det er vår
tolkning av M1 og M3. Har resten stått i romtemperatur, eller er det ukjent, foreslås den ikke. Da skal appen heller
ikke si «se, lukt og smak», fordi det ikke avslører giften. Av samme grunn betyr «sjekk maten først» på dag 3–4 her at
brukeren også bekrefter kjølingen.

## Dager for varene som oftest blir til overs

Ført 1. januar 2027 ([#1068](https://github.com/peohol/etisk-mat/issues/1068)). Tallene, kilden og confidence står i feltet
`keeps` i [`data/quantities/ingredients.json`](../../data/quantities/ingredients.json), og bare der. Kildene er vurdert i
[egen protokoll](../source-policy/reviews/holdbarhet-etter-apning.md). Alle tall er fra kjøleskap.

| Gruppe | Slik er tallet valgt |
|---|---|
| Kikerter, svarte bønner, mais og sopp på boks | NDSU gir både 2 og 3–4 dager. Det laveste styrer. Clemson sier 3. Ført som trygghet, for varene er lite sure, og kilden skiller ikke |
| Hermetiske tomater | Ingen kilde nevner dem alene. Bruker NDSUs tall for tomatsaus. Syren gjør at det gjelder kvalitet |
| Tomatpuré | Matvett: glasset oppgir som regel fra tre–fire dager til en uke |
| Matfløte | PNW oppgir én uke for åpnet, langtidsholdbar fløte, og tallet forutsetter en slik vare. Ført som trygghet: EFSA sier at varmebehandlet melk som ikke er sur, kan trenge kortere tid etter åpning |
| Yoghurt og kjernemelk | NDSU og PNW oppgir 7–14 dager, PNW en måned for yoghurt, men ingen sier at tiden er fra åpning. At vi teller fra åpning, er vår tolkning: EFSA finner at åpning normalt ikke gjør yoghurt utrygg før datoen |
| Sjampinjong | Regnet fra kjøp. Clemson gir 2–7 dager, PNW 2–3 og NDSU 3–7 |
| Salat, pak choi, koriander, persille, dill | Regnet fra kjøp. Kildene spriker mest for urtene (2–3 dager mot én uke) |

Yoghurt og kjernemelk har confidence 0,5, det laveste som brukes i planleggingen. Datoen på pakken kan komme først, og appen
kjenner den ikke. Derfor ber handlelista og menyforslagene brukeren om å sjekke datoen når confidence er under 0,55.

**Fant ikke forsvarlig tall:** feltet står tomt, og resten planlegges ikke.

| Vare | Hva som er prøvd |
|---|---|
| Kokosmelk | Ikke nevnt i noen av veilederne. Produsentenes råd er bare sett gjengitt |
| Crème fraîche | PNW gir 2–3 uker for rømme, men ikke fra åpning. Produsentråd på 4–7 dager er bare sett gjengitt, men er nok til at 14 dager ikke er forsvarlig |
| Kremfløte | PNW gir én uke og Clemson 10 dager, men ikke fra åpning. Den er ikke syrnet, så regelen for sure varer gjelder ikke |
| Fersk mozzarella | PNW gir tid for modnet mozzarella, som er en annen vare. Andre tall er bare sett gjengitt |
| Basilikum | PNW gir bare ett tall for alle urter. Basilikum tåler kulde dårligere, så det kan ikke lånes |
| Bønnespirer | Ikke nevnt i noen av veilederne |
| Aubergine, squash og avokado, delt | Kildene gir bare dager for hele. Matvett sier at brunfargen er ufarlig |

## Regler for beregningen

Regel 1 går foran alle de andre.

1. **«Siste forbruksdag» er en absolutt grense.** Varen foreslås aldri etter datoen. Verken antall dager på pakken
   eller et anslag kan forlenge den. Skal varen fryses, må det skje før datoen (M1).
2. **Produsentens opplysning går foran vårt anslag.** Står det «holdbar 5 dager etter åpning», gjelder det, også når
   vårt anslag er lengre. Mattilsynet sier at varen da ikke er trygg etter det antallet dager (M2).
3. **«Best før» er ikke en grense for uåpnet vare.** Er datoen passert, kan varen foreslås med «se, lukt og smak
   først».
4. **Etter åpning** gjelder den tidligste av datoen på pakken og grensen etter åpning, aldri senere enn datoen (E1).
   Mangler grensen etter åpning, er svaret «ukjent». Forslag til
   unntak, vår tolkning av E1: yoghurt kan planlegges til og med «best før», med «se, lukt og smak først».
5. **Ved tilberedning** får retten ny tid fra tilberedningsdagen. Råvarene må ha vært innenfor «siste forbruksdag»
   da retten ble laget. Dette er vår tolkning; kilden sier det ikke direkte.
6. **Frys tidlig, og bruk maten samme dag som den tines.** Tint mat skal varmebehandles (M2). Appen foreslår ikke å
   fryse på nytt: de fleste rådene EFSA gikk gjennom, fraråder det, og noen tillater det bare etter koking (E1).
   Dette er faglig bakgrunn. Peders godkjenning av EFSA gjelder bare mat etter åpning.
7. **Rester av rester** får ikke nye 2–4 dager. Oppvarming er ikke en ny tilberedning. Dette er en forsiktig
   tolkning; kilden omtaler det ikke.

### Når appen må avstå

- Varen er åpnet, og verken pakken eller en godkjent kilde sier noe om tiden etter åpning.
- Åpnings-, tilberednings- eller tinedato er ukjent.
- Maten har stått i romtemperatur, eller kjøleskapet er varmere enn forutsatt.
- Varen er rått kjøtt, rå fisk, sushi, gravet eller røkt fisk, eller oppskåret pålegg, og datoen mangler.
- Noen som skal spise, er gravid, eldre med svekket helse eller har nedsatt immunforsvar. For noen varer er rådet
  strengere enn datoen. Vis lenke til Mattilsynets råd i stedet for et eget anslag. Appen skal ikke be om slike
  helseopplysninger for å gjøre dette; en fast merknad er nok.

Å avstå betyr «sjekk varen selv». Det betyr verken at den er trygg eller at den skal kastes. Unntaket er kokt ris og
pasta med ukjent eller for varm oppbevaring: der hjelper det ikke å sjekke, og appen viser Mattilsynets råd (M3).

### Er verdier per kategori forsvarlige?

| Kategori | Svar | Hvorfor |
|---|---|---|
| Tilberedte rester | Ja | Mattilsynet gir selv ett felles tall. Kokt ris og pasta har egne vilkår |
| Fryst og tint mat | Ja | Mattilsynet gir felles råd |
| Tørrvarer | Ja, men bare regelen «følg datoen, hold tørt» | Ingen dager etter åpning er funnet |
| Meierivarer | Nei | EFSA får ulike svar for yoghurt og langtidsholdbar melk |
| Grønnsaker | Nei | Bladgrønt og rotgrønnsaker er for ulike |
| Kjøtt, fisk, egg | Nei | Bruk datoen på pakken |

## Regneeksempler

Regnet for hånd. 4. januar 2027 er en mandag.

| # | Situasjon | Riktig svar |
|---|---|---|
| 1 | Gryte laget 4.1., 3 av 6 porsjoner spist samme dag, resten i kjøleskap | Lunsj 5.1. og 6.1. er innenfor. 7.1. og 8.1. krever «sjekk maten først». Middag 9.1. avvises |
| 2 | Samme gryte, 3 porsjoner fryst 5.1. og tint 20.1. | Varmes og brukes 20.1. Middag 21.1. avvises |
| 3 | Yoghurt åpnet 4.1., best før 20.1., pakken sier 5 dager etter åpning | Til og med 9.1., ikke 20.1. |
| 4 | Samme yoghurt, pakken sier ingenting | Til og med 20.1., med «se, lukt og smak først» (foreslått unntak i regel 4). Uten unntaket: ukjent |
| 5 | Uåpnet kjøttdeig med siste forbruksdag 6.1., planlagt 7.1. | Avvises. Kan brukes til og med 6.1. Skal den fryses, må det skje senest 5.1. |
| 6 | Kjøttdeigen i 5 åpnet og stekt i en gryte 6.1. | Rettens dag 2 er 8.1. og dag 4 er 10.1. |
| 7 | Kjøttdeigen i 5 åpnet 5.1., pakken sier ingenting om tiden etter åpning | Bruk 6.1. er ukjent. Bruk 7.1. avvises |
| 8 | Vare med siste forbruksdag 6.1., åpnet 5.1., pakken sier 3 dager etter åpning | Til og med 6.1., ikke 8.1. |
| 9 | Bulgur best før utgangen av desember 2026, uåpnet, planlagt 5.1. | Tillatt, med «se, lukt og smak først» |
| 10 | Rest med ukjent tilberedningsdato | Ukjent. Foreslås ikke automatisk |

Eksempel 1 og 6 følger vedtaket om rester nederst.

## Forslag til felter

Feltene i #836 er et godt utgangspunkt. Disse endringene trengs for at eksemplene skal kunne regnes ut:

| Felt | Endring | Grunn |
|---|---|---|
| `vare` | Legg til vareform (fersk, fryst, tørr) eller kategori | Fersk og frossen spinat er samme ingrediens i dag |
| `teller_fra` | Nytt: kjøpt, åpnet, tilberedt, fryst, tint | «5 dager» er meningsløst uten en start |
| `dager_lav`, `dager_høy` | Kan være tomme, sammen med `avstår_fordi` | Ukjent må ikke bli 0 |
| `gjelder` | Nytt: trygghet eller kvalitet | Tallene for frysing gjelder kvalitet, tallene for rester gjelder trygghet |
| `temperatur_maks` | Nytt, skilt fra `oppbevaring` | Anslaget gjelder bare når den holdes |
| `merking` | Flytt til brukerens beholdning, som type og dato | Merkingen står på den enkelte pakken |
| `etter_åpning_dager` | Nytt på beholdningen, fra pakken | Går foran anslaget vårt |
| `kildestatus` | Nytt: lest eller gjengitt, og om kilden er godkjent | Hindrer at kandidater brukes |

## Kilder

Hentet 27.12.2026.

| Kode | Kilde | Brukt til |
|---|---|---|
| M1 | Mattilsynet, [Råd for oppbevaring av mat og drikke](https://www.mattilsynet.no/mat-og-drikke/forbrukere/rad-for-oppbevaring-av-mat) (faglig gjennomgått 20.2.2026) | temperaturer, rester, frysing |
| M2 | Mattilsynet, [Holdbarhetsmerking](https://www.mattilsynet.no/mat-og-drikke/merking-av-mat/holdbarhetsmerking-pa-matvarer) (31.3.2022) | datotyper, åpning, tining |
| M3 | Mattilsynet, [Kokt ris og pasta som står fremme](https://www.mattilsynet.no/mat-og-drikke/forbrukere/kokt-ris-og-pasta-som-star-fremme-kan-lage-giftstoffer) (14.8.2023) | ris og pasta |
| M4 | Mattilsynet, [Muggen mat og drikke](https://www.mattilsynet.no/mat-og-drikke/forbrukere/kva-gjer-du-med-muggen-mat) (13.11.2024) | mugg |
| M5 | Mattilsynet, [Råd til eldre og risikogrupper](https://www.mattilsynet.no/mat-og-drikke/forbrukere/rad-om-trygg-mat-for-eldre-og-personer-i-risikogrupper) (3.3.2026) | når appen må avstå |
| E1 | EFSA, [Guidance on date marking, part 2](https://doi.org/10.2903/j.efsa.2021.6510) (2021), avsnitt 3.2.2, tabell 3 og 3.3.2.5. Lest i original | tid etter åpning, ny frysing |
| V1 | Matvett, [Yoghurt](https://www.matvett.no/brukopp-leksikon/yoghurt) | åpnet yoghurt |
| V2 | Matvett, [Salat](https://www.matvett.no/brukopp-leksikon/salat) | oppkuttet og hel salat |
| V3 | Matvett, [Mel, korn og tørrgjær](https://www.matvett.no/brukopp-leksikon/mel-korn-og-torrgjaer) | tørrvarer |
| V4 | Matvett, [Middagsrester](https://www.matvett.no/brukopp-leksikon/middagsrester) | rester |
| K1 | [NMSU E-118](https://pubs.nmsu.edu/_e/E118/) (3–5 dager) og ulike utgaver av USDAs [FoodKeeper](https://catalog.data.gov/dataset/fsis-foodkeeper-data) (1–2 og 3–7 dager). **Ikke lest i original**, nettstedet til USDA avviser oss | fersk spinat |

## Vedtatt av Peder 27. desember 2026

1. **Mattilsynet er kilde for holdbarhet.**
2. **EFSA er kilde for mat etter åpning**, ikke for annet. Vilkårene for bruk er vurdert.
3. **Rester** planlegges innen dag 2. Dag 3–4 kan velges, med «sjekk maten først». Etter dag 4 foreslås de ikke.

Vilkår og avgrensning for begge kildene står i
[kildevurderingen](../source-policy/reviews/holdbarhet-mattilsynet-efsa.md). Kildene legges i registeret når Dev lager
datamodellen i etappe 4.

Fortsatt forslag: unntaket for yoghurt i regel 4, grensen på 0,5 for confidence, vilkårene for kokt ris og pasta, tolkningene i regel 5 og 7, og
feltene. Matvett er siden godkjent for dager etter åpning, FoodKeeper er ikke lest. Fersk spinat står som «ukjent» til vi finner en bedre
kilde.
