import io
import json
import unittest
from unittest.mock import patch
from server import plan


class Planner(unittest.TestCase):
    @patch('server.urllib.request.urlopen')
    def test_local_json(self, call):
        call.return_value = io.BytesIO(b'{"response":"{\\"tool\\":\\"risk\\"}"}')
        self.assertEqual(plan({'available':['risk']}), {'tool':'risk'})
        request = call.call_args.args[0]
        self.assertEqual(request.full_url, 'http://127.0.0.1:11434/api/generate')
        self.assertEqual(json.loads(request.data)['format'], 'json')

    @patch('server.urllib.request.urlopen')
    def test_bad_json(self, call):
        for value in [b'{"response":"[]"}', b'{"response":"invalid"}']:
            call.return_value = io.BytesIO(value)
            with self.assertRaises(ValueError):
                plan({})
