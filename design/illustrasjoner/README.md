# Illustrasjoner

Kilden til tegningene i appen. Peder valgte uttrykket Naturhåndbok i trykk 30. desember 2026.
[`formsprak.md`](formsprak.md) er reglene: når en illustrasjon hører hjemme, hvordan den tegnes og hvordan den beveger seg.

- `naturhandbok.mjs` tegner motivene, og `sesong.mjs` de fire årstidene. Begge bruker `Plate`, som er pennen og fargene.
- `tegne.mjs` er pensel, skravering og lag. Det bygger på `shapes.mjs` fra [ikonene](../ikonverksted/README.md).
- `farger.json` er fargene.
- `bygg.mjs` skriver tegningene appen bruker, til `packages/ui/src/illustrations/`. De redigeres ikke for hånd.

`Illustration` i `packages/ui` viser en tegning, og `EmptyState` setter den sammen med overskrift, tekst og knapp.

Tom kalender, uten nett og årstidene er tegnet, men ikke i bruk. De bygges med de andre når `bygg.mjs` får en mappe:

```sh
node design/illustrasjoner/bygg.mjs /tmp/alle
```

Tegneverktøyet trenger to pakker som ikke er med i prosjektet. Hent dem slik
[ikonene](../ikonverksted/README.md#lage-ikonfila-på-nytt) beskriver.

## En ny illustrasjon

1. Skriv én setning om hva som nettopp har skjedd. Klarer du ikke det, trengs det ingen illustrasjon.
2. Velg én stor ting og høyst to små. Finn ekte forelegg.
3. Tegn i rutenettet på 320 × 240, med 12 enheter luft rundt og høyst fem farger, og legg den i `drawings`.
4. Gi den et filnavn i `IN_USE` i `bygg.mjs`, kjør `bygg.mjs`, og legg fila i `drawings` i `Illustration.tsx`. Testen sier
   fra hvis en fil mangler eller ligger igjen.
5. Se den i 96 og 200 piksler, i gråtoner, på sidebunnen og på et kort, og ved siden av ikonet på samme side. Skriv stedet
   inn i tabellen i `formsprak.md`.
