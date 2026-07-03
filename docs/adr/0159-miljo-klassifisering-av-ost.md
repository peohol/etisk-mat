# ADR 0159: Miljø-klassifisering av ost (P&N) – eksplisitt ostenavn-liste, ikke bare «ost»-stammen

- Status: akseptert (2026-07-03)
- Relatert: ADR 0074 (Poore & Nemecek-miljølaget), ADR 0086 (diakritikk-folding), ADR 0091
  (bøynings-tolerant nøkkelord-matching), ADR 0076 (acquire-gaps), CLAUDE.md prinsipp 9
  (deterministiske tall), produksjonsklargjøringsplanen (`docs/plans/produksjonsklargjoring.md`).

## Kontekst

Miljøavtrykket for en ingrediens hentes deterministisk fra Poore & Nemecek 2018 (ADR 0074): en
ingrediens mappes til én P&N-produktkategori, og de fem per-kg-bevisene bygges fra det committede
snapshotet. Mappingen foreslås av `suggestPooreNemecekProduct` i
`packages/impact/src/pooreNemecek.ts` ut fra ingrediensnavnet (nøkkelord-stammer) med en fallback per
ingredienskategori.

Nøkkelordet for ost var `"ost|parmesan|gulost"`. Matchingen er bøynings-tolerant, men avgrenset av
`\b`-anker i **begge** ender (ADR 0091: `\b(?:stamme)<bøyning>\b`). Det betyr at en bar «ost»-stamme
bare treffer ordet «ost» (og regelrette bøyninger som «oster»), men **ikke** sammensatte ord der
«ost» ikke står på en ordgrense: «fetaost», «geitost», «blåmuggost». Og oster med helt andre navn –
feta, mozzarella, brie, ricotta, halloumi, cheddar, camembert, chèvre, cottage cheese – traff
ingenting i det hele tatt.

Konsekvens: en ost uten «ost»/«parmesan»/«gulost» i navnet falt tilbake på kategori-fallbacken
`meieri → "Milk"` og fikk **melkas** miljøavtrykk i stedet for **ostens**. Ost er langt mer
ressurskrevende per kg enn melk (melk konsentreres kraftig i osteproduksjon), så resultatet var en
systematisk **for gunstig, feil miljøskår** for slike oster. Konkret ble «feta» (importert i PR #469)
auto-mappet til «Milk».

## Beslutning

Utvid ost-nøkkelordet i `KEYWORD_PRODUCT` til en **eksplisitt liste** med de vanlige ostenavnene, i
både låneord-form og norsk «-ost»-sammensetning:

```
ost|feta|fetaost|mozzarella|mozzarellaost|brie|ricotta|halloumi|cheddar|cheddarost|camembert|
parmesan|parmesanost|gulost|brunost|geitost|blåmuggost|kremost|pultost|cottage|chevre|gouda|gauda
```

Stammene foldes (blåmuggost→blamuggost, chèvre→chevre) på lik linje med resten av lista (ADR 0086),
og matchingen forblir bøynings-tolerant (ADR 0091).

**Hvorfor en eksplisitt navneliste og ikke en generell «alt meieri som ikke er flytende → ost»-regel?**
En generell «-ost»-suffiksregel ville truffet falske positive som «most» (eplemost/juice) og «kost»,
og en «meieri minus melk/fløte/…»-regel gjør fallbacken mer skjør og vanskeligere å resonnere om. Den
eksplisitte lista er trygg og forutsigbar: den fanger de reelle ostene, mens **melk, fløte, rømme,
yoghurt og kefir bevisst IKKE står i lista** – de skal fortsatt til «Milk» (via melk-nøkkelordet og
`meieri`-fallbacken). Smør/margarin forblir et dokumentert miljø-hull (ADR 0074), ikke meieri.

Ukjente/uventede ostenavn som ikke står i lista faller fortsatt trygt tilbake på `meieri → "Milk"` med
«bør reviewes»-begrunnelse – samme konservative oppførsel som før, og fanges av menneskelig review.

Tallet produseres fortsatt utelukkende deterministisk fra P&N-koden (prinsipp 9); dette er kun en
retting av hvilken **kategori** en ost mappes til, ikke av selve miljøtallene.

## Konsekvenser

- `suggestPooreNemecekProduct` foreslår nå «Cheese» for de vanlige ostene (regresjonstester i
  `pooreNemecek.test.ts` låser feta/mozzarella/brie/… → «Cheese» og melk/lettmelk/fløte/yoghurt/kefir
  → «Milk»).
- Allerede-importerte oster i korpuset ble sjekket: på `main` var kun parmesan og gulost mappet, begge
  allerede korrekt «Cheese». Feta (PR #469) må få miljøraden regenerert til «Cheese» ved at
  selection-fixturen rettes (deterministisk; ingen LLM produserer tallet).
- Biodiversitets-rubrikken (ADR 0076) gir samme risikonivå (`moderate`) for både «Milk» og «Cheese»,
  så biodiversitetsSKÅREN er upåvirket; kun commodity-etiketten («melk …» → «ost …») endres.
- Samme klasse feil (navnestamme-matching som bommer på synonymer/sammensetninger) kan finnes andre
  steder (ingrediens-matcheren ADR 0153, velferds-/pris-oppslag). Det er utenfor denne ADR-en, men bør
  følges opp.
