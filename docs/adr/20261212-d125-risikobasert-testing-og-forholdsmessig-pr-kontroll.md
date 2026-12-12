# ADR 20261212-d125: Risikobasert testing og forholdsmessig PR-kontroll

- Status: Akseptert
- Dato: 2026-12-12
- Beslutningstaker: Claude, etter bestilling fra repo-eier 2026-12-12 (risikobasert testing etter
  `PRINSIPPER.md` § 3 og § 8 i `peohol/app-prinsipper`)
- Bygger på: ADR 0186 (Vercel bygger bare `main` og `forhandsvisning/`)

## Kontekst

Hver PR kjørte hele kontrollbatteriet uansett hva som var endret: lint, typecheck av alle 18 pakker,
alle ~2 900 testene, migrasjonsjobben og Postgres-testene, og deretter det samme én gang til på `main`
etter merge. Målt 11.12: 2–3,5 min ventetid og 4–6,5 runner-minutter per kjøring, også for rene
dokumentasjonsendringer. I tillegg kjørte arbeidstråden og kontrolløren ofte de samme testene lokalt,
kontrolløren ventet fast fem minutter på review, Vercel bygget produksjon for hver merge (også rene
dokumenter), og DEV-migreringen testet på nytt kode som CI allerede hadde godkjent.

## Beslutning

1. **CI velger kontroller ut fra hele PR-en.** Jobben «Kontrollomfang»
   (`scripts/kontrollomfang/`) leser alle filer PR-en endrer mot `main` og pakkegrafen fra
   `package.json`. Den høyeste risikoen blant filene avgjør:

   | Kategori | Typiske filer | Kontroller |
   | --- | --- | --- |
   | Dokumentasjon | `docs/`, `*.md`, `design/`, `sources/` | ADR-sjekken |
   | Design | `.css`, bilder, fonter | bygg av web-appen |
   | Innhold | `data/`, JSON-data i pakkene | tester i pakkene som leser innholdet og alt som avhenger av dem (JSON som koden importerer typesjekkes også), databasejobben når den berøres |
   | Funksjonell | kode | lint, typecheck og tester av berørte pakker og alt som avhenger av dem, bygg når appen berøres, databasejobben når Postgres-testene berøres |
   | Full | `supabase/`, CI, rotoppsett (lockfil, tsconfig, vitest/eslint), ukjente filer | alt |

   Felleskode (domene, skåring, repository) treffer nesten alle pakker gjennom grafen og testes
   derfor bredt. Endringer bare i testfiler tester egen pakke. Ved tvil velges bredere kontroll.
   En pakke som leser filer utenfor egen mappe, oppgir det i `package.json`
   (`"kontrollomfang": { "leser": [...] }`), f.eks. `data/pipeline/` (web, worker, repository) og
   hele repoet (ADR-sjekken). Kjøringens sammendrag viser hvilke kontroller som kjørte og hvorfor
   resten er utelatt.
2. **Full regresjonstest på `main` hver natt** (02:17 UTC, samme arbeidsflyt) i stedet for en ny
   kjøring etter hver merge. Nattlig Playwright beholdes (03:30 UTC). Feil meldes av timesvakten.
3. **Migrasjoner og Postgres-tester kjøres i én databasejobb** (to databaser i samme container).
   Postgres-testene velges med filnavnet `*.pg.test.ts`, ikke en håndskrevet liste. Måling 12.12:
   gjentatt migrering i de seks testfilene koster under ett sekund til sammen (migrasjonene er
   idempotente og raske); tiden går til selve testene. Den beholdes derfor for isolasjonens skyld.
4. **Vercel hopper over produksjonsbygg uten driftseffekt** (`ignoreCommand` i
   `apps/web/vercel.json`). Grunnlaget er alle endringer siden siste *vellykkede* utrulling
   (`VERCEL_GIT_PREVIOUS_SHA`), så en relevant endring rulles ut selv om bygg imellom ble hoppet
   over. Bygges: web-appen og pakkene den avhenger av (ikke tester/README), `data/pipeline/` (sporet
   inn i appen), lockfil/rotoppsett og ukjente filer. Hoppes over: dokumentasjon, `supabase/`, CI,
   tester og pakker appen ikke bruker. Forhåndsvisningsgrener, ny utrulling av samme commit og manglende
   historikk gir alltid bygg.
5. **DEV-migreringen gjenbruker grønn kontroll av samme kodeversjon.** CI merker en full, grønn
   kontroll med git-treet den testet. Migrerings-workflowen hopper over sin egen lint/typecheck/test
   bare når en vellykket kjøring fra dette repoet har kontrollert nøyaktig samme tre med full
   kontroll og databasejobb. Bekreftelse (`DEV`), dry-run-standard og skriptets egne vakter er uendret.
6. **Hvem tester hva.** Arbeidstråden kjører målrettede tester av det den endrer underveis (ikke
   hele batteriet for hver liten endring). CI står for den samlede kontrollen av PR-versjonen.
   Kontrolløren vurderer endringen uavhengig og leser CI-sammendraget, men gjentar ikke tester CI
   allerede har kjørt for samme HEAD; egne kjøringer gjøres bare for det CI ikke dekker (f.eks.
   faktisk brukerflyt, visuell sjekk) eller ved konkret mistanke. Koordinatoren kontrollerer ikke på
   nytt. Fast ventetid på review erstattes med faktisk reviewstatus (Codex' statuskommentar).

## Konsekvenser

- Dokumentasjons-PR-er tar under ett minutt og gir ingen Vercel-bygg. Endringer i én app tester
  den appen, ikke hele repoet. Innholds-PR-er slipper lint, og typecheck når bare `data/pipeline/` er endret.
- Selektiv testing kan overse samspill som ikke går gjennom pakkegrafen. Sikkerhetsnettet er den
  nattlige fulle kjøringen og at ukjente filer gir full kontroll. En pakke som begynner å lese nye
  filer utenfor egen mappe, må føre dem opp i `kontrollomfang.leser`.
- CI bygger nå web-appen når den berøres, så arbeidstråder og kontrollører trenger ikke bygge selv.
- Selve klassifiseringen er testet i `scripts/kontrollomfang/omfang.test.mjs`; endringer i den gir
  full kontroll.
