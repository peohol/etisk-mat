# TODO / Veikart

Bevisst utelatt i v1, og hva som bør komme etterpå. Hold første PR som grunnmur.

## Bevisst ikke implementert i v1

- Database/persistens (Supabase/Postgres er planlagt, ikke koblet til).
- Autentisering og brukerkontoer.
- Inngest-kjøring (`apps/worker` er kun plassholder).
- Reelle skåringsformler (kun versjonerte placeholdere).
- Faktisk datainnhenting/standardisering (ingen scraping, ingen API-kall).
- Søk, bilder, deploy-konfigurasjon (Vercel).
- Detaljsider for oppskrifter/ingredienser.

## Neste anbefalte oppgaver

### Datagrunnlag og policy
- [ ] Konkretisér godkjente kilder i kildepolicyen (navn, lisens, dekning).
- [ ] Legg til enhetshåndtering for antall/stykk (f.eks. `stk`) – egg/løk telles, ikke veies.
      Vurder en `piece`-enhet med gram-ekvivalent per ingrediens, eller behold kun g/ml/ts/ss bevisst.
- [ ] Tetthetsbasert konvertering volum→masse (`ml`→`g`) der `densityGramPerMl` finnes.

### Domene og validering
- [ ] Velg id-strategi (UUID) og stram inn `Id`-skjemaet for ekte data.
- [ ] Vurder å koble `EvidenceItem` til `Ingredient`/`Recipe` via eksplisitte relasjoner.
- [ ] Definér lagringsmodell (DB-skjema) avledet av domenemodellene.

### Scoring
- [ ] Innfør første reelle `health`-formel fra kildebelagt næringsdata (bump versjon, dokumentér).
- [ ] Implementér oppskriftsaggregering fra grunndata (vekting etter `canonicalQuantity`).
- [ ] Definér `price` og `availability` (funksjoner finnes ikke ennå).
- [ ] Utled confidence fra dekning/kvalitet på bevis.

### Plattform
- [ ] Koble til Supabase/Postgres (env via `.env`, aldri i repo).
- [ ] Sett opp Inngest-workflows i `apps/worker` (standardize, build-ingredient, score).
- [ ] Legg til `.env.example` når miljøvariabler trengs.
- [ ] Deploy-oppsett (Vercel).

### Verktøy/CI
- [ ] Vurder `eslint-config-next` for Next-spesifikke regler.
- [ ] Vurder Prettier for formatering.
- [ ] Vurder Turborepo/Nx hvis antall oppgaver/pakker vokser.
- [ ] Vurder byggesteg for pakker hvis rene Node-konsumenter trenger kompilat.
