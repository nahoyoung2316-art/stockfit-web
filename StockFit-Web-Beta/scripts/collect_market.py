"""Collect only unambiguous backlog totals from listed-company periodic reports."""
import calendar
import io
import json
import os
import re
import time
import urllib.parse
import urllib.request
import zipfile
from datetime import date, datetime, timedelta, timezone
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path('StockFit-Web-Beta/site/data')
STATE = ROOT / 'backlog-state.json'
OUT = ROOT / 'orders.json'
KST = timezone(timedelta(hours=9))
KEY = os.environ.get('OPENDART_API_KEY', '').strip()


def read_json(path, default):
    try:
        return json.loads(path.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return default


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')


def request(endpoint, **params):
    params['crtfc_key'] = KEY
    url = 'https://opendart.fss.or.kr/api/' + endpoint + '?' + urllib.parse.urlencode(params)
    try:
        with urllib.request.urlopen(url, timeout=25) as response:
            return response.read()
    except Exception:
        raise RuntimeError('OpenDART request failed') from None


class Tables(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.depth = 0
        self.context = ''
        self.tables = []
        self.rows = []
        self.row = None
        self.cell = None

    def handle_starttag(self, tag, attrs):
        if tag == 'table':
            if not self.depth:
                self.rows = []
                self.table_context = self.context[-500:]
            self.depth += 1
        elif self.depth == 1 and tag == 'tr':
            self.row = []
        elif self.depth == 1 and tag in ('td', 'th') and self.row is not None:
            self.cell = [[], dict(attrs).get('colspan', '1')]

    def handle_data(self, text):
        if not self.depth:
            self.context = (self.context + ' ' + text)[-1000:]
        elif self.depth == 1 and self.cell is not None:
            self.cell[0].append(text)

    def handle_endtag(self, tag):
        if tag == 'table' and self.depth:
            self.depth -= 1
            if not self.depth:
                self.tables.append((self.table_context, self.rows))
                self.row = self.cell = None
        elif self.depth == 1 and tag in ('td', 'th') and self.cell is not None:
            self.row.append((''.join(self.cell[0]).strip(), self.cell[1]))
            self.cell = None
        elif self.depth == 1 and tag == 'tr' and self.row is not None:
            self.rows.append(self.row)
            self.row = None


def extract(raw):
    parser = Tables()
    parser.feed(raw)
    found = set()
    units = {'백만원': 0.01, '억원': 1, '천원': 0.00001, '원': 0.00000001, '십억원': 10}
    for context, rows in parser.tables:
        compact = re.sub(r'\s+', '', context)
        matches = re.findall(r'단위[:：,]?([가-힣]+)', compact)
        unit = matches[-1] if matches else None
        if unit not in units:
            continue
        for idx, row in enumerate(rows):
            labels = [re.sub(r'\s+', '', c[0]) for c in row]
            cols = [i for i, label in enumerate(labels) if re.fullmatch(r'(?:기말)?수주잔고(?:\(.*\))?', label)]
            if len(cols) != 1 or any(c[1] != '1' for c in row):
                continue
            col = cols[0]
            for total in rows[idx + 1:]:
                if len(total) != len(row) or any(c[1] != '1' for c in total):
                    continue
                if not any(re.sub(r'\s+', '', c[0]) in ('합계', '총계', '계', '합계금액') for c in total[:col]):
                    continue
                value = total[col][0].replace(',', '').replace(' ', '')
                if re.fullmatch(r'\d+(?:\.\d+)?', value):
                    found.add(round(float(value) * units[unit], 6))
    return next(iter(found)) if len(found) == 1 else None


def main():
    if not KEY:
        raise SystemExit('OpenDART key unavailable')
    ROOT.mkdir(parents=True, exist_ok=True)
    today = datetime.now(KST).date()
    state = read_json(STATE, {'windows': 0, 'reports': {}, 'done': {}})
    reports, done = state['reports'], state['done']
    # Each OpenDART search without a company code covers at most three months.
    # Discover historical windows incrementally, then revisit the latest window.
    for _ in range(2):
        window = state['windows']
        offset = window if window < 6 else 0
        end = today - timedelta(days=90 * offset)
        start = end - timedelta(days=89)
        page = 1
        while True:
            result = json.loads(request('list.json', bgn_de=start.strftime('%Y%m%d'),
                end_de=end.strftime('%Y%m%d'), pblntf_ty='A', last_reprt_at='Y',
                page_no=page, page_count=100))
            if result.get('status') == '013':
                break
            if result.get('status') != '000':
                raise SystemExit('OpenDART status ' + str(result.get('status')))
            for row in result.get('list', []):
                code = row.get('stock_code', '')
                if not re.fullmatch(r'\d{6}', code) or not re.search(r'사업보고서|반기보고서|분기보고서', row.get('report_nm', '')):
                    continue
                if row.get('rcept_no', '') > reports.get(code, {}).get('rcept_no', ''):
                    reports[code] = row
            if page >= int(result.get('total_page', 1)):
                break
            page += 1
            time.sleep(0.15)
        if window < 6:
            state['windows'] = window + 1
        else:
            break
    orders = read_json(OUT, [])
    by_code = {o.get('code') or o['company']: o for o in orders}
    pending = [(code, row) for code, row in reports.items() if done.get(code) != row['rcept_no']]
    for code, row in pending[:60]:
        receipt = row['rcept_no']
        try:
            with zipfile.ZipFile(io.BytesIO(request('document.xml', rcept_no=receipt))) as archive:
                raw = archive.read(archive.namelist()[0]).decode('utf-8', errors='replace')
            amount = extract(raw)
        except (RuntimeError, zipfile.BadZipFile, OSError, ValueError):
            continue
        done[code] = receipt
        period = re.search(r'\((\d{4})[.\-](\d{2})\)', row.get('report_nm', ''))
        if amount is not None and period:
            year, month = map(int, period.groups())
            if not 1 <= month <= 12:
                continue
            as_of = date(year, month, calendar.monthrange(year, month)[1]).isoformat()
            existing = next((k for k, v in by_code.items() if v.get('company') == row['corp_name'] and v.get('asOf', '') >= as_of), None)
            if existing is None:
                for old_key in [k for k, v in by_code.items() if v.get('company') == row['corp_name']]:
                    del by_code[old_key]
                by_code[code] = {'code': code, 'company': row['corp_name'], 'amount': amount,
                    'asOf': as_of, 'scope': '공시 합계표 · 연결/별도 원문 확인',
                    'url': 'https://dart.fss.or.kr/dsaf001/main.do?rcpNo=' + receipt}
        time.sleep(0.2)
    write_json(OUT, sorted(by_code.values(), key=lambda o: o['amount'], reverse=True))
    write_json(STATE, state)
    print('Discovered companies:', len(reports), 'processed:', len(done), 'verified totals:', len(by_code))


if __name__ == '__main__':
    main()
