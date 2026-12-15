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
