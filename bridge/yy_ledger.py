#!/usr/bin/python3
"""Optional stdio MCP service for the desktop edition. Fixed database, aggregate queries only."""
from contextlib import closing
from datetime import datetime
import json
from pathlib import Path
import re
import sqlite3
import sys

DB = Path.home() / 'Library/Application Support/YearByYearOpen/ledger.sqlite'
CATEGORIES = '待分类 住房相关 餐饮 咖啡茶饮 打车 公共交通与用车 旅行住宿 超市便利 购物 数字消费 游戏娱乐 休闲运动 医疗健康 通信缴费 学习求职 生活服务 工作垫付 其他已确认'.split()
SOURCES = {'wechat', 'alipay', 'bank'}
MONTH = {'type': 'string', 'pattern': r'^20[0-9]{2}-(0[1-9]|1[0-2])$'}
VERSIONS = ('2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05')


class QueryError(Exception):
    """Only predefined error messages may be returned to the client."""


def encode(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(',', ':'))


def tool(name, description, properties):
    return dict(name=name, description=description,
                annotations={'readOnlyHint': True, 'destructiveHint': False,
                             'idempotentHint': True, 'openWorldHint': False},
                inputSchema={'type': 'object', 'properties': properties,
                             'required': list(properties), 'additionalProperties': False})


TOOLS = [
    tool('ledger_status', 'Local version, counts and activity date ranges by channel.', {}),
    tool('monthly_spending', 'Monthly net in CNY cents. Excludes housing by default. '
         'Also returns a total including housing, and category and channel aggregates.', {'month': MONTH}),
    tool('category_pattern', 'One category for a month. Totals in CNY cents by channel, '
         'time of day and weekend activity.', {'month': MONTH, 'category': {'type': 'string', 'enum': CATEGORIES}})
]


def metrics(rows):
    return dict(n=len(rows), cents=sum(x[2] for x in rows), days=len({x[0][:10] for x in rows}))


def group(rows, index):
    return {k: metrics([r for r in rows if r[index] == k]) for k in sorted({r[index] for r in rows})}


def check_source(source):
    if source not in SOURCES:
        raise QueryError('Unexpected channel.')


def day(text):
    return datetime.strptime(text, '%Y-%m-%d').date().isoformat()


def report(name, args):
    spec = next((t for t in TOOLS if t['name'] == name), None)
    if not spec or type(args) is not dict or set(args) != set(spec['inputSchema']['required']):
        raise QueryError('Unknown tool or invalid arguments.')
    if 'month' in args and (not isinstance(args['month'], str)
                            or not re.fullmatch(MONTH['pattern'], args['month'])):
        raise QueryError('Use YYYY-MM.')
    if 'category' in args and args['category'] not in CATEGORIES:
        raise QueryError('Invalid category.')
    if DB.parent.is_symlink() or DB.is_symlink() or not DB.is_file():
        raise QueryError('No ledger file at the configured location.')
    with closing(sqlite3.connect(DB.as_uri() + '?mode=ro', uri=True, timeout=2.5)) as db:
        db.execute('PRAGMA query_only=ON')
        db.execute('PRAGMA trusted_schema=OFF')
        db.execute('PRAGMA temp_store=MEMORY')
        db.execute('BEGIN')
        rev = db.execute('SELECT rev FROM ledger WHERE id=1').fetchone()
        if not rev and name != 'ledger_status':
            raise QueryError('This ledger has no committed version yet.')
        out = dict(origin='app', revision=int(rev[0]) if rev else 0)
        if name == 'ledger_status':
            out['channels'] = {}
            for channel, n, first, last in db.execute(
                    'SELECT source,count(*),min(substr(time,1,10)),max(substr(time,1,10)) '
                    'FROM transactions GROUP BY source'):
                check_source(channel)
                out['channels'][channel] = dict(records=n, first=day(first), last=day(last))
            return out
        month = args['month']
        rows = list(db.execute('SELECT time,source,gross-refund,category,kind FROM transactions '
                               'WHERE time>=? AND time<? ORDER BY time', (month + '-01', month + '-32')))
    if not rows:
        raise QueryError('No transactions for this month.')
    for stamp, source, cents, category, kind in rows:
        check_source(source)
        if type(cents) is not int or type(kind) is not int:
            raise QueryError('Unexpected ledger structure.')
        if category == '不适用' and (kind not in (0, 1) or cents <= 0):
            continue
        if category not in CATEGORIES:
            raise QueryError('Unexpected ledger structure.')
    out.update(month=month, currency='CNY', unit='cents', records=len(rows))
    paid = [r for r in rows if r[4] in (0, 1) and r[2] > 0]
    if name == 'monthly_spending':
        v = [r for r in paid if r[3] != '住房相关']
        out.update(net=metrics(v), including_housing=metrics(paid), categories=group(v, 3), sources=group(v, 1))
    else:
        v = [r for r in paid if r[3] == args['category']]
        periods = {'05-12': range(5, 12), '12-18': range(12, 18),
                   '18-22': range(18, 22), '22-05': (22, 23, 0, 1, 2, 3, 4)}
        out.update(category=args['category'], total=metrics(v), sources=group(v, 1),
                   unknown_time=metrics([r for r in v if r[1] == 'bank']),
                   periods={k: metrics([r for r in v if r[1] != 'bank' and int(r[0][11:13]) in hours]) for k, hours in periods.items()},
                   weekend=metrics([r for r in v if datetime.fromisoformat(r[0][:10]).weekday() >= 5]))
    return out


def handle(q):
    if not isinstance(q, dict) or q.get('jsonrpc') != '2.0' or not isinstance(q.get('method'), str):
        return dict(jsonrpc='2.0', id=None, error=dict(code=-32600, message='Invalid request'))
    if 'id' not in q:
        return None
    method, params = q['method'], q.get('params', {})
    response = {'jsonrpc': '2.0', 'id': q['id']}
    if not isinstance(params, dict):
        response['error'] = dict(code=-32602, message='Invalid params')
    elif method == 'initialize':
        version = params.get('protocolVersion')
        response['result'] = dict(protocolVersion=version if version in VERSIONS else VERSIONS[0],
                                  capabilities={'tools': {'listChanged': False}},
                                  serverInfo={'name': 'yy-readonly', 'version': '1.4.0'})
    elif method == 'ping':
        response['result'] = {}
    elif method == 'tools/list':
        response['result'] = {'tools': TOOLS}
    elif method == 'tools/call':
        try:
            data = report(params.get('name'), params.get('arguments', {}))
            response['result'] = dict(content=[dict(type='text', text=encode(data))],
                                      structuredContent=data, isError=False)
        except (QueryError, ValueError, sqlite3.Error, OSError) as exc:
            reason = str(exc) if isinstance(exc, QueryError) else 'Local ledger is unavailable or incompatible.'
            response['result'] = dict(content=[dict(type='text', text=reason)], isError=True)
    else:
        response['error'] = dict(code=-32601, message='Method not found')
    return response


if __name__ == '__main__':
    if len(sys.argv) != 1:
        raise SystemExit('This service accepts no command-line options.')
    for line in sys.stdin.buffer:
        try:
            msg = handle(json.loads(line))
        except (UnicodeError, json.JSONDecodeError):
            msg = dict(jsonrpc='2.0', id=None, error=dict(code=-32700, message='Parse error'))
        except Exception:
            msg = dict(jsonrpc='2.0', id=None, error=dict(code=-32603, message='Local query failed'))
        if msg:
            print(encode(msg), flush=True)
