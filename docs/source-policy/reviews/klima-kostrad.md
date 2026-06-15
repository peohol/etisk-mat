# Kildevurdering og beslutning: Helsedirektoratet/Miljødirektoratet – klima/miljø-kostråd

> **Beslutningsprotokoll.** «Gode valg for klima og miljø innen kostrådene» (Helsedirektoratet og
> Miljødirektoratet) er **menneskelig godkjent** av repo-eier som kilde for `environment`
> (`approved + full`). Kilden gir **normativ klima-/miljøveiledning** på matgruppe-/valgnivå, ikke en
> LCA-tabell per ingrediens. Se `docs/source-policy/source-approval-policy.md` for flyten.

## Beslutning (protokoll)

- **Dato:** 2026-06-15
- **Beslutningstaker:** repo-eier (menneskelig review).
- **Status:** `approved` + `allowedUse: full` for `allowedForDimensions: ["environment"]`.
- **Kilde-id:** `src-klima-kostrad`.
- **Hva vi bruker:** norske klima-/miljøråd innen kostrådene som normativt grunnlag for
  miljø-dimensjonen (hvilke valg som trekker i positiv/negativ retning på matgruppenivå).

## Grunnlag for godkjenning

- **Autoritativ norsk myndighetskilde** (Helsedirektoratet/Miljødirektoratet); høy pålitelighet for
  normativ veiledning.
- **Lisens: NLOD** – fri bruk, også kommersielt, med kildeangivelse. Krav: oppgi
  Helsedirektoratet/Miljødirektoratet som kilde, ikke fremstå som/på vegne av dem, og ikke endre det
  faglige innholdet.

## Krav til bruk

- **Oppgi Helsedirektoratet/Miljødirektoratet som kilde** (kildeangivelse) i brukerrettet tekst der
  veiledningen brukes.

## Avgrensning av godkjenningen

Gjelder **bare `environment`** (normativ/kvalitativ veiledning). **Kvantitative** miljøtall (kg CO₂e,
areal, vann) kommer fra **Poore & Nemecek / AGRIBALYSE / DeDuCE**, ikke herfra. Ikke godkjent for
næring, pris, dyrevelferd, oppskrifter eller annet.

## Caveats

- Kvalitativ/semikvantitativ kilde – ikke en LCA-tabell per ingrediens.
- Tekst/anbefalinger transkriberes **manuelt** med sitering; ingen API/crawling.
- NLOD-attribusjon kreves i brukerrettet tekst.

## Kort konklusjon

- **Status:** `approved + full` for `environment` (besluttet 2026-06-15).
- **Bruk:** normativ klima-/miljøveiledning på matgruppenivå, med kildeangivelse; kvantitative tall
  hentes fra de dedikerte LCA-kildene.
- **Neste steg:** koble veiledningen til miljø-rubrikken som normativt lag over LCA-faktatallene.
