# Ikonverksted

Kilden til Etisk mats egne ikoner, etter [planen](../../docs/plans/ikonverksted-og-visuell-identitet.md). Repo-eier har valgt
Naturhåndbok. Ikonene brukes foreløpig bare i verkstedet, og ikke i resten av appen, før repo-eier har godkjent helheten.

- `family-b.mjs`, `family-b-app.mjs` og `family-b-glyphs.mjs` tegner Naturhåndbok på et rutenett på 48 × 48: de første
  motivene, resten av motivene i appen, og småtegnene for handlinger. `ink.mjs` er pennen de deler.
- `family-a.mjs` og `family-c.mjs` er de to familiene som ikke ble valgt. De har bare de første motivene.
- `shapes.mjs` er tegneverktøyet: legge sammen, skjære ut, runde av og tegne med penn.
- `motifs.mjs` er navnene og filnavnene på alle motivene.
- `svg/` er de ferdige ikonene, én mappe per familie. Filene som slutter på `-liten`, er forenklede tegninger til bruk under
  20 piksler.
- [`formsprak.md`](formsprak.md) er reglene for ikonene og for nye motiver.

Verkstedet ligger på `/ikonverksted`, og alle ikonene samlet på `/ikonverksted/oversikt`.

Forhåndsvisningen bygges fra grenen `forhandsvisning/ikonverksted`. Skyv commiten dit før arbeidsgrenen: Vercel startet ikke
noe bygg da samme commit allerede lå på en gren som ikke bygges.

## Et nytt motiv

1. Tegn det i en av `family-b`-filene, og legg id, navn og filnavn i `motifs.mjs`.
2. Kjør `build.mjs`.
3. Legg det i `sets.ts` i verkstedet, og se på det i 16, 20 og 24 piksler, også ensfarget.

## Lage ikonene på nytt

`build.mjs` skriver `svg/`, den samlede ikonfila i `apps/web/public/ikonverksted/ikoner.svg` og
`drawings.generated.json` til verkstedet. Tegneverktøyet bygger på `pathkit-wasm`, som ikke er en avhengighet i
prosjektet, siden de ferdige filene ligger i repoet. Hent det til en mappe utenfor repoet og pek på den:

```sh
npm install --prefix /tmp/ikoner pathkit-wasm@1.0.0
ln -s /tmp/ikoner/node_modules design/node_modules   # fjern lenken etterpå
node design/ikonverksted/build.mjs
```
