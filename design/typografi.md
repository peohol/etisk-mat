# Typografi

Peder valgte **B Naturhåndbok** 28. desember 2026, etter å ha sammenlignet dagens Quicksand med seks alternativer i et
interaktivt verksted (PR 855).

| Skrift | Brukes til | Hvorfor |
| --- | --- | --- |
| Literata | Overskrifter, korttitler og stegene i matlagingsmodus | Laget for lesing på skjerm, og hører sammen med ikonene |
| Source Sans 3 | Tekst, menyer, knapper og metadata | Tydelig i små størrelser og med mange tall |
| IBM Plex Mono | Mengder og tekniske tall | Uendret |

## Regler

- Bruk tokenene i `globals.css`: `--em-font-*`, `--em-weight-*` og `--em-leading*`. Vanlig tekst arver skrift, tykkelse og
  linjeavstand, og trenger ikke egne verdier.
- `h1`–`h4` får overskriftsskriften av seg selv. Små etiketter som er overskrifter i koden, bruker `em-eyebrow` eller
  `em-ingsection`.
- Unngå tynne titler i terrakotta. Fargen har kontrast 3,4 : 1 mot sidebakgrunnen, og holder bare til stor tekst.
- Source Sans 3 er tegnet mindre enn andre skrifter. `size-adjust` i `fonts.ts` retter opp det ett sted, så størrelsene i
  appen kan leses som de står.
- Navnet «Etisk mat» i toppen er en del av logoen. Det er tegnet én gang fra Quicksand halvfet (`Wordmark` i
  `packages/ui`), og følger ikke skriftene i appen.

## Filene

Skriftene ligger i `apps/web/src/app/fonts/` med lisensene i `OFL.txt`, og hentes ikke fra andre nettsteder. Første besøk
henter ca. 125 kB for Literata og Source Sans 3 med kursiv. IBM Plex Mono hentes når den trengs.

De kommer fra npm-pakkene `@fontsource-variable/literata` 6.0.1, `@fontsource-variable/source-sans-3` 6.0.1 og
`@fontsource/ibm-plex-mono` (latinsk utvalg). Source Sans 3 og Plex er uendret, fordi navnene er reservert. Literata har
ikke reservert navn, og er gjort omtrent halvparten så stor ved å ta bort tykkelser og størrelser vi ikke bruker:

```sh
fonttools varLib.instancer literata-latin-opsz-normal.woff2 wght=400:600 opsz=14:50 -o literata.woff2
```

Tegn som ikke finnes i filene, som ⅓, → og ≈, vises med skriften på enheten.
