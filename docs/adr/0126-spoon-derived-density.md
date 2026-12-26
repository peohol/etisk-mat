# ADR 0126: Tetthet (g/ml) utledet fra Matvaretabellens skje-porsjoner

- Status: Akseptert
- Dato: 2026-06-29
- Relaterte: `packages/matvaretabellen/src/mapFood.ts` (`resolveSpoonDensityFact`, `mapRow`),
  `packages/matvaretabellen/src/resolveMassFacts.ts` (`fromMatvaretabellen`),
  `packages/domain/src/units.ts` (`ML_PER_TS`/`ML_PER_SS`). Bygger på ADR 0060 (masse-faktatall fra
  porsjonsdata), ADR 0083/0084 (FAO-tetthet-fallback) og ADR 0125 (kcal-skalering). CLAUDE.md-prinsipp 9
  (deterministiske tall) + 7 (enheter).

## Kontekst

For å regne en volum-/skje-linje (`ml`/`ts`/`ss`) om til gram trenger masselaget
(`resolveIngredientMassGrams`, `mass.ts`) ingrediensens `densityGramPerMl`. Uten tetthet degraderer
linjen til `missing_density`: ingen massebidrag, og – viktigere – linjen blokkerer kcal-skalering (ADR
0125, vekt-basert dekningsterskel) og ingredienslista mangler riktige gram.

Tidligere ble tetthet utledet på to måter:

1. **dl-porsjonen** (`resolvePortionMassFacts`, ADR 0060): «1 dl = X g» ⇒ tetthet = X/100. Eksakt, fordi
   en desiliter er 100 ml per definisjon.
2. **FAO/INFOODS-fallback** (ADR 0083/0084) for en kuratert norsk→FAO-alias når Matvaretabellen mangler dl.

Mange krydder og pulver (pepper, muskat, …) har i Matvaretabellen **bare et teskje-mål** («1 teskje = 3 g»),
ingen dl-porsjon, og ligger ikke i FAO-aliasen. De fikk derfor ingen tetthet, og linjer som «½ ts pepper»
forble uløste. Det er et ekte datahull – ikke en LLM-jobb.

## Beslutning

Utled tetthet fra Matvaretabellens **skje-porsjon** (teskje/spiseskje) som en deterministisk fallback når
matvaren mangler dl-tetthet OG ikke dekkes av FAO-aliasen. Innført som en ren funksjon
`resolveSpoonDensityFact(portions)`:

- tetthet = `porsjonens gram ÷ skjeens kanoniske volum`, der volumet er plattformens egen konvensjon
  (`ML_PER_TS = 5`, `ML_PER_SS = 15`) – nøyaktig den samme omregningen som kanoniserer hver `ts`/`ss`-linje.
- **Teskje foretrekkes** framfor spiseskje (krydder måles typisk i ts). Krever entydig porsjon (nøyaktig én
  av den valgte skjen). Ingen skje-porsjon ⇒ `undefined` (ingen påstand uten kilde).

**Prioritet:** dl-porsjon (eksakt volum) > FAO (kuratert, verifisert) > skje. Begge konsumentene
(`mapRow` for korpuset, `fromMatvaretabellen` for utkast/visning) legger bare til skje-tettheten når
matvaren mangler dl-tetthet og ikke har en FAO-alias, så FAO beholder forrang for de varene den dekker
(f.eks. bakepulver 0,9; hvitløkspulver 0,32 – ikke ts-verdiene 1,2/0,8).

## Hvorfor dette er kildebelagt og deterministisk (prinsipp 9)

- Gram-tallet er et **versjonert snapshot-faktatall fra en godkjent kilde** (Matvaretabellens
  `portions`); det produseres ikke av en LLM.
- ml-tallet er plattformens egen kanoniske `ts/ss → ml`-omregning, som allerede brukes overalt.
- En `ts`-linje **round-tripper eksakt**: `5 ml × (gram/5 ml) = gram` = nøyaktig teskje-porsjonen. Den
  utledede tettheten er altså «tettheten husholdnings-teskjeen impliserer» – presis nettopp for det vi
  bruker den til (kjøkkenmål → masse).
- Skje-faktumet får et eget `EvidenceItem` + `AttributeProvenance` (samme deskriptor som dl-tettheten), så
  masse-/kildegaten (`assessMassProvenanceCoverage`) ser det som kildebelagt.

## Konsekvenser

- Pepper får tetthet 0,6 g/ml (3 g/ts), muskatnøtt 0,8 g/ml (4 g/ts), m.fl. Volum-/skje-linjer med disse
  råvarene får nå riktige gram, og teller med i kcal-skaleringens dekning.
- Begrensning: spiseskje er et mindre presist mål; vi prioriterer derfor teskje, og bruker uansett bare
  skje-tetthet når verken dl eller FAO finnes.
- Gjenstår (krever kildebeslutning, ikke dekket her): råvarer helt uten Matvaretabellen-porsjon (miso),
  ikke-Matvaretabellen-ingredienser (vann, limesaft), og kajennepepper (ikke i korpuset). Disse tas separat.

## Tillegg 2026-12-26: øvre grense for skjemål (#694)

Honning (09.003) har 1 ts = 11 g i Matvaretabellen, altså 2,2 g/ml, mens 1 ss = 22 g gir 1,47 g/ml. Et slikt
skjemål er en toppet skje. Skjemål som gir over 1,6 g/ml, hoppes derfor over, og neste mål brukes. Grensen
ligger over de tyngste matvarene som måles i skje i FAO/INFOODS (syltetøy 1,43). I hele katalogen (2121
matvarer, 257 med skjemål) treffer den bare teskjemålet for honning og spiseskjemålet for to typer eggerøre
(02.008 og 02.009), som da ikke får tetthet fra skje.
