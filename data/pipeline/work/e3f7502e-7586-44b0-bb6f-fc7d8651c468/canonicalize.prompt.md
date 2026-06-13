# Oppgave (versjon recipe-canonicalization@0.1.0)
Kanonisér ALLE ingrediensreferansene i en oppskrift: knytt hver referanse til en eksisterende
kanonisk ingrediens (match_existing), foreslå en ny (create_new), eller be om manuell review
(needs_review). Produser JSON som validerer mot RecipeCanonicalizationResult-skjemaet i
@etisk-mat/domain.

## Regler
- All brukerrettet tekst skal være på norsk bokmål.
- Tillatte visningsenheter er: g, ml, ts, ss, stk. Intern beregning skjer i gram/ml. For stk må kanonisk mengde (g/ml) være sporbar (standardvekt per stykk eller eksplisitt oppgitt).
- Oppgi alltid kilde/provenance. Ikke finn på fakta eller kilder.
- Marker usikkerhet eksplisitt med et confidence-tall mellom 0 og 1.
- Utdata SKAL være gyldig JSON som validerer mot det oppgitte skjemaet.
- Ikke hent data ved fri crawling av tilfeldige nettsider.
- Skill mellom råvare, bearbeidet variant og produktform, og mellom art og tilberedningstilstand når det er ernæringsmessig/funksjonelt viktig.
- Opprett aliaser kun for reelle stavemåter, språkvarianter og synonymer – ikke gjetting.
- Foreta ALDRI aggressiv merge: 'match_existing' krever mergeConfidence >= 0.7 og at canonicalIngredientId er en av kandidat-id-ene under. Under terskelen: bruk 'needs_review'.
- Eksempler som normalt slås sammen: vårløk/spring onion/scallion, korianderblad/cilantro, aubergine/eggplant. Eksempler som IKKE skal slås sammen: chiliflak vs. chilipulver.
- Ved 'create_new': oppgi proposedNameNb (kanonisk navn på bokmål, liten forbokstav er greit) og minst én kategori.
- Begrunn hver avgjørelse kort i mergeReason, og sett reviewFlags ved tvil om identitet.

## Utdata
Returner KUN ett JSON-objekt: {"decisions": [...]} med NØYAKTIG én avgjørelse per referanse
under (samme recipeIngredientId, ingen utelatt, ingen ekstra). Hver avgjørelse har feltene:
  "recipeIngredientId", "decision" ("match_existing" | "create_new" | "needs_review"),
  "canonicalIngredientId" (påkrevd ved match_existing; en kandidat-id fra listen under),
  "proposedNameNb" (påkrevd ved create_new), "categories" (minst én ved create_new; tillatte:
  korn, grønnsak, frukt, belgfrukt, nøtter_frø, meieri, kjøtt, fisk_skalldyr, egg, fett_olje,
  krydder_urter, annet), "aliasesToAdd" (valgfri), "stateNormalization" (valgfri),
  "mergeConfidence" (tall i [0, 1]), "mergeReason" (kort, bokmål), "reviewFlags" (valgfri).

## Ingrediensreferanser som skal kanoniseres
- ing-vegansk-kjottdeig — kildelinjer: «1 pakke vegansk kjøttdeig»
- ing-lok — kildelinjer: «1 løk»
- ing-hvitloksfedd — kildelinjer: «2 hvitløksfedd»
- ing-mvt-gulrot — kildelinjer: «1 gulrot»
- ing-hermetiske-tomater — kildelinjer: «400 g hermetiske tomater»
- ing-tomatpure — kildelinjer: «2 ss tomatpuré»
- ing-misopaste — kildelinjer: «4 ss misopaste»
- ing-vann — kildelinjer: «2 dl vann»
- ing-basilikum — kildelinjer: «Masse basilikum»
- ing-salt — kildelinjer: «Salt etter behov», «1 ts salt»
- ing-pepper — kildelinjer: «½ teskje pepper», «0.5 ts pepper»
- ing-olivenolje — kildelinjer: «Olivenolje til steking»
- ing-smor — kildelinjer: «2 ss smør»
- ing-hvetemel — kildelinjer: «3 ss hvetemel»
- ing-melk — kildelinjer: «6 dl melk»
- ing-revet-parmesan — kildelinjer: «5 ss revet parmesan»
- ing-muskatnott — kildelinjer: «0.5 ts muskattnøtt»
- ing-lasagneplater — kildelinjer: «lasagneplater»
- ing-revet-ost — kildelinjer: «revet ost»

## Eksisterende kanoniske kandidater
- ing-mvt-havregryn: Havregryn
- ing-mvt-gulrot: Gulrot
- ing-mvt-rode-linser: Røde linser
- ing-mvt-tofu: Tofu
- ing-mvt-rapsolje: Rapsolje
- ing-mvt-lok: Løk
- ing-mvt-hvitlok: Hvitløk
- ing-mvt-hermetiske-tomater: Hermetiske tomater
- ing-mvt-tomatpure: Tomatpuré
- ing-mvt-basilikum: Basilikum
- ing-mvt-salt: Salt
- ing-mvt-pepper: Pepper
- ing-mvt-olivenolje: Olivenolje
- ing-mvt-smor: Smør
- ing-mvt-hvetemel: Hvetemel
- ing-mvt-melk: Melk
- ing-mvt-parmesan: Parmesan
- ing-mvt-muskatnott: Muskatnøtt
- ing-mvt-lasagneplater: Lasagneplater
- ing-mvt-gulost: Gulost
- ing-mvt-plantebasert-middagsdeig: Plantebasert middagsdeig
- ing-mvt-miso: Miso
