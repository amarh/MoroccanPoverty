"""Extract the provincial comparison from the four source workbooks/data files."""

import argparse
import json
import re
import unicodedata
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile

PREVALENCE_COLS = "I J K L M N O P Q R".split()
INDICATOR_SHARE_COLS = "S T U V W X Y Z AA AB".split()
DIMENSION_SHARE_COLS = "AD AC AE".split()
DECLINE_SHARE_COLS = "AH AG AI".split()


def deprivation_cells(row, cells):
    return {
        "row": row,
        "mpi": float(cells["E"]),
        "prevalence": [float(cells[col]) for col in PREVALENCE_COLS],
        "indicatorShares": [float(cells[col]) for col in INDICATOR_SHARE_COLS],
        "dimensionShares": [float(cells[col]) for col in DIMENSION_SHARE_COLS],
    }


def worksheet_rows(path, sheet_number):
    with ZipFile(path) as workbook:
        strings = [
            "".join(node.text or "" for node in item.findall(".//{*}t"))
            for item in ElementTree.fromstring(workbook.read("xl/sharedStrings.xml"))
        ]
        root = ElementTree.fromstring(workbook.read(f"xl/worksheets/sheet{sheet_number}.xml"))
        for row in root.findall(".//{*}row"):
            cells = {}
            for cell in row.findall("{*}c"):
                value = cell.findtext("{*}v")
                if value is not None:
                    column = cell.attrib["r"].rstrip("0123456789")
                    cells[column] = strings[int(value)] if cell.get("t") == "s" else value
            yield int(row.attrib["r"]), cells


def name_key(name):
    latin = re.split(r"[\u0600-\u06ff\u2d30-\u2d7f]", name, maxsplit=1)[0]
    text = unicodedata.normalize("NFKD", latin).encode("ascii", "ignore").decode().lower().strip()
    text = re.sub(r"^(?:province|prefecture) (?:de |d'|of )", "", text)
    text = re.sub(r" (?:province|prefecture)$", "", text)
    key = re.sub(r"[^a-z]", "", text)
    return {
        "rhamna": "rehamna",
        "taroudant": "taroudannt",
        "fquihbensaleh": "fquihbensalah",
        "elkelaatessraghna": "elkelaadessraghna",
        "tangierassilah": "tangerassilah",
        "mohammedia": "mohammadia",
    }.get(key, key)


def read_population(sources):
    result = {2014: {}, 2024: {}}
    for row, cells in worksheet_rows(sources / "rgph2014.xlsx", 2):
        match = re.fullmatch(r"(\d{2})\.(\d{3})\.", cells.get("A", ""))
        if match and cells.get("D", "").isdigit():
            code = str(int("".join(match.groups())))
            result[2014].setdefault(code, (int(cells["D"]), row))
    for row, cells in worksheet_rows(sources / "rgph2024.xlsx", 1):
        code = cells.get("G", "")
        if re.fullmatch(r"\d{4,5}", code) and cells.get("D", "").isdigit():
            result[2024].setdefault(code, (int(cells["D"]), row, cells["F"], cells["A"]))
    assert len(result[2014]) == len(result[2024]) == 75
    assert sum(row[0] for row in result[2014].values()) == 33848242
    assert sum(row[0] for row in result[2024].values()) == 36828330
    return result


def extract(sources, output):
    boundary_path = sources / "boundaries.geojson"
    boundaries = json.loads(boundary_path.read_text(encoding="utf-8-sig"))
    ids = {name_key(feature["properties"]["shapeName"]): feature["properties"]["shapeID"]
           for feature in boundaries["features"]}
    assert len(ids) == 75
    populations = read_population(sources)
    provinces = {}
    deprivations = {}
    for row, cells in worksheet_rows(sources / "hcp-converted.xlsx", 1):
        if cells.get("C") == "région":
            region = int(cells["B"])
        if cells.get("C") in ("national", "province"):
            code, year = cells["B"], cells["D"]
            unit = deprivations.setdefault(code, {"code": code})
            unit[year] = deprivation_cells(row, cells)
            if year == "2024":
                unit["declineShares"] = [float(cells[col]) for col in DECLINE_SHARE_COLS]
        if cells.get("C") != "province":
            continue
        name, code, year = cells["A"], cells["B"], int(cells["D"])
        pop, pop_row, *_ = populations[year][code]
        arabic = populations[2024][code][2]
        province = provinces.setdefault(code, {
            "code": code,
            "name": name,
            "ar": arabic,
            "region": region,
            "shape": ids.get(name_key(name)),
        })
        assert str(year) not in province
        province[str(year)] = {"rate": float(cells["F"]), "population": pop, "rateRow": row, "populationRow": pop_row}

    unmatched = [item["name"] for item in provinces.values() if not item["shape"]]
    assert not unmatched, (unmatched, sorted(set(ids) - {name_key(p["name"]) for p in provinces.values()}))
    assert len(provinces) == len({item["shape"] for item in provinces.values()}) == 75
    assert all("2014" in item and "2024" in item for item in provinces.values())
    output.joinpath("provinces.json").write_text(
        json.dumps(list(provinces.values()), ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    assert set(deprivations) == {"0", *provinces}
    assert all({"2014", "2024", "declineShares"}.issubset(unit) for unit in deprivations.values())
    output.joinpath("province-deprivations.json").write_text(
        json.dumps(list(deprivations.values()), ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    residence = {code: {"code": code, "urban": {}, "rural": {}} for code in deprivations}
    for sheet, setting in [(2, "urban"), (3, "rural")]:
        for row, cells in worksheet_rows(sources / "hcp-converted.xlsx", sheet):
            if cells.get("C") in ("national", "province"):
                by_year = residence[cells["B"]][setting]
                assert cells["D"] not in by_year
                by_year[cells["D"]] = deprivation_cells(row, cells)
    output.joinpath("province-residence.json").write_text(
        json.dumps(list(residence.values()), ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    output.joinpath("province-boundaries.geojson").write_bytes(boundary_path.read_bytes())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sources", type=Path)
    parser.add_argument("--output", type=Path, default=Path(__file__).parent / "data")
    args = parser.parse_args()
    extract(args.sources, args.output)
