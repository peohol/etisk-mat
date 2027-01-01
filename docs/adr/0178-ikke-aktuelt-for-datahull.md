# ADR 0178: «Ikke aktuelt» for datahull i agent-API-et

- Status: Akseptert
- Dato: 2026-12-09
- Relaterte: ADR 0177 (agent-API og agentkø, pilot «fyll hull»), ADR 0074/0091 (ærlige miljøhull),
  ADR 0147 (fyll hull), [runbook for agent-API-et](../runbooks/agent-api.md#ikke-aktuelt-for-hull).

## Kontekst

Piloten «fyll hull» (2026-12-09) viste at `list_gaps` viste hull som aldri kommer til å bli fylt på
samme måte som hull som venter på arbeid: klima for salt, vann og tørkede krydder i spormengder,
dyrevelferd for ingredienser der det ikke gir mening, pris for vann fra springen. Agentene hadde ingen
måte å si «dette er avklart, det er ikke noe å hente» på, og redaktørens eksisterende «skjul som ikke
relevant» (gap hint `dismissed`) er en menneskelig knapp uten begrunnelse eller kontroll.

## Beslutning

1. En agent (rolle `kunnskap` eller `koordinator`) kan merke et åpent hull som «ikke aktuelt» med
   `mark_not_applicable`: ingrediens, dimensjon, en grunn fra en lukket liste (`not_relevant`:
   dimensjonen gjelder ikke; `negligible`: brukes bare i ubetydelige mengder) og en konkret
   begrunnelse (minst 20 tegn).
2. Merkingen er bare lov for hull agenter **ikke** kan fylle (`agentCanFill: false`: ærlige hull,
   ikke-kvalifiserte ingredienser, eller dimensjoner agenter ikke fyller ennå). Kan hullet fylles,
   skal det fylles. Dette hindrer at merkingen blir en snarvei rundt arbeid.
3. Hver merking får en uavhengig kontroll: en `quality_check`-oppgave (`subjectDetail`
   `<dimensjon>:not_applicable`) som en kontrollør (rolle `kontroll`) avgjør med
   `review_not_applicable`. Godkjent: hullet regnes ikke lenger som ventende arbeid. Forkastet:
   merkingen slettes, og hullet står åpent igjen. Begge endringene er betingede (samme hull, samme
   begrunnelse, fortsatt ventende), så en kontroll aldri treffer en merking som er endret.
4. `list_gaps` gir hvert hull en `state`: `fillable`, `needs_human`, `awaiting_review` eller
   `not_applicable`, og teller alle i `counts`. Godkjente «ikke aktuelt» vises bare når man ber om
   det (`states`). `enqueue_gap_tasks` legger aldri merkede hull i køen.
5. Merkingen er **arbeidsflyt-metadata**. Den endrer aldri tall, dekning, confidence eller skårer, og
   betyr ikke at bidraget settes til null. Om et godkjent «ikke aktuelt» senere skal påvirke for
   eksempel dekningsvisningen på ingredienssiden, er en faglig beslutning for Kunnskap.
   Endret for klima av ADR 20261214-0rc7: salt, vann og tørket krydder (regel a76136bb) teller som
   dekket i klimasummen. Endret 28.12.2026 (tillegget samme sted, #884): godkjente merkinger teller som dekket
   med bidrag 0 i summene for energi, næring, klima og pris. Skårene endres fortsatt ikke.
   Avgjort av Kunnskap 1.1.2027 (#1057): ingredienssiden viser et godkjent hull som «Ikke aktuelt» med
   grunnen i hverdagsspråk (egen tekst for `negligible` og `not_relevant`), ikke som manglende data. Det
   er bare visning: finnes det et tall eller en skår, vises det som før, ingen tall, dekning eller
   confidence endres, og «ikke aktuelt» vises aldri som 0. Merkinger som venter på kontroll, vises
   fortsatt som manglende.
6. Etterprøvbarhet: tabellen `ingredient_gap_not_applicable` lagrer hvem som merket (nøkkelens navn og
   id, aldri nøkkelen), når, grunn og begrunnelse, og for godkjente også kontrollør, tidspunkt og
   kontrollørens begrunnelse. Forkastede merkinger finnes i kontrolloppgavens resultat og i den
   append-only hendelsesloggen.

## Konsekvenser

- Hull som aldri kan fylles, forsvinner fra arbeidslista etter kontroll, uten at noen tall endres.
- Redaktørens «skjul som ikke relevant» består uendret; de to kan slås sammen når admin avvikles.
- Ny tabell (additiv migrasjon `20261209300000_ingredient_gap_not_applicable.sql`), ingen endring av
  eksisterende data.
