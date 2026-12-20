"""Single-user memory, independent of browser cache."""
from contextlib import closing
from datetime import date
from pathlib import Path
import os
import re
import sqlite3


def memories(data):
    root = Path(os.getenv('MARKETLENS_HOME') or Path.home() / '.marketlens')
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    path = root / 'research.sqlite3'
    with closing(sqlite3.connect(path)) as db, db:
        db.row_factory = sqlite3.Row
        db.execute("""CREATE TABLE IF NOT EXISTS notes(
            id INTEGER PRIMARY KEY AUTOINCREMENT, symbol TEXT NOT NULL,
            day TEXT NOT NULL, note TEXT NOT NULL, demo INTEGER NOT NULL,
            revision INTEGER NOT NULL DEFAULT 1)""")
        op = data['op']
        if op in ('add', 'edit'):
            symbol = data['symbol']
            day = data['day']
            note = data['note'].strip()
            demo = data['demo']
            if (not re.fullmatch(r'[A-Z0-9][A-Z0-9.-]{0,17}',symbol)
                    or not 0 < len(note) <= 1200 or type(demo) is not bool
                    or date.fromisoformat(day).isoformat() != day):
                raise ValueError('Invalid entry')
            fields = (symbol, day, note, int(demo))
            if op == 'add':
                db.execute('INSERT INTO notes(symbol,day,note,demo) VALUES(?,?,?,?)', fields)
        if op in ('edit', 'delete'):
            clause = ' WHERE id=? AND revision=?'
            params = (data['id'], data['revision'])
            if op == 'edit':
                sql = 'UPDATE notes SET symbol=?,day=?,note=?,demo=?,revision=revision+1'
                params = fields + params
            else:
                sql = 'DELETE FROM notes'
            if db.execute(sql+clause, params).rowcount != 1:
                raise ValueError('Stale revision')
        elif op not in ('list', 'add'):
            raise ValueError('Invalid operation')
        return [dict(row) for row in db.execute('SELECT * FROM notes ORDER BY day DESC,id DESC')]
