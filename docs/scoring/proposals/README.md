# Skåringsmetodikk – forslag til godkjenning

> **Status (oppdatert):** Forslag 01–05 er **godkjent og implementert** (`health@1.0.0`,
> `environment@1.0.0`, `welfare@1.0.0`, `ethics@1.0.0`, `*-recipe@1.0.0`; se ADR 0032–0037 og de
> endelige `docs/scoring/<dimensjon>-<versjon>.md`). Forslag 06 (hedonisme) er **forkastet** (ADR
> 0036). De gamle heuristikkene (`health@0.2.0` m.fl.) er pensjonert. Disse dokumentene beholdes som
> **begrunnelse/historikk**; nye, fortsatt åpne metodikkvalg får egne forslag (se 07–08 under).
> **Forslag 08** (kostråd-drevet matgruppe-komponent i helseskåren, ADR 0108) er **åpent** – avventer
> repo-eier-beslutning. Når et
> forslag godkjennes skrives en ADR, formelen versjoneres i `packages/scoring/src/versions.ts`, og en
> endelig `docs/scoring/<dimensjon>-<versjon>.md` opprettes.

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

| # | Dimensjon | Målversjon | Status | Kjerne |
| --- | --- | --- | --- | --- |
| [01](01-helse.md) | Helse | `health@1.0.0` | ✅ Implementert (ADR 0032) | 5 delskårer; ultraprosessering som modererende faktor |
| [02](02-miljo.md) | Miljø | `environment@1.0.0` | ✅ Implementert (ADR 0033) | 7 LCA-/kontekstindikatorer; scenarioer ved ukjent opprinnelse |
| [03](03-dyrevelferd.md) | Dyrevelferd | `welfare@1.0.0` | ✅ Implementert (ADR 0034) | Welfare Quality + norsk lov; streng modell for oppdrettsfisk |
| [04](04-etikk.md) | Etikk | `ethics@1.0.0` | ✅ Implementert (ADR 0035) | Vektet geometrisk middel med veto-regler |
| [05](05-oppskriftsaggregering.md) | Retter | `*-recipe@1.0.0` | ✅ Implementert (ADR 0037) | Dimensjonsspesifikk aggregering, publisert per 100 g |
| [06](06-hedonisme.md) | Hedonisme | – | ❌ Forkastet (ADR 0036) | Smak dekkes av brukervurderinger, ikke beregnet skår |
| [07](07-velferdsrubrikk.md) | Velferdsrubrikk | `welfare-rubric@0.1.0` | ✅ Implementert (ADR 0038) | Avbildning av rådata (dødelighet/velferdshendelser) → `wq_*`-delskårer |
| [09](09-ernaeringsdekning-over-tid.md) | Ernæring over tid | – | ✅ Valgene vedtatt (ADR 20261227-6v9h), ikke bygget | Bidrag per næringsstoff over tid, og regler mot dobbelttelling mellom skårer |

## Samlet beslutningsliste (kort)

1–4. **Helse / miljø / dyrevelferd / etikk:** ✅ avgjort og implementert (ADR 0032–0035).
5. **Oppskriftsaggregering:** ✅ avgjort og implementert – per 100 g, fra grunndata (ADR 0037).
6. **Hedonisme:** ✅ avgjort – fjernet (ADR 0036); smak dekkes av brukervurderinger.
7. **Datakilder:** delvis avgjort – Matvaretabellen (`nutrition`), Poore & Nemecek (`environment`)
   og Veterinærinstituttet (`animal_welfare`) er godkjent; Mattilsynets åpne data avventer
   endepunkt/lisens. Se `docs/source-policy/`.
8. **Velferdsrubrikk:** ✅ avgjort og implementert – kurve/sjablonger vedtatt (ADR 0038,
   `welfare-rubric@0.1.0`). Gjenstår mot 1.0.0: egne bevistyper for lus/vannkvalitet.
