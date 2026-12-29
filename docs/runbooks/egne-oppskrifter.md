# Runbook: svar fra eieren til egne oppskrifter

Oppgir repo-eier en mengde, en ingrediens eller en annen rettelse til en av sine egne oppskrifter
(`src-etisk-mat-egne-oppskrifter`), retter svaret kildeteksten
([ADR 20261229-tgz1](../adr/20261229-tgz1-svar-fra-eieren-retter-teksten-til-egne-oppskrifter.md)). Ikke løs linjen i agentkøen,
og ikke bruk reglene for manglende mengder på noe eieren har svart på. Andre oppskrifter kan ikke rettes slik.

## Filen

`data/pipeline/own-recipes/<kandidat-id>.json`:

```json
{
  "candidateId": "<kandidat-id>",
  "originalText": ["Lasagne", "* Masse basilikum"],
  "answers": [
    {
      "statedOn": "2026-12-29",
      "reference": "Lenke til eller sted for svaret",
      "quote": "1 bunt med basilikum",
      "changes": [{ "line": "* Masse basilikum", "becomes": ["* 1 bunt basilikum"] }]
    }
  ]
}
```

- **`originalText`**: `work/<kandidat-id>/source.txt`, linje for linje, slik den var før det første svaret. Endres aldri.
- **`quote`**: eierens ord, ordrett. **`reference`**: hvor de står, så kontrolløren kan slå dem opp.
- **`line`**: hele linjen som endres. Står den samme linjen i flere deler, sier **`under`** hvilken overskrift den
  står under (`"under": "Hvit saus"`). Da må den stå én gang der, og ellers én gang i hele teksten.
- **`becomes`**: det som skal stå i stedet. Ta med linjen selv og en linje til for å sette inn noe nytt.
- Et tall i `becomes` må stå i sitatet eller i `line`. Skriv det slik eieren gjorde, og regn ikke om.
- Vekten av det som telles, skrives i parentes: «16 lasagneplater (300 g)». Er den et anslag: «(300 g, anslått vekt)».
- Et nytt svar legges til nederst. Et svar som er brukt, endres ikke.

## Ta svaret i bruk

1. Legg filen inn med en PR. `pnpm vitest run apps/worker/src/pipeline/ownRecipes.test.ts` sier hva som må rettes, og
   CI kjører den samme testen.
2. Når PR-en er på `main` og rullet ut, bestiller koordinatoren `request_recipe_reruns` med
   `refetchSource: { candidateIds }`.
3. Kjøringen leser oppskriften på nytt. Åpne oppgaver om den gamle teksten faller bort, og det som fortsatt mangler,
   kommer som nye oppgaver. En godkjent pakkevekt beholdes på linjer som er ordrett de samme.
