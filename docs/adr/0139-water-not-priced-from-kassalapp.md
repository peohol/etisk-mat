# ADR 0139: Vann prises ikke fra Kassalapp (prisdenyliste)

- Status: Akseptert
- Dato: 2026-06-30
- Relatert: ADR 0079/0090 (Kassalapp prisinnhenting), ADR 0089 (pris utenfor fullstendighets-gaten),
  ADR 0076 (`acquire-gaps`), ADR 0128 (`ing-mvt-vann` som korpus-ingrediens), ADR 0135 (flagget dette
  som egen sak)

## Kontekst

`acquire-gaps` (ADR 0076) henter best-effort butikkpriser fra Kassalapp (ADR 0090) for hver
ingrediens i en kandidat. For ingredienser som ikke står i den kuraterte ingrediens→produkt-mappingen
(`ingredientMap.ts`) faller runneren tilbake til et fritekst-NAVNESØK.

Den kuraterte mappingen utelater vann BEVISST («vann er gratis»). Men fordi `ing-mvt-vann` (ADR 0128)
ikke står i mappingen, kjørte auto-innhentingen navne-søket «vann» og fikk et FLASKEVANN-treff – «Vann
u/Kullsyre 1,5 l First Price» til ~7,93 kr/kg (importert med Gulrotsuppe, #388; Codex P2; flagget som
egen sak i ADR 0135). Oppskrifter bruker springvann, som i praksis er gratis/neglisjerbart, så
flaskevannsprisen er en feilaktig, ikke-representativ råvarepris som blåste opp kr/porsjon-estimatet
for meieri-/suppe-retter.

## Beslutning

**Innfør en sentral prisdenyliste i `runPriceAcquire` – vann o.l. prises aldri fra Kassalapp.**

1. Ny eksportert konstant `KASSALAPP_PRICE_DENYLIST` (`ing-mvt-vann`, `ing-vann`) og ny status
   `denied`. `runPriceAcquire` sjekker denylisten FØR token/nettverk og returnerer `denied` uten
   kall. Fordi sjekken ligger i runneren gjelder den ALLE kallere – både batch-skriptene og
   auto-innhentingens navne-søk-sti (som omgår den kuraterte mappingens utelatelse).
2. Auto-innhentingen (`acquire-gaps`) behandler `denied` som en BEVISST utelatelse (som
   `already_present`): ingen dimensjon, ingen «best-effort hopp»-notat, ingen review.
3. Beredskapsskriptet `acquire-kassalapp-price` (`scripts/acquire.ts`) kaller Kassalapp-API-et direkte
   (ikke via `runPriceAcquire`) og avviser nå denylistede ingredienser FØR nettverk, så det ikke kan
   gjenskape den fjernede vann-raden.
4. Denylisten håndheves også ved KILDEN: `kassalappPriceSelection` (det eksporterte snapshotet) er
   filtrert for denylistede rader. Dermed er alle konsumenter dekket av én vakt – ikke bare prisbeviset
   (`kassalappPriceEvidenceByIngredientId`), men også oppskriftsskåringen og ingrediens-/
   handleliste-prisvisningene som leser lista direkte. En eventuell stray-rad kan aldri bli en feilpris.
5. Den feilaktige `ing-mvt-vann`-raden fjernes fra det committede prissnapshotet
   (`kassalapp-price-selection.json`), så web-visningen slutter å vise flaskevannsprisen umiddelbart
   (prisbeviset bygges live fra snapshotet).

Vi priser vann verken til flaskevann eller en oppdiktet 0 – vi UTELATER det. En fabrikkert 0-pris ville
bryte prinsipp 9 (numeriske fakta fra kilde, ikke oppdiktet). Pris er utenfor fullstendighets-gaten
(ADR 0089), så et manglende vann-prisbevis blokkerer ingenting; vannets reelle kostnadsbidrag er
neglisjerbart.

## Alternativer vurdert

- **Prise vann til 0 kr/kg:** forkastet – en fabrikkert pris uten kilde bryter prinsipp 9, og skjemaet
  krever uansett `nokPerKg > 0`.
- **Bare slette snapshot-raden:** forkastet alene – neste `acquire-gaps`-kjøring (eller
  beredskapsskriptet) ville hentet flaskevannsprisen på nytt, og direkte-konsumentene av
  `kassalappPriceSelection` ville fortsatt vist en eventuell stray-rad. Denylisten ved kilden + i begge
  innhentingsveiene lukker årsaken.
- **Legge vann i den kuraterte mappingen med et utelatelses-flagg:** mer maskineri enn nødvendig;
  mappingen er for PINNEDE produkter, ikke for utelatelser. En egen denyliste er tydeligere.

## Konsekvenser

- Vann får aldri en (feilaktig) Kassalapp-pris, uansett kaller. kr/porsjon-estimater for retter med
  vann reflekterer ikke lenger en flaskevannspris.
- Andre ingredienser som senere viser seg ikke-prisbare (gratis/ikke-representative) kan legges til
  `KASSALAPP_PRICE_DENYLIST` ett sted.
- Ingen skjema-/versjonsendring; web regner pris live fra snapshotet, så effekten slår inn ved neste
  visning.
