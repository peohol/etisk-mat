# Teller rader per tabell i en data-dump laget med `supabase db dump --data-only --use-copy`.
# Hver COPY-blokk er én tabell; hver linje fram til "\." er én rad (linjeskift i verdier er
# escapet som \n av pg_dump). Utdata: "skjema.tabell|antall", samme format som row-counts.sql.
/^COPY "[^"]+"\."[^"]+" / {
  split($2, parts, "\"")
  table = parts[2] "." parts[4]
  rows = 0
  inside = 1
  next
}
inside && $0 == "\\." {
  print table "|" rows
  inside = 0
  next
}
inside { rows++ }
