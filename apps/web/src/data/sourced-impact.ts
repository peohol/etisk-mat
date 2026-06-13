// Den kildebelagte miljø-/velferds-evidensen bor nå i den delte pakken @etisk-mat/impact (ADR 0069),
// slik at både web-appen og pipelinen (worker) kan bruke den. Denne fila re-eksporterer for
// bakoverkompatibilitet – eksisterende importer (`@/data/sourced-impact`) fungerer uendret.
export * from "@etisk-mat/impact";
