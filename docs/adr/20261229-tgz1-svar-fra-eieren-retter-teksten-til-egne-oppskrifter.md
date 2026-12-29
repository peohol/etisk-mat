# ADR 20261229-tgz1: Svar fra eieren retter teksten til egne oppskrifter

- Status: Akseptert
- Dato: 2026-12-29
- Bygger på: ADR 20261226-n31x (hente kilden på nytt), ADR 0101 (tall må stå i kilden), ADR 0128 (misoen i lasagnen)
- Sak: [#978](https://github.com/peohol/etisk-mat/issues/978)

## Kontekst

Repo-eier har skrevet noen av oppskriftene selv, og oppgav mengdene som manglet i lasagnen. Agentkøen avviste dem,
fordi tallene ikke står i kildeteksten. To av svarene kunne ikke gis i køen i det hele tatt: ett retter en mengde
kilden alt har, og ett sier hvilken ost linjen gjelder.

## Beslutning

1. **Svaret retter kildeteksten.** Eieren er kilden til sine egne oppskrifter. Svaret blir derfor en ny versjon av
   teksten, ikke en mengde kilden ikke oppgir. Reglene for manglende mengder brukes bare på det svaret ikke dekker, og
   kravet om at tall skal stå i kilden, er uendret.
2. **Svarene ligger i `data/pipeline/own-recipes/<kandidat-id>.json`**, med dato, henvisning og eierens ord ordrett.
   Fila legges inn i en vanlig kontrollert PR. Kontrolløren sammenligner sitatet med henvisningen. Gjengivelsen i en
   PR eller et Issue gir ingen ny fullmakt; den er bare sporet til svaret.
3. **Koden stopper det svaret ikke dekker.** Et tall i en ny linje må stå i svaret eller i linjen den erstatter.
   Bare kilden for eierens egne oppskrifter kan rettes slik. Teksten regnes alltid ut fra den første versjonen og alle
   svarene, og et brukt svar kan ikke endres i ettertid.
4. **Ny tekst leses som en endret kildeside.** Koordinatoren bestiller `refetchSource`, og oppskriften går gjennom de
   samme stegene og den samme kontrollen. Ingenting hentes fra nettet.
5. **Et anslag fra eieren vises som et anslag.** Står det «anslått vekt» i linjen, sier notatet det også.
6. **Én porsjon per person (`standard_portion`) gjelder bare tilbehør.** Linjen eller et trinn må si at varen
   serveres til retten. Det som går i selve retten, trenger en mengde fra kilden.

## Konsekvenser

- Ingen ny fullmakt for agentene, og ingen ny handling i agent-API-et.
- Tidligere løsninger på oppskriften gjelder ikke for den nye teksten, slik ADR 20261226-n31x sier.
- Et valg som før bare sto i en ADR, må være med blant svarene. Misoen (70 g) er lagt inn.
- Mangler en vare fortsatt vekt («16 lasagneplater»), holdes oppskriften tilbake til eieren eller en kilde gir den.
