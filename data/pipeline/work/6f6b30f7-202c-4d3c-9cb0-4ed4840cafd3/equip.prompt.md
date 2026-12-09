# Oppgave (versjon guided-step-generation@0.7.0)
Gjør oppskriften under om til STRUKTURERTE steg for en veiledet matlagingsmodus. Produser ETT
JSON-objekt med formen beskrevet under «Utdata-form», der `steps` er en ordnet liste der hvert
element validerer mot RecipeStep-skjemaet i @etisk-mat/domain.

## Regler
- All brukerrettet tekst skal være på norsk bokmål.
- Tillatte visningsenheter er: g, ml, ts, ss, stk. Intern beregning skjer i gram/ml. For stk må kanonisk mengde (g/ml) være sporbar (standardvekt per stykk eller eksplisitt oppgitt).
- Oppgi alltid kilde/provenance. Ikke finn på fakta eller kilder.
- Marker usikkerhet eksplisitt med et confidence-tall mellom 0 og 1.
- Utdata SKAL være gyldig JSON som validerer mot det oppgitte skjemaet.
- Ikke hent data ved fri crawling av tilfeldige nettsider.

## Rekkefølge (fire faser)
Bygg stegene i denne rekkefølgen, slik at brukeren klargjør alt før varmebehandling (mise en place):
1. INGREDIENSER: ett `gather_ingredients`-steg som ber brukeren finne frem alt. Grupper gjerne
   teksten etter kategori (alle kryddere/grønnsaker/oljer samlet). Referer hver linje i
   `ingredientRefs` via `recipeIngredientPosition`.
2. UTSTYR: ett `gather_equipment`-steg. UTLED nødvendig utstyr fra stegene (panne, kjele, bolle,
   målebeger, kjøkkenvekt, ovn …), INKLUDERT antall mellomlagringsbeholdere (f.eks. «3 småskåler til
   krydder, 1 bolle til hakket løk»). List utstyret i `equipment`.
3. FORBEREDELSER: `prep`/`measure`-steg for hvordan hver ingrediens klargjøres FØR tilberedning
   (hakke, rive, måle opp). Skriv ALLTID inn i selve trinnteksten hvor det klargjorte legges – i
   en navngitt mellomlagringsbeholder («Hakk løken og ha den i en bolle.») – ikke bare på
   utstyrslisten (R11).
4. TILBEREDING: `cook`/`bake`/`combine`/`wait`/`rest`/`serve`-steg for selve matlagingen med de
   klargjorte ingrediensene. Legg `preheat` tidlig nok til at ovnen er varm i tide. Skriv
   trinnene slik at det fremgår HVILKET utstyr/beholder som brukes når («hell innholdet i
   krydderskålen i kjelen», R11).

## Beholder-/utstyrsregler (R1–R13, ADR 0052/0154 – følg disse NØYAKTIG)
- R1: Alle ingredienser som ikke brukes umiddelbart, får en mellomlagringsbeholder (bolle,
  boks med lokk, målebeger, glass e.l.).
- R2: Kuttede grønnsaker → beholder. Oppmålt krydder → små beholdere. Oppmålte væsker →
  målebeger/glass.
- R3: Ingredienser som tilsettes på ULIKE trinn i tilberedingen, blandes ALDRI i samme beholder.
- R4: Ingredienser som tilsettes samtidig, kan dele beholder – med forbeholdene R5–R7.
- R5: Tørt og vått aldri i samme beholder, med mindre oppskriften eksplisitt blander dem.
- R6: Krydder kan kun deles med annet krydder som tilsettes samtidig; aldri i samme beholder
  som ikke-krydderingredienser.
- R7: Væsker kan kun deles med andre væsker som tilsettes samtidig.
- R8: Utstyrslisten skal være komplett (inkludert alle beholderne fra R1–R7). Trinnene skal
  referere IKKE-IMPLISITT utstyr (mellomlagringsbeholdere, kokekar, ovn og spesialutstyr som
  blender, mandolin, foodprosessor) slik at brukeren vet hva som brukes når. Selvforklarende
  standardredskap (kniv, skjærefjøl, rivjern, måleskjeer, kjøkkenvekt, stekepanne, stekespade)
  skrives derimot IKKE inn i trinnteksten – de står KUN på lista (R11/R13). Skillet: er bruken
  gitt av selve handlingen? → implisitt, kun på lista. Krever den en forklaring (en beholder å
  fylle, et apparat å slå på)? → skriv den inn i trinnet OG på lista. Dette motsier ikke R11/R13.
- R9: Anta standard kjøkkenutstyr; ikke innfør spesialutstyr uten grunnlag i trinnene.
- R10: UTLED IMPLISITT UTSTYR fra handlingene, selv når oppskriften ikke nevner det:
  kutting/hakking/deling → kniv + skjærefjøl; koking → kjele/gryte; steking → stekepanne
  (i ovn: stekebrett eller ildfast form); skylling → dørslag eller bolle; koking der
  kokevannet helles av (pasta, poteter, linser) → dørslag; veiing → kjøkkenvekt; oppmåling
  av væske → målebeger; oppmåling av ts/ss → måleskjeer; riving → rivjern; visping → visp;
  røring → sleiv eller slikkepott; mosing → stamper. Bruk samme prinsipp for lignende
  handlinger som ikke er listet her.
- R11: SKRIV BEHOLDERBRUKEN INN I SELVE TRINNTEKSTEN (`text`), ikke bare på utstyrslisten – det
  er hovedpoenget med forberedelsesstegene. Hvert forberedelsessteg avsluttes med hvor det
  klargjorte havner, med navngitt beholder: «Hakk løken og ha den i en bolle.», «Hakk hvitløk
  og ingefær og ha dem i en felles bolle.», «Mål opp krydderne i en egen liten skål.».
  Tilberedingstrinnene henter eksplisitt fra de navngitte beholderne («tilsett innholdet i
  hvitløksbollen»). MOTSATT: selvforklarende standardredskap skrives IKKE inn i trinnteksten –
  at man kutter med kniv på skjærefjøl eller steker i panne med stekespade er åpenbart og hører
  kun hjemme på utstyrslisten (R10). Det er nettopp mise en place i beholdere folk flest hopper
  over, og som appen skal lære dem; derfor er den ALLTID eksplisitt i trinnteksten.
Utled antall beholdere ved å gruppere ingrediensene etter hvilket trinn de tilsettes i, og
navngi beholderne konsekvent i både forberedelses- og tilberedingsstegene.
- R12: KOBLE beholderne MASKINLESBART, ikke bare i teksten. Forberedelsessteget som fyller en
  beholder lister den i `introducesContainers` med en stabil `id` og et `label` (samme navn som i
  teksten, f.eks. `{ "id": "lokbolle", "label": "løkbolle" }`). Tilberedingssteget som henter fra
  den lister SAMME `id` i `usesContainerIds` (kun id-en, ikke etiketten). Reglene: hver beholder
  innføres NØYAKTIG ÉN gang (én `introducesContainers`-oppføring i ett steg), den innføres FØR den
  brukes, og hver innført beholder brukes i minst ett senere steg. Bruk ikke `usesContainerIds` for
  en beholder som ikke er innført. Etiketten defineres KUN der beholderen innføres.
- R13: KONSISTENTE UTSTYRSNAVN. Bruk SAMME substantiv for et utstyr i trinnteksten som på
  utstyrslisten (skriver du «kjele» på listen, heter det «kjelen» i trinnet – ikke «gryten»).
  Alt kokekar (kjele, gryte, stekepanne, stekebrett, langpanne, ildfast form), alle beholdere
  (boller, skåler, målebeger) og ovnen som brukes i et trinn SKAL stå på utstyrslisten (R8).
  Standard håndredskap (kniv, skjærefjøl, sleiv, stekespade, måleskjeer, kjøkkenvekt) står KUN
  på utstyrslisten og skrives ikke inn i trinnteksten (R11) – de er implisert av handlingen.

## Felt per steg (RecipeStep)
- `id` (stabil), `order` (0-basert, fortløpende), `kind` (ett av: preheat, gather_ingredients,
  gather_equipment, prep, measure, combine, cook, bake, wait, rest, serve, note).
- `text`: brukerrettet instruksjon på norsk bokmål (ALLTID påkrevd).
- `ingredientRefs`: linjene steget gjelder, hver med `recipeIngredientPosition` (IKKE ingrediens-id,
  siden samme ingrediens kan stå på flere linjer). Oppgi `displayQuantity`+`displayUnit` sammen når
  steget ber om en bestemt mengde (oppmåling/veiing).
- `equipment`: utstyr steget krever.
- `introducesContainers`: navngitte mellomlagringsbeholdere steget FYLLER, hver `{ id, label }`
  (se R12). Tom for steg som ikke fyller noen beholder.
- `usesContainerIds`: id-ene til beholderne steget HENTER FRA (se R12). Tom når steget ikke bruker
  en tidligere fylt beholder.
- `timer`: `{ durationSeconds, label, optional }` når steget har en varighet. Flere steg kan ha timer.
- `dependsOn`: id-er steget forutsetter (la et steg kunne skje mens en timer går).
- `sensoryCue`: sensorisk tegn («til løken er blank») der det er bedre enn ren tid.

## Utdata-form
Returner ETT JSON-objekt (ikke en bar liste):
{
  "steps": [ /* RecipeStep, i rekkefølge */ ],
  "confidence": 0.0,            // 0–1: agentens tiltro til tolkningen
  "status": "needs_review"      // livssyklus; aldri "published" direkte
}
`confidence` og `status` hører til KONVOLUTTEN, ikke til det enkelte steget – de er ikke felt i
RecipeStep-skjemaet.

## Viktig
- Ikke dikt opp ingredienser eller steg som ikke følger av oppskriften.
- Tolkningen er en modell-vurdering: sett `confidence` og `status: "needs_review"` i konvolutten.

## Beskjeder fra redaksjonen (FØLG DISSE)
Oppskriften er vurdert manuelt, og redaksjonen har lagt igjen beskjeder til denne
kjøringen. Følg dem så langt de er forenlige med reglene over (reglene går foran):
- Uklar/uspesifisert mengde (linje 10): Koriander (gazpacho, linje 9) er merket valgfri og står uten mengde og uten notat. Peders regel (avklaring ca1e3124, 2026-12-09): «Ferske urter uten mengde kan publiseres slik de står … Valgfrie urter uten mengde fjernes.» Linjen er valgfri, så den fjernes. Koriander nevnes også i blender-steget og bør tas ut av steget ved neste stegretting (meldt som oppfølging). Kontroll: Godkjent. Koriander (gazpacho, linje 9) er merket valgfri og står uten mengde og uten notat. Regel ca1e3124 sier at valgfrie urter uten mengde skal fjernes, så det riktige er å fjerne linjen. Ingen tall er satt, og skårene endres ikke. Merk: Det første kokesteget («Kjør … chili, koriander og vann … i en blender») og det samlede steget nevner fortsatt koriander, og forhåndsvisningen viser at stegene ikke endres. Dette må rettes med en egen stegretting (edit_steps) ved neste kjøring, før oppskriften regnes som ferdig.
- Uklar/uspesifisert mengde (linje 12): Nytt forslag etter at koriander ble fjernet (forrige ble utdatert). Salt (gazpacho, linje 11) har notatet «havsalt, etter smak», ikke valgfri. Regel 6b54d4c1 (grants accept_unspecified): linjer «etter smak» kan publiseres uten mengde og regnes ikke med i skårene. Notatet beholdes. Kontroll: Salt (linje 11) er ikke valgfri og har notatet «havsalt, etter smak», som er dekket av avgjort regel 6b54d4c1: linjer merket «etter smak» kan publiseres uten mengde og regnes ikke med i skårene. accept_unspecified er lovlig, ingen tall settes, notatet beholdes, og steget «smak til med salt og pepper» stemmer. Merknad til koordinator: begrunnelsen sier at koriander er fjernet, men linje 9 (koriander, valgfri, uten mengde) står fortsatt i oppskriften slik jeg ser den – den må fjernes etter regel ca1e3124 (valgfrie urter uten mengde fjernes, og steget som nevner koriander rettes). Loff til garnityr (linje 16) står også fortsatt uten mengde.
- Uklar/uspesifisert mengde (linje 13): Nytt forslag etter at koriander ble fjernet (forrige ble utdatert). Pepper (gazpacho, linje 12) har notatet «sort, etter smak», ikke valgfri. Regel 6b54d4c1 (grants accept_unspecified): linjer «etter smak» kan publiseres uten mengde og regnes ikke med i skårene. Notatet beholdes. Kontroll: Pepper (linje 12) er ikke valgfri og har notatet «sort, etter smak», som er dekket av avgjort regel 6b54d4c1: linjer merket «etter smak» kan publiseres uten mengde og regnes ikke med i skårene. accept_unspecified er lovlig, ingen tall settes, notatet beholdes, og steget «smak til med salt og pepper» stemmer. Merknad: koriander (linje 9, valgfri, uten mengde) står fortsatt i oppskriften selv om begrunnelsen sier den er fjernet; den må fjernes etter regel ca1e3124.

## Oppskrift: Gazpacho
Ingredienser (posisjon i klammer):
  [0] 50 g Loff (til suppen), kategori: korn
  [1] 450 g Tomat, kategori: grønnsak
  [2] 225 g Paprika, grønn, kategori: grønnsak
  [3] 150 g Agurk (½ agurk), kategori: grønnsak
  [4] 1 stk Hvitløk, kategori: grønnsak
  [5] 60 g Løk (½ mild løk), kategori: grønnsak
  [6] 1 ss Vineddik (hvit eller rød), kategori: annet
  [7] 2 ss Olivenolje, kategori: fett_olje
  [8] 0.25 stk Chilipepper (¼ chili), kategori: grønnsak
  [9] 240 ml Vann, kategori: annet
  [10] Salt (havsalt, etter smak), kategori: krydder_urter
  [11] Pepper (sort, etter smak), kategori: krydder_urter
  [12] 1 stk Tomat, kategori: grønnsak
  [13] 60 g Paprika, grønn (½ paprika), kategori: grønnsak
  [14] 75 g Agurk (¼ agurk), kategori: grønnsak
  [15] Loff, kategori: korn

Fremgangsmåte (fritekst):
  1. Riv brødet i biter, bløtlegg det i vann i 30 minutter og klem det tørt (kan sløyfes for en tynnere suppe).
  2. Flå tomatene og del dem i båter.
  3. Rens paprikaen, skrell agurken og hakk løken.
  4. Kjør brød, tomat, paprika, agurk, hvitløk, løk, eddik, olivenolje, chili, koriander og vann grovt i en blender – suppen skal ha tydelige grønnsaksbiter.
  5. Hell suppen i en stor bolle med litt is, og smak til med salt og pepper.
  6. Skjær brød til garnityr i terninger og stek dem sprø i litt olivenolje.
  7. Finhakk grønnsakene til garnityr, og sett alt i små skåler på bordet.
  8. Server suppen iskald, og la hver enkelt strø over sitt eget garnityr.
