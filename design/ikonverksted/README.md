# Ikonverksted

Kilden til de tre foreslåtte ikonfamiliene i [planen](../../docs/plans/ikonverksted-og-visuell-identitet.md).
Dette er en prototype. Ingen av ikonene brukes i appen før repo-eier har valgt retning.

- `family-a.mjs`, `family-b.mjs` og `family-c.mjs` tegner motivene på et rutenett på 48 × 48.
- `shapes.mjs` er tegneverktøyet: legge sammen, skjære ut, runde av og tegne med penn.
- `motifs.mjs` er lista over de 13 motivene, og tilstanden «ikke lagret» for favoritt.
- `svg/` er de ferdige ikonene, 13 per familie. Filene som slutter på `-liten`, er forenklede tegninger til bruk under
  20 piksler, og `favoritter-ikke-lagret` er favoritt som ikke er lagret.
- [`formsprak.md`](formsprak.md) er reglene for hver familie og for nye motiver.

Verkstedet ligger på `/ikonverksted`, og alle ikonene samlet på `/ikonverksted/oversikt`.

Forhåndsvisningen bygges fra grenen `forhandsvisning/ikonverksted`. Skyv commiten dit før arbeidsgrenen: Vercel startet ikke
noe bygg da samme commit allerede lå på en gren som ikke bygges.

## Lage ikonene på nytt

`build.mjs` skriver `svg/`, den samlede ikonfila i `apps/web/public/ikonverksted/ikoner.svg` og
`families.generated.json` til verkstedet. Tegneverktøyet bygger på `pathkit-wasm`, som ikke er en avhengighet i
prosjektet, siden de ferdige filene ligger i repoet. Hent det til en mappe utenfor repoet og pek på den:

```sh
npm install --prefix /tmp/ikoner pathkit-wasm@1.0.0
ln -s /tmp/ikoner/node_modules design/node_modules   # fjern lenken etterpå
node design/ikonverksted/build.mjs
```
