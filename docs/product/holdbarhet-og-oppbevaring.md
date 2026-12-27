# Holdbarhet og oppbevaring: faglig prøvegrunnlag

27. desember 2026 · Del A av [#836](https://github.com/peohol/etisk-mat/issues/836) · Status: utredning, ikke vedtatt metode

Grunnlag for etappe 4 i [planen for måltidsplanlegging](../plans/maltidsplanlegging-og-bruker-mcp.md). Ingen tall
herfra er lagt i databasen. **Alle dager er anslag for planlegging, aldri en garanti for at maten er trygg.**

## Kort svar

- **Rester:** Mattilsynet gir et tall, 2–4 dager i kjøleskap. Det kan brukes for hele kategorien.
- **Tint mat:** Mattilsynet sier samme dag.
- **Åpnet yoghurt og fersk spinat:** Vi har ikke funnet noe norsk tall fra myndighetene. Utenlandske tall
  spriker. De står her som kandidater og skal ikke brukes ennå.
- **Tørrvarer:** Ingen dager etter åpning. Datoen på pakken og tørr, lukket oppbevaring er det vi kan bygge på.
- **Datoen på pakken gjelder bare uåpnet vare.** Den kan aldri brukes alene etter åpning.

## Slik leses tabellen

- **Dag 0** er dagen hendelsen i «teller fra» skjer. «2–4 dager» for en rett laget mandag betyr onsdag–fredag.
- **Gjelder** skiller `trygghet` (kan gjøre deg syk) fra `kvalitet` (smak og konsistens). De skal ikke blandes.
- **Kildestatus:** `lest` = vi har lest originalen. `gjengitt` = tallet er bare sett i søketreff eller hos andre
  som gjengir kilden, og må kontrolleres i originalen før bruk.
- Tom celle med strek betyr at kilden mangler. Det betyr aldri 0 dager.
- Confidence følger [rubrikken](../scoring/principles.md). Under 0,5 er for svakt til å styre en plan.

## De fire eksemplene

| Vare | Tilstand | Oppbevaring | Teller fra | Dager lav | Dager høy | Gjelder | Kilde | Kildestatus | Confidence |
|---|---|---|---|---:|---:|---|---|---|---:|
| Fersk spinat | uåpnet eller løs | kjøleskap, under 4 °C | kjøpt | 3 | 5 | kvalitet | K1 | gjengitt, spriker | 0,3 |
| Fersk spinat | åpnet | kjøleskap, under 4 °C | åpnet | – | – | – | ingen funnet | – | – |
| Spinat | fryst hjemme | −18 °C eller lavere | fryst | 90 | 365 | kvalitet | M1 (all mat) | lest | 0,5 |
| Spinat | tint | brukes med en gang | tint | 0 | 0 | trygghet | M2 (all mat) | lest | 0,7 |
| Yoghurt naturell | uåpnet | kjøleskap, 0–4 °C | – | dato | dato | kvalitet | datoen på pakken | – | – |
| Yoghurt naturell | åpnet | kjøleskap, 0–4 °C | åpnet | 5 | 7 | kvalitet | K2 | gjengitt, spriker | 0,2 |
| Yoghurt naturell | fryst eller tint | – | – | – | – | – | ingen norsk funnet | – | – |
| Bulgur, tørr | uåpnet | tørt, under 25 °C | – | dato | dato | kvalitet | datoen på pakken, M1 | lest | 0,7 |
| Bulgur, tørr | åpnet | tørt, lukket, under 25 °C | åpnet | – | – | kvalitet | M1 gir vilkår, ikke dager | lest | – |
| Tilberedt rest | tilberedt | kjøleskap, under 4 °C, tett boks | tilberedt | 2 | 4 | trygghet | M1 | lest | 0,7 |
| Tilberedt rest | fryst | −18 °C eller lavere | fryst | 90 | 365 | kvalitet | M1 (all mat) | lest | 0,5 |
| Tilberedt rest | tint | brukes med en gang | tint | 0 | 0 | trygghet | M2 (all mat) | lest | 0,7 |

90 og 365 dager er Mattilsynets «3–12 månader» regnet om. Det er tiden kvaliteten avtar over, ikke en grense for
trygghet. Kilden sier at frosset mat kan være trygg «i årevis».

### Forbehold per vare

**Spinat.** Frisk frukt og grønt trenger ikke datomerking (M2), så brukeren har ofte ingen dato å oppgi. Gjengitte
tall er 1–2, 3–5 og 3–7 dager, også mellom utgaver av samme kilde. 3–5 er valgt fordi det er oppgitt for spinat og
ligger mellom de andre. Frossen spinat er en annen vare enn fersk: i dag dekker `ing-spinat` begge, og prisen er
hentet fra frossen (450 g). Holdbarhet må derfor knyttes til vareform, ikke bare til ingrediensen.

**Yoghurt.** Er merket «best før» (M2). For TINEs yoghurt naturell 500 g er holdbarhet etter åpning oppført som
«ikke oppgitt» i Matinfo (gjengitt). Tallene vi har sett, går fra 4–5 dager til 1–2 uker. Synlig mugg betyr at hele
begeret skal kastes (M4). Tallet gjelder ikke melk, fløte eller myk ost.

**Bulgur.** Er merket «best før», som mel, ris og pasta (M2). Fukt er det som ødelegger tørrvarer (M1). Kokt bulgur
er ikke en tørrvare, men en tilberedt rest.

**Tilberedt rest.** Mattilsynet sier både at det ikke går å gi en generell holdbarhet for hjemmelaget mat, og at
restemat holder seg to til fire dager. Vi tolker 2–4 dager som en tommelfingerregel når vilkårene er fulgt: kjølt
fra 60 til 10 °C på høyst to timer, tett emballasje og kaldt nok kjøleskap. Appen kan ikke kontrollere dette.
**Kokt ris og pasta** er et særtilfelle: giftstoffet kan ikke luktes, smakes eller kokes bort, og Mattilsynet råder
til å koke bare det man trenger (M1, M3). Appen bør ikke foreslå å koke ekstra ris eller pasta for å få rester.

## Regler for beregningen

1. **Produsentens opplysning går foran.** Står det «holdbar 5 dager etter åpning», gjelder det, også når vårt
   anslag er lengre. Mattilsynet sier at varen da ikke er trygg etter det antallet dager (M2).
2. **«Siste forbruksdag» er en absolutt grense.** Varen foreslås aldri etter datoen, og åpning, tilberedning eller
   et anslag kan ikke forlenge den for råvaren. Skal den fryses, må det skje før datoen (M1).
3. **«Best før» er ikke en grense.** Er datoen passert, kan varen foreslås med «se, lukt og smak først».
4. **Ved åpning** velges den tidligste av anslaget etter åpning og «siste forbruksdag». Finnes ikke noe anslag, er
   svaret «ukjent», ikke datoen på pakken.
5. **Ved tilberedning** får retten ny tid fra tilberedningsdagen. Råvarenes datoer følger ikke med, men råvarene må
   ha vært innenfor «siste forbruksdag» da retten ble laget.
6. **Frysing stopper klokken for trygghet, men nullstiller den ikke.** Frys tidlig, og bruk maten samme dag som den
   tines. Vi har ingen kilde for å fryse på nytt, så appen skal ikke foreslå det.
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

Å avstå betyr «sjekk varen selv». Det betyr verken at den er trygg eller at den skal kastes.

### Er verdier per kategori forsvarlige?

| Kategori | Svar | Hvorfor |
|---|---|---|
| Tilberedte rester | Ja | Mattilsynet gir selv ett felles tall |
| Fryst og tint mat | Ja | Mattilsynet gir felles råd |
| Tørrvarer | Ja, men bare regelen «følg datoen, hold tørt» | Ingen dager etter åpning er funnet |
| Meierivarer | Nei | Syrnet yoghurt, melk og myk ost har ulik risiko |
| Grønnsaker | Nei | Bladgrønt og rotgrønnsaker er for ulike |
| Kjøtt, fisk, egg | Nei | Bruk datoen på pakken |

## Regneeksempler

Regnet for hånd. 4. januar 2027 er en mandag.

| # | Situasjon | Riktig svar |
|---|---|---|
| 1 | Gryte laget 4.1., 3 av 6 porsjoner spist samme dag, resten i kjøleskap | Anslaget er 6.1.–8.1. Lunsj 6.1. er innenfor. Middag 9.1. avvises |
| 2 | Samme gryte, 3 porsjoner fryst 5.1. og tint 20.1. | Brukes 20.1. Middag 21.1. avvises |
| 3 | Yoghurt åpnet 4.1., best før 20.1., pakken sier 5 dager etter åpning | 9.1., ikke 20.1. |
| 4 | Samme yoghurt, pakken sier ingenting | Ukjent, «sjekk varen». Ikke 20.1. |
| 5 | Kjøttdeig med siste forbruksdag 6.1., åpnet 5.1., planlagt 7.1. | Avvises. Kan brukes til og med 6.1. Skal den fryses, må det skje senest 5.1. |
| 6 | Kjøttdeigen i 5 stekt i en gryte 6.1. | Rettens anslag er 8.1.–10.1. |
| 7 | Bulgur best før utgangen av desember 2026, uåpnet, planlagt 5.1. | Tillatt, med «se, lukt og smak først» |
| 8 | Rest med ukjent tilberedningsdato | Ukjent. Foreslås ikke automatisk |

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
| K1 | [NMSU E-118](https://pubs.nmsu.edu/_e/E118/) (3–5 dager) og ulike utgaver av USDAs [FoodKeeper](https://catalog.data.gov/dataset/fsis-foodkeeper-data) (1–2 og 3–7 dager). **Ikke lest i original** | fersk spinat |
| K2 | [hvorlenge.no](https://hvorlenge.no/mat/yoghurt-apnet) (5–7 dager), Valio Sverige (4–5 dager), FoodKeeper (7–14 dager). **Ikke lest i original** | åpnet yoghurt |

EFSA har en [veiledning om tid etter åpning](https://doi.org/10.2903/j.efsa.2021.6510) (2021). Etter sammendraget
er den en beslutningsmodell for produsenter og gir ikke dager per vare. Den er ikke lest i original.

## Må avgjøres av Peder

1. **Mattilsynet som kilde for holdbarhet.** Kilden er i dag bare godkjent for dyrevelferd. Anbefaling: ja.
2. **FoodKeeper som ny kilde.** Den er amerikansk, men gratis og oppført med åpen lisens (CC0). Anbefaling: vent til vi har lest
   originalen. Uten den står fersk spinat og åpnet yoghurt som «ukjent».
3. **Hvor forsiktig planen skal være.** Anbefaling: planlegg rester innen dag 2. Dag 3–4 kan velges, med «sjekk
   maten først». Etter dag 4 foreslås de ikke.
