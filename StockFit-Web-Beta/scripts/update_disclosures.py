"""Update the public disclosure snapshot from OpenDART."""
import json
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "site" / "data" / "disclosures.json"
KST = timezone(timedelta(hours=9))


def main():
    key = os.environ.get("OPENDART_API_KEY", "").strip()
    if not key:
        raise SystemExit("OPENDART_API_KEY is required.")
    now = datetime.now(KST)
    items = {}
    # Retrieve a rolling window so missed scheduled runs can be recovered.
    for page in range(1, 4):
        params = urlencode({
            "crtfc_key": key, "bgn_de": (now - timedelta(days=3)).strftime("%Y%m%d"),
            "end_de": now.strftime("%Y%m%d"), "page_no": page, "page_count": 100,
            "sort": "date", "sort_mth": "desc"
        })
        try:
            with urlopen("https://opendart.fss.or.kr/api/list.json?" + params, timeout=30) as response:
                result = json.load(response)
        except Exception:
            raise SystemExit("OpenDART request failed; previous snapshot retained.") from None
        status = result.get("status")
        if status == "013":
            break
        if status != "000":
            raise SystemExit("OpenDART returned status " + str(status))
        for row in result.get("list", []):
            receipt = row.get("rcept_no", "")
            if receipt:
                items[receipt] = {k: row.get(k, "") for k in
                                  ("corp_name", "report_nm", "rcept_no", "rcept_dt")}
        if page >= int(result.get("total_page", 1)):
            break
    snapshot = {"updated": now.isoformat(timespec="seconds"),
                "items": sorted(items.values(), key=lambda r: r["rcept_no"], reverse=True)}
    OUT.write_text(json.dumps(snapshot, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("Updated", len(snapshot["items"]), "disclosures.")


if __name__ == "__main__":
    main()
