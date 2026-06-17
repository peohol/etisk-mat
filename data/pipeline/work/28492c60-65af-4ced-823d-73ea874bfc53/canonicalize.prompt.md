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
- ing-bulgur — kildelinjer: «1 cup (240 ml) bulgur wheat (medium grind)»
- ing-olivenolje — kildelinjer: «½ cup (120 ml) olive oil»
- ing-sitronsaft — kildelinjer: «½ cup (120 ml) lemon juice»
- ing-salt — kildelinjer: «1 tbsp salt»
- ing-pepper — kildelinjer: «Ground black pepper»
- ing-persille — kildelinjer: «1 bunch parsley (Italian or curly)»
- ing-gronn-paprika — kildelinjer: «½ green bell pepper (optional)»
- ing-rod-paprika — kildelinjer: «½ red bell pepper (optional)»
- ing-oliven — kildelinjer: «Sliced ripe olives (optional)»
- ing-muskatnott — kildelinjer: «1 dash of ground nutmeg (optional)»
- ing-tomat — kildelinjer: «2–3 ripe tomatoes (optionally peeled)»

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
- ing-mvt-squash: Squash
- ing-mvt-potet: Potet
- ing-mvt-pastinakk: Pastinakk
- ing-mvt-kalrot: Kålrot
- ing-mvt-avokado: Avokado
- ing-mvt-jalape-o: Jalapeño
- ing-mvt-koriander: Koriander
- ing-mvt-banan: Banan
- ing-mvt-natron: Natron
- ing-mvt-egg: Egg
- ing-mvt-sukker: Sukker
- ing-mvt-tomat: Tomat
- ing-mvt-hodekal: Hodekål
- ing-mvt-kremflote: Kremfløte
- ing-mvt-loff: Loff
- ing-mvt-sitronsaft: Sitronsaft
- ing-mvt-persille: Persille
- ing-mvt-bulgurgryn: Bulgurgryn
- ing-bakepulver: bakepulver
- ing-chilisaus: chilisaus
- ing-eplesidereddik: eplesidereddik
- ing-hvitlokspulver: hvitløkspulver
- ing-kajennepepper: kajennepepper
- ing-kjernemelk: kjernemelk
- ing-limesaft: limesaft
- ing-majones: majones
- ing-pico-de-gallo: pico de gallo
- ing-vaniljeekstrakt: vaniljeekstrakt
- ing-vann: Vann
