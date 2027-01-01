# ADR 0179: Versjonerte prisrader i databasen og pris som agentoppgave

- **Status:** Vedtatt (gjennomfører ADR 0177 for dimensjonen pris)
- **Dato:** 2026-12-09
- **Relatert:** ADR 0078/0079/0090 (Kassalapp-pris), ADR 0080 (typisk spenn), ADR 0139 (prisdenyliste),
  ADR 0177 (agent-API, agentkø og «fyll hull»)

## Kontekst

ADR 0177 krever at nyinnhentede kildedata lagres som uforanderlige, versjonerte rader i databasen, og at
skåringen leser fra databasen dimensjon for dimensjon, med fixturene i repoet som reserve. For pris lå alt
i den committede fila `kassalapp-price-selection.json`, og en ny pris krevde en commit. Agentene kunne
heller ikke fylle prishull, fordi pris krever et nytt oppslag i Kassalapp.

## Beslutning

1. **Tabell `ingredient_price_snapshots`.** Én rad er én observert pris (kr/kg, typisk spenn, vare,
   butikk, pakning, kildelenke, hentetidspunkt) med opphav (`agent`/`import`), oppslag, begrunnelse og
   hvem som la den inn. Databasen nekter endring og sletting; en rad kan bare trekkes tilbake én gang
   (f.eks. når kontrollen underkjenner). Gjeldende pris er nyeste rad som ikke er trukket tilbake.
2. **Lesing.** Skåring av oppskrifter, ingredienssiden, hull-oversikten og handlelisten leser gjeldende
   DB-rad per ingrediens per forespørsel. Finnes ingen, brukes den committede fila som før. Prisdenylisten
   (vann) gjelder også DB-rader.
3. **Agentflyt.** `price_candidates` søker i Kassalapp med agentens søkeord og viser kodens kr/kg per vare.
   Agenten velger varer med strekkode: `fill_gap` (hull) eller `update_price` (ny versjon av eksisterende
   pris) tar 1–10 strekkoder, der den første er hovedvaren og resten gir typisk spenn. `fill_gap` krever at
   ingrediensen ikke har Kassalapp-pris; `update_price` krever at den har det, så en agent aldri legger seg
   over en pris en redaktør har lagt inn. Bare én prisendring per ingrediens kan vente på kontroll om gangen. Koden henter varene
   på nytt fra Kassalapp og regner ut tallene; agenten oppgir aldri tall (prinsipp 9). Begge bestiller en
   uavhengig kontroll, og `review_fill` kan trekke tilbake nettopp agentens versjon.
4. **Kassalapp-nøkkelen i nettappen.** Oppslaget skjer på serveren med `KASSALAPP_API_TOKEN`. Mangler den,
   vises prishull som ikke fyllbare med en forklaring, og ingenting hentes.

## Konsekvenser

- En ny pris vises uten commit eller deploy, og historikken bevares.
- Den committede fila og innhentingsskriptene (Routine) står uendret til overgangen er verifisert; de er
  reserve og testgrunnlag.
- Admin-innlagte priser (`ingredient_admin_evidence`) virker som før.

## Tillegg 2026-12-09: butikken i midten, ikke laveste pris

Prispiloten viste at laveste kr/kg på tvers av butikker for samme strekkode ofte lander hos en
utsalgsbutikk eller på en avvikende pakning, og da blir prisen urealistisk lav. Agentflyten bruker
derfor nedre median av kr/kg på tvers av butikkene for hver strekkode. Det er fortsatt en ekte
observasjon fra én navngitt butikk, og den tåler én avviker i hver retning. Den eldre fil-innhentingen
(Routinen) bruker fortsatt laveste pris, og avvikles sammen med Routinen.

## Tillegg 2026-12-09: avrent vekt, bunter, tetthet og merknader

Etter prispiloten regnes kr/kg om på én felles vei (`productPricePerKg` i `@etisk-mat/public-data`), som
agentflyten, innhentingen og skriptene bruker:

- **Varer i lake, olje eller vann** (oliven, kapers, sylteagurk, «i lake», «i vann» o.l. i varenavnet)
  prises etter **avrent vekt** når varenavnet eller Kassalapps varebeskrivelse oppgir den. Ellers kan
  varen ikke regnes om, med grunnen «avrent vekt er ikke oppgitt». Prisraden lagrer `weightSource =
  'drained'` (migrasjon `20261209500000`). Om varen ligger i væske avgjøres bare av navnet, fordi
  beskrivelser ofte har tilberedning («kokes i vann»). «150 g avrent» godtas bare i varenavnet; i beskrivelsen kreves
  «avrent vekt: 150 g», og en mengde etter «per»/«pr.» (næringstekst) godtas aldri. Flerpakning
  («3 x 56 g avrent») gir totalvekten.
- **Bunt, potte, pakke o.l.** regnes aldri som ett stykk: som enhet, eller når Kassalapp sier «1 stk» om en
  vare med et slikt ord i navnet. En bunt med oppgitt vekt i gram er en vanlig vektvare.
  Enhetene `pk` og `pakke` er flyttet fra stykk til bunt. Den committede prisfila har ingen slike rader i
  dag, men Routine-innhentingen og skriptene bruker samme omregning og kan gi andre utfall ved neste
  kjøring (en «pk»-vare blir da ikke priset i stedet for å ganges med vekt per stykk).
- **Tetthet for volumvarer** som mangler den på ingrediensen, hentes deterministisk fra godkjente kilder
  med samme oppslag som kildekortet for volum og vekt (Matvaretabellen, ellers FAO/INFOODS-alias).
  Kjernemelk er lagt til som FAO-alias («Milk, buttermilk»). Vaniljeekstrakt har ingen godkjent kilde
  og forblir et ærlig hull til en faglig beslutning om proxy foreligger.
- **Spennvarer** som faller utenfor typisk spenn (0,4–2,5 × hovedvarens kr/kg), eller et spenn som ikke
  kan lagres, nevnes i svaret til agenten i stedet for å forsvinne stille.
- `get_ingredient` viser gjeldende pris (kr/kg, spenn, vare, strekkoder, opphav), og `search` finner en
  ingrediens på strekkoden til en vare prisen bygger på. Feilmeldingen for ugyldig `lookupKey` bygges
  fra grensene i koden.

## Tillegg 2026-12-26: bare ferske butikkpriser teller

Kassalapp slutter å følge enkelte butikker, men beholder den siste prisen. I et utvalg på 53 av varene vi
bruker, var 89 av 239 butikkpriser over ett år gamle, blant dem alle fra KIWI og Coop
([#640](https://github.com/peohol/etisk-mat/issues/640)).

- **Butikken i midten velges blant de ferske**: butikker med pris inntil 90 dager eldre enn den nyeste for
  samme strekkode. Ukjent dato regnes som gammel når andre butikker har dato.
  Presisert 1.1.2027 ([#641](https://github.com/peohol/etisk-mat/issues/641)): har minst én butikk en pris som er
  fersk i dag, teller ingen pris over 90 dager. Det følger av [ADR 20261226-8ene](20261226-8ene-gamle-butikkpriser-justeres-med-ssbs-prisindeks.md)
  pkt. 1: ferske butikkpriser går alltid først.
- **Er alle prisene gamle, brukes de nyeste av dem.** Varen merkes «gammel pris», og prisen kommer på lista
  over priser som bør fornyes. Den gjøres ikke til et hull. Er prisen over ett år gammel, sier oppskriften det.
- Prisraden lagrer kildens prisdato og antall butikker (`source_price_date`, `source_store_count`). Eldre
  rader har ukjent verdi og endres ikke.
- **Virkning:** 16 av de 53 varene får høyere pris, ingen lavere. Snittet øker med 3,9 %, og 12 varer får
  pris fra bare én butikk (før: 2). Uten KIWI og Coop kan prisene bli noe for høye. 30 dager ga nesten samme
  resultat.

## Tillegg 2026-12-26: varer uten strekkode kan velges

Kassalapp har flyttet flere løsvektvarer fra lang kode til butikkens korte kode (PLU), og ferskvarer fra
Oda har ofte ingen kode. De lange kodene sto igjen med pris fra august
([#639](https://github.com/peohol/etisk-mat/issues/639)).

- **En vare uten strekkode oppgis med Kassalapps produkt-id og butikken**, f.eks. `5103@JOKER_NO`. Den korte
  koden kan ikke brukes alene, fordi den kan bety ulike varer i ulike butikker. Koden henter raden på id, og
  avviser den når butikken ikke stemmer eller varen har strekkode.
- **Samme vare under flere koder** skilles med `+`, f.eks. `5251@JOKER_NO+10265@SPAR_NO:hel`. Agenten vurderer
  at det er samme vare, og kontrolløren ser navn og pris per butikk. Butikken i midten velges blant de
  ferske, som ellers. Koden avviser to ferske priser fra samme butikk, og en pris som ligger utenfor
  grensene for typisk spenn (0,4–2,5 × midten).
- Kravene til pakningsvekt, prisdato og uavhengig kontroll er de samme som for strekkoder. Et oppslag har
  høyst ti koder til sammen. Prisraden har ingen strekkode, og `lookup_key` viser kodene.
- Bare agentflyten bruker dette. Den gamle filruten henter fortsatt bare varer med kode.
