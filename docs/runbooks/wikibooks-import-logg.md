# Importlogg: Wikibooks Cookbook-batch (12 oppskrifter)

Kjørt på gren `claude/optimistic-dijkstra-pb6w9w`, dato 2026-06-17. Egress for `en.wikibooks.org`
og Matvaretabellen-API-et bekreftet (crawl-plan + HTTP 200). Crawlet 12 oppskrifter til
`data/pipeline/inbox/` via `pnpm pipeline crawl` (leser-sti `?action=raw`, ADR 0087).

Denne loggen følger arbeidsmåten i oppgaven: per oppskrift noteres steg, hva som gikk galt,
rotårsak, og hvilken fiks som ble gjort (eller hva som krever en beslutning fra repo-eier).

## Løypa per oppskrift

`start → extract → standardize → dedup → acquire-gaps (det.) → canonicalize → evidence (det.)
→ score (det.) → explain → equip → review (skeptiker + publiseringsgate)`.

## Tverrgående lærdom (gjelder alle oppskriftene)

1. **Provisorisk `ingredientId` styrer Matvaretabellen-søket i `acquire-gaps`.** Id-en strippes for
   `ing-`-prefiks og bindestreker blir mellomrom (`ing-svart-pepper` → søk «svart pepper», som
   bommer; korpuset har «pepper»). Numeriske suffiks lekker også inn (`ing-jalapeno-2` → «jalapeno
   2», bom). **Fiks:** navngi provisoriske id-er etter korpus-/Matvaretabellen-termen, unngå
   tallsuffiks, og slå sammen dupliserte ingredienslinjer.
2. **`canonicalize`-prompten er fersk-sjekket.** Etter `acquire-gaps` (som importerer nye varer)
   må man kjøre `submit --step canonicalize` ÉN gang uten svar-fil for å regenerere prompten med
   den oppdaterte kandidatlista (ellers mangler de nettopp innhentede varene i lista).
3. **Masseoppløsning:** `g` → masse direkte; `ml` (fra ts/ss) → masse KUN hvis ingrediensen har
   `densityGramPerMl`; `stk` → masse via auto-løst `gramPerPiece` (ADR 0092). Telling (avokado, egg,
   løk, tomat) bør derfor settes som `stk`, vekt som `g`. Små volum i ts/ss gir ofte ikke
   massebidrag → lavere massedekning og confidence (men retten publiseres likevel, ADR 0094).
4. **Miljø (Poore & Nemecek) hentes IKKE automatisk.** `acquire-gaps` gir ernæring + pris, men
   miljø + biodiversitet må mappes manuelt. Varer UTEN P&N-mapping gir svært lav miljø-confidence.
   Allerede mappede varer (per 2026-06-17): havregryn, løk, hvitløk, hermetiske tomater, tomatpuré,
   olivenolje, hvetemel, melk, parmesan, gulost, lasagneplater, plantebasert middagsdeig, miso,
   squash, potet, pastinakk, kålrot (+ gulrot/rapsolje/salt fra før). Dette er den største
   kvalitetsbegrensningen for nye plantebaserte råvarer.

## Per oppskrift

### 1. Guacamole — PUBLISERT ✅
- **Kandidat:** 4ee97f7f-51f8-4558-ad76-dd4b5a14bc1f. Kilde: Cookbook:Guacamole I.
- **Skår:** helse 65/100 (43 %), miljø 48/100 (2 %), etikk 56/100 (8 %). Massedekning 50 %.
- **Forløp:** Gikk gjennom hele løypa. Skeptiker: pass_with_warnings → auto-publisert.
- **Problemer + fiks (rotårsak):**
  - Kilden har to chili-linjer med «OR»-alternativer og duplisert jalapeño. Jeg tok primær-
    alternativet og beholdt begge linjene (kanonisert begge → ing-mvt-jalape-o).
  - Navnga ved en feil `ing-svart-pepper`/`ing-jalapeno-2` → `acquire-gaps` bommet på dem, men
    målvarene (pepper, jalapeño) fantes/ble hentet, så jeg matchet dem i canonicalize. Lærdom #1.
  - pico de gallo (sammensatt salsa) og limesaft hadde ingen Matvaretabellen-treff → create_new
    (ingrediensutkast uten nærings-/miljødata). Bidrar ikke til skår, men blokkerer ikke.
  - Miljø-confidence kun 2 %: avokado/jalapeño/koriander mangler P&N-mapping (lærdom #4).
- **Status:** Levedyktig og publisert med ærlige «foreløpig»-forbehold (ADR 0093/0094). Miljøtallet
  bør leses som et tidlig anslag til avokado/chili får P&N-mapping (krever repo-eier-/kuratering).

### 2. Bananbrød — PUBLISERT ✅
- **Kandidat:** 92c07894-ca67-472c-8ef9-309810b97d71. Kilde: Cookbook:Banana Bread I.
- **Skår:** helse 53/100 (79 %), miljø 72/100 (32 %), dyrevelferd 22/100 (11 %), etikk 44/100 (29 %).
  Massedekning **100 %** (kilden oppga vekter i gram for alt).
- **Problemer + fiks (rotårsak):**
  - sukker og egg ga «usikkert treff» i `acquire-gaps` (mange katalogtreff på «sukker»/«egg»).
    **Rotårsak:** auto-matcheren tør ikke gjette ved tvetydig navn. **Fiks (innenfor autonomi):**
    målrettet henting fra Matvaretabellen med food-id via `pnpm --filter @etisk-mat/matvaretabellen
    acquire -- --name … --food-id …` (sanksjonert ADR 0073): «Egg, rå» (02.001) og «Sukker, hvitt»
    (09.002). Disse ligger nå i korpuset og gjenbrukes av eggerøre/pannekake.
  - kjernemelk (buttermilk) og vaniljeekstrakt: ingen Matvaretabellen-treff → create_new (utkast
    uten data). Bidrar lite; blokkerer ikke.
  - **Dyrevelferd 22/100 (11 %):** egg/smør/kjernemelk gir velferdsdimensjon, men uten norsk
    velferdsbevis faller den til en intensiv-antakelse. Vises som «Foreløpig»/«Ikke vurdert» (web
    viser velferd kun for animalske retter MED velferdsbevis, ADR-224). Reell velferdsvurdering
    krever norsk-spesifikk rubrikk (manuell/kuratering).

### 3. Pico de gallo — PUBLISERT ✅
- **Kandidat:** c7b02d45-0ee1-4472-b280-efaad47a68e1. Kilde: Cookbook:Pico de Gallo.
- **Skår:** helse 65/100 (47 %), miljø 79/100 (55 %), etikk 72/100 (51 %). Massedekning 56 %.
- **Problemer + fiks (rotårsak):**
  - Kilden bruker «cups». **Fiks:** omregnet 2 kopper tomat ≈ 360 g og ½ kopp løk ≈ 80 g (kildemål
    bevart i `note`) – kuratert porsjonsomregning, ikke fabrikert. Tomat+løk bærer dermed massen.
  - Fersk tomat ga «usikkert treff». **Fiks:** målrettet henting «Tomat, uspesifisert, rå» (06.754),
    og P&N-miljømapping fersk tomat → «Tomatoes» via `acquire-environment` (ADR 0074) – samme
    grunnlag som hermetisk tomat. Gjelder nå alle tomatretter (salsa/suppe/bruschetta).
  - limesaft gjenbrukt fra guacamole-utkastet (match_existing på draft-id, ingen dublett).
- **Status:** God plantebasert rett; miljø-confidence 55 % takket være tomat- og løk-mapping.

### 4. Eggerøre — PUBLISERT ✅
- **Kandidat:** d6cfff34-d060-4ca9-834d-7ecb073d94eb. Kilde: Cookbook:Basic Scrambled Eggs.
- **Skår (pipeline):** helse 58/100 (68 %), miljø 57/100 (10 %), dyrevelferd 16/100 (6 %), etikk 25/100 (15 %).
  Massedekning 80 % (egg løst via standardvekt). Full næringsdekning (5/5).
- **Fiks:** egg/salt/pepper var i korpuset (matchet). Egg fikk P&N «Eggs»-miljømapping (gjelder også
  pannekake/bananbrød). **Rotårsak til lav etikk:** egg mangler norsk verpehøns-velferdsbevis →
  velferd faller til ~0. Nettlaget reberegner og viser miljø høyere (egg→Eggs) enn pipeline-snapshotet.

### 5. Potetmos — PUBLISERT ✅
- **Kandidat:** c8748e13-32fb-4ef1-a829-50ccabc3ab64. Kilde: Cookbook:Mashed Potatoes.
- **Skår:** helse 71/100 (85 %), miljø 83/100 (67 %), dyrevelferd 59/100 (30 %), etikk 70/100 (54 %).
  Massedekning **100 %**. Beste totalskår av batchen.
- **Fiks (rotårsak):** kilden oppgir bare et FORHOLD (½ oz smør + 1 ss melk per pund potet), ingen
  absolutt mengde. Skalert til 800 g potet og dokumentert i beskrivelse/forklaring. potet+melk
  mappet fra før.

### 6. Coleslaw (kålsalat) — PUBLISERT ✅
- **Kandidat:** b0104962-4b3a-4b27-b7a3-c562f52c4ecd. Kilde: Cookbook:Coleslaw I.
- **Skår:** helse 71/100 (42 %), miljø 83/100 (54 %), etikk 77/100 (48 %). Massedekning 50 %.
- **Fiks (rotårsak):** «1 head white cabbage» traff ikke katalogen fordi hvitkål heter **«Hodekål»**
  i Matvaretabellen. Målrettet hentet Hodekål (06.037) og P&N-mappet → «Brassicas». Kål (900 g) +
  rødløk (150 g, matchet til løk) bærer massen. Majones/eplesidereddik → create_new (dressing uten data).

### 7. Krydret tomatsuppe — PUBLISERT ✅
- **Kandidat:** 1147951a-0893-43e8-901d-26065b62b6b8. Kilde: Cookbook:Spicy Tomato Soup.
- **Skår (nettlag, reberegnet):** helse 52/100 (49 %), miljø 68/100 (61 %), dyrevelferd 59/100,
  etikk 59/100. Massedekning 57 %.
- **Problemer + fiks (rotårsak):**
  - Halvt kremfløte. Hentet «Kremfløte 37 %» (01.015). Ingen egen P&N-fløtekategori → mappet til
    «Milk» som **proxy** (undervurderer trolig fløtens fotavtrykk – flagget for repo-eier).
  - **Velferds-artefakt:** kremfløte fikk i første runde velferd 1/100 (ingen velferdsdata) → etikk 14
    i pipeline-snapshotet. **Fiks:** kjørte `acquire-welfare --ingredient ing-mvt-kremflote
    --species dairy_cattle` (samme melkeku-rubrikk som melk/smør, ADR 0075 – konsistent kuratering,
    ikke ny metodikk). Nettlaget reberegner da velferd 59/etikk 59. Pipeline-snapshotet i `scores/`
    beholder 14 (det vises aldri – nettet reberegner alltid, se under).

### 8. Bruschetta — PUBLISERT ✅
- **Kandidat:** afcfb239-7f94-4336-bf3b-17f7468845d1. Kilde: Cookbook:Bruschetta.
- **Skår:** helse 78/100 (34 %), miljø 71/100 (51 %), etikk 74/100 (42 %). Massedekning 40 %.
- **Fiks (rotårsak):** nesten alt «etter behov». Hentet «Loff» (05.060) → P&N «Wheat & Rye», satte
  brød 400 g («1 brød») og hvitløk 25 g («½ hvitløk») som kuratert anslag. Salt/pepper/olje uspesifisert.
  Toppinger er «whatever you choose» i kilden → utelatt som faste ingredienser.

### 9. Amerikanske pannekaker — PUBLISERT ✅
- **Kandidat:** cb945d13-9619-4ad2-9a4d-dcd391589be7. Kilde: Cookbook:Pancakes (North American).
  (Frøet rettet fra disambiguerings-sida «Cookbook:Pancake» – se seksjon «Frø-rettelser».)
- **Skår:** helse 73/100 (57 %), miljø 60/100 (68 %), dyrevelferd 48/100 (16 %), etikk 59/100 (39 %).
  Massedekning 67 %. Mel/melk/egg/sukker mappet. bakepulver → create_new.

### 10. Salsa — PUBLISERT ✅
- **Kandidat:** 8d255769-821b-426f-bc66-a8d19c66ec72. Kilde: Cookbook:Salsa (recipe).
  (Frøet rettet fra ingrediens-sida «Cookbook:Salsa».)
- **Skår:** helse 58/100 (57 %), miljø 77/100 (65 %), etikk 67/100 (61 %). Massedekning 67 %.
- **Vurdering:** dedup mot pico de gallo – vurdert UNIK (blendet, hermetisk tomat, serrano, ingen
  lime, vs. frisk hakket pico med lime). Serranochili kanonisert til jalapeño (proxy). Koriander «1 bunt».

### 11. Tabbouleh — PUBLISERT ✅
- **Kandidat:** 28492c60-65af-4ced-823d-73ea874bfc53. Kilde: Cookbook:Tabbouleh I.
  (Frøet rettet fra disambiguerings-sida «Cookbook:Tabbouleh».)
- **Skår:** helse 51/100 (51 %), miljø 63/100 (45 %), etikk 57/100 (48 %). Massedekning 73 %.
- **Fiks:** hentet Bulgur (05.233 «Bulgurgryn, tørr») → P&N «Wheat & Rye»; sitronsaft → «Citrus Fruit»,
  persille → «Other Vegetables» (proxy). Paprika/oliven (valgfrie) → create_new.

### 12. Hummus — IKKE PUBLISERT (blokkert i frøet) ⛔
- **Kilde:** Cookbook:Hummus. **Steg:** allerede før ekstraksjon.
- **Rotårsak:** «Cookbook:Hummus» er en INGREDIENS-/oversiktsside (`{{ingredient}}`) UTEN
  ingrediensliste eller fremgangsmåte, og lenker ikke til en egen oppskriftsside (kun til
  ingrediensen «Chickpea»). Ekstraksjons-steget ville stoppet den («ingen komplett oppskrift funnet»).
- **Hva som trengs (repo-eier-beslutning):** en konkret hummus-OPPSKRIFTSTITTEL på Wikibooks Cookbook
  (de andre frøene hadde en lenket undersides-oppskrift å peke til; det fant jeg ikke for hummus).
  Frø-entryen er beholdt og annotert; ikke gjettet på en tittel (ingen oppdiktede data).

## Frø-rettelser (kode-fiks, `packages/recipe-crawler/src/seed.ts`)

4 av 12 frø-titler pekte på disambiguerings-/oversiktssider, ikke oppskrifter (rotårsak: feil
verifikasjon da frølista ble laget). Rettet til de FAKTISKE oppskriftssidene som sidene selv lenker til
(ingen gjetting, kun crawl-kommandoen + frølista):
- `Cookbook:Tabbouleh` → `Cookbook:Tabbouleh I`
- `Cookbook:Salsa` → `Cookbook:Salsa (recipe)`
- `Cookbook:Pancake` → `Cookbook:Pancakes (North American)`
- `Cookbook:Hummus` → uendret (fant ingen lenket oppskriftsside – se #12).

## Korpus-utvidelser gjort underveis (sanksjonert, fra godkjente kilder)

- **Matvaretabellen-henting (ADR 0073)** med food-id der auto-matcheren var usikker: egg (02.001),
  sukker (09.002), fersk tomat (06.754), hodekål (06.037), kremfløte (01.015), loff (05.060),
  bulgur (05.233). Auto-hentet i tillegg: avokado, jalapeño, koriander, banan, natron, sitronsaft, persille.
- **P&N-miljømapping (ADR 0074):** fersk tomat→Tomatoes, egg→Eggs, hodekål→Brassicas, loff→Wheat&Rye,
  bulgur→Wheat&Rye, sitronsaft→Citrus Fruit, persille→Other Vegetables (proxy), kremfløte→Milk (proxy).
- **Dyrevelferd (ADR 0075):** kremfløte→melkeku-rubrikk (samme som melk/smør).

## Viktig om skåre-visning (pipeline-snapshot vs. nettlag)

Pipelinen lagrer et skåre-SNAPSHOT (`data/pipeline/scores/`) på publiseringstidspunktet. Nettlaget
(`pipelineRecipeView`, brukt BÅDE i liste og detalj) REBEREGNER skårene live fra ingrediensene +
gjeldende bevis/mapping (Matvaretabellen/P&N/velferd). Når jeg la til mapping/velferd ETTER at en rett
ble skåret (egg→Eggs, kremfløte-velferd), avviker snapshotet fra det nettet faktisk viser – men
snapshotet vises aldri. Verifisert ved kjøring: krydret tomatsuppe viser velferd 59/etikk 59 (ikke
snapshotets 1/14); eggerøre viser miljø-confidence 0,46 (ikke 0,10).

## ÆRLIG TOTALVURDERING

**Resultat: 11 av 12 publisert.** Den siste (hummus) er en feil i frølista (ingrediensside, ikke
oppskrift), ikke en svikt i løypa.

**Fungerer importen?** Ja, løypa fungerer ende-til-ende og er robust: extract → standardize → dedup →
acquire-gaps → canonicalize → evidence → score → explain → equip → review → published. Alle de 11
ekte oppskriftene kom HELT FRAM til published uten å presse noe forbi gaten (skeptiker
pass_with_warnings, ærlige forbehold). Ingen oppdiktede data.

**Vanligste feilkilder (rotårsaker), i synkende rekkefølge:**
1. **Manglende P&N-miljømapping** er den største kvalitetsbegrensningen. `acquire-gaps` henter
   ernæring + pris automatisk, men IKKE miljø – nye plantebaserte råvarer (avokado, lime, chili)
   gir derfor svært lav miljø-confidence (guacamole: 2 %) til de mappes manuelt. Jeg mappet de
   åpenbare (tomat, kål, bulgur, sitron, loff, egg), men avokado/lime/chili/koriander gjenstår.
2. **Tvetydig navne-matching i acquire-gaps.** Vanlige varer (egg, sukker, salt, tomat, potet) gir
   «usikkert treff» fordi katalognavnet er kvalifisert («Egg, rå», «Sukker, hvitt», «Hodekål»). Måtte
   hente med food-id. Auto-matcheren tør ikke gjette – riktig, men gir mye manuelt arbeid.
3. **Enheter i kilden (cups/«1 head»/«to taste»/ratio).** Wikibooks bruker kopper, «1 bunt», «etter
   behov» og forhold. Måtte gjøre kuraterte porsjonsanslag (dokumentert i `note`) for å få masse.
   ts/ss-mengder gir sjelden massebidrag (ingen tetthet) → lav massedekning (40–67 %).
4. **Dyrevelferd uten norsk bevis.** Meieri/egg får en lav «intensiv»-default til velferdsbevis legges
   inn; egg (verpehøns-rubrikk) mangler fortsatt. Drar etikken kraftig ned for eggeretter (eggerøre 25).
5. **Frøliste-kvalitet.** 4 av 12 titler var ikke oppskrifter.

**Hva bør forbedres for at FLERE skal publiseres automatisk (uten meg):**
- **Auto-hent miljø (P&N) i `acquire-gaps`**, ikke bare ernæring – med en navn/kategori→P&N-tabell for
  vanlige råvarer (tomat, kål, sitrus, paprika, urter). Dette ville hevet miljø-confidence mest.
- **Food-id-hint / aksepter trygt «beste treff»** i acquire-gaps for åpenbare varer, eller en
  alias-tabell (egg→«Egg, rå», sukker→«Sukker, hvitt», hvitkål→«Hodekål») så vanlige varer matcher uten food-id.
- **Kopp/stk→gram-tabell** for vanlige råvarer (cups chopped tomato/onion, «1 head cabbage») så
  standardiseringen slipper manuelle anslag.
- **Verpehøns- og fløte-velferdsrubrikk** så egg/fløteretter ikke får misvisende lav etikk.
- **Frø-validering:** et lite sjekk-steg som avviser disambiguerings-/ingrediens-sider (`{{ingredient}}`,
  `{{Cookdp}}`, ingen `== Ingredients ==`) før de havner i innboksen.
- **Velg P&N-proxy bevisst (repo-eier):** kremfløte→Milk og avokado understøttes ikke godt av P&N;
  trenger en beslutning om egne kategorier/justering.

## Oppfølging 2026-06-17: repo-eier-tilbakemeldinger (fase 1 – datafikser)

Repo-eier gikk gjennom de importerte oppskriftene og påpekte flere feil. Fase 1 (denne PR-en)
retter de mest synlige datafeilene; admin-review-kø for ufullstendige ingredienser bygges som egne,
fil-baserte web-sider i en senere PR.

### Rotårsak: hvorfor «fant ikke» auto-innhentingen data som finnes i Matvaretabellen?

Repo-eier observerte at flere «tomme» utkast (majones, eplecidereddik, chilisaus, bakepulver) faktisk
HAR data i Matvaretabellen. Dataene fantes hele tiden – den automatiske navne-matchingen
(`matchFood.ts`/`bestAutoMatch`) var for streng. Tre distinkte feilmoduser, alle verifisert mot live-
katalogen:

1. **Stavevariant.** Jeg søkte «eplesidereddik» (s); Matvaretabellen staver «eplecidereddik» (c) → 0 treff.
2. **«Saus/pulver»-straff.** `PROCESSED_MARKERS` trekker −22 på ord som *saus/pulver/salt* (smart mot
   «gulrot»→«gulrotsuppe»), men slår feil ut når varen SELV er en saus/pulver: «Chilisaus, søt» (58) og
   «Bakepulver» (78) havnet under terskelen 80 for trygt auto-treff → sendt til review = tomt utkast.
3. **Flere likeverdige varianter.** «majones» gir 4 treff med score 80 (ekte / lett 40 % / lett 50 % /
   ekstra lett 25 %) → ingen margin → tvetydig → ingen auto-henting.

### Fiks (datafiks, autonomt – ADR 0073)

- Hentet de fire med eksakt matvarekode + riktig kategori: majones `08.009` («Majones, ekte»),
  eplecidereddik `10.178`, chilisaus `10.177` («Chilisaus, søt»), bakepulver `12.018`. Alle fikk 9
  næringsbevis; majones (0,95 g/ml) og eplecidereddik (1,0 g/ml) fikk også tetthet.
- Pekte oppskriftslinjene fra de tomme utkastene over på de hentede `ing-mvt-*`-varene
  (coleslaw: majones + eplecidereddik; pico de gallo: chilisaus; pannekaker: bakepulver) og slettet de
  fire tomme utkastene. Ingredienssidene er ikke lenger tomme, og coleslaw-dressingen får nå masse.
- **Kode-rotårsak (gjort):** matcheren (`matchFood.ts`) straffer ikke lenger «saus/pulver» når
  søkeordet SELV er en slik vare, så chilisaus/bakepulver auto-matcher nå (med regresjonstest som
  sikrer at «gulrot» fortsatt ikke slår om til «gulrotsaus»). Stavevariant (eplecidereddik) og
  flervariant (majones) krever fortsatt admin-valg i køen (fase 3).

### Forbokstav (tilbakemelding #2a)

Ingen normalisering fantes: Matvaretabellen-import er kapitalisert («Havregryn»), mens KI-utkast
hadde liten forbokstav («bakepulver»). Fikset rotårsaken i kanoniseringssteget (`steps.ts` – utkast
får stor forbokstav ved opprettelse) og kapitaliserte de gjenværende utkastene (Limesaft,
Kjernemelk, Vaniljeekstrakt, Kajennepepper, Pico de gallo). Hele korpuset har nå konsistent
forbokstav.

### Enheter og tetthet (tilbakemelding #4 og #5)

- **#4 (ts/ss i stedet for små gram):** bananbrødets «1,5 g salt» (opprinnelig ¼ ts) er endret til
  «¼ ts» i visningen. Salt har tetthet (1,3 g/ml) i korpuset, så massen – og dermed natriumbidraget
  til helseskåren – bevares via ts → ml → masse. De øvrige små gram-saltlinjene ligger i de eldre,
  forhåndskuraterte rettene (ovnsbakte poteter/rotgrønnsaker, rød linsegryte), ikke i Wikibooks-
  importen; de tas i den brede tetthets-utrullingen.
- **#5 (tetthet på de fleste ingredienser):** koblet FAO/INFOODS-tetthet (ADR 0082/0083) inn i
  korpus-byggingen (`mapRow`) som FALLBACK når Matvaretabellen mangler porsjonsdata: **bakepulver**
  (0,9 g/ml) og **hvitløkspulver** (0,32 g/ml) har nå tetthet, så ts-linjer med dem gir masse og
  g↔ml-konvertering. **Viktig designvalg (lærdom):** bare tetthets-VERDIEN settes på korpus-
  ingrediensen; FAO-beviset smugles IKKE inn i Matvaretabellen-bunten (kilde-renheten håndheves av
  tester – et første forsøk som la FAO-bevis i bunten brøt 51 tester). Provenansen re-utledes
  deterministisk fra navnet i web-laget (`ingredient-mass-provenance`, ADR 0084), via den delte
  norsk→FAO-aliasen.
- **Gjenstår (ekte hull – ingen passende godkjent tetthetskilde, ingen gjetting):** pepper (FAO har
  ikke malt pepper), muskatnøtt, miso, chilisaus. **Natron utelates bevisst:** FAO-verdien (2,2 g/ml)
  er krystalltetthet, ikke kjøkken-bulktetthet, og ville ~doblet massen av et ts-mål. Disse er
  kilde-/admin-beslutninger (fase 3): admin velger en passende FAO-rad eller oppgir en bulktetthet med
  kilde. Grønnsaker uten tetthet veies i gram og trenger den ikke for masse (kun for g↔ml-visning).
- **Andre runde (samme mønster):** hentet også Oliven (`06.556`), Hvitløkspulver (`06.154`) og Paprika
  (`06.048`, brukt generisk for både rød og grønn – fargen står i linjas `note`). Pekte tabbouleh +
  krydret tomatsuppe over på dem. 7 utkast totalt fylt fra Matvaretabellen og fjernet.
- **Ekte hull (ingen Matvaretabellen-treff – krever admin-valg i fase 3, IKKE gjettet proxy):**
  limesaft (pico de gallo/guacamole), kjernemelk (bananbrød), vaniljeekstrakt (bananbrød),
  kajennepepper (krydret tomatsuppe), pico de gallo (sammensatt rett, brukt i guacamole). Dette er
  nettopp «radio-kandidat / Annet / ikke mulig»-tilfellene admin-køen er laget for. Vann er
  ernæringsmessig inert (N/A per gaten), ikke et datahull.

### Kategorier (tilbakemelding #3)

- La til to nye kategorier i domeneskjemaet (`IngredientCategory`): **«Tørrvarer og bakevarer»**
  (`tørrvarer_bakevarer`) og **«Sauser, pastaer, smakstilsetninger og væsker»**
  (`sauser_smakstilsetninger`). Ingen DB-migrasjon: `category` er fri tekst i Postgres; Zod-enumet er
  kontrakten.
- Rettet feilplasserte varer (lå under «Annet»): avokado/jalapeño → grønnsak; koriander/persille →
  krydder og urter; sitronsaft → frukt; sukker/natron/bakepulver/mel (hvetemel) → tørrvarer og
  bakevarer; chilisaus/eplecidereddik/majones/miso/vann → sauser/væsker. Rotårsak: `inferCategory`
  utleder kategori fra Matvaretabellens hovedmatvaregruppe, og gruppe 06 (grønt/frukt/belg blandet),
  12 (krydder) og 16 (sukkervarer) faller bevisst til «annet» – disse krever manuelt/admin-valg.
