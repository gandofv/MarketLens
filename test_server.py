import datetime as dt
import unittest
from server import normalize

class DataQuality(unittest.TestCase):
    def setUp(self):
        self.now = dt.datetime(2026,12,15,20,tzinfo=dt.timezone.utc)
        self.doc = {'chart':{'result':[dict(
            meta=dict(symbol='T',gmtoffset=0,currentTradingPeriod={'regular':{'end':self.now.timestamp()+3600}}),
            timestamp=[self.now.timestamp()-86400*i for i in range(4,-1,-1)],
            indicators={'quote':[dict(close=[7,None,8,9,10],volume=[1,2,3,4,5])]})]}}
    def test_not_closed(self):
        rows=normalize(self.doc,'T',self.now)['rows']
        self.assertEqual([r[1] for r in rows],[7,8,9])
    def test_closed(self):
        self.assertEqual(normalize(self.doc,'T',self.now+dt.timedelta(hours=2))['rows'][-1][1],10)
    def test_mismatch(self):
        with self.assertRaises(ValueError):
            normalize(self.doc,'XX',self.now)

class QuoteFailover(unittest.TestCase):
    def test_slow_primary_fast_backup(self):
        from unittest.mock import patch
        from io import BytesIO
        from server import fetch
        with patch('server.urllib.request.urlopen', side_effect=[
            TimeoutError(), BytesIO(b'{}')
        ]) as opening, patch('server.normalize', return_value={'ok': True}):
            self.assertTrue(fetch('SPY')['ok'])
            self.assertEqual(len(opening.call_args_list), 2)
            self.assertIn('query2.', opening.call_args.args[0].full_url)
            self.assertLess(sum(c.kwargs['timeout'] for c in opening.call_args_list), 22)

    def test_budget_exhaustion(self):
        from unittest.mock import patch
        from server import fetch
        with patch('server.time.monotonic', side_effect=[0, 0, 21]), \
             patch('server.urllib.request.urlopen', side_effect=TimeoutError) as opening:
            with self.assertRaises(ValueError):
                fetch('SPY')
            self.assertEqual(opening.call_count, 1)

    def test_blocked_read_yields_to_backup(self):
        from unittest.mock import patch, MagicMock
        from server import fetch, FutureTimeout
        slow, fast = MagicMock(), MagicMock()
        slow.result.side_effect = FutureTimeout()
        fast.result.return_value = {'ok': True}
        with patch('server._quote_pool.submit', side_effect=[slow, fast]):
            self.assertTrue(fetch('SPY')['ok'])
            slow.cancel.assert_called_once()
            self.assertLessEqual(slow.result.call_args.kwargs['timeout'] +
                                 fast.result.call_args.kwargs['timeout'], 20)
