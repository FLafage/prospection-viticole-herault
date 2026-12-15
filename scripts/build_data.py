import json
import os
import openpyxl

INPUT_FILE = "base_viticole_herault_pac.xlsx"
OUTPUT_FILE = "data/domaines.json"


def clean_str(val):
    if val is None:
        return ""
    s = str(val).strip()
    return "" if s.lower() == "none" else s


def clean_num(val):
    if val is None or val == "":
        return 0.0
    try:
        return float(val)
    except (ValueError, TypeError):
        return 0.0


def clean_year(val):
    if val is None or val == "":
        return ""
    if hasattr(val, "year"):
        return str(val.year)
    s = str(val).strip()
    return s[:4] if len(s) >= 4 else s


def clean_tranche(val):
    if val is None or val == "":
        return ""
    if isinstance(val, (int, float)):
        return str(int(val)).zfill(2)
    s = str(val).strip()
    return s.zfill(2) if s.isdigit() else s


def main():
    wb = openpyxl.load_workbook(INPUT_FILE, read_only=True, data_only=True)
    ws = wb.active
    ws.reset_dimensions()

    rows = ws.iter_rows(values_only=True)
    headers = [clean_str(h) for h in next(rows)]
    idx = {h: i for i, h in enumerate(headers)}

    def get(row, col):
        i = idx.get(col)
        return row[i] if i is not None and i < len(row) else None

    records = []
    total_rows = 0

    for row in rows:
        total_rows += 1
        lat = clean_num(get(row, "LATITUDE"))
        lon = clean_num(get(row, "LONGITUDE"))
        if lat == 0.0 or lon == 0.0:
            continue

        nom = clean_str(get(row, "NOM_ETABLISSEMENT")) or clean_str(get(row, "RAISON_SOCIALE")) or "Établissement sans nom"
        enseigne = clean_str(get(row, "ENSEIGNE"))
        if enseigne.upper() == nom.upper():
            enseigne = ""

        adresse_parts = [
            clean_str(get(row, "COMPLEMENT_ADRESSE")),
            clean_str(get(row, "ADRESSE_VOIE")),
        ]
        rue = " ".join(p for p in adresse_parts if p)
        cp = clean_str(get(row, "CODE_POSTAL"))
        commune = clean_str(get(row, "COMMUNE"))
        adresse = " ".join(p for p in [rue, cp, commune] if p)

        pac_oui = 1 if clean_str(get(row, "BENEFICIAIRE_PAC")) == "Oui" else 0
        pac_total = round(clean_num(get(row, "MONTANT_TOTAL_PAC_EUR")))
        feaga = round(clean_num(get(row, "MONTANT_FEAGA_EUR")))
        feader = round(clean_num(get(row, "MONTANT_FEADER_EUR")))
        detail_pac = clean_str(get(row, "DETAIL_AIDES_PAC"))

        item = {
            "s": clean_str(get(row, "SIREN")),
            "st": clean_str(get(row, "SIRET")),
            "sg": 1 if clean_str(get(row, "EST_SIEGE_SOCIAL")) == "Oui" else 0,
            "n": nom,
            "naf": clean_str(get(row, "CODE_NAF")),
            "ad": adresse,
            "cp": cp,
            "c": commune,
            "lat": round(lat, 5),
            "lon": round(lon, 5),
            "p": pac_oui,
        }

        if enseigne:
            item["e"] = enseigne
        tranche = clean_tranche(get(row, "TRANCHE_EFFECTIFS"))
        if tranche:
            item["ef"] = tranche
        annee = clean_year(get(row, "DATE_CREATION"))
        if annee:
            item["dc"] = annee
        if pac_oui:
            item["pm"] = pac_total
            if feaga:
                item["fg"] = feaga
            if feader:
                item["fd"] = feader
            if detail_pac:
                item["pd"] = detail_pac

        records.append(item)

    os.makedirs(os.path.dirname(OUTPUT_FILE), exist_ok=True)
    with open(OUTPUT_FILE, "w", encoding="utf-8") as f:
        json.dump(records, f, ensure_ascii=False, separators=(",", ":"))

    size_mb = os.path.getsize(OUTPUT_FILE) / (1024 * 1024)
    sieges = sum(1 for r in records if r["sg"] == 1)
    print(f"Lignes lues       : {total_rows}")
    print(f"Géolocalisées     : {len(records)} (dont {sieges} sièges sociaux)")
    print(f"Fichier généré    : {OUTPUT_FILE} ({size_mb:.2f} Mo)")


if __name__ == "__main__":
    main()
