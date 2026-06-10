# ADR 0032: Helseskår `health@1.0.0` (godkjent femdelt modell)

- Status: Akseptert
- Dato: 2026-06-10
- Relatert: `docs/scoring/proposals/01-helse.md` (godkjent forslag),
  `docs/scoring/health-1.0.0.md` (spesifikasjon), `health@0.2.0` (heuristikk som avløses),
  `packages/scoring`, CLAUDE.md (versjonerte formler, provenance, forklarbarhet, confidence)

## Kontekst

Skåringen har til nå vært foreløpige heuristikker (`health@0.2.0`: fiber/protein/salt/sukker/mettet
fett → én verdi). Repo-eier (lege) har godkjent målmetodikken i `proposals/01-helse.md`: en helseskår
satt sammen av **fem vektede delskårer** (Næringstetthet 30, Uheldig belastning 25, Matrise og
prosessering 15, Biotilgjengelighet 10, Utfallsdata 20).

## Beslutning

Innfør `health@1.0.0` (`healthScoreV1` i `@etisk-mat/scoring`) som implementerer den godkjente
femdelte strukturen med de vedtatte vektene:

1. **To delskårer har datagrunnlag i dag** (Næringstetthet fra fiber/protein; Uheldig belastning fra
   salt/sukker/mettet fett). De tre øvrige krever egne bevistyper og merkes «ikke tilgjengelig» til de
   innføres – de lyser opp uten å endre vektene.
2. **Re-normalisering over tilgjengelige delskårer**, slik at den publiserte verdien er ærlig om hva
   som faktisk er dekket, og **confidence = dekning × bevis-confidence**.
3. **Forklarbarhet:** én `ScoreFactor` per delskår med vekt, re-normalisert andel, rå delskår og
   `EvidenceItem`-id-er; manglende delskårer begrunnes i `caveats`.
4. **Ikke-brytende innføring:** `health@0.2.0` og oppskriftsaggregeringen (`health-recipe@0.2.1`) står
   urørt. `health@1.0.0` legges til som ny funksjon; migrering av oppskriftsaggregeringen er eget steg.

## Konsekvenser

- Den vedtatte strukturen/vektene er nå kjørbar og testet på ingrediensnivå, og utvidbar: nye
  bevistyper for prosessering/biotilgjengelighet/utfall krever lokal endring + egen metodikk-godkjenning.
- Den interne avbildningen per delskår er foreløpig og kan finjusteres uten å endre den vedtatte
  strukturen (da bumpes patch/minor-versjon og dokumenteres).
- Ingen reell helsepåstand publiseres uten kildebelagt `EvidenceItem`; lav dekning gir lav confidence
  og holdes utenfor publisering via publiserings-gaten.

## Alternativer vurdert

- **Erstatte `health@0.2.0` direkte (inkl. oppskriftsaggregering):** avvist nå – større, brytende
  endring; gjøres som eget migreringssteg.
- **Vente til alle fem delskårer har data:** avvist – ville utsatt den vedtatte strukturen unødig;
  re-normalisering + confidence gjør delvis dekning forsvarlig og ærlig.
