# Massen til en oppskriftslinje (recipe-mass@1.2.0)

Massen er et faktatall i gram, ikke en skår. Næring, klima og de andre miljøtallene, dyrevelferd, etikk og helse
regnes av den, og alle gjelder det som spises. 1.2.0 legger til panering. Resten er uendret fra
[1.1.0](recipe-mass-1.1.0.md). Koden er `resolveIngredientMassGrams` og `withCoatingShares` i
[`packages/scoring/src/mass.ts`](../../packages/scoring/src/mass.ts), og regelen er `coatingFractions` i
[`packages/domain/src/coating.ts`](../../packages/domain/src/coating.ts).

## Formel

    oppgitt masse  = gram på linjen, eller ml × tetthet
    spiselig masse = oppgitt masse × spiselig andel × andel som fester seg

Andelen som fester seg, er 1 for alt som ikke er panering. For panert fisk, der «fisk» er spiselig vekt av rå fisk:

| Linjen | Fester seg | Andel av linjen |
| --- | --- | --- |
| Mel | 4,5 g per 100 g fisk | fisk × 0,045 ÷ mel |
| Salt, pepper og annet blandet i melet | som melet | samme andel som melet |
| Strø rett på fisken | 23 g per 100 g fisk | fisk × 0,23 ÷ strø |
| Strø utenpå mel | 18 g per 100 g fisk | fisk × 0,18 ÷ strø |

- Andelen er aldri over 1: mer enn oppskriften oppgir, kan ikke feste seg.
- Mangler fisken, melet eller strøet vekt, er andelen ukjent, og linjen mangler vekt. Den settes aldri til 0 eller 1.
- Tallene gjelder bare fisk. For kjøtt, skalldyr og grønnsaker har vi ingen kontrollert kilde. Da teller alt
  oppskriften oppgir, og leseren får vite det.
- Prisen regnes av alt oppskriften oppgir ([recipe-price@1.5.0](recipe-price-1.5.0.md)).
- Hvilke linjer som er panering, avgjøres av to agenter. Bare rollen lagres på linjen. Andelen regnes ut hver gang.

## Eksempler, regnet for hånd

Laksen: 672 g fisk, 237 ml hvetemel (130,35 g), 19,5 g salt og 9 g pepper i melet, og 59,25 g panko.

    mel:    672 × 0,045 = 30,24 g, altså 30,24 ÷ 130,35 = 0,23199 av melblandingen
    salt:   19,5 × 0,23199 = 4,524 g
    pepper: 9 × 0,23199 = 2,088 g
    panko:  672 × 0,18 = 120,96 g, mer enn oppskriften har, så alle 59,25 g teller

600 g fisk med 200 g mel og 200 g strø: 27 g mel og 108 g strø.

## Grunnlaget

Tallene er regnet ut og kontrollert av Kunnskap i [#869](https://github.com/peohol/etisk-mat/issues/869), av
karbohydratene i Matvaretabellen. Rå fisk har ingen, så alt i den panerte fisken kommer fra paneringen.

- **Mel, 4,5 g:** medianen av ti melpanerte, stekte fisker mot samme fisk rå. De ligger mellom 3,71 og 4,91 g. For
  laks alene (04.343 mot 04.220) er tallet 4,55 g. Hvetemel (05.010) har 68,1 g karbohydrat per 100 g.
- **Strø, 23 g:** medianen av torsk, sei og rødspette, kavringpanert, rå (04.070, 04.069 og 04.068) mot samme fisk
  rå. Tallet er 21–24 g etter hvilket strø som antas.
- **Strø utenpå mel, 18 g:** karbohydratene i den kavringpanerte fisken kan også komme fra mel under strøet. Uten
  4,5 g mel gjenstår 18 g strø, så melet ikke telles to ganger.

## Usikkerhet

Tallet er et anslag, og leseren ser det merket slik.

- De melpanerte fiskene har nesten like mye karbohydrat (3,1–3,2 g per 100 g). Det tyder på én standardoppskrift,
  ikke ti målinger, så spennet 3,71–4,91 viser ikke hvor usikkert tallet er. Med 3–8 g mel ville laksen fått 1,1–2,3 g
  salt og 449–479 kcal per porsjon.
- Meltallet gjelder stekt fisk i panne. Laksen er stekt i ovn.
- At all pankoen fester seg på laksen, er trolig litt for høyt.
- Salt som trekker inn i fisken fra melblandingen, er ikke regnet med.

## Versjoner

- **[1.3.0](recipe-mass-1.3.0.md) (28.12.2026):** væsken i hermetikk trekkes fra.
- **1.2.0 (28.12.2026):** bare panering som fester seg, regnes med
  ([ADR 20261228-v9z5](../adr/20261228-v9z5-av-panering-regnes-bare-det-som-fester-seg.md)).
- **1.1.0 (28.12.2026):** vekt oppgitt med bein eller skall regnes om.
- **1.0.0:** oppgitt masse uten korreksjon.
