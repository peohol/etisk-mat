# Ikonverksted

Kilden til Etisk mats egne ikoner. Repo-eier valgte uttrykket Naturhåndbok 27. desember 2026, etter
[planen](../../docs/plans/ikonverksted-og-visuell-identitet.md). [`formsprak.md`](formsprak.md) er reglene for ikonene.

- `icons.mjs`, `icons-app.mjs` og `glyphs.mjs` tegner ikonene på et rutenett på 48 × 48: vurderingene og de første
  motivene, resten av motivene, og småtegnene for handlinger. `ink.mjs` er pennen de deler.
- `shapes.mjs` er tegneverktøyet: legge sammen, skjære ut, runde av og tegne med penn.
- `build.mjs` skriver den samlede ikonfila `icons.svg` og navnelista `drawings.generated.json` til
  `packages/ui/src/icons/`. Ingen av dem redigeres for hånd.

`Icon` i `packages/ui` velger tegning etter størrelse. Nettleseren henter ikonfila (rundt 50 kB) én gang.

## Et nytt ikon

1. Tegn det i en av filene over, både vanlig og forenklet, og legg det i `icons` nederst i fila. Navnet der er navnet
   i `<Icon name="…" />`.
2. Kjør `build.mjs`.
3. Se på det i 13, 18 og 22 piksler i appen, og legg begrunnelsen i tabellen i `formsprak.md`.

## Lage ikonfila på nytt

Tegneverktøyet bygger på `pathkit-wasm` og `svgo`. De er ikke avhengigheter i prosjektet, siden den ferdige fila ligger
i repoet. Hent dem til en mappe utenfor repoet og pek på den:

```sh
npm install --prefix /tmp/ikoner pathkit-wasm@1.0.0 svgo@4.1.0
ln -s /tmp/ikoner/node_modules design/node_modules   # fjern lenken etterpå
node design/ikonverksted/build.mjs
```
