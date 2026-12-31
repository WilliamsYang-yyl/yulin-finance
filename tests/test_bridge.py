"""Offline integration tests. Only synthetic data in temporary directories, no real Codex process."""
import importlib.util
import io
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

BRIDGE = Path(__file__).resolve().parents[1] / 'bridge'


def load_script(name):
    spec = importlib.util.spec_from_file_location(name, BRIDGE / (name + '.py'))
    script = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(script)
    return script


review = load_script('codex_review')
ledger = load_script('yulin_ledger')


class LedgerTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.home = Path(temp.name)
        self.db = self.home / 'Library/Application Support/YulinFinanceOpen/ledger.sqlite'
        self.db.parent.mkdir(parents=True)
        fake_path = mock.patch.object(ledger, 'DB', self.db)
        fake_path.start()
        self.addCleanup(fake_path.stop)
        self.request = {'month': '2032-06', 'net': 600, 'count': 2, 'revision': 1}

    def create(self):
        db = sqlite3.connect(self.db)
        try:
            db.executescript("""
                CREATE TABLE ledger(id INTEGER PRIMARY KEY, rev INTEGER, document TEXT);
                CREATE TABLE transactions(source TEXT, time TEXT, kind INTEGER, merchant TEXT,
                                          gross INTEGER, refund INTEGER, category TEXT);
                INSERT INTO ledger VALUES(1, 1, 'PRIVATE_TEST_VALUE');
            """)
            for i, (kind, paid, refund, cat) in enumerate([
                (0, 500, 0, '餐饮'), (1, 300, 200, '购物'), (0, 400, 400, '不适用'),
                (0, 900, 0, '住房相关'), (2, 5000, 0, '不适用')
            ]):
                db.execute('INSERT INTO transactions VALUES(?, ?, ?, ?, ?, ?, ?)',
                           ('wechat' if i % 2 else 'alipay', '2032-06-01 13:00:00', kind,
                            'SYNTHETIC_MERCHANT', paid, refund, cat))
            db.commit()
        finally:
            db.close()

    def verify(self, **extra):
        result = subprocess.run(
            [sys.executable, '-I', '-B', '-X', 'utf8', str(BRIDGE / 'verify_ledger.py')],
            input=json.dumps({**self.request, **extra}).encode(), timeout=12, capture_output=True,
            check=True, env={'HOME': str(self.home), 'PATH': os.defpath})
        self.assertFalse(result.stderr)
        return json.loads(result.stdout)

    def test_missing_database_stays_missing(self):
        self.assertFalse(self.verify()['ok'])
        self.assertFalse(self.db.exists())

    def test_refunds_housing_and_readonly(self):
        self.create()
        before = self.db.read_bytes()
        self.assertEqual(self.verify(), dict(ok=True, count=2, net=600, records=5, revision=1))
        for extra in [{'count': 3}, {'net': 1500}, {'month': '2032-13'}, {'revision': 2}, {'path': 'x'}]:
            self.assertFalse(self.verify(**extra)['ok'])
        self.assertEqual(self.db.read_bytes(), before)

    def test_no_names_no_arbitrary_arguments(self):
        self.create()
        for tool in ledger.TOOLS:
            args = {key: {'month': '2032-06', 'category': '购物'}[key] for key in tool['inputSchema']['required']}
            params = {'name': tool['name'], 'arguments': args}
            request = {'jsonrpc': '2.0', 'id': 1, 'method': 'tools/call', 'params': params}
            reply = ledger.handle(request)['result']
            self.assertFalse(reply['isError'])
            self.assertNotIn('SYNTHETIC_MERCHANT', str(reply))
            self.assertNotIn('PRIVATE_TEST_VALUE', str(reply))
            args['path'] = 'anything'
            self.assertTrue(ledger.handle(request)['result']['isError'])
        with self.assertRaises(ledger.QueryError):
            ledger.report('monthly_spending', {'month': 'invalid'})
        with self.assertRaises(ledger.QueryError):
            ledger.report('unavailable', {})

    def test_symlink_refused(self):
        self.create()
        other = self.db.rename(self.home / 'fake.sqlite')
        self.db.symlink_to(other)
        self.assertFalse(self.verify()['ok'])


class ReviewTest(unittest.TestCase):
    summary = '\n'.join([
        '时段 | 2032-06 | 全部渠道 | 不含住房 | 全部金额',
        '本期 | 2 | 6.00',
        '上期 | - | -',
        '类别 | 本期笔数 | 本期金额 | 上期笔数 | 上期金额',
        '餐饮 | 1 | 5.00 | - | -',
        '购物 | 1 | 1.00 | - | -'
    ])

    def test_only_fixed_summary(self):
        self.assertEqual(review.validate(self.summary.encode()), self.summary)
        previous = self.summary.replace('- | -', '0 | 0.00').replace('全部金额', '>=1.00')
        self.assertEqual(review.validate(previous.encode()), previous)
        with mock.patch.object(review.subprocess, 'Popen') as popen:
            for invalid in [self.summary.replace('时段', 'FREE_TEXT'),
                            self.summary.replace('购物', 'SYNTHETIC_MERCHANT'),
                            self.summary.replace('购物', '餐饮'),
                            self.summary.replace('6.00', '7.00'),
                            self.summary + '\nextra', self.summary.replace('2032-06', '2032-14')]:
                with self.assertRaises(review.Stop):
                    review.execute(False, invalid.encode())
            popen.assert_not_called()

    def session(self, replies):
        process = mock.Mock()
        process.stdin = io.BytesIO()
        process.stdout = io.BytesIO(b''.join(review.emit(r) for r in replies))
        return review.Session(process)

    def test_unsafe_session_or_tool_request_refused_before_turn(self):
        for packet in [{'id': 1, 'result': {'isolatedDynamicTools': False}},
                       {'id': 8, 'method': 'tools/call', 'params': {}}]:
            session = self.session([packet])
            with self.assertRaises(review.Stop):
                session.review('.', self.summary)
            self.assertNotIn(b'turn/start', session.process.stdin.getvalue())
            self.assertNotIn(self.summary.encode(), session.process.stdin.getvalue())

    def test_mock_round_trip(self):
        self.assertEqual(review.CATEGORIES, ledger.CATEGORIES)
        chat = {'account': {'type': 'chatgpt'}}
        settings = dict(thread=dict(id='test', ephemeral=True, environments=[]),
                        modelProvider='openai', instructionSources=[], isolatedDynamicTools=True,
                        sandbox={'type': 'readOnly', 'networkAccess': False})
        replies = [{'id': n, 'result': value} for n, value in enumerate([
            {}, chat, settings, chat, {'turn': {'id': 'mock'}}
        ], 1)]
        replies.append({'method': 'turn/completed', 'params': {
            'threadId': 'test', 'turn': {'id': 'mock', 'status': 'completed',
                                          'items': [{'type': 'agentMessage', 'text': 'Success'}]}}})
        session = self.session(replies)
        session.login()
        self.assertEqual(session.review('.', self.summary), 'Success')
        outgoing = [json.loads(line) for line in session.process.stdin.getvalue().splitlines()]
        self.assertEqual(outgoing[-1]['params']['input'][0]['text'], self.summary)


if __name__ == '__main__':
    unittest.main()
