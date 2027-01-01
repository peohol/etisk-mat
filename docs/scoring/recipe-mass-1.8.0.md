# Massen til en oppskriftslinje (recipe-mass@1.8.0)

Massen er et faktatall i gram, ikke en skår. 1.8.0 finner også hermetikk der bare fremgangsmåten sier at væsken helles
av ([ADR 20261228-7bss](../adr/20261228-7bss-vekt-oppgitt-med-bein-regnes-om-til-det-som-spises.md), tillegg 1.1.2027).
Resten er uendret fra [1.7.0](recipe-mass-1.7.0.md). Regelen er `withLiquidFromSteps` i
[`packages/domain/src/liquidInSteps.ts`](../../packages/domain/src/liquidInSteps.ts).

## Regelen

Vekten er trolig med væsken når kildelinjen har en boks eller et glass med oppgitt vekt, og enten linjen selv eller et
steg sier at væsken helles av eller at varen skylles. Da regnes linjen som i [1.3.0](recipe-mass-1.3.0.md): oppgitt
masse ganges med andelen uten væske, og mangler andelen, er vekten ukjent.

| Linje og steg | Vekt |
|---|---|
| «1 can (15 oz) black beans», «Rinse the beans well» | ukjent til andelen er avgjort |
| «1 can (15 oz) diced tomatoes», «Drain the beans and add the tomatoes» | boksens vekt |
| «2 cups (480 g) chickpeas», «Drain the chickpeas» | 480 g |

## Eksempel, regnet for hånd

    svarte bønner med andelen 0,61: 420 × 0,61 = 256,2 g (før 420 g)

## Usikkerhet

Ordlyden tolkes med en ordliste, som kan spørre for mye. Nevner verken linjen eller stegene at væsken helles av, regnes
boksens vekt som før.

## Versjoner

- **1.8.0 (1.1.2027):** væsken i hermetikk trekkes fra også når det bare står i fremgangsmåten.
- Tidligere versjoner: se [1.7.0](recipe-mass-1.7.0.md#versjoner).
