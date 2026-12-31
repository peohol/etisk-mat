# ADR 20261229-st09: Fremgangsmåte, utstyr og ingredienslinjer etter praktisk nytte

- Status: Akseptert (repo-eiers bestilling 29.12.2026)
- Dato: 2026-12-29
- Endrer: ADR 0052 (veiledede steg), 0104 (strukturerte steg), 0145 (navngitte beholdere), 0154 (utstyr per steg) og
  visningen i 0184 pkt. 10–19. Metoden for skåring er uendret.
- Endret av: [ADR 20261231-h4rj](20261231-h4rj-rolig-og-forutsigbar-arbeidsflyt-i-fremgangsmaten.md) (målet, pkt. 2, 4, 11 og 12)

## Kontekst

Repo-eier leste frikadellene slik en hjemmekokk ville gjort: «ha den i løkbollen», «innholdet i smulebollen», «kakene
fra fatet», kjøkkenvekt ved steking i smør og ferdighetstegn som gjentok steget. Tekstene fulgte reglene våre. Reglene
krevde merkede beholdere for hver ingrediens, alle forberedelser først og utstyr på hvert steg, og kontrollene krevde
at det samme sto i teksten. Kunnskap fant mønsteret i 34 av 37 oppskrifter ([#959](https://github.com/peohol/etisk-mat/issues/959)).

Samtidig sto beregningsanslag som mengder man skulle måle opp («29 g smør»), og «kvernet» manglet på kjøttet.

## Beslutning

**Målet er minst mulig samlet unødvendig arbeid for den som lager maten**: oppvask, redskap, lesing og ting å huske på.
Presisjon, pedagogikk, matsikkerhet og kilden ivaretas. Avgjørelsene er skjønn, ikke nye absolutte krav, og «færrest
mulig boller» er heller ikke et mål i seg selv.

1. **Det strukturerte steget er for systemet, det viste steget er for kokken.** `RecipeStep` beholder utstyr,
   beholdere, avhengigheter og typer. Hva leseren ser, velges ett sted (`presentSteps`, `stepSections` i
   `packages/domain`), likt på oppskriftssiden og i matlagingsmodusen.
2. **Beholdere** vises bare når teksten nevner dem. Teksten nevner dem når de forenkler, hindrer feil, ivaretar
   hygiene eller gjør tidskritisk arbeid mulig (wok, panering, sauser).
3. **Utstyr** har tre nivåer: hele oversikten, det som er nyttig ved et bestemt steg, og det bare systemet trenger.
   Vanlig redskap er merket `everyday` i utstyrsregisteret og vises ikke under steget. Spesialutstyr og avgjørende
   størrelser og egenskaper vises første gang de trengs, hvis teksten ikke nevner dem.
4. **Én del, «Tilbereding»**, er det vanlige. «Forberedelser» får egen del når minst tre ting skal gjøres klart før
   matlagingen begynner. Stegene bytter aldri plass i visningen, så klargjøring mens noe koker, blir stående der den hører
   hjemme. Dette erstatter de faste seksjonene i ADR 0104.
5. **Ferdighetstegn** vises bare når de sier noe mer enn steget. `isRedundantSensoryCue` sammenligner innholdet, ikke
   bare ordrette gjentakelser.
6. **Egenskaper ved varen er en del av navnet** (kvernet, tørket, hermetisk, frossen, malt eller hel), bøyd på norsk.
   Det man gjør selv («finhakket»), står i fremgangsmåten, unntatt når mengden er målt etterpå («360 ml hakket løk»).
   Regelen er felles for oppskriftssiden, matlagingsmodusen, handlelisten og brukernes KI-agenter
   (`presentIngredientLine`, `purchaseName`).
7. **Et beregningsanslag er aldri noe man skal måle opp.** Linjen viser det kilden sier («Rikelig med smør til steking»),
   og ved siden av, dempet, hva tallene er regnet med. I handlelisten gir et beregningsanslag pris, men ikke mengde. En
   anslått porsjon (ris til servering) vises med «ca.» der og i matlagingsmodusen, for den sier hvor mye man trenger.
   Agenten som skriver stegene, får ikke anslagene, og kontrollen av tapte tall ser bort fra dem. Anslaget, notatet og
   sporet i dataene er uendret.
8. **Mål som er lette å bruke:** oppgir kilden «½ tsp (2.3 g)», vises ½ ts. Væske vises i ml når kilden oppgir volumet.
   Volum under 1 dl rundes til nærmeste 5 ml. Vekten på linjen, som alt regnes med, er uendret. Målet brukes bare når
   kildelinjen har ett eneste mål, og det passer med vekten. Skjemål i kilden («4 ss») blir stående ved kildens
   porsjonstall og mindre, og skjeer og stykk vises med ⅛, ¼, ⅓, ½, ⅔ og ¾. Et metrisk mål kilden selv oppgir («125 g»),
   avrundes ikke grovere enn til nærmeste 5.
9. **Valgfrie ingredienser uten mengde beholdes**, vises med «valgfritt» og regnes ikke med. Koden leser av kildelinjen
   om de er valgfrie, og de er ikke lenger en sak i køen. Dette går foran ADR 0184 pkt. 10 for valgfrie linjer. Slik
   tolker vi bestillingen, som ber om at valgfri hvitløk beholdes. Repo-eiers tidligere svar om at valgfrie urter uten
   mengde fjernes (regel ca1e3124), er ikke endret; Kunnskap spør om det skal erstattes. Er svaret nei, tas slike
   urter ut igjen.
10. **Agenten skriver bare hvordan maten lages.** Alt som følger av oppskriften, legger koden til etterpå
    (`completeGeneratedSteps`): «finn frem»-stegene, mengder, kjøkkenvekt bare når noe veies, og utstyr teksten nevner.
    Teksten navngir maten («Tilsett løken»), ikke beholderen. En beholder oppkalt etter maten («løkbollen»)
    avvises med beskjed om hva som er galt (`foodNamedContainers`).
11. **Kontrollene leser hva som er nyttig, ikke at interne felter samsvarer med teksten.** Krav om at beholdere og
    vanlig redskap står i teksten, er fjernet. Det samme er kravet om at alt klargjøres før første tilberedingssteg.
    Funn som fortsatt gir sak, er varme til noe som aldri stekes, matlaging etter servering og utstyr ingen bruker.
12. **Avsluttende vurdering.** Både agenten som skriver, og den uavhengige kontrollen svarer på samme spørsmål
    (`HOME_COOK_QUESTION`): ville en erfaren hjemmekokk som vil lage retten så enkelt og effektivt som mulig, faktisk
    ha fulgt fremgangsmåten slik den er beskrevet?
13. **Ferdige utkast.** En oppskrift kan få stegene sine fra en fil i `data/pipeline/step-drafts/`
    ([veiledning](../runbooks/stegutkast.md)). Teksten brukes ordrett. Utkastet kan også rette form, tilstand og notat på
    en linje, og sette inn igjen en valgfri ingrediens uten mengde. Det kan ikke endre noe skårene regnes av.
14. **Bare stegene på nytt.** `stepsOnly` i `request_recipe_reruns` setter en ferdig oppskrift, eller en til vurdering,
    tilbake til rett før stegene lages (`published`/`needs_review` → `explained`). Skårene, forklaringen, id-en og plassen
    i katalogen er de samme. Ligger det et utkast, legges det inn og agenten setter bare koblinger, utstyr og nedtellinger
    på teksten; koden avviser et svar som endrer den. Ellers skriver agenten stegene etter reglene her. Kontrollen og
    publiseringsgaten gjelder som ellers. Bestillingen er en rad ved siden av oppskriftens lås (`steps:<id>`), som for ny
    henting, og kan ikke kombineres med `codeFix` for samme oppskrift.
15. **Nye versjoner av synlige oppskrifter vises med ett klikk.** En kjøring endrer aldri det leserne ser. «Oppskrifter
    og data» i admin lister oppskriftene der versjonen på nettstedet er eldre enn den ferdige, og én knapp viser alle.
    Samme vakter som «Gjør synlig» (ADR 0172), og ingen nye oppskrifter blir synlige av den. Gresk salat har en
    redaktørendring kjøringer ikke rører, så stegene der ble byttet i en egen migrasjon.

## Konsekvenser

- Eldre oppskrifter blir ryddigere med en gang, uten ny kjøring. Teksten i stegene blir først god når de skrives på nytt.
- Nye ord for egenskaper eller redskap legges i tabellene i `ingredientLinePresentation.ts` og `equipment.ts`.
- Per-porsjon-tallene på oppskriftssiden regnes fortsatt av de avrundede mengdene leseren ser. For små volum kan de
  derfor flytte seg litt.
