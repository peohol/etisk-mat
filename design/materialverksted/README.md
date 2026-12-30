# Materialverksted

Et sted å prøve naturstein, papir, keramikk og filmkorn på Etisk mats egne sider. Bestilt av Peder 30. desember 2026.
Det er en utforsking: ingen materialer er valgt, og appen ser ut som før.

Verkstedet ligger på `/materialverksted` i forhåndsvisningen og lokalt. Koden er i
`apps/web/src/app/materialverksted`. PR-en holdes åpen til Peder har valgt.

## Tanken

Materialene skal fortelle noe, ikke pynte.

- **Stein** er underlaget. Den er stor, rolig og sammenhengende.
- **Papir** er det du leser på. Arkene har skarp kant og en kort skygge der de ligger på steinen.
- **Glasur** er det du kan trykke på eller har valgt. Alt annet på knappene er rå, matt leire. Når pekeren er over,
  fanger glasuren mer lys. Når du trykker, synker den én piksel, refleksen forsvinner, og kanten kaster skygge innover.
- **Filmkorn** ligger bare i illustrasjonene.

Lyset kommer fra samme side overalt: i relieffet, refleksene og skyggene. Med skygge der arket ligger, trengs det færre
kantlinjer. Det kan prøves under «Lys».

### Uten tekstur

- Matfoto. Korn eller papir oppå gjør maten grå.
- Tekst, ikoner og skårringer. De ligger alltid over teksturen.
- Skrivefelt. En glatt flate viser hvor du skriver.
- Etiketter oppå bilder, og små knapper inne i lister.

## Kombinasjonene

| Navn              | Stein, i mørk modus      | Papir     | Keramikk  | Korn       | Uttrykk                       |
| ----------------- | ------------------------ | --------- | --------- | ---------- | ----------------------------- |
| **★ Kjøkkenbenk** | Kalkstein, kleberstein   | Ubleket   | Silkematt | Finkornet  | Varm og rolig. Min anbefaling |
| Dagslys           | Kalkstein, granitt       | Bomull    | Silkematt | Finkornet  | Nesten umerkelig              |
| Steinovn          | Sandstein                | Ubleket   | Steingods | Fargefilm  | Varmest, som i et bakeri      |
| Svaberg           | Granitt                  | Bomull    | Dyp       | Sølvkorn   | Kjølig og nordisk             |
| Teskål            | Kleberstein              | Washi     | Spettet   | Fargefilm  | Tydelig håndverk              |

Kjøkkenbenk er anbefalt fordi fargene ligger nærmest dagens, teksten er lett å lese, og det bare er knappene som krever
oppmerksomhet.

## Slik lages teksturene

Alt regnes ut fra et frø, uten bilder. Samme frø gir samme flis hver gang.

- **Stein** har lag av korn, porer eller glimmer for hver steinsort, og langsomme skyer i en egen, mye større flis. De
  to flisene går ikke opp i hverandre, så mønsteret gjentar seg ikke der man ser det.
- **Papir** har fibre som tegnes én og én som buede streker, masse som klumper seg, og relieff med lys fra siden.
- **Keramikk** har én flis for ujevnheter og prikker. Refleksen er CSS, så den kan følge fingeren uten å regne på nytt.
- **Filmkorn** etterligner film: runde korn drysses ut til flaten har fått riktig tone. Kornet blir derfor ulikt i lyse og
  mørke farger. Blekkstrekene holdes rene.

Flisene er gjennomsiktige og bare avvik fra grunnfargen. Farge og tekstur er derfor atskilt, og fargen er den samme når
teksturen slås av. Stilen endrer aldri mål. Ulike kort viser ulike utsnitt av samme flis.

I koden: `engine/` lager flisene, `materials.ts` er materialene, `presets.ts` kombinasjonene og `skin.ts` stilen.
Et nytt materiale legges i `engine/` og `materials.ts`, og får da prøve, brytere og beskrivelse av seg selv.

## Målt

Målt 30. desember 2026 i Chromium på en utviklingsmaskin i skyen, uten skjermkort, på ferdig bygg.

| Kjøkkenbenk, lys modus                | Vanlig skjerm | Mobil (dobbel oppløsning) |
| ------------------------------------- | ------------- | ------------------------- |
| Regnetid for alle sju flisene samlet  | 0,7 s         | 1,9 s                     |
| Fra trykk til synlig, første gang     | 0,6–0,8 s     | 1,7–2,1 s                 |
| Fra trykk til synlig, senere          | under 0,1 s   | under 0,1 s               |
| Minne når flisene er pakket ut        | 5 MB          | 15 MB                     |
| Størrelse som tapsfrie bildefiler     | 2,1 MB        | 6,4 MB                    |

- **Rulling:** 150 bilder nedover oppskriftslista i mobilbredde med fire ganger tregere prosessor. Typisk tid per bilde var
  17 ms både med teksturer, uten teksturer og i dagens app. Tegnearbeidet økte fra omtrent 25 til 80–100 ms samlet.
- **Komprimering:** Teksturene er så svake at vanlig bildekomprimering visker dem ut. WebP og AVIF ga små filer, men i
  beste fall var to tredeler av mønsteret likt. Motoren som lager flisene, er på 7 kB.
- **Kontrast:** Alle kombinasjonene holder kravene i lys og mørk modus, målt på den mørkeste og lyseste prosenten av
  flaten. Steinen er litt mørkere enn dagens bunn, så svak tekst gjøres så vidt mørkere. `setup.test.ts` passer på dette.
- **Layout:** Ingen av elementene flyttet seg da teksturer, mørk modus eller dagens design ble slått av og på, på fem
  sider. Unntaket er knapper som vises nedtrykket, som med vilje ligger én piksel lavere.

## Antatt, ikke målt

- Ekte telefoner, Safari og Firefox er ikke prøvd. En svak mobil kan bruke flere ganger så lang tid på flisene.
- Strømbruk er ikke målt. Det er ingen filtre eller animasjoner som går av seg selv, så den bør ikke øke merkbart.
- Skjermer viser svake forskjeller ulikt. På en mørk eller varm skjerm kan steinen virke tydeligere.

## Hvis en retning velges

1. Lag bare de valgte flisene. Regn dem ut én gang på enheten når siden er ledig, og ta vare på dem i nettleseren. Det
   gir minst å laste ned.
2. Vis glatte flater med samme farger til flisene er klare, og på enheter som sparer data eller har lite minne. Slå av
   teksturene ved ønske om økt kontrast.
3. Vanlig oppløsning på steinen er trolig nok på mobil og gir en tredel av minnet. Prøv på en ekte telefon først.
4. Flytt farger og skygger inn i appens egen CSS, og korn inn i `design/illustrasjoner/bygg.mjs`.
5. Mørk modus finnes ikke i appen. Fargene her er bare et forslag og må få sin egen runde.
6. Ta ut verkstedet og unntaket for rammer i `apps/web/next.config.mjs` før sammenslåing. Unntaket gjelder ikke i
   produksjon.
