# Runbook: tilpasninger til norske varer

En tilpasning er et dokumentert avvik fra kilden
([ADR 20270102-vftf](../adr/20270102-vftf-tilgjengelighet-i-norske-butikker-som-opptakskrav.md)): en vare som er vanskelig å få i
Norge, en urimelig mengde, eller salt og stekefett kilden har glemt. Den tilpassede retten blir selve oppskriften, og alt regnes av
den. Har koden lest kilden feil, skal oppskriften rettes i agentkøen i stedet. Gjelder det bare stegene, brukes et
[stegutkast](stegutkast.md).

Skjemaet er `RecipeAdaptation` i `packages/domain/src/recipeAdaptation.ts`.

## Filen

Én fil per oppskrift, `data/pipeline/adaptations/<navn>.json`. Navnet på filen er fritt; `sourceUrl` knytter den til oppskriften.

```json
{
  "sourceUrl": "https://en.wikibooks.org/wiki/Cookbook:Bacon_Cheese_Omelet",
  "title": { "text": "Osteomelett med gulost", "reason": "Retten har ikke bacon, og osten er vanlig gulost." },
  "description": "Enkel omelett med smeltet gulost.",
  "changes": [
    {
      "sourceLines": ["2 slices of American cheese"],
      "lines": [
        { "ingredientId": "ing-mvt-gulost", "name": "gulost", "quantity": 40, "unit": "g", "form": "revet" }
      ],
      "reason": "Amerikansk smelteost er lite vanlig i Norge."
    },
    {
      "sourceLines": ["2 medium (10 oz) slices of cooked bacon"],
      "reason": "Dette er en vanlig osteomelett uten kjøtt."
    },
    {
      "lines": [{ "ingredientId": "ing-mvt-salt", "name": "salt", "note": "etter smak" }],
      "reason": "Kilden krydrer ikke eggene, og uten bacon mangler retten salt.",
      "sourceUrl": "https://en.wikibooks.org/wiki/Cookbook:French_Omelette"
    }
  ],
  "steps": ["Visp eggene med litt salt.", "Smelt smøret i en stekepanne på middels varme, og hell i eggene."]
}
```

- **`changes`**: én endring per grunn.
  - `sourceLines` og `lines`: bytt varen eller endre mengden. Skriv alltid hele den nye linjen.
  - Bare `sourceLines`: linjen utgår.
  - Bare `lines`: en linje kilden ikke har, som salt eller stekefett.
  - `ownLines` (`ingredientId`, `name`, `note`): en linje i den ferdige oppskriften som ikke har noen kildelinje, for eksempel
    vann fra stegene. `note` må være den linjen har.
  - `sourceLines` er ordrett fra `ingredientLines` i `work/<kandidat>/extract.source.json`, eller `extract.json` når den første ikke
    finnes. Bygger én linje i oppskriften på to kildelinjer, må begge stå i den samme endringen.
  - `reason` vises til leseren. Skriv én eller to korte setninger på norsk. `sourceUrl` er kilden til endringen, når det er en
    annen enn oppskriftens egen. Den må være godkjent i kilderegisteret.
- **En linje** har `ingredientId`, `name` (slik varen heter i butikken, med liten forbokstav), og enten `quantity` og `unit` (`g`, `ml`,
  `ts`, `ss`, `stk`) eller en `note` som «etter smak». Valgfritt: `countedUnit` («fedd»), `form`, `condition`, `section`, `optional`.
  Den gamle linjens felter følger ikke med, så tre ting må skrives når de gjelder:
  - **Kokt eller tørr:** ris, pasta og lignende med mengde trenger alltid `measuredAs`: `cooked` når mengden er målt kokt, `dry` når den er målt
    tørr.
  - **Hermetikk:** `condition` («hermetisert») og en `note` om væsken («1 boks, uten væsken»). Mengden er vekten på hele
    boksen, og koden trekker fra laken.
  - **Stykk der vekten er avgjort i oppskriften** (fire laksestykker, en hel kylling): skriv mengden i gram, og antallet i `note`.
    Ellers brukes standardvekten.
- **Varen du bytter til**, må være vurdert som lett å få i [registeret over tilgjengelighet](tilgjengelighet.md). Ellers stopper `adapt`.
- **`steps`**: hele fremgangsmåten. Kjøringen bruker teksten ordrett. Den er påkrevd for en side som ikke er hentet ennå, når varene
  blir andre, og når stegene nevner en mengde som endres. Gå ut fra `structuredSteps` i oppskriftsfila, uten de to
  «Finn frem»-stegene. Det er stegene leserne ser. Feltet `steps` kan være en eldre og kortere versjon. Følg
  reglene i [stegutkast](stegutkast.md).
- **`stepsReason`**: trengs når en tid eller temperatur ikke står i kilden. Skriv tallet og hvor det kommer fra.
- **`safetyReason`**: trengs når et råd om håndvask, steketermometer eller gjennomsteking er tatt ut. Skriv hvorfor retten ikke
  lenger trenger det.
- **`title`** og **`description`**: nytt navn når retten ikke lenger er det kilden kaller den. Får en ferdig rett andre varer, må
  beskrivelsen skrives, også når den er uendret. Adressen til en ferdig rett endres ikke.
- **`replaces`**: id-en til en oppskrift vi har på den samme retten, som denne skal erstatte. Den kan stå alene når den nye ellers
  følger kilden. Se [Erstatte en oppskrift](#erstatte-en-oppskrift).
- **`newIngredients`** (`id`, `name`, `category`): varer vi ikke har fra før. Søk først. Kategorien er en av `korn`, `grønnsak`, `frukt`,
  `belgfrukt`, `nøtter_frø`, `meieri`, `kjøtt`, `fisk_skalldyr`, `egg`, `fett_olje`, `krydder_urter`, `sauser_smakstilsetninger`,
  `tørrvarer_bakevarer` og `annet`.

Allergener, kosthold, pris og skårer skal ikke skrives. De regnes av de nye linjene. Antallet porsjoner endres ikke her.

## Fremgangsmåte

1. Skriv filene, og kjør `pnpm pipeline adapt`. Den kontrollerer alle mot kilden, lager de nye ingrediensene og viser
   hva leseren får se, og hvor mange gram hver ny linje regnes som. Se over vektene før du går videre. Med `--dry-run` skrives
   ingenting.
2. Kjør `pnpm sync:reference`, og åpne en PR med alt. En annen enn den som skrev tilpasningene, kontrollerer dem.
3. Når PR-en er ute: har den nye ingredienser, fører `enqueue_new_ingredient_tasks` dem inn i køen. Fyll dataene før kjøringen,
   ellers holdes oppskriften tilbake.
4. **En ny side** sendes inn som vanlig. Tilpasningen legges inn når siden leses.
5. **En ferdig oppskrift** bestiller koordinatoren med `request_recipe_reruns` og
   `codeFix: { pullRequest, candidateIds }`. Kjøringen legger inn tilpasningen, skårer på nytt og går gjennom den vanlige
   kontrollen. Passer den ikke, står oppskriften urørt, og meldingen sier hva som må rettes.
6. Er oppskriften alt synlig, viser nettstedet den gamle til redaktøren trykker «Vis alle på nettstedet» under «Nye versjoner av
   synlige oppskrifter» i Admin → «Oppskrifter og data».

## Erstatte en oppskrift

1. Skriv `replaces` i filen til den nye, og få den på `main` før siden sendes inn. Duplikatkontrollen ser da bort fra den ene
   oppskriften, men ikke fra andre som ligner. Den nye må få en egen id og adresse, for eksempel «Dal med sennepsfrø».
2. Den gamle står synlig til redaktøren gjør den nye synlig. Da bytter nettstedet og agentene dem av seg selv, så utvalget aldri får
   et hull. Skjules den nye igjen, kommer den gamle tilbake.
3. Arkiver den gamle med `pnpm pipeline withdraw` når den nye er synlig, med grunnen «erstattet av …». Filen og historikken blir
   liggende.

## Rette en tilpasning

Endre filen og bestill på nytt. Linjer kan endres og tillegg kan tas ut. Skal en vare som er byttet eller tatt ut, tilbake til
kildens, må siden leses på nytt (`refetchSource`), for da trengs kildens egen linje. Er bare stegene eller beskrivelsen
endret i filen, legges den ikke inn på nytt; nye steg skrives da som et [stegutkast](stegutkast.md). Filen blir liggende så lenge
oppskriften er i bruk.

Oppskrifter med en redaktørendring (speilegg, gresk salat) kan ikke tilpasses før endringen er fjernet.
