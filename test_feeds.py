import datetime as dt
import unittest
import feeds
import server
from unittest.mock import patch
import research

def stamp(s):
    return int(dt.datetime.fromisoformat(s+'+00:00').timestamp())


def payload():
    start=stamp('2026-12-16T14:30')
    end=stamp('2026-12-16T21:00')
    meta=dict(symbol='T',currency='USD',exchangeTimezoneName='America/New_York',gmtoffset=-18000,
              previousClose=80, regularMarketPrice=100, regularMarketTime=end-86400,
              currentTradingPeriod=dict(pre=dict(start=start-19800,end=start),regular=dict(start=start,end=end),
                                        post=dict(start=end,end=end+14400)))
    return dict(chart=dict(result=[dict(meta=meta,timestamp=[start-172800,start-86400,start-120,start-60,start],
                                           indicators=dict(quote=[dict(close=[80,100,101,102,111],volume=[1,1,0,0,10])]))]))


class Feeds(unittest.TestCase):
    def test_premarket_reference_and_future(self):
        m=feeds.minute_data(payload(),'T',stamp('2026-12-16T14:29'))
        self.assertEqual((m['phase'],m['previous'],len(m['rows']),m['rows'][-1][1]),('pre',100,2,102))
        self.assertEqual(m['rows'][-1][0],'09:29')

    def test_post_and_closed(self):
        for t,phase in [('15:00','regular'),('21:10','post') ,('01:00','closed')]:
            self.assertEqual(feeds.minute_data(payload(),'T',stamp('2026-12-16T'+t))['phase'],phase)

    def test_lunch_break(self):
        d=payload()
        r=d['chart']['result'][0]
        r['meta'].update(symbol='510300.SS',exchangeTimezoneName='Asia/Shanghai',currency='CNY',
            currentTradingPeriod=dict(regular=dict(start=stamp('2026-12-16T01:30'),end=stamp('2026-12-16T07:00'))))
        r['timestamp']=[stamp('2026-12-16T'+t) for t in ['01:30','03:29','03:31','04:00','05:00']]
        m=feeds.minute_data(d,'510300.SS',stamp('2026-12-16T04:15'))
        self.assertEqual((m['phase'],len(m['rows'])),('break',2))

    def test_no_live_data_in_history(self):
        now=dt.datetime.fromisoformat('2026-12-16T14:32:00+00:00')
        rows=server.normalize(payload(),'T',now)['rows']
        self.assertEqual(rows,[['2026-12-14',80,1],['2026-12-15',100,1]])

    def test_missing_last_close(self):
        d=payload()
        x=d['chart']['result'][0]
        x['timestamp']=x['timestamp'][:2]
        x['indicators']['quote'][0]['close']=[80,None]
        now=dt.datetime.fromisoformat('2026-12-16T14:20:00+00:00')
        self.assertEqual(server.normalize(d,'T',now)['rows'][-1],['2026-12-15',100,0])

    def test_only_supported_funds(self):
        with self.assertRaises(ValueError):
            feeds.holdings('QQQ')

    def test_no_lookahead(self):
        cutoff=stamp('2025-12-16T14:00')
        items=[('Nvidia earnings','https://example.com','Example',cutoff+i) for i in [-1,1]]
        with patch('research.candidates',return_value=items):
            self.assertEqual(len(research.news('NVDA','yahoo','2025-12-15','2025-12-16',cutoff)),1)
