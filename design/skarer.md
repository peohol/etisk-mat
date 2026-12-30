# Skårene

Peder prøvde et verksted med dagens løsning og sju alternativer, valgte **Ring** 30. desember 2026 og godkjente den
ferdige løsningen samme dag (PR 989). Verkstedet ligger i historikken til PR-en (commit `93f94005`).

## Regler

- **Ringen** er åpen nederst og fylles i takt med tallet: 0 er tom, 100 er full. Ikonet står i midten.
- **Tallet står alltid ved siden av**, avrundet og i vanlig tekstfarge. Fargen er aldri eneste signal.
- **«~» foran tallet** betyr svakt eller svært svakt grunnlag. På siden står det også med ord, og tegnet forklares under
  skårene. Vi viser aldri et intervall, for det har vi ikke regnet ut.
- **Foreløpig** skår har nøytral ring. **Manglende** skår har stiplet ring og strek i stedet for tall, aldri 0.
- **Fargene** går trinnløst fra leire via sand til sjøblå, og kan skilles ved rødgrønn fargeblindhet.
  De er tokens, og er lysere i mørk modus ([farger](farger.md)).
- **Ordene** Lav, Middels og God kommer fra `SCORE_BANDS`. Forklaringen på siden leses ut av den samme regelen.
- **«Hvorfor?»** viser delene med det som trekker mest ned, øverst. Deler uten data nevnes, men får ingen ring.
  Lånte deler er med, med strek i stedet for tall.
- **Filteret** har glidebryter med skårfargen for grensen og tallet til høyre. Det bruker skårene slik de vises, så
  64,6 (vist som 65) passer «minst 65». Ingen streker for oppskriftene; de blir
  rotete når det er mange.
- **Trangt om plassen:** fire skårer står på én linje eller to og to, aldri tre og én.

Koden er `packages/ui/src/scores.tsx`, reglene `score-logic.ts` og stilene «Skår» i `globals.css`.

## Åpne faglige spørsmål

1. En skår på 64,6 vises som 65, men regnes som middels. Skal nivået bruke det avrundede tallet?
2. «Uheldig næringsbelastning 98» betyr at retten er bra. Bør delen få et navn der høyt tall er godt?
3. Skal det finnes en grense for hvor svakt grunnlaget kan være før skåren holdes tilbake på kortene?

## Ikke prøvd

Safari på iPhone, ekte skjermleser og andre brukere enn Peder.
