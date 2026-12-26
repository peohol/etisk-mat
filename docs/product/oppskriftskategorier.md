# Kategorisering av oppskrifter

Faglig praksis for hvordan oppskrifter kategoriseres i tre uavhengige dimensjoner: **måltid** (når spiser
man det vanligvis?), **serveringsrolle** (hvilken funksjon har retten i måltidet?) og **rettstype** (hva
slags mat er det?). Den autoritative listen over kategorier, med ett kort kriterium for hver, er
[`recipeCategory.ts`](../../packages/domain/src/recipeCategory.ts). Dette dokumentet utdyper kriteriene og
lister ikke opp kategoriene på nytt. Kriteriene går inn i importprompten, så endres ett av dem, økes versjonen av
`recipeStandardization` i `packages/prompts/src/versions.ts` i samme PR.

## Slik vurderer du en oppskrift

1. Les hele oppskriften: ingredienser, mengder, porsjonsstørrelse, tilberedning, beskrivelse og
   serveringsforslag. Tittelen alene er ikke nok.
2. Ta stilling til hver dimensjon for seg. Et svar i én dimensjon avgjør ikke de andre.
3. Velg det som er typisk og naturlig i en norsk matkontekst, med respekt for matkulturen retten kommer
   fra. Flere verdier er riktig når alle er vanlig bruk, ikke når de bare er mulige.
4. La måltid eller rettstype stå tomt når ingenting passer. Serveringsrolle må alltid ha minst én verdi
   før publisering.
5. Sammenlign med lignende oppskrifter i tabellen under og i katalogen. Lignende retter skal ha samme
   kategorier, eller en forskjell i selve oppskriften som forklarer avviket.
6. Vurder kategoriene på nytt når porsjonen, hovedingrediensene, tilberedningen eller serveringen endres
   vesentlig.

Mangler det en kategori for en type rett som går igjen, meldes det til Dev. Én enkelt oppskrift uten
rettstype er ikke grunn nok.

## Avgrensninger

### Måltid

- Middagsrester til frokost teller ikke. Pasta- og risretter og lasagne er middag.
- Supper, linsegryter og salater er både lunsj og middag.
- Eggeretter er frokost, lunsj og kveldsmat. Grøt, pannekaker og arme riddere er frokost og kveldsmat.
- Tilbehør følger maten det serveres til. Kaldt tilbehør som like gjerne hører til pita, wraps og brød
  (tzatziki, salsa, coleslaw), er lunsj og middag. Varmt middagstilbehør (potetmos, ovnsbakte
  grønnsaker) er bare middag.
- Mellommåltid er for mat som vanligvis spises mellom måltidene, som kaffebakst.

### Serveringsrolle

- **Hovedrett:** porsjonen må kunne bære et måltid, også frokost eller lunsj. Se på mengden, ikke navnet:
  linsesuppe med mye linser er hovedrett, mens en lett grønnsaksuppe er forrett og smårett. Eggerøre av
  tre egg er hovedrett, mens ett speilegg er smårett og tilbehør.
- **Forrett og smårett:** bare når retten vanligvis serveres slik. En mindre porsjon av en hovedrett
  teller ikke.
- **Tilbehør:** serveres vanligvis sammen med noe annet. En salat er tilbehør, og i tillegg smårett når
  den har nok i seg til å stå alene (feta, bulgur). En salat som vanligvis serveres for seg selv før
  maten, som caprese, er forrett og smårett i stedet.
- **Dessert:** serveres naturlig som avslutning på et måltid. Kaffebakst som bananbrød er snacks, ikke
  dessert.
- **Snacks:** typisk småspising. Guacamole og salsa (også pico de gallo) får snacks i tillegg til tilbehør fordi de vanligvis
  også spises med chips. Andre dipper og sauser er bare tilbehør.

### Rettstype

- **Ovnsrett:** bare når ovnen kjennetegner retten (lasagne, ovnsbakte grønnsaker). Kaker og brød får
  ikke ovnsrett.
- **Saus og dressing / dipp og røre:** saus og dressing helles eller skjes over maten. Dipp og røre er
  tykk nok til å dyppe i. Tzatziki og salsa (også pico de gallo) er begge deler, mens guacamole er bare
  dipp og røre.
- **Kake / annen bakst:** søt formkake er kake, også når den heter brød (bananbrød).
- **Pålegg:** mat laget for å ha på brød. Egg som kan ligge på en brødskive, er ikke pålegg.
- Egg, falafel, bruschetta, potetmos og fries har ingen passende rettstype. Da står feltet tomt.

## Eksempler

| Oppskrift | Måltid | Serveringsrolle | Rettstype |
|---|---|---|---|
| Havregrøt | Frokost, kveldsmat | Hovedrett | Grøt |
| Arme riddere | Frokost, kveldsmat | Hovedrett, dessert | – |
| Speilegg (ett egg) | Frokost, lunsj, kveldsmat | Smårett, tilbehør | – |
| Caprese | Lunsj, middag | Forrett, smårett | Salat |
| Bananbrød | Mellommåltid | Snacks | Kake |
| Lasagne | Middag | Hovedrett | Pastarett, ovnsrett |
| Rød linsegryte | Lunsj, middag | Hovedrett | Gryterett |
| Rød linsesuppe | Lunsj, middag | Hovedrett | Suppe |
| Gazpacho | Lunsj, middag | Forrett, smårett | Suppe |
| Bruschetta | Lunsj, middag | Forrett, smårett | – |
| Gresk salat | Lunsj, middag | Smårett, tilbehør | Salat |
| Falafel | Lunsj, middag | Hovedrett, smårett | – |
| Potetmos | Middag | Tilbehør | – |
| Tzatziki | Lunsj, middag | Tilbehør | Saus og dressing, dipp og røre |

Tabellen er et utvalg som forankrer skjønnet, ikke en liste over alle oppskriftene.

## Emneknagger

Frie emneknagger beskriver andre egenskaper, som kjøkken («gresk»), servering («kald») eller hovedråvare
(«egg»). Måltid, serveringsrolle og rettstype skrives aldri som emneknagg.

## Endre kategoriene på en oppskrift

Nye oppskrifter får kategorier i importkjøringen. Skal de rettes etterpå, lag en JSON-fil med oppskrift-id
som nøkkel og kjør `pnpm pipeline set-categories <fil>` og `pnpm sync:reference`. Ikke rediger
oppskriftsfilene for hånd: arbeidskopien må være lik, ellers går endringen tapt ved neste kjøring.

## Kontroll

Den uavhengige kontrollen av en ny eller endret oppskrift sjekker at alle tre dimensjonene er vurdert, at
verdiene følger avgrensningene over, og at lignende oppskrifter er behandlet likt.
