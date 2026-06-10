# ADR 0033: Miljøskår `environment@1.0.0` (godkjent sjudelt modell med scenarioer)

- Status: Akseptert
- Dato: 2026-06-10
- Relatert: `docs/scoring/proposals/02-miljo.md` (godkjent forslag),
  `docs/scoring/environment-1.0.0.md` (spesifikasjon), ADR 0032 (samme mønster for helse),
  `packages/scoring`, CLAUDE.md (versjonerte formler, provenance, forklarbarhet, confidence)

## Kontekst

Repo-eier har godkjent miljømetodikken i `proposals/02-miljo.md`: sju vektede delskårer
(Klima 25, Areal 15, Biodiversitet 20, Vann 10, Eutrofiering/forsuring 10, Pesticider 10,
Norsk logistikk 10), med scenariobasert håndtering av ukjent opprinnelse. Datagrunnlaget i dag er
LCA-bevis i enhetene `kg_co2e`, `m2_land` og `l_water` (per kg / per 100 g).

## Beslutning

Innfør `environment@1.0.0` (`environmentScoreV1`) etter samme mønster som `health@1.0.0` (ADR 0032):

1. **Tre delskårer har datagrunnlag i dag** (klima, areal, vann); de fire øvrige merkes «ikke
   tilgjengelig» til egne bevistyper innføres, og re-normalisering + dekningsbasert confidence gjør
   delvis dekning ærlig.
2. **Scenarioer i stedet for falsk presisjon:** alle bevis per indikator beholdes som scenarioer.
   Standardvalg (forslagets åpne spørsmål 2, avgjort her): publisert delskår bruker det
   **konservative (verste)** scenarioet, spennet vises i forklaringen, og scenariosamsvar
   (min/maks-forhold) inngår i confidence – i tråd med rubrikken kildekvalitet × dekning × samsvar.
   Konservativt fremfor spenn-som-skår fordi én publisert verdi må kunne aggregeres og sammenlignes,
   og føre-var unngår ukildede gunstige antakelser (samme prinsipp som belastnings-delskåren i helse).
3. **Logaritmisk avbildning** av LCA-intensiteter (per kg) til delskår-verdi, fordi intensitetene
   spenner flere størrelsesordener; avbildningen er foreløpig og kan kalibreres uten å endre den
   vedtatte strukturen.
4. **Vann som proxy:** den vedtatte indikatoren er knapphetsvektet vannbruk; inntil egne
   knapphetsvektede tall finnes brukes rått volum, alltid flagget i `caveats`.
5. **Ikke-brytende innføring:** placeholderen `environment@0.1.0-placeholder` og de faktabaserte
   per-porsjon-aggregeringene (`recipeEnvironment`) står urørt; migrering er eget steg.

## Konsekvenser

- Den vedtatte strukturen er kjørbar og testet på ingrediensnivå; nye bevistyper (biodiversitet,
  eutrofiering, pesticider, logistikk, AWARE-vann) kobles på med lokal endring + egen godkjenning.
- Scenariomodellen krever ingen domeneendring: flere `EvidenceItem` per indikator ER scenarioene.
- Konservativ publisering kan undervurdere varer med god (men udokumentert) opprinnelse – det er
  tilsiktet: bedre dokumentasjon gir bedre skår, ikke omvendt.

## Alternativer vurdert

- **Spenn (lav–høy) som publisert skår:** avvist som hovedmodell – vanskelig å aggregere og
  sammenligne; spennet vises i stedet i forklaringen.
- **Gjennomsnitt av scenarioer:** avvist – skjuler halen og premierer manglende opprinnelsesdata.
- **Eget scenario-skjema i domenet:** avvist nå – flere bevis per indikator dekker behovet uten ny
  datakontrakt.
