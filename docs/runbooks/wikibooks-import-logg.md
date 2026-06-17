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
