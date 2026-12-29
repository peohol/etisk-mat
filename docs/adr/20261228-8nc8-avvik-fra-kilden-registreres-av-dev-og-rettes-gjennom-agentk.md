# ADR 20261228-8nc8: Avvik fra kilden registreres av Dev og rettes gjennom agentkøen

- Status: Akseptert
- Dato: 2026-12-28
- Bygger på: ADR 0181 (oppskriftsproblemer i agentkøen), ADR 20261226-csfr (saker agentene kan rette)
- Sak: [#881](https://github.com/peohol/etisk-mat/issues/881)

## Kontekst

En oppskrift kan avvike fra kilden uten at kjøringen ser det. To av de nye middagene viser det: Laksen har
notatet «villaks», mens tallene gjelder oppdrettslaks. Kikertgryten har 474 ml kraft, mens kilden sier at
halvparten skal være kokevann når kikertene er tørket. Kjøringen lager bare saker den selv kan oppdage, og
agentene kan bare løse saker som finnes. Dermed kunne feilene bare rettes for hånd i filene.

Saken foreslo at en kunnskapsagent melder avviket selv. Repo-eier har sagt nei til at kunnskapsagentene melder
oppskriftsfeil (26.12.2026), så den delen er ikke bygget.

## Beslutning

1. **Dev registrerer avviket** med `pnpm pipeline register-deviations`, i en vanlig kontrollert PR. Kunnskap
   melder fra i et Issue. Kommandoen godtar bare kildens ord slik de står i den hentede kilden, og retter
   ingenting selv. Avviket blir saken `source_deviation`, som holder oppskriften tilbake til den er løst.
   Agent-API-et har ingen handling som registrerer avvik.
2. **Agentene retter.** Én agent foreslår `correct_from_source`, en annen kontrollerer. Notat, mengde og steg rettes
   samlet, så oppskriften aldri er halvt rettet. Det som ikke er med i forslaget, endres ikke.
3. **Tall må følge av kildens ord.** Mengden må stå der, eller følge av én andel («half and half», «halvparten»).
   Da regner koden den ut av linjens mengde, og bare det tallet godtas. Andre tall i notatet og stegene må stå i
   kildens ord eller følge av mengdene i oppskriften, avrundet til minst to gjeldende siffer. Regelen er
   `checkSourceCorrection` i `packages/domain/src/sourceCorrection.ts`, og brukes både når forslaget legges
   frem og når det tas i bruk.
   Senere kontroller godtar det utregnede tallet bare på linjer med et løst avvik (`isResolvedSourceShare`).
   En ny oppskrift der modellen selv har delt en mengde, stoppes fortsatt.
4. **Kontrolløren ser kildens ord ordrett** og regnestykket. Ordene hentes fra saken, aldri fra forslaget.
5. **Registreringen overlever nye kjøringer.** Kjøringen finner ikke avviket selv, så saken bæres videre og følger
   linjen sin. Er linjen borte, eller kan den ikke skilles fra en annen, står saken, og ingen rettelse godtas.
   Leses kilden på nytt, er rettelsen borte, og saken åpnes igjen.

## Konsekvenser

- Bare de to oppskriftene med et registrert avvik berøres.
- Tall skrevet med bokstaver («to timer») blir ikke kontrollert av koden, så de er kontrollørens ansvar.
- To forslag som begge skriver om stegene i samme oppskrift, må tas etter hverandre, med en kjøring imellom.
- Er et avvik registrert feil, tas det ut igjen i en PR. Agenten gir fra seg oppgaven med en forklaring.
- Har en eldre oppskrift samme ingrediens på flere linjer uten kildelinjer, kan avviket ikke registreres før
  oppskriften er lest på nytt.
