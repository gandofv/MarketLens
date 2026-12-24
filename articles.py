"""Read at most two public publisher pages from server-side search results."""
import datetime as dt
import json
import re
from html.parser import HTMLParser
from urllib.parse import urlsplit
from urllib.request import build_opener, HTTPRedirectHandler, Request


class Direct(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


class Stories(HTMLParser):
    def __init__(self):
        super().__init__()
        self.active = False
        self.blocks = []

    def handle_starttag(self, tag, attrs):
        self.active = tag == 'script' and dict(attrs).get('type') == 'application/ld+json'

    def handle_endtag(self, tag):
        if tag == 'script':
            self.active = False

    def handle_data(self, data):
        if self.active:
            self.blocks.append(data)


def allowed(url):
    part = urlsplit(url)
    return (part.scheme == 'https' and part.netloc in {
        'finance.yahoo.com', 'www.businesswire.com', 'www.globenewswire.com',
        'www.prnewswire.com', 'www.nasdaq.com'
    } and part.path.startswith(('/news/', '/press-release/', '/news-release/',
                                '/news-releases/', '/articles/', '/press-releases/')))


def excerpt(raw, pattern, start, end):
    parser = Stories()
    parser.feed(raw.decode('utf8', 'replace'))
    for block in parser.blocks:
        try:
            data = json.loads(block)
        except ValueError:
            continue
        entries = data if isinstance(data, list) else [data]
        for obj in entries[:20]:
            if not isinstance(obj, dict):
                continue
            for item in [obj, *obj.get('@graph', [])[:20]]:
                if not isinstance(item, dict) or item.get('@type') not in ('Article','NewsArticle'):
                    continue
                body = item.get('articleBody')
                if not isinstance(body, str) or len(body.strip()) < 120:
                    continue
                def stamp(key):
                    return dt.datetime.fromisoformat(item[key].replace('Z','+00:00'))
                if not start < stamp('datePublished') <= end:
                    continue
                if item.get('dateModified') and stamp('dateModified') > end:
                    continue
                lines = re.split(r'(?<=[.!?。！？])\s+|[\r\n]+',body)
                relevant = [' '.join(x.split()) for x in lines if re.search(pattern,x,re.I)]
                if relevant:
                    best = max(relevant, key=lambda x: bool(re.search(r'\d|earnings|guidance|forecast', x,re.I)))
                    return ' '.join(best.split()[:22])[:170]


def enrich(items, pattern, start, end):
    attempts = 0
    for item in items:
        if attempts >= 2:
            break
        try:
            if not allowed(item['url']):
                continue
            attempts += 1
            request = Request(item['url'], headers={'User-Agent':'MarketLens/1.0'})
            with build_opener(Direct()).open(request, timeout=2) as response:
                if response.headers.get_content_type() != 'text/html':
                    continue
                raw = response.read(1_500_001)
            if len(raw) <= 1_500_000:
                text = excerpt(raw,pattern,start,end)
                if text:
                    item['excerpt'] = text
        except (OSError, ValueError, KeyError, TypeError, AttributeError, RecursionError):
            continue
