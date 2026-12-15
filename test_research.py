import datetime as dt
import json
import unittest
from unittest.mock import patch, MagicMock

import research


class ResearchTests(unittest.TestCase):
    def test_window_and_relevance(self):
        def item(t, title='Nvidia earnings', link='https://example.com/news'):
            return (title, link,'Example',dt.datetime.fromisoformat(t).timestamp())
        with patch('research.candidates',return_value=[
            item('2026-12-14T21:00:00+00:00'),
            item('2026-12-15T21:00:00+00:00'),
            item('2026-12-15T21:00:01+00:00'),
            item('2026-12-15T19:59:00+00:00','Unrelated'),
            item('2026-12-15T19:59:00+00:00','Nvidia-backed startup reports earnings'),
            item('2026-12-15T19:59:00+00:00','Nvidia supplier beats guidance'),
            item('2026-12-15T19:59:00+00:00',link='javascript:void(0)')
        ]):
            result=research.news('NVDA','google','2026-12-14','2026-12-15')
            self.assertEqual(len(result),1)
            self.assertEqual(result[0]['topic'],'财报与指引')

    def test_shanghai_market(self):
        with patch('research.load',return_value=b'<rss><channel><item><title>510300 news</title><link>https://example.com</link><source>Test</source><pubDate>Tue, 15 Dec 2026 06:30:00 GMT</pubDate></item></channel></rss>'):
            self.assertEqual(research.news('510300.SS','google','2026-12-14','2026-12-15')[0]['time'],'2026-12-15T14:30:00+08:00')

    def test_model_validation(self):
        stream=MagicMock()
        with patch('research.urlopen',return_value=stream):
            response=stream.__enter__.return_value
            for ids in ([0,0],[1],['0'],[True]):
                response.read.return_value=json.dumps(dict(response=json.dumps(dict(ids=ids))))
                if ids==[0,0]:
                    self.assertEqual(research.rank('AMD',['AMD earnings']),[0])
                else:
                    with self.assertRaises(ValueError):
                        research.rank('AMD',['AMD earnings'])

    def test_invalid_input(self):
        for symbol,provider in [('A/B','yahoo'),('AMD','other')]:
            with self.assertRaises(ValueError):
                research.news(symbol,provider,'2026-12-14','2026-12-15')
