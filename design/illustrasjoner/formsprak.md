# Formspråk for illustrasjonene

**Peder valgte Naturhåndbok i trykk 30. desember 2026**, på stedene i tabellen under og med animert damp. Målene gjelder
rutenettet på 320 × 240. Vurderingene er egne observasjoner fra skjermbilder i ekte størrelse. Ingen brukere har prøvd
tegningene. Små tegninger følger [formspråket for ikonene](../ikonverksted/formsprak.md), som deler lys, farger og motiver.

## Regler

- **Én liten fortelling per bilde.** Noe har nettopp skjedd, eller skal til å skje: nettet er tomt bortsett fra et blad,
  egget bommet på eggeglasset.
- **Humoren ligger i situasjonen, aldri i et ansikt.** Maten er mat.
- **Ingen tekst i bildet**, og ingen lesbare datoer eller priser. Det viktige står som tekst ved siden av, og tegningen er
  skjult for skjermlesere.
- **Lyset kommer ovenfra til venstre**, som i ikonene.
- **Ingen gradienter, uskarpe skygger eller mønstre i bakgrunnen.** Bakgrunnen er alltid gjennomsiktig.
- **Mørk modus** bruker de samme tegningene med svarte konturer, og en tynn, lys kant rundt som `bygg.mjs` lager
  ([farger](../farger.md)).
- **Slektskap med logoen**: tre parallelle linjer og U-svinger går igjen i dampen, stripene og hyssingen, men logoen selv
  brukes ikke.
- **Stjernen er bokmerke og favoritt**, som i ikonene. Den brukes ikke som pynt.

## Uttrykket

Ikonene, tegnet videre med tid og plass, og trykket med flate farger. Omrisset er bare der skyggen er.

| | |
| --- | --- |
| Geometri | Runde, litt ujevne former gjennom få punkter. Rette kanter heller litt. |
| Strek | Bare på skyggesiden, 0–3,4 enheter. Hvite ting får en tynn strek rundt, ellers forsvinner de på lys bakgrunn. |
| Farge | Flaten er helt fylt med en av ikonfargene. Skyggen er en mørkere farge fra samme familie: fjord blir hav, ert blir skog, rødbete blir plomme, molte blir leire, kantarell blir molte. |
| Detaljer | Få og store. Tre til fem korte strøk der noe buer. |
| Perspektiv | Rett forfra, eller bare så vidt ovenfra. |
| Komposisjon | Én stor ting, og én liten ved siden av som forteller hva som skjedde. |
| Størrelse | 120–210 piksler høy når tegningen står over en tekst, 90–110 ved siden av. Under 80 piksler brukes ikonet. |

## Hvor illustrasjonene brukes

Tegningen skal hjelpe der siden ellers er tom, eller når noe er ferdig. Den skal aldri skyve innhold eller knapper ut av
skjermen.

| Sted | Høyde | Hvorfor |
| --- | --- | --- |
| Tom handleliste | 176 | Siden er ellers tom, og knappen er fortsatt synlig. |
| Ingen favoritter | 168 | Inviterer til å begynne. |
| Søk uten treff | 124 | Liten, for brukeren skal rett tilbake til søkefeltet. |
| Hva kan jeg lage? | 192 | Fyller en stor, tom flate på PC. |
| Ferdig med matlagingen | 208 | Jobben er gjort, og ingenting haster. Siden blir stående til kokken selv går videre. |
| Alt er handlet | 96, ved siden av | Under lista, så ingenting flytter seg mens man krysser av. |
| Feilside | 160 | Tar brodden av feilen. |

**Uten illustrasjon:** kalenderen («Legg til middag» på hver dag er tydelig nok), forsiden (matbildene skal være først),
filtre uten treff i en liste, og oppskrifter, ingredienser, metode og innstillinger. Kommer det en egen side for «uten nett»
eller en sesongsamling, er tegningene klare.

## Bevegelse

Bare dampen beveger seg, når maten er ferdig. Den stiger og blir borte, og kommer så tilbake for å bli. Det skjer én gang og
tar 3,6 sekunder. Når enheten er stilt inn på mindre bevegelse, står den stille. Laget som beveger seg, får egen fil
(`moving` i `bygg.mjs`), og selve bevegelsen er `em-steam` i `globals.css`.

## Retningene som ikke ble valgt

Naturhåndbok med fullt omriss, Botanisk og Skandinavisk retro ble også tegnet. Tegningene, vurderingene og verkstedet Peder
valgte i, ligger i historikken til [PR 991](https://github.com/peohol/etisk-mat/pull/991).
