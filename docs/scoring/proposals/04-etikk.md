# Forslag: Etikkskår `ethics@1.0.0` (ingrediensnivå)

> **Status:** GODKJENT (med justerte eksponenter) og IMPLEMENTERT. Repo-eier endret vektingen til
> `Etikk = 100 × (Helse/100)^0.30 × (Miljø/100)^0.35 × (Dyrevelferd/100)^0.35` (dyrevelferd opp,
> helse ned i forhold til forslaget under). Cap-/veto-reglene godkjent som foreslått. Se
> spesifikasjonen i `../ethics-1.0.0.md` og ADR 0035. Beholdes som begrunnelse/historikk.

## Mål

Etikk er **ikke** et naivt gjennomsnitt av helse, miljø og dyrevelferd, men en eksplisitt,
regelstyrt sammenstilling. Vi foreslår et **vektet geometrisk middel med veto-regler**: geometrisk
middel straffer lave delskårer hardere enn aritmetisk snitt, slik at én svært dårlig dimensjon trekker
etikken kraftig ned.

## Foreslått formel

Med delskårer i `[1, 100]`:

- **Med direkte dyrevelferdsdata:**
  `Etikk = 100 × (Helse/100)^0.35 × (Miljø/100)^0.35 × (Dyrevelferd/100)^0.30`
- **Uten direkte dyrevelferdskomponent (planteingredienser):**
  `Etikk = 100 × (Helse/100)^0.5 × (Miljø/100)^0.5`

## Foreslåtte veto-/cap-regler

- Hvis `Dyrevelferd < 20` → cap etikkskår til maks **25**.
- Hvis `Miljø < 15` → cap etikkskår til maks **30**.
- Ved høy risiko for **avskoging**, **svært høy dødelighet** eller **alvorlige velferdsfunn**: sett en
  rød **«etisk veto»-markør** selv om snittet ellers ser pent ut (kobles til skeptiker/publiserings-gate).

Begrunnelse: dette er mer i tråd med prosjektmålet enn en lineær sum, og gjør at en ingrediens ikke kan
«skjule» en svært dårlig dimensjon bak gode tall på de andre.

## Inndata

Etikkskåren henter **ferdige delskårer** fra `health@1.0.0`, `environment@1.0.0` og `welfare@1.0.0`
(eller `not_applicable`), pluss kritiske flagg fra dyrevelferd/miljø. Den henter **ikke** nye kilder og
gjør ingen egne målinger – kun sammenstilling. Confidence avledes fra delskårenes confidence (laveste
ledd vekter tungt).

## Åpne spørsmål til repo-eier

1. **Godkjenner du geometrisk middel** (vs. aritmetisk) som grunnform?
2. **Eksponentene 0.35 / 0.35 / 0.30** (med velferd) og **0.5 / 0.5** (uten) – riktig balanse, eller
   skal f.eks. dyrevelferd veie tyngre?
3. **Veto-terskler:** er `Dyrevelferd < 20 → cap 25` og `Miljø < 15 → cap 30` riktige grenser?
4. **Etisk veto-markør:** hvilke konkrete tilstander skal alltid utløse rødt flagg (avskoging over X,
   dødelighet over Y, spesifikke velferdsfunn)?
5. **Pris/tilgjengelighet/hedonisme** holdes utenfor etikkskåren (egne dimensjoner) – enig?

## Hva implementering krever (etter godkjenning)

- ADR + `ethics@1.0.0` i `versions.ts`.
- Funksjon i `@etisk-mat/scoring` som tar de tre delskårene + flagg, med `ScoreExplanation` som viser
  formel, ledd, eventuelle caps og veto-årsak.
- Forutsetter at helse/miljø/dyrevelferd-forslagene er godkjent og implementert først.
