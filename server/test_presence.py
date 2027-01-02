import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import tiku_sync_server as server


class PresenceTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        db = patch.object(server, "DB_PATH", str(Path(tmp.name) / "test.db"))
        db.start()
        self.addCleanup(db.stop)
        with patch.dict(server.os.environ, {"TIKU_ADMIN_USER": ""}):
            self.conn = server.get_conn()
            with patch.object(server, "get_conn", return_value=self.conn):
                server.init_db()
        self.addCleanup(self.conn.close)
        self.conn.execute("INSERT INTO users(id, username, password_hash, created_at) VALUES(1,'qa','test',1)")
        self.conn.executemany("INSERT INTO sessions VALUES (?,1,99999,1)", [('a',), ('b',)])

    def test_reading_away_resume_timeout(self):
        for t in range(1000, 1901, 30):
            row = server.record_presence(self.conn, 'a', 1, t == 1000, t)
        self.assertEqual((row["presence"], row["onlineDurationSec"]), ("away", 900))
        row = server.record_presence(self.conn, 'a', 1, True, 1901)
        self.assertEqual((row["presence"], row["onlineSince"]), ("online", 1000))
        self.assertEqual(server.presence_snapshot(self.conn, 1991)[1]["presence"], "offline")
        row = server.record_presence(self.conn, 'a', 1, True, 1992)
        self.assertEqual(row["onlineSince"], 1992)

    def test_overlap_logout_and_identity(self):
        self.assertIsNone(server.record_presence(self.conn, 'a', 2, True, 1000))
        server.record_presence(self.conn, 'a', 1, True, 1000)
        server.record_presence(self.conn, 'b', 1, True, 1050)
        server.revoke_sessions(self.conn, 1060, token_hash='a')
        self.assertEqual(server.presence_snapshot(self.conn, 1070)[1]["onlineDurationSec"], 70)
        server.revoke_sessions(self.conn, 1070, token_hash='b')
        row = server.presence_snapshot(self.conn, 1071)[1]
        self.assertEqual((row["presence"], row["lastOnlineDurationSec"]), ("offline", 70))

    def test_emoji_sequences(self):
        for text in ('\U0001f600', '\U0001f1e8\U0001f1f3', '1\ufe0f\u20e3', '\U0001f469\u200d\U0001f4bb'):
            self.assertTrue(server.has_emoji(text))
        self.assertFalse(server.has_emoji('1+2=3，θ≤π，x→0'))
