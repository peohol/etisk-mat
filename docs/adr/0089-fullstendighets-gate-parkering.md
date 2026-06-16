# ADR 0089: Fullstendighets-gate – parkering av oppskrifter med ufullstendige ingredienser

Status: akseptert
Dato: 2026-06-16

## Kontekst

Det første reelle gjennomløpet av agent-pipelinen (ADR 0086/0087) viste at oppskrifter avanserte
forbi kanoniseringen og ble skåret SELV NÅR sentrale ingredienser manglet data. Eksempel: en
guacamole der avokado verken hadde ernæringsbevis eller en løst masse, og pico de gallo manglet
miljøbevis. Skåringssteget (ADR 0061) degraderer grasiøst – det beregner likevel en skår med lav
confidence og forbehold – men resultatet er en lite REPRESENTATIV skår på et tomt grunnlag.

Den underliggende mekanikken (ADR 0076/0088): pipelinen leser datafixturene ved prosess-start, og
`acquire-gaps` henter automatisk inn entydige basisvarer. Men variant-tvetydige, bearbeidede eller
uoversatte ingredienser faller trygt til `create_new`-utkast UTEN bevis. Disse hullene fylles i
batcher senere (manuell kurering / nye innhentingsrunder). Inntil da skal retten ikke skåres.

Repo-eier ønsker derfor en eksplisitt **fullstendighets-gate**: en oppskrift slipper bare forbi
kanoniseringen når hver SUBSTANSIELL ingrediens er «kjerne-komplett». Ellers PARKERES den, med en
presis per-ingrediens rapport over hva som mangler, slik at dataene kan fylles og retten kjøres på
nytt. Dette bygger på ADR 0088 (innhentingen matcher nå på det norske ingrediensnavnet), som var en
forutsetning for at de fleste basisvarer i det hele tatt fylles automatisk før gaten.

## Beslutning

Et nytt, deterministisk gate-steg kjøres FØRST i bevisinnsamlingen (`runGatherEvidenceStep`, status
`canonicalized`). Den vurderer hver ingrediens-LINJE i den kanoniserte oppskriften:

- **Unntatte linjer (blokkerer aldri):** `unspecifiedQuantity === true` (f.eks. «salt etter behov»)
  eller `isGarnish === true` (pynt/tilbehør). Dette er spor-/valgfrie mengder som ikke bærer skåren.
- **Substansielle linjer** sjekkes mot KJERNEdimensjonene; manglende samles per ingrediens:
  - **masse (vekt/volum):** løsbar når `canonicalQuantity` er satt (g/ml/ts/ss settes deterministisk
    ved standardisering) ELLER linjen er `stk` OG ingrediensen har en sporbar standardvekt
    (`gramPerPiece`). Ellers: mangler.
  - **ernæring (health):** minst ett godkjent ernæringsbevis (`evidence.nutritionFor`). Unntak:
    ernæringsmessig inert vann (`canonicalName` === «vann») – krever ikke ernæringsbevis.
  - **miljø (environment):** minst ett godkjent miljøbevis (`evidence.environmentFor`) ELLER at miljø
    er N/A for ingrediensen. **N/A-vs-mangler-regelen** avgjøres av `suggestPooreNemecekProduct`
    (`@etisk-mat/impact`): returnerer den `undefined`, er varen et dokumentert hull (salt, krydder,
    urter, vann, meierifett m.m.) eller ikke mappbar – da KAN miljø ikke skaffes, og manglende miljø
    skal IKKE blokkere. Returnerer den et produkt, ER miljø skaffbart, og manglende miljøbevis er et
    ekte hull. Slik skiller gaten «umulig å skaffe» fra «mangler, men kan skaffes».

Resultatet er `{ ready, gaps }`, der `gaps` kun inneholder ingredienser med ≥1 manglende
kjernedimensjon. Er `ready` falsk, settes kandidaten `canonicalized → blocked_on_ingredients` med en
klar norsk rapport som `lastError`, f.eks.:

> PARKERT (ufullstendige ingredienser): avokado mangler miljø; pico de gallo mangler ernæring, miljø.
> Fyll dataene (acquire-gaps / kurater) og kjør på nytt.

Er `ready` sann, fortsetter steget nøyaktig som før (deterministisk ernæringsbevis →
`evidence_gathered`).

**Parkering er IKKE admin-/manuell review.** Det er en egen, re-inntakbar tilstand
(`blocked_on_ingredients`) i statusmaskinen (ADR 0052): den kan gå tilbake til `canonicalized` (ny
sjekk etter datapåfyll) eller forkastes, men ALDRI til `needs_review`. `needs_review` er for retter
der en agent/menneske må ta en VURDERING; en parkert rett venter bare på DATA. CLI-en (`pipeline
status`/`submit`) og orkestratoren (`pipeline run`) rapporterer parkerte kandidater eksplisitt og
adskilt fra KI-handoff og manuell review; orkestratoren behandler parkert som et terminalt stopp
(ingen `STEP_BY_STATUS`-oppføring), så løypa avanserer dem ikke videre og looper ikke i det uendelige.

## Kjernedimensjoner vs. best-effort

Gaten gater PRESIST på de tre dimensjonene som bærer en representativ rett-skår i v1:
**ernæring + masse + miljø**.

- **Biodiversitet er bevisst BUNTET inn i «miljø»** og gates ikke separat i v1. Biodiversitets-/
  avskogingsbeviset (DeDuCE, ADR 0076) lever i `environment`-dimensjonen sammen med P&N og AGRIBALYSE,
  og N/A-/skaffbarhets-regelen styres av P&N-mappingen. Et eget biodiversitets-gate ville parkert
  varer der bio er et bevisst hull selv om P&N + økotoksisitet finnes – uønsket streng for v1.
- **Økotoksisitet, dyrevelferd, pris og tilgjengelighet er BEST-EFFORT** og blokkerer ikke.
  Økotoksisitet (AGRIBALYSE) er et bevisst auto-hull (ADR 0076), velferd er norsk-spesifikk og dekker
  bare enkelte animalske varer (ADR 0075), og pris/tilgjengelighet er ikke skåringsklare i v1. Å gate
  på disse ville parkert nesten alt. Skåringslaget reflekterer manglende best-effort-data via lavere
  confidence og forbehold, som før.

## Konsekvenser

- **Representative skårer:** retter skåres først når kjernedataene faktisk finnes. Ingen flere
  «avokado-skårer» bygget på et tomt grunnlag.
- **Presis arbeidsliste:** parkeringsrapporten sier per ingrediens hva som mangler, så data kan fylles
  i batcher (`acquire-gaps` / manuell kurering) og retten re-inntas til `canonicalized` og kjøres på
  nytt. Ingen tap av arbeid – kandidaten står trygt parkert med sin `lastError`.
- **Skiller data-hull fra vurderingsbehov:** parkert (mangler data) holdes adskilt fra `needs_review`
  (krever menneskelig/agent-vurdering) og fra `rejected` (forkastet). Re-inntakbart, ikke terminalt.
- **Deterministisk og offline:** gaten er ren kode (ingen KI), bruker kun de samme godkjente,
  strukturerte kildene som skåringen, og er reproduserbar.

## Designvalg fra kritisk gjennomgang

- **N/A via `suggestPooreNemecekProduct`, ikke en egen hull-liste.** Sannheten om hvilke varer som
  ikke kan skaffe miljøbevis bor allerede i P&N-matcheren (`NO_POORE_NEMECEK_MATCH` + fravær av
  treff/fallback). Å gjenbruke den unngår en parallell, drivende liste: legges en vare til som et
  dokumentert hull der, slutter gaten automatisk å blokkere på miljø for den.
- **Vann-unntaket er smalt** (`canonicalName` === «vann»), ikke et kategori-unntak, for ikke å åpne
  et hull for andre «vannholdige» varer som faktisk har ernæringsdata.
- **Linje-nivå, ikke ingrediens-nivå, for unntak:** `unspecifiedQuantity`/`isGarnish` er egenskaper
  ved BRUKEN i oppskriften (linjen), ikke ved ingrediensen, så de vurderes per linje. Masse er også
  per linje (samme ingrediens kan ha løst masse i én rett og uspesifisert i en annen).
- **Gaten kjører i bevissteget, ikke som eget steg.** Den deler input (kanonisert oppskrift + stores)
  med bevisinnsamlingen og er billig (deterministisk), så et eget pipeline-steg/handshake ville bare
  lagt til seremoni. Statusmaskinen håndhever fortsatt at parkering kun skjer fra `canonicalized`.
