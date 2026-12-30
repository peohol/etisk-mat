# Farger, og lys og mørk modus

Peder bestilte mørk modus 30. desember 2026, etter å ha sett teksturer av stein, papir og keramikk i bruk (PR 992). Han
valgte bort teksturene: de forstyrret mer enn de beriket, og gjorde teksten vanskeligere å lese. **Flatene er ensfargede.**

## Regler

- **Bruk alltid tokenene i `globals.css`**, aldri faste farger i koden. En fast farge blir feil i den ene modusen.
- **Hver farge har en lys og en mørk verdi.** `theme.test.ts` feiler hvis en mangler, eller hvis teksten blir for svak (under
  4,5 : 1).
- **`--em-accent` er bare flaten bak hvit skrift.** Tekst, streker, stjerner og fokusring bruker `--em-accent-fg`, som er
  lysere i mørk modus.
- **Flater** ligger lysere jo nærmere de er: side, kort, felt. Det som flyter over siden, får en tynn kant, for skygger
  synes nesten ikke i mørket.
- **Tegningene beholder svarte konturer.** På mørk bunn forsvinner de, så ikonene får papir i omrisset og en tynn, lys kant,
  og illustrasjonene får kanten. Det ligger i tegningene og slås på av `--em-drawing-paper`.
- **Matbildene** er like i begge moduser.
- **Utskrifter** er alltid lyse.

## Valget

«Utseende» på kontosiden har Automatisk, Lyst og Mørkt. Automatisk er standard og følger enheten. Valget lagres på enheten og
ikke på kontoen, for man kan ville ha det mørkt på mobilen og lyst på PC-en.

`lib/theme.ts` har et lite skript som setter `data-theme` på `<html>` før siden tegnes, så den ikke blinker hvitt.

## Ikke prøvd

Safari og ekte telefoner.
