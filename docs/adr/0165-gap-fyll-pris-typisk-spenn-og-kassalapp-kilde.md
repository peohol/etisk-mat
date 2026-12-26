# ADR 0165: Gap-fyll-/auto-pris henter «typisk spenn» og refererer Kassalapp (ikke ett enkeltprodukt)

- Status: Delvis erstattet av ADR 20261226-sdbw (automatisk pris bygger ikke lenger på navnesøk)
- Dato: 2026-07-04
- Reviderer: ADR 0090 (designvalget «Typisk spenn beregnes IKKE her»).
- Bygger på: ADR 0080 (hovedtall + typisk spenn per ingrediens), ADR 0090 (best-effort
  pris-innhenting i `runPriceAcquire`), ADR 0147 (gap-fyll-agentkjøring), ADR 0113 (`enter_data`),
  ADR 0101 (kryssjekk), prinsipp 8 (aggregering fra underliggende data) og prinsipp 9
  (deterministiske tall).

## Kontekst

Pris ble nylig fylt manuelt for bulgurgryn og egg via «fyll hull»-flyten (ADR 0147): admin knyttet
et hint («Kassalapp har flere priser for bulgur – se Bulgur 500g Jasmin, Hasat bulgur, Sunrise
bulgur grov, Hasat bulgur fin»), agenten valgte oppslagsnøkkelen, og den deterministiske
innhentingen (`runPriceAcquire`) hentet tallet. Resultatet ble likevel **ett prisestimat per
ingrediens forankret i ETT enkeltprodukt**, med kilden vist som «Kassalapp – Hasat Bulgur 1kg» og
«Kassalapp – Frokostegg Frittgående L 12stk Prior».

Det bryter med de vanlige prinsippene for prisinnhenting og kildehenvisning:

1. **Manglende spenn (ADR 0080).** Kr/kg varierer mellom merker/varer, så en ingrediens skal ha et
   hovedtall PLUSS et «typisk spenn». Spennet ble bevisst hoppet over i `runPriceAcquire`
   (ADR 0090: «Typisk spenn beregnes IKKE her» – overlatt til batch-skriptet). Batch-skriptet
   kjører aldri i gap-fyll-/auto-sporet, så disse ingrediensene fikk aldri et spenn – selv når admin
   eksplisitt pekte på et helt vareutvalg.
2. **Feil kildehenvisning.** Kilden er **Kassalapp** (en pris-database, et vareutvalg), ikke ett
   bestemt produkt. Å referere «Kassalapp – Hasat Bulgur 1kg» gir inntrykk av at nettopp den varen ER
   ingredienens pris, og skjuler at hovedtallet står for et utvalg.

## Beslutning

### 1. `runPriceAcquire` bygger «typisk spenn» fra det ukuraterte navne-søket – uten ekstra kall

Det ukuraterte navne-søket (ingredienser uten oppføring i `KASSALAPP_INGREDIENT_MAP` – nettopp
gap-fyll-/auto-tilfellet) henter allerede ALLE konverterbare, hverdagsvare-filtrerte treff
(`uncuratedNameSearchExcludes` luker økologisk/premium/bearbeidet/barnemat, ADR 0162). Av disse
velges fortsatt DETERMINISTISK den laveste gyldige kr/kg som **hovedtall**. I tillegg bygges nå et
trimmet **bånd** (`computePriceBand`, ADR 0080) fra NETTOPP DE PRODUKTENE vi allerede hentet –
forankret i hovedtallet, uten et eneste ekstra nettverkskall. For tynt grunnlag (< 2 sammenlignbare
varer etter trimming) ⇒ kun hovedtall, uten spenn (ærlig).

Den **kuraterte** mappingens EAN-oppslag gir bare samme produkt per butikk (ikke et vareutvalg), så
der overlates det rikere båndet fortsatt til batch-skriptet (ADR 0080/0090 uendret for det sporet).
Dette reviderer ADR 0090 **kun** for det ukuraterte sporet, der treffene faktisk ER et vareutvalg.

`runPriceAcquire` skriver båndet (`nokPerKgLow`/`nokPerKgHigh`/`bandSampleSize`) i prisliste-raden,
og båndet bæres videre gjennom gap-fyll-artefaktet (`acquisition`) til admin-review.

### 2. Kilden er «Kassalapp», ikke ett enkeltprodukt

Når et godkjent gap-fyll-prisforslag materialiseres som `enter_data`-bevis (ADR 0113/0147), settes
`sourceTitle = "Kassalapp"` – ikke «Kassalapp – ‹produkt›». Det representative produktet nevnes kun
som **spor** i claim/kildeutdraget (`repr. «…»`), aldri som selve kilden. Beviset bærer i tillegg
båndet via nye, valgfrie felter på `EvidenceItem` (`valueLow`/`valueHigh`/`valueSampleSize`), så
ingredienssiden viser «typisk X–Y kr/kg» – samme visning som det committede Kassalapp-snapshotet.

Prinsipp 9 er uendret: tallet (hovedtall + bånd) kommer fra deterministisk kode mot Kassalapp; LLM-en
velger bare oppslagsnøkkelen. Kryssjekken (ADR 0101) forblir en formalitet (kildeutdraget inneholder
hovedtallet).

## Konsekvenser

- Gap-fyll-/auto-innhentingen gir nå et **prisspenn** med **Kassalapp** som kilde for ingredienser
  uten kuratert mapping – i tråd med ADR 0080, ikke ett vilkårlig enkeltprodukt.
- Nytt, valgfritt «typisk spenn»-felt på `EvidenceItem` (`valueLow`/`valueHigh`/`valueSampleSize`),
  bakoverkompatibelt: eksisterende bevis er uendret, og skåringen bruker fortsatt `value` som
  hovedtall (rent beskrivende bånd, prinsipp 8/9).
- Allerede materialiserte priser (bulgurgryn/egg i den live databasen) endres ikke retroaktivt av en
  kodeendring; de får spennet + korrekt kilde ved neste gap-fyll-kjøring/godkjenning. Ingen ny manuell
  teknisk handling kreves av admin – re-kjøringen skjer i den vanlige Routinen.
- Nye tester: bånd i `runPriceAcquire` (ukuratert vs. kuratert), bånd gjennom gap-fyll-kandidaten,
  `EvidenceItem`-spennet, `buildGapFillEvidence`-kilden («Kassalapp»), og bånd-visning fra
  admin-innlagt pris. Ingen nettverk i CI (injisert fetch).
