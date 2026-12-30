"""Collect recent disclosures across all OpenDART companies."""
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
    page = 1
    while True:
        params = urlencode({
            "crtfc_key": key,
            "bgn_de": (now - timedelta(days=3)).strftime("%Y%m%d"),
            "end_de": now.strftime("%Y%m%d"), "page_no": page,
            "page_count": 100, "sort": "date", "sort_mth": "desc"
        })
        try:
            with urlopen("https://opendart.fss.or.kr/api/list.json?" + params, timeout=30) as response:
                result = json.load(response)
        except Exception:
            raise SystemExit("OpenDART request failed; previous snapshot retained.") from None
        status = result.get("status")
        if status == "013" and page == 1:
            print("No new disclosures; previous snapshot retained.")
            return
        if status != "000":
            raise SystemExit("OpenDART returned status " + str(status))
        for row in result.get("list", []):
            receipt = row.get("rcept_no", "")
            if receipt:
                items[receipt] = {k: row.get(k, "") for k in
                                  ("corp_name", "corp_code", "stock_code", "report_nm", "rcept_no", "rcept_dt")}
        total_pages = int(result.get("total_page", 1))
        if page >= total_pages:
            break
        if page >= 100:
            raise SystemExit("Page limit reached; previous snapshot retained.")
        page += 1
    if not items:
        raise SystemExit("Empty result; previous snapshot retained.")
    snapshot = {"updated": now.isoformat(timespec="seconds"),
                "scope": "OpenDART 전체 법인 최근 3일 전부터 오늘까지의 공시",
                "items": sorted(items.values(), key=lambda r: r["rcept_no"], reverse=True)}
    temp = OUT.with_suffix(".tmp")
    temp.write_text(json.dumps(snapshot, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temp.replace(OUT)
    print("Updated", len(items), "disclosures across", page, "pages.")


if __name__ == "__main__":
    main()
