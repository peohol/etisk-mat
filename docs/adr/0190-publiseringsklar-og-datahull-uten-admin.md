# ADR 0190: Publiseringsklar betyr alt på plass, og datahull er ikke redaktørens oppgave

- Status: Akseptert
- Dato: 2026-12-10
- Relaterte: ADR 0172 (gjør oppskrift synlig med ett klikk), ADR 0177 (agentkø, fyll hull),
  ADR 0178 («ikke aktuelt» for datahull), ADR 0182 (avklaringer som gjenbrukbare regler),
  ADR 0189 (admin-innsyn i oppskriftsvurderingen), ADR 0074 (ærlige miljøhull).

## Kontekst

Repo-eier (2026-12-10): «Mangler og forslag» viste 35 punkter, 29 av dem ingredienser som mangler
data, med skjemaer for å rette dem («Fyll dette hullet», «Lån data», kildedyr). Repo-eier vil ikke ha
det grensesnittet. Når en oppskrift som sto som klar ble åpnet, kom det i tillegg problemkort som
«Vann – mangler miljødata» og «Manglende kcal-skalering» med «Hva vil du gjøre?». Ønsket er at en
publiseringsklar oppskrift har alt på plass, bortsett fra bildet, og at avgjørelser som tas én gang
(for eksempel at vann ikke trenger miljødata) gjelder for alle ingredienser og oppskrifter.

Datahullene fylles allerede av agentkøen med uavhengig kontroll (ADR 0177), og hull som aldri kan
fylles kan avklares som «ikke aktuelt» (ADR 0178). Det manglet at admin-flaten og publiseringen
brukte dette.

## Beslutning

1. **Ingen retteskjemaer for datahull i admin.** «Fyll dette hullet»-modulen (redaktørkommentar til
   agentene) og «Forslag du kan godkjenne» er fjernet. Datalån og kildedyr vises på ingredienssiden
   bare når et valg allerede står (for å endre eller fjerne det), sammen med den eksisterende
   «fjern automatisk verdi»-modulen. Manglende data fyller systemet selv.
2. **Datahull er ikke spørsmål til redaktøren.** Problemtypene `missing_nutrition`,
   `missing_micronutrients`, `missing_environment`, `missing_welfare`, `missing_price` og
   `missing_kcal_scaling` er bare speil av ingredienshull. Som advarsler (`warning`) vises de ikke
   lenger som kort på oppskriftens vurderingsside og telles ikke i admin-indikatorene
   (`isSystemHandledDataGapIssue`, `pendingEditorIssues`). Blokkere vises alltid. I stedet viser siden
   en rolig oversikt over de levende hullene i oppskriftens ingredienser («Data systemet fyller inn»).
3. **Åpne hull = arbeid som gjenstår.** `computeOpenIngredientGaps` er hullene målt som på
   ingredienssiden, minus hull som er avklart som «ikke aktuelt» og godkjent av kontrollen. Dette er
   grunnlaget for admin-oversikten og for publiseringsklar. Kan merkingene ikke leses, regnes hullene
   som åpne (trygt utfall). En ingrediens som bare låner bort vekten sin og ikke er i noen oppskrift, måles
   ikke. Den måles som andre så snart en oppskrift bruker den (tillegg 2026-12-26, #718).
4. **Publiseringsklar.** En publisert oppskrift tilbys «Gjør synlig» bare når ingen av ingrediensene
   har åpne hull. Ellers viser siden «Nesten klar – systemet fyller inn det siste» med hullene, og
   handlingen `makeRecipeLive` avviser selv (`live_waiting_data`). «Mangler og forslag» og
   admin-indikatoren teller bare publiseringsklare oppskrifter.
5. **Vekt hører med (tillegg, issue #582).** En linje med mengde som ikke kan regnes om til gram (ukjent
   vekt per stykk eller tetthet, målt som i skåringen) gjør også oppskriften «nesten klar». Bevisst
   mengdeløse linjer («etter smak», ADR 0184) teller ikke. Siden viser det som «Vekt».
   Agentveien: en versjonert Matvaretabellen-rad (ADR 0185) gir nå også standardvekt per stykk og per
   telt delenhet fra matvarens porsjonsmål, på nettsiden og i pipelinen (`applySnapshotPieceWeights`),
   uten å overskrive ingrediensens egne verdier. Mangler matvaren porsjonsmål (f.eks. laurbærblad), må
   vekten avklares med en regel.
6. **Avgjørelser gjelder globalt.** Når et spørsmål til repo-eier gjelder en type ingrediens (salt,
   vann, tørket krydder, importert ost), stilles det med bredest forsvarlige virkeområde (kategori og
   område, ikke én ingrediens), og agentene bruker regelen på alle ingredienser den treffer, også nye.
   En redaktørkommentar på et ærlig miljøhull (ADR 0074) er ikke lenger veien til overstyring; det er
   en avgjort regel.
7. **Importert meieri med stedfortreder (tillegg).** Repo-eier avgjorde 2026-12-10 at importert ost og
   meieri av kumelk (f.eks. parmesan) får vurderingen for norsk melkeku som tydelig merket
   stedfortreder. Regelen (kategori meieri, dyrevelferd) får `grants: ["foreign_dairy_proxy"]` på det
   valgte svaret. Bare da er velferdshullet fyllbart for agentene, bare med melkeku, og begrunnelsen
   får en fast merknad om stedfortreder. Uten regelen er importert meieri blokkert som før.
   Redaktøren ser valget på ingredienssiden og kan fjerne det.
8. **Hele krydder i stykk slipper vekt (tillegg).** Repo-eier avgjorde 2026-12-10 at et helt krydder
   som telles i stykk og tas ut før servering (laurbærblad, kanelstang), ikke trenger gramvekt. Regelen
   (kategori krydder og urter) får `grants: ["counted_spice_without_weight"]`. Publiseringsklar ser da
   bort fra telte linjer uten kjent vekt per stykk (`missing_canonical_mass`) i kategorien. Linjer med
   volum uten tetthet teller fortsatt. Sier ikke navnet om krydderet er helt («Pepper», «Kanel»), leses det av
   linjen («4 pepperkorn», «cinnamon stick»), og malt eller knust krydder teller ikke som helt
   (tillegg 2026-12-28, #933). Urter oppgitt i blader følger samme vei med sin egen tillatelse (ADR 0184
   pkt. 19). Timiankvister og safrantråder følger denne regelen (ADR 0184 pkt. 20).
9. **«Ikke aktuelt» etter regel (tillegg).** Repo-eier avgjorde 2026-12-10 at smakstilsetninger i
   teskjemengder uten egen rad i Matvaretabellen (vaniljeekstrakt) ikke trenger næringstall. Regelen
   (kategori sauser og smakstilsetninger, næring) får `grants: ["allow_not_applicable"]`. Da kan hullet
   merkes «ikke aktuelt» selv om det i prinsippet kan fylles, og kontrolløren vurderer om vilkåret er
   oppfylt. Finnes en Matvaretabellen-rad, fylles hullet i stedet.
10. **En linje uten vekt er en egen sak (tillegg 2026-12-26, issue #582).** Har linjen en mengde, men
    ingen vekt («1 pakke spinat»), lager vurderingssteget saken `missing_weight` med ingrediensen,
    mengden, grunnen og kildelinjen. Den holder publisering tilbake i alle veier og kan ikke avvises
    eller løses ved å fjerne ingrediensen. Agentene tar den i `resolve_recipe_issue`: enten står en vekt i
    kilden, eller så har ingrediensen fått en kildebelagt vekt og oppskriften kjøres på nytt. Ellers blir
    det et spørsmål. Koden avviser samme mengde på nytt, anslag, og en ny
    kjøring når linjen fortsatt mangler vekt (`weight_still_missing`). Regelen for
    hvilke linjer som mangler vekt, står bare i `packages/scoring/src/unresolvedWeight.ts`. Pipelinen
    bruker den med samme data som skåringen, også lånt tetthet og underoppskrifter.
    Oppskrifter som ble publisert før regelen kom, får samme sak åpnet i problemlista og kan avgjøres
    som andre (`acceptsReviewDecision`). Tabbouleh, guacamole, bruschetta og pico de gallo er åpnet slik.
11. **Forbeholdene sier hva som mangler (tillegg 2026-12-26, issue #582).** Skårene navngir
    ingrediensene som ikke er med, og skiller manglende vekt fra manglende næringstall. Oppskriftssiden
    viser under vurderingene hvilke ingredienser de er uten. Bare tekstene er endret, ikke formlene.
12. **Den manuelle seeden følger samme regel (tillegg 2027-01-01, #742).** `seed:published-corpus` måler
    datahullene med funksjonen «Gjør synlig» bruker, og skriver ikke en oppskrift med åpne hull, eller en rett
    som bruker den. Kan hullene ikke måles, regnes oppskriften som ikke klar. Loggen sier hva som er hoppet
    over, og hvorfor. En oppskrift som alt er synlig, står med versjonen den har. Målingen bor i nettappen, så
    skriptet er flyttet til `apps/web/scripts/`, og `runPublishedCorpusDevSeed` krever at den sendes inn.

## Konsekvenser

- Repo-eier ser bare det som faktisk venter på et valg: spørsmål i «Spørsmål til deg», oppskrifter
  som kan gjøres synlige, og byttealternativer.
- En oppskrift kan ikke gjøres synlig før datagrunnlaget er komplett eller avklart. Står et hull fast,
  må det løses med data eller en avgjort regel, ikke med en knapp.
- De gamle problemkortene i fil-køen ligger der fortsatt (historikk og pipelinens egne regler), men
  styrer ikke lenger admin-flaten.
