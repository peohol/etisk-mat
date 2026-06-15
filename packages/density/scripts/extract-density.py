#!/usr/bin/env python3
"""Trekk ut et committet, hashet snapshot av FAO/INFOODS Density Database fra CSV-en.

Leser den repo-eier-konverterte `sources/food_density_table.csv` (en tro CSV-konvertering av
FAO/INFOODS Density Database Version 2.0, 2012) og skriver
`packages/density/src/fixtures/fao-infoods-density.json`.

Bare FAKTA (matvarenavn + tetthet/spesifikk vekt) trekkes ut – dette er numeriske
faktaopplysninger som gjengis med kildehenvisning (ADR 0082). Ingen prosa/figurer.

Radtyper i CSV-en:
  - seksjonsoverskrift: tom tetthet OG tom spesifikk vekt  -> setter `category` for radene under.
  - enkeltverdi: «1.04»                                    -> densityGramPerMl / specificGravity.
  - intervall:  «0.56-0.72»                                -> *Range = [min, max].
Hver datarad får med seg seksjonen (`category`) den står under, for sporbarhet.

Kjør: python3 packages/density/scripts/extract-density.py
"""
from __future__ import annotations

import csv
import hashlib
import json
import re
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
CSV_PATH = REPO_ROOT / "sources" / "food_density_table.csv"
OUT_PATH = REPO_ROOT / "packages" / "density" / "src" / "fixtures" / "fao-infoods-density.json"

NUM = re.compile(r"^\d+(?:\.\d+)?$")
RANGE = re.compile(r"^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)$")


def parse_measure(raw: str):
    """Returner (single|None, range|None) for en celle."""
    s = raw.strip()
    if not s:
        return None, None
    if NUM.match(s):
        return float(s), None
    m = RANGE.match(s)
    if m:
        lo, hi = float(m.group(1)), float(m.group(2))
        return None, [lo, hi]
    raise ValueError(f"Ukjent måleformat: {raw!r}")


def main() -> None:
    rows = []
    category = None
    with CSV_PATH.open(encoding="utf-8-sig", newline="") as fh:
        reader = csv.reader(fh)
        next(reader)  # hopp over header
        for raw in reader:
            name = (raw[0] if len(raw) > 0 else "").strip()
            dens = raw[1] if len(raw) > 1 else ""
            sg = raw[2] if len(raw) > 2 else ""
            if not name:
                continue
            d_single, d_range = parse_measure(dens)
            s_single, s_range = parse_measure(sg)
            if d_single is None and d_range is None and s_single is None and s_range is None:
                # Seksjonsoverskrift: setter konteksten for radene under.
                category = name
                continue
            entry = {"foodName": name}
            if category is not None:
                entry["category"] = category
            if d_single is not None:
                entry["densityGramPerMl"] = d_single
            if d_range is not None:
                entry["densityRange"] = d_range
            if s_single is not None:
                entry["specificGravity"] = s_single
            if s_range is not None:
                entry["specificGravityRange"] = s_range
            rows.append(entry)

    # Deterministisk innholdshash over radene (uavhengig av _meta), for reproduserbarhet.
    canonical = json.dumps(rows, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    content_hash = "sha256:" + hashlib.sha256(canonical.encode("utf-8")).hexdigest()

    snapshot = {
        "_meta": {
            "description": (
                "FAO/INFOODS Density Database Version 2.0 (2012): matvare -> tetthet (g/ml) og/eller "
                "spesifikk vekt. Numeriske faktatall gjengitt med kildehenvisning (ADR 0082). "
                "Kontrollert, kildebelagt snapshot fra den repo-eier-konverterte CSV-en."
            ),
            "sourceRecordId": "src-fao-infoods-density",
            "sourceFile": "sources/food_density_table.csv",
            "originalSource": "sources/FAO INFOODS Density Database Version 2.0 (2012).pdf",
            "version": "2.0 (2012)",
            "eIsbn": "978-92-5-107346-9",
            "license": (
                "© FAO 2012, ikke-kommersiell. Numeriske tetthetsverdier er fysiske fakta og "
                "gjengis med kildehenvisning til FAO/INFOODS."
            ),
            "extractedBy": "packages/density/scripts/extract-density.py",
            "rowCount": len(rows),
            "contentHash": content_hash,
        },
        "rows": rows,
    }

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with OUT_PATH.open("w", encoding="utf-8") as fh:
        json.dump(snapshot, fh, ensure_ascii=False, indent=2)
        fh.write("\n")
    print(f"Skrev {len(rows)} rader til {OUT_PATH.relative_to(REPO_ROOT)}")
    print(f"contentHash = {content_hash}")


if __name__ == "__main__":
    main()
