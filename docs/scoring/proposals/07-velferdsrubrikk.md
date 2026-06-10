# Forslag: Velferdsrubrikk `welfare-rubric@0.1.0` (rådata → `wq_*`-delskårer)

> **Status:** FORSLAG – venter på godkjenning fra repo-eier. `welfare@1.0.0` (ADR 0034) er allerede
> godkjent og implementert. Dette forslaget dekker den **gjenstående luken**: hvordan kildebelagte
> *rådata* (dødelighet, lakselus, avlusing, slaktemetode m.m.) avbildes til de fem Welfare
> Quality-delskårene `wq_*` i `[0, 100]`. I dag gjøres avbildningen **provisorisk og konservativt** i
> `apps/web/src/data/sourced-impact.ts` (oppdrettslaks) – dette forslaget gjør den til en eksplisitt,
> versjonert rubrikk.

## Hvorfor en egen rubrikk

`welfare@1.0.0` konsumerer ferdige `wq_*`-delvurderinger, ikke rå tall. Kildene (f.eks.
Fiskehelserapporten) oppgir derimot **rådata** som dødelighetsrisiko i prosent. Steget fra «14,2 %
dødelighet» til «`wq_health` = 25/100» er en faglig beslutning om terskler og kurver – den må være
versjonert, forklarbar og repo-eiers valg, akkurat som vektene i `welfare@1.0.0`.

Avgrensning: dette gjelder **oppdrettsfisk** først (der vi har data og den strenge modellen).
Landdyr og villfanget fisk får egne rubrikker senere.

## Bærende prinsipper (arvet fra ADR 0034)

- **Streng modell for oppdrettsfisk:** manglende indikator gir lav (ikke nøytral) delskår.
- **Konservativ avbildning:** ved usikkerhet trekkes delskåren ned, ikke opp.
- **Forklarbarhet:** hver `wq_*`-verdi skal kunne spores til konkrete rådata + denne rubrikken.
- **Confidence** følger rubrikkens modenhet og rådataenes dekning (foreløpig moderat).

## Foreslått avbildning (oppdrettslaks, førsteutkast)

| Delskår | Drives av (rådata) | Foreslått avbildning |
| --- | --- | --- |
| `wq_health` | Dødelighetsrisiko i sjøfasen (%), sykdoms-/skadebyrde | Terskelkurve: ≤ 5 % → 70; 10 % → 45; 15 % → 25; ≥ 20 % → 10 (lineær mellom punktene) |
| `wq_environment` | Lakselus-nivå, vannkvalitet, tetthet | Start 50; trekk for lus over grense og for høy tetthet |
| `wq_behaviour` | Mulighet for naturlig atferd i merd | Sjablong 40 (merdhold begrenser atferd); justeres ved dokumentasjon |
| `wq_slaughter` | Håndtering, avlusing (mekanisk/termisk), bedøving/slaktemetode | Start 55; trekk for stressende avlusing og ikke-skånsom slakt |
| `wq_feeding` | Fôrtilgang, vekst uten patologi | Sjablong 55 (fôring i hovedsak ivaretatt); justeres ved funn |

For laks 2025 (14,2 % sjøfasedødelighet, omfattende avlusing) gir dette omtrent dagens provisoriske
verdier (`wq_health` 25, `wq_slaughter` 45 osv.) – men nå fra en **eksplisitt, begrunnet kurve** i
stedet for et skjønnsmessig punkt.

## Åpne spørsmål til repo-eier

1. **`wq_health`-kurven:** er knekkpunktene (5 % → 70, 10 % → 45, 15 % → 25, 20 % → 10) rimelige, eller
   skal dødelighet straffes hardere/mildere? Skal andre helsefunn (sår, deformiteter) inngå eksplisitt?
2. **`wq_environment`:** hvilke lus-/vannkvalitets-terskler skal gi hvilke trekk?
3. **Sjablongverdier** (`wq_behaviour` 40, `wq_feeding` 55): akseptable som default, eller for snille?
4. **Avlusing i `wq_slaughter` vs. egen akse:** håndtering/avlusing er en stor velferdsbelastning –
   skal den veie i `wq_slaughter`, `wq_health`, eller begge?
5. **Confidence:** hvilket nivå er riktig for en rubrikk-avledet verdi (i dag 0,4)?

## Hva implementering krever (etter godkjenning)

- ADR + `welfare-rubric@0.1.0` i `versions.ts`.
- En ren, testet avbildningsfunksjon (rådata → `wq_*`) i `@etisk-mat/scoring`, slik at importlaget
  slutter å hardkode `wq_*`-tall og i stedet kaller rubrikken med kildebelagte rådata.
- Egne bevistyper for rådataene (f.eks. `pct_mortality`, `lice_per_fish`) der det trengs.
