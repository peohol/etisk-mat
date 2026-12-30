# Illustrasjonsverksted

En prøveside der Peder kan se illustrasjoner i appen, sammenligne fire tegnestiler og bestemme hvor de skal brukes.
Bestilt 30. desember 2026. **Ingenting av dette er innført i appen.** Verkstedet finnes bare i forhåndsvisningen, og
adressen gir «ikke funnet» på det publiserte nettstedet.

[`formsprak.md`](formsprak.md) beskriver hver retning, reglene for nye illustrasjoner og vurderingen av hvert sted.

## Tegningene

| Retning | Motiver | Årstider |
| --- | --- | --- |
| A Naturhåndbok | 9 | 4 små og 4 brede |
| B Botanisk | 9 | – |
| C Skandinavisk retro | 9 | – |
| D Naturhåndbok i trykk (anbefalt) | 9 | 4 små og 4 brede |

A, B og C er tegnet hver for seg. **D bruker tegningene fra A**, trykket på en annen måte: flate farger, en mørkere farge
der skyggen faller, og strek bare på skyggesiden. Det er altså 27 egne motiver og 8 årstidstegninger, og 17 av dem finnes
i to utgaver.

- `naturhandbok.mjs`, `botanisk.mjs`, `retro.mjs` og `trykk.mjs` tegner motivene. `sesong.mjs` tegner årstidene.
- `tegne.mjs` er pensel, skravering og lag. Det bygger på `shapes.mjs` fra ikonverkstedet, så strekene er i slekt.
- `farger.json` er alle fargesettene.
- `bygg.mjs` skriver ferdige SVG-er til `svg/` og de samme lagene til verkstedet i
  `apps/web/src/app/illustrasjonsverksted/data/`. Ingen av dem redigeres for hånd.
- SVG-ene har gjennomsiktig bakgrunn, bare fylte flater og ingen filtre. Deler som kan bevege seg, ligger i en gruppe
  med `data-part`.

Tegneverktøyet trenger to pakker som ikke er med i prosjektet. Hent dem slik [ikonverkstedet](../ikonverksted/README.md)
beskriver, og kjør `node design/illustrasjonsverksted/bygg.mjs`.

## Verkstedet

Koden ligger i `apps/web/src/app/illustrasjonsverksted/`.

- `situations.ts` er stedene i appen: teksten, hvor tegningen settes inn, standardstørrelse og min vurdering.
- `settings.ts` er alt som kan stilles på. En ny innstilling der får bryter, lagring og deling av seg selv.
- `presets.ts` er de ferdige oppsettene, også anbefalingen. `share.ts` er koden, lenken og teksten til Claude.
- `examples.tsx` viser appens egne komponenter i den tilstanden vi vil se. `Stage.tsx` setter illustrasjonen inn, og
  stopper knapper som ville lagret noe. «Som i dag» rører ikke siden.
- `motion.ts` er bevegelsene. De spilles én gang, og aldri når enheten er stilt inn på mindre bevegelse.

`next.config.mjs` lar appen vises i sin egen ramme, men ikke i produksjon.

## Når Peder har valgt

1. Legg de valgte SVG-ene inn i `packages/ui`, og sett dem inn på de valgte stedene med målene fra koden han sender.
2. Ta ut verkstedet, `data/` og endringen i `next.config.mjs` før noe slås sammen. Tegnekilden blir.
3. Slå sammen reglene med [formspråket for ikonene](../ikonverksted/formsprak.md) til ett dokument.
