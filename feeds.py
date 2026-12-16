"""Read-only minute bars and daily fund weights, independent of the daily store."""
from datetime import datetime, timezone
from io import BytesIO
import json
import math
import re
import threading
import time
from urllib.parse import quote
from urllib.request import Request, urlopen
from xml.etree import ElementTree
from zipfile import ZipFile
from zoneinfo import ZoneInfo

_cache = {}
_locks = [threading.Lock() for _ in range(32)]


def cached(key, ttl, loader):
    # Coalesce overlapping requests from different tabs. Do not cache errors as data.
    with _locks[hash(key) % len(_locks)]:
        expiry, value = _cache.get(key, (0, None))
        if expiry > time.monotonic():
            return value
        result = loader()
        if len(_cache) >= 256:
            _cache.pop(next(iter(_cache)), None)
        _cache[key] = (time.monotonic() + ttl, result)
        return result


def read(url):
    with urlopen(Request(url, headers={'User-Agent':'Mozilla/5.0'}), timeout=7) as f:
        data = f.read(2000001)
    if len(data)>2000000:
        raise ValueError('oversize')
    return data


def minute_data(doc, symbol, now=None):
    now = int(time.time()) if now is None else now
    result = doc['chart']['result'][0]
    meta = result['meta']
    if meta['symbol'].upper() != symbol:
        raise ValueError('symbol mismatch')
    zone = ZoneInfo(meta['exchangeTimezoneName'])
    def local(t):
        return datetime.fromtimestamp(t, zone)
    sessions = meta['currentTradingPeriod']
    reg = sessions['regular']
    phase = 'closed'
    for name in ('pre','regular','post'):
        part = sessions.get(name)
        if part and part['start'] <= now < part['end']:
            phase = name
            break
    cn = symbol.endswith(('.SS','.SZ'))
    def lunch(t):
        return cn and '11:30' <= local(t).strftime('%H:%M') < '13:00'
    if phase == 'regular' and lunch(now):
        phase = 'break'
    q = result['indicators']['quote'][0]
    bars = {}
    for i,(t,p) in enumerate(zip(result['timestamp'],q['close'])):
        if t>now or not p or not math.isfinite(p) or p<=0 or lunch(t):
            continue
        volume = (q.get('volume') or [])
        v = volume[i] if i<len(volume) else 0
        bucket = t//60
        bars[bucket] = [local(t).strftime('%H:%M'),round(p,6),v or bars.get(bucket,[0,0,0])[2],t]
    stamp = bars[max(bars)][3]
    day = local(stamp).date()
    rows = [bars[k] for k in sorted(bars) if local(bars[k][3]).date()==day]
    # Yahoo's previousClose can still refer to two sessions ago during premarket.
    ref = meta.get('previousClose') or meta.get('chartPreviousClose')
    if meta.get('regularMarketTime') and local(meta['regularMarketTime']).date()<day:
        ref = meta.get('regularMarketPrice')
    if not ref or not math.isfinite(ref) or ref<=0:
        raise ValueError('missing reference price')
    return dict(rows=rows,date=day.isoformat(),stamp=stamp,previous=ref,
                unit=meta['currency'],phase=phase,zone=zone.key,
                sessionEnd=reg['end'],sessionStart=reg['start'],checked=now)


def minutes(symbol):
    def fetch():
        for host in ['query1','query2']:
            url = (f'https://{host}.finance.yahoo.com/v8/finance/chart/{quote(symbol)}'
                   '?range=1d&interval=1m&includePrePost=true')
            try:
                return minute_data(json.loads(read(url)),symbol)
            except (OSError,ValueError,TypeError,KeyError,IndexError):
                continue
        raise ValueError('minute feed unavailable')
    return cached('minute:'+symbol,10,fetch)


def parse_fund(data,symbol):
    # Only the two known State Street workbooks are accepted.
    with ZipFile(BytesIO(data)) as book:
        if sum(i.file_size for i in book.infolist())>12000000:
            raise ValueError('workbook limit')
        def xml(name):
            raw=book.read(name)
            if b'<!DOCTYPE' in raw.upper():
                raise ValueError('unexpected doctype')
            return ElementTree.fromstring(raw)
        shared=[]
        if 'xl/sharedStrings.xml' in book.namelist():
            shared=[''.join(x.itertext()) for x in xml('xl/sharedStrings.xml')]
        records=[]
        for row in xml('xl/worksheets/sheet1.xml').findall('.//{*}row'):
            record={}
            for cell in row.findall('{*}c'):
                val=cell.findtext('{*}v') or ''
                if cell.get('t')=='s':
                    val=shared[int(val)]
                if cell.get('t')=='inlineStr':
                    val=''.join(cell.itertext())
                record[cell.get('r').rstrip('0123456789')]=val.strip()
            if record: records.append(record)
    if records[1]['B']!=symbol or records[3]['B']!='Ticker' or records[3]['E']!='Weight':
        raise ValueError('unexpected fund layout')
    day=datetime.strptime(records[2]['B'],'As of %d-%b-%Y').date()
    weights={}
    for row in records[4:]:
        code=row.get('B','')
        if not re.fullmatch(r'[A-Z0-9][A-Z0-9.-]{0,17}',code) or not row.get('E'):
            continue
        w=float(row['E'])
        if 0<w<=100:
            weights[code]=weights.get(code,0)+w
    if len(weights)<20 or not 90<=sum(weights.values())<=100.05:
        raise ValueError('unexpected coverage')
    return dict(date=day.isoformat(),weights=weights,issuer=True)


def holdings(symbol):
    if symbol not in ('XLK','SPY'):
        raise ValueError('unknown fund')
    url=('https://www.ssga.com/us/en/intermediary/library-content/products/'
         f'fund-data/etfs/us/holdings-daily-us-en-{symbol.lower()}.xlsx')
    return cached('fund:'+symbol,3600,lambda:parse_fund(read(url),symbol))
