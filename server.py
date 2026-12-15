"""Local-only MarketLens quote bridge. Python 3.10+."""
import datetime as dt
import json
import math
import os
import re
import urllib.request
import webbrowser
from xml.etree.ElementTree import ParseError
import research
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parent / "web"
ADDRESS = '127.0.0.1:8765'


def normalize(doc, symbol, now=None):
    result = doc['chart']['result'][0]
    meta = result['meta']
    if meta['symbol'].upper() != symbol:
        raise ValueError('symbol mismatch')
    now = now or dt.datetime.now(dt.timezone.utc)
    offset = dt.timezone(dt.timedelta(seconds=meta['gmtoffset']))
    today = now.astimezone(offset).date()
    end = meta['currentTradingPeriod']['regular']['end']
    data = {}
    q = result['indicators']['quote'][0]
    for stamp, price, volume in zip(result['timestamp'], q['close'], q['volume']):
        day = dt.datetime.fromtimestamp(stamp, offset).date()
        if day > today or (day == today and now.timestamp() < end + 1200):
            continue
        if price and math.isfinite(price) and price > 0:
            data[day.isoformat()] = [round(price, 6), volume or 0]
    if len(data) < 2:
        raise ValueError('insufficient data')
    return dict(name=meta.get('shortName') or symbol, unit=meta.get('currency',''),
                rows=[[k,*data[k]] for k in sorted(data)])


def fetch(symbol):
    for host in ('query1', 'query2'):
        try:
            url = f'https://{host}.finance.yahoo.com/v8/finance/chart/{quote(symbol)}?range=2y&interval=1d'
            req = urllib.request.Request(url, headers={'User-Agent':'Mozilla/5.0'})
            with urllib.request.urlopen(req, timeout=18) as r:
                return normalize(json.load(r), symbol)
        except (OSError, ValueError, KeyError, TypeError, IndexError):
            continue
    raise ValueError('Feed unavailable')


def explain(facts):
    prompt = ('用中文解释下列量价统计，最多120字。只使用提供的数字，区分观察与推测。'
              '不得编造新闻、归因或投资建议。说明一个值得复核的点。'+facts)
    req = urllib.request.Request('http://127.0.0.1:11434/api/generate',
        json.dumps(dict(model=os.getenv('MARKETLENS_MODEL','qwen3:4b'), prompt=prompt,
                        stream=False, think=False)).encode(), {'Content-Type':'application/json'})
    with urllib.request.urlopen(req, timeout=100) as response:
        return json.load(response)['response']


class Handler(BaseHTTPRequestHandler):
    def send_body(self, body, mime):
        self.send_response(200)
        self.send_header('Content-Type', mime+'; charset=utf-8')
        self.send_header('Cache-Control','no-store')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.headers.get('Host') != ADDRESS:
            return self.send_error(403)
        static = {'/research.js':('research.js','text/javascript'),'/':('index.html','text/html'),'/style.css':('style.css','text/css'),
                  '/app.js':('app.js','text/javascript'),'/data.js':('data.js','text/javascript')}
        if self.path in static:
            name, mime = static[self.path]
            return self.send_body((ROOT/name).read_bytes(),mime)
        if self.path.startswith('/quote/') and re.fullmatch(r'[A-Z0-9.\-]{1,18}',self.path[7:]):
            try:
                return self.send_body(json.dumps(fetch(self.path[7:])).encode(),'application/json')
            except ValueError:
                return self.send_error(502)
        self.send_error(404)

    def do_POST(self):
        if (self.path not in ('/explain','/news','/rank') or self.headers.get('Host') != ADDRESS or
            self.headers.get('Origin') != 'http://'+ADDRESS or self.headers.get('X-MarketLens') != '1'):
            return self.send_error(403)
        try:
            size = int(self.headers.get('Content-Length','0'))
            if not 0 < size <= 16000:
                return self.send_error(400)
            body = self.rfile.read(size).decode()
            if self.path == '/explain':
                return self.send_body(explain(body).encode(),'text/plain')
            data = json.loads(body)
            if self.path == '/news':
                result = research.news(data['symbol'], data['provider'], data['previous'], data['date'])
            else:
                result = research.rank(data['symbol'],data['titles'])
            self.send_body(json.dumps(result).encode(),'application/json')
        except (OSError, KeyError, ValueError, TypeError, AttributeError, ParseError, OverflowError):
            self.send_error(503)


if __name__ == '__main__':
    server = ThreadingHTTPServer(('127.0.0.1',8765),Handler)
    print('MarketLens  http://'+ADDRESS+'  Ctrl+C to stop',flush=True)
    webbrowser.open('http://'+ADDRESS)
    server.serve_forever()
