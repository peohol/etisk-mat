# ADR 0127: FAO-tetthet for ml-målte råvarer der Matvaretabellen mangler volumdata

- Status: Akseptert
- Dato: 2026-06-29
- Relaterte: `packages/matvaretabellen/src/mapFood.ts` (`NORWEGIAN_TO_FAO`),
  `packages/matvaretabellen/src/resolveMassFacts.ts`, `packages/density` (FAO/INFOODS, ADR 0083/0084),
  `data/pipeline/ingredients/ing-limesaft.json`. Bygger på ADR 0125 (kcal-skalering) og 0126
  (skje-tetthet). CLAUDE.md-prinsipp 9 (deterministiske tall) + 2 (kun godkjente kilder).

## Kontekst

Etter ADR 0125/0126 skalerer de fleste publiserte oppskrifter på kcal. To forble blokkert av EKTE
datahull – ingredienser målt i volum (ml/ts/ss) uten tetthet:

- **Pico de gallo:** jalapeño (1,5 ss hakket) og limesaft (2 ts).
- **Lasagne:** vann (200 ml) og miso (4 ss) – behandles separat (se «Avgrensning»).

Repo-eier valgte Mattilsynets «Mål, vekt og porsjonsstørrelser» som kilde. Et live-oppslag mot
Matvaretabellens API (som ER den digitale formen av nettopp disse mål-vekt-dataene) viste at kilden
mangler volum-/tetthetsdata for disse råvarene: jalapeño har bare en `stk`-porsjon (14 g), og lime-
JUICE finnes ikke som egen matvare (kun «Lime, rå» som frukt). Kilden kan altså ikke gi tettheten.

## Beslutning

Bruk FAO/INFOODS – allerede en **godkjent** tetthetskilde i repoet (ADR 0083/0084, brukt for oljer
m.m.) – for de ml-målte råvarene Matvaretabellen ikke dekker, ved å legge dem til den kuraterte
`NORWEGIAN_TO_FAO`-aliasen (repo-eier-godkjent per vare):

- **jalapeño → «Chili, red» (0,5 g/ml):** jalapeño er en chili. Korpus-ingrediensen `ing-mvt-jalape-o`
  får tettheten via FAO-fallbacken i `mapRow` (ved siden av hel-vare-vekten 14 g/stk).
- **limesaft → «Orange juice» (1,038 g/ml):** sitrusjuice-proxy (FAO har ingen egen lime-/sitronjuice-
  rad). `ing-limesaft` er et pipeline-utkast (ikke i korpuset); tetthetsVERDIEN settes på utkastet, og
  kilden re-utledes deterministisk fra navnet (`resolveIngredientMassFacts` → FAO) i web-laget
  (`ingredient-mass-provenance`), som for andre utkast/live-rader (ADR 0084).

Prioritet er uendret: dl-porsjon > FAO > skje (ADR 0126). For disse varene finnes verken dl eller skje,
så FAO gjelder. Resultat: Pico de gallos ml-linjer veies til gram, dekningen kommer over terskelen
(ADR 0125), og kcal-skalering tilbys.

## Hvorfor dette er kildebelagt (prinsipp 9)

Tetthetstallene kommer fra FAO/INFOODS-snapshotet (`@etisk-mat/density`), ikke fra en LLM, og hver
verdi får `EvidenceItem` + `AttributeProvenance` mot `src-fao-infoods-density`. Alias-valget (hvilken
FAO-rad en norsk råvare svarer til) er en menneskelig, dokumentert kuratering – samme mønster som de
eksisterende olje-aliasene.

## Avgrensning (Lasagne tas separat)

Lasagne håndteres ikke her. Vann finnes i Matvaretabellen («Vann, drikkevann» 13.033: 0 kcal, 1 dl =
100 g → 1,0 g/ml) og bør hentes inn i korpuset som en ordentlig ingrediens (gir BÅDE tetthet OG 0-kcal-
næring, slik at energidekningen ikke faller under terskelen). Miso-pasta mangler tetthet i alle
godkjente kilder; repo-eier valgte å skrive om miso-linjen til et veid grammål. Begge gjøres i en egen,
fokusert oppfølging.
