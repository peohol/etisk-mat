# ADR 20261211-x4av: Konfliktfrie ID-er for nye ADR-er

- Status: Akseptert
- Dato: 2026-12-11
- Beslutningstaker: Claude, etter bestilling fra repo-eier 2026-12-11 («Går det an å unngå
  nummerkonflikter i de nummererte notatene ved å basere seg på f.eks. tidspunkt og en unik ID?»)

## Kontekst

ADR-ene ble nummerert fortløpende (`0001` … `0193`). Flere tråder jobber parallelt, og hver tråd
tok «neste ledige nummer» ut fra sin egen kopi av `main`. Resultatet ble dubletter: 11 nummer er
brukt to ganger (0082, 0086, 0089, 0101, 0102, 0136, 0139, 0141, 0149, 0150 og 0166), og 2026-12-11
fikk to PR-er samme nummer (0192), som måtte rettes i etterkant (#592). Fortløpende nummer krever
at man vet hva alle andre holder på med – det går ikke med parallelle tråder.

## Beslutning

1. **Nye ADR-er får ID `ÅÅÅÅMMDD-xxxx`**: dato (Oslo-tid) + fire tilfeldige tegn fra et alfabet
   uten lett forvekslede tegn (`0-9a-z` uten `i`, `l`, `o`, `u`). Filnavn: `ÅÅÅÅMMDD-xxxx-tittel.md`.
   Henvisning i tekst: «ADR 20261211-x4av». Datoen gir kronologisk sortering; de tilfeldige tegnene
   gir ca. 1 million mulige ID-er per dag, så to tråder treffer praktisk talt aldri samme ID.
2. **Lag nye ADR-er med `pnpm adr:ny "Tittel"`** (pakken `packages/adr`). Kommandoen velger ID,
   sjekker at den er ledig lokalt og skriver en mal med status, dato og overskrifter.
3. **Gamle nummer beholdes uendret.** Alle eksisterende henvisninger («ADR 0177») virker som før.
   De 11 historiske dublettene er låst i en liste og får ikke flere følgesvenner. Fortløpende
   nummer etter 0193 avvises.
4. **Automatisk kontroll i CI** (vanlig testjobb, `packages/adr/src/adr.test.ts`): alle filer i
   `docs/adr/` må følge en av de to ordningene, ingen ID kan brukes to ganger, og alle henvisninger
   til nye ID-er i docs, kode, migrasjoner, `CLAUDE.md`, `README.md` og `TODO.md` må peke til en ADR
   som finnes (fanger skrivefeil).
5. **Ingen håndskrevet innholdsliste i `docs/adr/README.md`.** Listen var foreldet (38 av over 200)
   og ville vært en ny kilde til flettekonflikter. Mappen sortert på filnavn er oversikten.

## Konsekvenser

- Parallelle tråder kan skrive ADR-er uten koordinering og uten å rette nummer etterpå.
- Nye ID-er er litt lengre å skrive enn fire sifre, men er like stabile og entydige.
- En PR som fortsatt lager `0194-…` feiler i CI med beskjed om å bruke `pnpm adr:ny`.
- Henvisninger til de 11 gamle dublettene er fortsatt tvetydige; de står listet i
  `docs/adr/README.md` med begge filene, slik at man kan slå opp riktig.
