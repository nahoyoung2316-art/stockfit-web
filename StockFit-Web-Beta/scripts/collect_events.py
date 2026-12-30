"""Update upcoming company events from OpenDART disclosure documents."""
import io
import json
import os
import re
import urllib.parse
import urllib.request
import zipfile
import time
from datetime import datetime, timedelta, timezone
from html import unescape
from pathlib import Path

KST = timezone(timedelta(hours=9))
ROOT = Path("StockFit-Web-Beta/site/data")
EVENTS = ROOT / "events.json"
STATE = ROOT / "market-state.json"
KEY = os.environ.get("OPENDART_API_KEY", "").strip()
DATE = re.compile(r"1\.\s*일시(?:\s*및\s*장소)?(?:\s*일시)?\s*[:：]?\s*(?:행사일\s*시간\s*시작일\s*종료일\s*시작시간\s*종료시간\s*)?(\d{4})\s*[년.\-]\s*(\d{1,2})\s*[월.\-]\s*(\d{1,2})")


def load(path, default):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def document(receipt):
    query = urllib.parse.urlencode({"crtfc_key": KEY, "rcept_no": receipt})
    with urllib.request.urlopen("https://opendart.fss.or.kr/api/document.xml?" + query, timeout=25) as response:
        data = response.read()
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        raw = archive.read(archive.namelist()[0]).decode("utf-8", errors="replace")
    return unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", raw)))


def main():
    if not KEY:
        raise SystemExit("OpenDART key unavailable")
    today = datetime.now(KST).date()
    rows = []
    start = today - timedelta(days=89)
    for category, detail in (("E", "E006"), ("I", "I002"), ("I", "I001")):
        page = 1
        while True:
            begin = today - timedelta(days=29) if detail == "I001" else start
            params = urllib.parse.urlencode({"crtfc_key": KEY, "bgn_de": begin.strftime("%Y%m%d"),
                "end_de": today.strftime("%Y%m%d"), "pblntf_ty": category, "pblntf_detail_ty": detail,
                "last_reprt_at": "Y", "page_count": 100, "page_no": page})
            try:
                with urllib.request.urlopen("https://opendart.fss.or.kr/api/list.json?" + params, timeout=25) as response:
                    result = json.load(response)
            except Exception:
                raise SystemExit("OpenDART event search failed") from None
            if result.get("status") == "013":
                break
            if result.get("status") != "000":
                raise SystemExit("OpenDART status " + str(result.get("status")))
            rows.extend(result.get("list", []))
            if page >= int(result.get("total_page", 1)):
                break
            page += 1
            time.sleep(0.15)
    state = load(STATE, {})
    events = load(EVENTS, [])
    if not events:
        events = load("/tmp/stockfit-events-seed.json", [])
    events = [e for e in events if e.get("date", "")[:10] >= today.isoformat()]
    seen = set(state.get("seen", []))
    candidates = [
        r for r in rows
        if r.get("stock_code") and re.search(r"기업설명회\(IR\)개최|주주총회소집공고|주주총회소집결의", re.sub(r"\s+", "", r.get("report_nm", "")))
        and r.get("rcept_no") not in seen
    ]
    candidates.sort(key=lambda r: r.get("rcept_no", ""), reverse=True)
    for row in candidates[:60]:
        receipt = row.get("rcept_no", "")
        if not re.fullmatch(r"\d{14}", receipt):
            continue
        try:
            text = document(receipt)
        except Exception:
            continue
        seen.add(receipt)
        match = DATE.search(text)
        if not match:
            continue
        try:
            date = datetime(*map(int, match.groups())).date()
        except ValueError:
            continue
        company = row.get("corp_name", "")
        title = "기업설명회(IR) 개최" if "기업설명회" in row["report_nm"] else "주주총회"
        if "정정" in row["report_nm"]:
            events = [e for e in events if not (e.get("company") == company and e.get("title", "").startswith(title))]
        if date < today or date > today + timedelta(days=366):
            continue
        if not any(e.get("company") == company and e.get("date", "")[:10] == date.isoformat() and e.get("title", "").startswith(title) for e in events):
            events.append({"company": company, "date": date.isoformat(), "title": title,
                           "url": "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=" + receipt})
    events.sort(key=lambda e: e["date"])
    live_ids = {r.get("rcept_no") for r in rows}
    state = {"updated": datetime.now(KST).isoformat(timespec="seconds"), "seen": sorted(seen & live_ids)}
    EVENTS.write_text(json.dumps(events, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    STATE.write_text(json.dumps(state, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print("Upcoming events:", len(events))


if __name__ == "__main__":
    main()
