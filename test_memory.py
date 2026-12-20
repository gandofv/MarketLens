import tempfile
import os
import unittest
from unittest.mock import patch
from memory import memories


class Notes(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        env = patch.dict(os.environ, MARKETLENS_HOME=tmp.name)
        env.start()
        self.addCleanup(env.stop)
        self.data = dict(op='add', symbol='QQQ', note="x' y", day='2026-01-01', demo=False)

    def test_persistence_and_conflicts(self):
        row, = memories(self.data)
        self.assertEqual(memories(dict(op='list')), [row])
        update = dict(self.data, op='edit', id=row['id'], revision=1, note='edited')
        edited, = memories(update)
        self.assertEqual(edited['note'], 'edited')
        with self.assertRaises(ValueError):
            memories(update)
        self.assertEqual(memories(dict(op='delete',id=row['id'],revision=2)), [])

    def test_validation(self):
        for change in [dict(day='2026-02-30'),dict(symbol='<html>'),dict(note=' '),dict(demo='0')]:
            with self.assertRaises(ValueError):
                memories({**self.data, **change})
