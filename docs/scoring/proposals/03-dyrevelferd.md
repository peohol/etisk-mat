# Forslag: Dyrevelferdsskår `welfare@1.0.0` (ingrediensnivå)

> **Status:** GODKJENT (som foreslått) og IMPLEMENTERT. Se spesifikasjonen i `../welfare-1.0.0.md`
> og ADR 0034. Welfare Quality-vektene 15/20/30/20/15, planter = `not_applicable`, streng
> lav-antakelse for fisk ved manglende data. Dette forslaget beholdes som begrunnelse/historikk.

## Mål og skala

Skala `[1, 100]`, høyere er bedre. Gjelder kun ingredienser med **direkte animalsk produksjon**; for
planteingredienser settes velferd til `not_applicable` (indirekte natur-/dyrepåvirkning fanges av
miljøskåren, særlig biodiversitet/habitat).

## Foreslåtte delskårer (Welfare Quality som ryggrad)

| Delskår | Vekt | Eksempler på indikatorer |
| --- | ---: | --- |
| God fôring | 15 | Tilgang til fôr og vann, vekst uten patologiske kompromisser |
| Godt miljø | 20 | Plass, liggeunderlag, lys, berikelse, vannkvalitet |
| God helse | 30 | Sykdomsbyrde, dødelighet, skader, avliving/behandling |
| Hensiktsmessig atferd | 20 | Bevegelse, sosial atferd, mulighet for naturlig atferd |
| Håndtering og slakt | 15 | Transport, håndteringsstress, bedøving/slaktemetode |

Begrunnelse: Welfare Quality er et gjennomarbeidet flerdimensjonalt rammeverk (fire prinsipper: god
fôring, godt miljø, god helse, hensiktsmessig atferd). Norsk lov fastslår at dyr har egenverdi og skal
vernes mot unødige belastninger; håndtering/slakt skilles ut som egen del fordi den er velferdskritisk.

## Prinsipielt valg: streng modell for norsk oppdrettsfisk

Norsk oppdrettsfisk skal ha en **streng** modell. Mattilsynet rapporterte rundt 57,8 millioner døde
laks i sjøfasen i 2024, med mange velferdshendelser (bl.a. håndtering og medikamentfri avlusing);
Veterinærinstituttet rapporterte 15,4 % dødelighet i sjøfasen. Oppdrettsfisk skal derfor **ikke** få
moderat gode velferdsskårer som default uten svært gode arts- og systemspesifikke data. Dødelighet,
håndtering, avlusing, vannkvalitet og slaktemetode må inngå eksplisitt.

## Datakilder (kildehierarki)

1. Norsk dyrevelferdslov; Mattilsynet; Regjeringens dyrevelferdsmelding (gulv/ramme)
2. Veterinærinstituttet, Havforskningsinstituttet (arts- og produksjonsspesifikt)
3. Welfare Quality (vurderingsstruktur)

Ikke skjul alvorlige velferdsindikatorer bak gode snitt på andre akser (håndteres også i etikk-veto).

## Confidence

Lav når kun generiske internasjonale antakelser finnes; krever norske arts-/systemdata for høy
confidence. For oppdrettsfisk: lav default-velferd ved manglende data, ikke høy.

## Åpne spørsmål til repo-eier

1. **Godkjenner du Welfare Quality-strukturen og vektene (15/20/30/20/15)?**
2. **Streng oppdrettsfisk-modell:** enig i at manglende data gir *lav* (ikke nøytral) velferdsskår for
   oppdrettsfisk?
3. **Plante = `not_applicable`:** enig i at planteingredienser ikke får velferdsskår, men at indirekte
   påvirkning håndteres av miljøskåren?
4. **Villfanget vs. oppdrett:** skal villfanget fisk vurderes etter egne indikatorer (fangstmetode,
   tid til død) i en senere versjon?

## Hva implementering krever (etter godkjenning)

- ADR + `welfare@1.0.0` i `versions.ts`.
- Domenestøtte for `welfare`-observasjoner og `not_applicable`-status.
- Funksjon i `@etisk-mat/scoring` med kritiske velferdsflagg (mater inn i etikk-veto) og confidence.
