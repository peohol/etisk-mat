# Formatet på vurderingen av porsjonene

Arbeidsnotat mellom Dev og Kunnskap i utredningen av porsjonssystemet. Skjemaet er
[`portion-assessment.ts`](../../../apps/web/src/lib/portion-assessment.ts).

| Fil | Hvem | Innhold |
|---|---|---|
| `uttrekk.generated.json` | Dev, laget av `pnpm porsjoner:utred uttrekk` | Beregnede tall per oppskrift og per ingredienslinje. Rettes aldri for hånd |
| `vurdering.json` | Kunnskap | Funn, tilbehør, ferdig vekt, rettelser og standardporsjoner. Kontrolleres med `pnpm porsjoner:utred sjekk` |
| `standardporsjoner.json` | Dev, fra `vurdering.json`. Kontrolleres av Kunnskap | Det som lagres på oppskriftene i steg 3: kildens ord, standardporsjon, helt måltid og tilbehør. Settes med `pnpm pipeline set-portions` |
| `faggrunnlag.md` | Kunnskap | Kilder til porsjoner, måltider og tilberedningsutbytte, og hva som er skjønn |

## Lese uttrekket

- `onSite`: de 38 rettene på nettstedet. De ni andre ligger bare i filene og er frivillige.
- **`rawGrams` er summen av råvarene**, ikke ferdig rett: tørr pasta og ris, kjøtt før steking, og vann som kan koke bort.
  Bein, skall og laken i hermetikk er trukket fra der oppskriften sier det. `waterGrams` er bare vannet i ingredienslista.
- `servings.basis`: `kilde`, `intervall` eller `anslag` (kontrollert, men uten kilde).
- `lines[].grams: null` betyr ukjent vekt, som «etter smak». Plassen i `lines` er tallet `line` i en rettelse, fra 0.
- Prisen er kroner per porsjon uten avrunding til bånd, med prisene fra 28.12.2026.

## Skrive vurderingen

- `corrections`: bare feil som kan dokumenteres. `change` er én av `servings`, `grams`, `ingredient`, `add` og `remove`.
  Simuleringen regner næring, pris og skår på nytt fra rettelsen.
- `modelD` og `modelE`: hvor mange standardporsjoner **hele oppskriften** gir, som helt tall, med laveste og høyeste
  rimelige antall. D ser bare på energien for måltidet. E ser også på vekt, energitetthet, rolle, tilbehør og hva
  kilden mener. Ligger porsjonen utenfor intervallet og bør bli der, står grunnen i `exception`.
- `mealPart`: `selvstendig`, `trenger_tilbehor`, `tilbehor` eller `annet`. Det handler om hvordan retten spises, ikke om den
  er sunn.
- `cookedGrams`: ferdig vekt av hele oppskriften, som intervall. Utelates når den ikke kan anslås.
- `typicalGrams` (valgfri): vanlig vekt per person for denne typen rett (`low`, `reference`, `high`, `basis`), fra tabellen i
  del 3 i faggrunnlaget. Går foran gruppen i `references.cookedGrams`.
- Har `eatenWith` kcal, trekkes de fra måltidets energi for retter som trenger tilbehør. Ellers brukes `mainPartShare`.
- `references` gjelder alle rettene: energi per måltid, hoveddelens andel når retten trenger tilbehør, og gram ferdig mat.

## Eksempel

Tallene viser bare formatet.

```json
{
  "references": {
    "meals": {
      "middag": {
        "low": 400,
        "reference": 600,
        "high": 800
      }
    },
    "mainPartShare": {
      "low": 0.5,
      "reference": 0.65,
      "high": 0.8
    },
    "cookedGrams": {
      "selvstendig": {
        "low": 300,
        "reference": 450,
        "high": 650
      }
    },
    "basis": "Eksempeltall, ikke vurdert."
  },
  "recipes": [
    {
      "recipeId": "recipe-spagetti-med-laks-flotesaus-og-dill",
      "source": {
        "statement": "«servings=2»"
      },
      "findings": [
        {
          "category": "A",
          "text": "Eksempel på en feil som kan rettes.",
          "certainty": "lav"
        },
        {
          "category": "B",
          "text": "125 g tørr pasta og 1,25 dl fløte per person.",
          "certainty": "høy"
        }
      ],
      "uncertainty": "lav",
      "followUp": "Ny standardporsjon.",
      "primaryMeal": "middag",
      "mealPart": "selvstendig",
      "eatenWith": [
        {
          "name": "salat",
          "gramsPerServing": 100,
          "kcalPerServing": 20,
          "inSource": false,
          "basis": "Helsedirektoratets porsjon"
        }
      ],
      "cookedGrams": {
        "low": 1200,
        "high": 1450,
        "basis": "Pasta tar opp vann, noe væske koker bort."
      },
      "corrections": [
        {
          "field": "eksempel",
          "old": "250 g",
          "new": "240 g",
          "change": {
            "type": "grams",
            "line": 2,
            "value": 240
          },
          "source": "eksempel",
          "certainty": "lav"
        }
      ],
      "modelD": {
        "servings": 4,
        "low": 3,
        "high": 5,
        "reason": "655 kcal."
      },
      "modelE": {
        "servings": 4,
        "low": 3,
        "high": 4,
        "reason": "Vekten er også vanlig."
      }
    }
  ]
}
```
