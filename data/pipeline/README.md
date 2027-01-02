# data/pipeline – fil-basert kandidatkø for oppskriftspipelinen

Kandidatkøen for den Routine-kjørbare importen (ADR 0052/0053). Alt her er **arbeidsdata med
full provenance** – committes via PR-er fra Routinen, slik at hver import kan reviewes før den
går videre. Ingenting her er publisert; publiseringsgaten (ADR 0022) gjelder som alltid.

| Katalog | Innhold |
|---|---|
| `inbox/` | Innkommende råkilder som JSON: `{ "sourceRecordId", "sourceUrl", "sourceTitle"?, "rawSourceContent" }`. Kun fra kilder godkjent for `recipe` i kilderegisteret (ADR 0051; håndheves deterministisk av `pipeline start`, ADR 0055). |
| `candidates/` | Én JSON-fil per kandidat (`RecipeCandidate`) – oppdateres ved hver statusovergang. |
| `work/<id>/` | Arbeidsfiler per kandidat: prompt-filer (`*.prompt.md`), svar-filer (`*.response.json`), validerte artefakter (`extract.json`, `recipe.json`) og arkivert innboks-element. |
| `runs/` | `ProvenanceRun` per modellsteg (sporbarhet). |
| `rejected/` | Forkastningsarkivet (`RejectedCandidate`) – kilder her vurderes aldri på nytt. |
| `recipes/` | Importerte oppskriftsutkast (med kilde-ingredienslinjene, som er dedup-grunnlaget). |
| `ingredients/` | Ingrediens-utkast opprettet av kanoniseringssteget (`create_new`, ADR 0056) – minimale, beriket av senere steg. |
| `evidence/` | Dekningsrapport per kandidat fra bevisinnsamlingssteget (ADR 0057): hvilke ingredienser som har ernæringskilde og hvilke som er hull. |
| `own-recipes/` | Eierens svar til egne oppskrifter, ett sett per kandidat (`OwnRecipeText`, [veiledning](../../docs/runbooks/egne-oppskrifter.md)). Blir liggende. |
| `adaptations/` | Tilpasninger av kilden til norske varer, én per oppskrift (`RecipeAdaptation`, [veiledning](../../docs/runbooks/tilpasninger.md)). Blir liggende. |
| `step-drafts/` | Ferdige utkast til fremgangsmåten, ett per oppskrift (`StepDraft`, [veiledning](../../docs/runbooks/stegutkast.md)). Slettes når kjøringen har brukt dem. |
| `scores/` | Rettens skårer fra skåringssteget (ADR 0061): health/environment/welfare/ethics med confidence + caveats. |
| `explanations/` | Rettens forklaring fra forklaringssteget (ADR 0063): kort (klart språk) + teknisk + caveats. |

Kommandoer (fra repo-roten):

```
pnpm pipeline start --inbox <filnavn>
pnpm pipeline submit --candidate <id> --step <extract|standardize|dedup|canonicalize|evidence|score|explain>
pnpm pipeline status
```

Se `docs/runbooks/routine-oppskriftsimport.md` for hele flyten og Routine-instruksen.
