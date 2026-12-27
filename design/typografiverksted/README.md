# Typografiverksted

Prototype til å velge ny typografi for Etisk mat, bestilt av Peder 27. desember 2026 (fase 4, punkt 1 i
[designplanen](../../docs/plans/ikonverksted-og-visuell-identitet.md)). **Ingenting her er vedtatt.** PR-en holdes åpen til
Peder har valgt, og verkstedet skal ikke til `main`.

- Åpnes på `/typografiverksted` i forhåndsvisningen eller lokalt. I produksjon gir adressen 404.
- Koden ligger samlet i `apps/web/src/app/typografiverksted/`. Eneste endring utenfor mappa er at appen kan vises i en
  ramme på samme adresse når den ikke kjører i produksjon (`next.config.mjs`).
- Ingen nye avhengigheter. Skriftene er lagt inn som filer, med lisensene i `fonts/OFL.txt`.

## Slik virker det

Verkstedet viser de ekte sidene i appen i en ramme. Appens egne stilregler leses i nettleseren og legges på nytt med
variabler for skrift, størrelse, tykkelse, avstand og farge (`type-css.ts`). «Dagens» slår av alt dette, og er derfor
nøyaktig det som er i drift. Tall i oppsettet er forhold til dagens verdier, så rangeringen mellom nivåene og
tilpasningen til skjermen bevares. `null` betyr «som i dag».

Navnet «Etisk mat» ved logoen er låst til Quicksand, fordi det er en del av logoen.

Et valg deles som en kode (`typo1.…`) som bare inneholder det som avviker fra utgangspunktet. `decodeSetup` i `share.ts`
gjør den om til et fullt oppsett.

## Alternativene

| | Overskrifter | Tekst, menyer og metadata | Vurdering |
| --- | --- | --- | --- |
| Dagens | Quicksand | Quicksand | Vennlig og lett, men titlene er svært tynne, særlig over foto. Overskrift og tekst skilles lite. |
| A Nordisk kokebok | Fraunces | DM Sans | Varmest og mest karakter. Formene blir urolige i små korttitler, og stilen er mye brukt nå. |
| **B Naturhåndbok** | Literata | Source Sans 3 | **Anbefalt.** Tydeligst i små størrelser, og hører sammen med ikonene uten å konkurrere med dem. Litt mer saklig. |
| C Moderne gastronomi | Lora | DM Sans | Rolig og pen, lett å lese. Minst særpreget av seriffene. |
| D Forsiktig revisjon | Fraunces | Quicksand | Minst omstilling. To runde og særegne skrifter drar i hver sin retning. |
| E Feltnotat | Alegreya | Alegreya Sans | Nærmest pennestreken i ikonene. Den levende brødteksten blir urolig i tette lister og lange forklaringer. |
| F Skandinavisk grotesk | Schibsted Grotesk | Schibsted Grotesk | Klarest og lettest å laste. Ligner mer på en nyhetsapp enn en matapp. |

IBM Plex Mono beholdes til mengder og tekniske tall i alle.

## Målt

- **Sideveis rulling og avkuttet tekst:** ingen av alternativene gir mer enn i dag, prøvd på 390 px (forside, oversikt,
  oppskrift, matlaging, søk, metode, vanskelig tekst) og 320 px (oppskrift, matlaging, vanskelig tekst).
- **Kontrast:** terrakotta på sidebakgrunnen er 3,4 : 1. Det holder for stor tekst (24 px, eller 18,7 px fet), ikke for
  mindre. Tynn terrakotta, som i dag, er svakest.
- **Filstørrelse ved innføring** (latinske tegn, uten IBM Plex Mono, som er ca. 45 kB og lik i alle):

| Dagens | A | B | C | D | E | F |
| --- | --- | --- | --- | --- | --- | --- |
| 29 kB | 98–188 kB | 88–156 kB | 74–100 kB | 91–155 kB | 118 kB | 46 kB |

  Laveste tall er uten optisk størrelse. Lokale filer fjerner to eksterne oppslag mot Google Fonts, som i dag blokkerer
  den første visningen. Nettlesere beholder filene etterpå.

## Ved innføring

1. Legg inn bare de valgte filene, med `font-display: swap` og forhåndslasting av tekst- og overskriftsskriften.
2. Overfør verdiene til typografitokens i `globals.css`, og fjern Google Fonts-importen.
3. Gjør navnet ved logoen om til SVG hvis Quicksand går ut.
4. Vurder hardt mellomrom mellom tall og enhet: «~14 / g» kan i dag brytes over to linjer.
5. ⅓, ⅔, → og ≈ finnes ikke i de latinske filene og hentes fra reserveskriften. Ta med tegnene om de blir brukt.
6. Fjern verkstedet og unntaket i `next.config.mjs`.
