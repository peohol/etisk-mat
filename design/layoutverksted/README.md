# Layoutverksted

Prototype til å velge ny layout for Etisk mat, bestilt av Peder 28. desember 2026 (fase 4 i
[designplanen](../../docs/plans/ikonverksted-og-visuell-identitet.md)). **Ingenting her er vedtatt.** PR-en holdes åpen til
Peder har valgt, og verkstedet skal ikke til `main`.

**Status 29. desember:** Peder har prøvd verkstedet og gitt tilbakemelding. Den er bygget som «Din blanding» (`own` i
`presets.ts`), som er det verkstedet åpner på. Neste steg er at han prøver og godkjenner den.

- Åpnes på `/layoutverksted` i forhåndsvisningen eller lokalt. I produksjon gir adressen 404.
- Koden ligger i `apps/web/src/app/layoutverksted/`. Ingen nye avhengigheter, ingen endringer i databasen.
- Logo, ikoner, typografi, palett, foto og skårruter er like i alle retningene.

## Slik virker det

Verkstedet viser de ekte sidene i appen i rammer. En layout er et sett verdier (`settings.ts`), og hver retning er et slikt
sett (`presets.ts`). Verdiene settes som `data-lx-*` på `<html>` og CSS-variabler på `<body>`, og `variants.css` leser dem.
Uten verdier gjelder ingen av reglene, så «I dag» er det som er i drift (29. desember: samme
plassering og størrelse på alle elementer som `main` på de tre sidene som er målt, og høyst én piksels avrunding ellers).

- **Grupper:** hver innstilling hører til én gruppe (forside, kort, ingredienser osv.). «Kombiner» henter hele gruppa fra en
  retning. Form, flater og avstand er felles og holder blandingen sammen.
- **Koden** (`layout1.…`) inneholder utgangspunktet og bare det som avviker. `decodeSetups` i `share.ts` gir hele oppsettet.
- **Eksemplene** (`/layoutverksted/side/…`) bruker de samme komponentene med ekte oppskrifter. `lib/example.ts` sørger for at
  ingenting lagres derfra. Favoritter, handleliste, kalender og de krevende tilfellene er laget for verkstedet.
- **Klassene `lx-*`** i komponentene er kroker for stilene. De endrer ingenting alene.

## Din blanding

Raffinert som grunnlag, med dagens menymarkering, tette ingrediensliste og oppskriftstopp i ny form, og stegene fra Kokebok.
Fanen «Valgene» viser hvert punkt med «Ditt valg», «Du lurte på» eller «Mitt forslag», og teksten ligger i `decisions.ts`.

| Peder lurte på | Valgt løsning | Hvorfor |
| --- | --- | --- |
| Filteret som eget vindu på mobil | Ja, hele skjermen med «Vis N oppskrifter» fast nederst | Lista blir stående der man var, og man ser hva valget gir før man lukker |
| Sektordiagram for dekningen | Ja, med prosenten ved siden av | Diagrammet er lett å sammenligne, men for lite til å leses alene |
| Fjerne rettstype og måltid i oppskriften | Ja | Linjen hjelper til å finne en rett, ikke å lage den. Filteret bruker den fortsatt |

Forslag der tilbakemeldingen ikke sier noe: logoen ved overskriften bare på mobil, samme topp på ingredienssidene, panelet i
«Hva kan jeg lage?» holder seg i vinduet, kalender, handleliste og favoritter som i Raffinert, og «Neste» fast nederst i
matlagingen. Allergenvinduet får plass uten rulling ned til 375 × 667 og 360 × 740. Admin krever innlogging og er ikke prøvd.

## Retningene, vurdert

| | Best til | Svakest på |
| --- | --- | --- |
| **I dag** | Kjent og vennlig. | Alt har samme vekt: hvite, runde kort i kort. På mobil ligger første oppskrift 1 230 px ned, under filtrene. |
| **A Raffinert** | Trygg overgang, ryddige skjemaer og menyer. | Få nye egenskaper. Fortsatt én oppskrift per mobilskjerm. |
| **B Kokebok** | Matlyst. Forsiden, oppskriftskortene og leseopplevelsen i oppskriften. | Plass. Uegnet til lister og oppslag: ingrediensoversikten blir 14 800 px lang på mobil. |
| **C Naturhåndbok** | Data med mange tall. Ingredienslinjer, næring og seksjoner med ikon er lettest å slå opp i. | Rammer rundt bilder demper maten, og mange linjer blir urolige på mobil. |
| **D Kompakt** | Å finne fram. Fem oppskrifter på mobilskjermen, og kortest vei til ingrediensene. | Maten blir små frimerker. Lite som frister den som ikke vet hva de vil ha. |

**Anbefalt** (før tilbakemeldingen, nå bare i gamle lenker) er en blanding: forside, kort, oppskriftsside, fremgangsmåte og matlaging fra B, ingredienslinjer, seksjoner og
tall fra C, ingrediensoversikt og egne lister fra D, og form, avstand, meny, filter og knapper fra A. Vurderingene vises
øverst i oppskriften, og «Neste» står fast nederst i matlagingen.

## Målt

iPhone-bredde (390 × 844) med de 21 publiserte oppskriftene, 28. desember 2026. Tallene er beslutningsstøtte, ikke mål i seg selv.

| | I dag | A | B | C | D | Anbefalt |
| --- | --- | --- | --- | --- | --- | --- |
| Ned til første oppskrift | 1 232 px | 217 | 223 | 217 | 194 | 217 |
| Oppskrifter på første skjerm | 0 | 1 | 1 | 1 | 5 | 1 |
| Lengden på oversikten | 10 788 px | 9 883 | 5 167 | 10 810 | 2 540 | 4 832 |
| Ned til ingrediensene i falafel | 781 px | 755 | 848 | 932 | 493 | 932 |
| Ingredienser på første skjerm i oversikten | 0 (lukket) | 4 | 2 | 7 | 18 | 16 |
| Oppskrifter på første skjerm, PC (1280 × 900) | 4 | 3 | 2 | 3 | 12 | 2 |

- **Sideveis rulling:** ingen på 360 eller 768 px, på femten sider i alle retninger.
- **Kontrast:** ingen tekst på flat bakgrunn under WCAG AA på mobil, målt på ni sider. Tekst over foto er ikke målt.
- Alt er egne observasjoner. Ingen brukere har prøvd løsningene, og verkstedet er ikke prøvd i Safari.

## Ved innføring

1. Regn ut verdiene fra koden Peder sender (`decodeSetups`), og skriv dem rett inn i `globals.css` og komponentene.
2. Ta bare med reglene i `variants.css` som valget bruker. Fjern `data-lx-*`, `layout-hooks.tsx`, `lib/example.ts`, verkstedet,
   skriptet i `app/layout.tsx`, unntaket i `next.config.mjs` og informasjonskapselen i `lib/supabase/admin-auth.ts`.
3. Kontroller ekte lister med en innlogget bruker, og prøv i Safari på iPhone.
