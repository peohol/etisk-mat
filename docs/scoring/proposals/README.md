# Skåringsmetodikk – forslag til godkjenning

> **Status:** FORSLAG. Disse dokumentene beskriver *målmetodikken* for de normative skårene
> (helse, miljø, dyrevelferd, etikk, oppskriftsaggregering, hedonisme). Ingenting her er implementert
> eller satt i produksjon. De erstatter ikke dagens foreløpige heuristikker (`health@0.2.0` m.fl.)
> før repo-eier har **godkjent** metodikken. Når et forslag godkjennes, skrives en ADR, formelen
> versjoneres i `packages/scoring/src/versions.ts`, og en endelig `docs/scoring/<dimensjon>-<versjon>.md`
> opprettes.

## Hvorfor forslag, ikke ferdige formler

Repo-eier er lege og eier de faglige veivalgene (hvilke kilder vi stoler på, hvilke vekter og terskler
som gjelder, hvor grensene går). Claude bygger rørleggerarbeidet og foreslår metodikk basert på den
opprinnelige prosjektprompten og autoritative kilder, men **vektene og tersklene er repo-eiers
beslutning**. Hvert dokument avsluttes derfor med «Åpne spørsmål til repo-eier» – det er der du sier
ja, nei eller justerer.

## Bærende prinsipper (fra `principles.md` og founding-prompten)

1. **Flere versjonerte delsystemer, ikke én mystisk totalskår.** Helse, miljø og dyrevelferd skåres
   hver for seg og forklarbart; etikk er en eksplisitt, regelstyrt sammenstilling av dem.
2. **Beregnet fra grunndata.** Oppskriftsskår beregnes fra underliggende absolutte data (mengder i
   kanoniske enheter, nærings-/miljø-/velferdstall), ikke som naivt snitt av ferdige ingrediensskårer.
3. **Kildehierarki.** Norske/nordiske myndighets- og fagkilder før globale reservekilder. Ingen tall
   uten kildebelagt `EvidenceItem`.
4. **Intervaller og usikkerhet.** Der kilder spriker eller opprinnelse er ukjent, vises scenarioer og
   confidence – ikke falsk presisjon.
5. **Skala.** Hver skår normaliseres til `[1, 100]` der høyere er bedre langs dimensjonen.

## Forslagene

| # | Dimensjon | Foreslått målversjon | Kjerne |
| --- | --- | --- | --- |
| [01](01-helse.md) | Helse | `health@1.0.0` | 5 delskårer; ultraprosessering som modererende faktor |
| [02](02-miljo.md) | Miljø | `environment@1.0.0` | 7 LCA-/kontekstindikatorer; scenarioer ved ukjent opprinnelse |
| [03](03-dyrevelferd.md) | Dyrevelferd | `welfare@1.0.0` | Welfare Quality + norsk lov; streng modell for oppdrettsfisk |
| [04](04-etikk.md) | Etikk | `ethics@1.0.0` | Vektet geometrisk middel med veto-regler |
| [05](05-oppskriftsaggregering.md) | Retter | `*-recipe@1.0.0` | Dimensjonsspesifikk aggregering (masse vs. energi vs. komposisjon) |
| [06](06-hedonisme.md) | Hedonisme | – | **FORKASTET (ADR 0036):** smak dekkes av brukervurderinger, ikke beregnet skår |

## Samlet beslutningsliste (kort)

Disse må avgjøres før implementering (detaljer i hvert dokument):

1. **Helse:** Godkjenne de fem delskårene og vektene (30/25/15/10/20)? Hvor hardt skal
   ultraprosessering og antinæringsstoffer veie?
2. **Miljø:** Godkjenne de sju indikatorene og vektene? Hvordan håndtere ukjent opprinnelse (scenarioer)?
3. **Dyrevelferd:** Godkjenne Welfare Quality-strukturen og den strenge oppdrettsfisk-modellen?
4. **Etikk:** Godkjenne geometrisk middel + veto-tersklene (dyrevelferd < 20 → cap 25; miljø < 15 → cap 30)?
5. **Datakilder:** Hvilke konkrete kilder skal inn i allowlisten per dimensjon (Matvaretabellen, NNR 2023,
   USDA FDC, Poore & Nemecek, Mattilsynet, Veterinærinstituttet …)?
6. **Hedonisme:** AVGJORT – skal ikke skåres; dimensjonen er fjernet (ADR 0036) og smak dekkes
   av fremtidige brukervurderinger (kun registrerte brukere, én vurdering per bruker per oppskrift).
