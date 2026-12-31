#!/usr/bin/python3
"""Check the all-channel, non-housing net for one month via the bundled read-only MCP."""
import json
import re
import signal
import subprocess
import sys
from pathlib import Path

PROTOCOL = '2025-11-25'
TOOLS = ('ledger_status', 'monthly_spending')


class VerifyError(Exception):
    pass


def check(value, message='本地核验服务返回异常，未完成比对。'):
    if not value:
        raise VerifyError(message)


def integer(n):
    return type(n) is int and 0 <= n <= 9007199254740991


def deadline(signum, frame):
    raise TimeoutError


def verify():
    source = sys.stdin.buffer.read(4097)
    check(len(source) <= 4096, '核验参数过长。')
    data = json.loads(source)
    check(isinstance(data, dict) and set(data) == {'month', 'revision', 'net', 'count'}
          and isinstance(data['month'], str)
          and re.fullmatch(r'20[0-9]{2}-(0[1-9]|1[0-2])', data['month'])
          and all(integer(data[k]) for k in ('revision', 'count', 'net')),
          '请选择一个月份并等待账本保存后再核验。')
    server = Path(__file__).resolve().with_name('yulin_ledger.py')
    check(server.is_file() and not server.is_symlink(), '应用缺少本地核验组件，请重新安装完整版本。')
    process = subprocess.Popen([sys.executable, '-I', '-B', '-X', 'utf8', str(server)],
                               stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    request_id = 0

    def rpc(method, params, notify=False):
        nonlocal request_id
        request = {'jsonrpc': '2.0', 'method': method, 'params': params}
        if not notify:
            request_id += 1
            request['id'] = request_id
        process.stdin.write(json.dumps(request).encode('ascii') + b'\n')
        process.stdin.flush()
        if notify:
            return
        raw = process.stdout.readline(131072)
        check(raw.endswith(b'\n'))
        msg = json.loads(raw)
        check(msg.get('jsonrpc') == '2.0' and msg.get('id') == request_id and 'result' in msg)
        return msg['result']

    def call(name, **args):
        check(name in TOOLS)
        reply = rpc('tools/call', {'name': name, 'arguments': args})
        if reply.get('isError') is not False:
            text = reply.get('content', [{}])[0].get('text', '')
            if text.startswith('No ledger file'):
                raise VerifyError('未找到开源版账本，请确认已在当前用户下保存。')
            if text.startswith('This ledger has no committed'):
                raise VerifyError('账本尚未完成首次保存，请稍后重试。')
            if text.startswith('No transactions for'):
                raise VerifyError('开源版账本在该月没有流水，暂时无法核验。')
            raise VerifyError('无法读取开源版账本，请检查本地保存状态。')
        result = reply['structuredContent']
        check(result.get('origin') == 'app', '数据来源不符，未使用其他账本。')
        check(integer(result.get('revision')) and result['revision'] == data['revision'],
              '账本版本已变化，请等保存完成或重新打开应用后核验。')
        return result

    try:
        init = rpc('initialize', {'protocolVersion': PROTOCOL, 'capabilities': {},
                                  'clientInfo': {'name': 'yulin-local-verify', 'version': '1.0.0'}})
        check(init['protocolVersion'] == PROTOCOL and init['serverInfo']['name'] == 'yulin-readonly')
        rpc('notifications/initialized', {}, True)
        available = {t['name']: t['annotations'] for t in rpc('tools/list', {})['tools']}
        check(all(available[name].get('readOnlyHint') is True
                  and available[name].get('destructiveHint') is False for name in TOOLS))
        status = call('ledger_status')
        month = call('monthly_spending', month=data['month'])
        check(month['month'] == data['month'] and month['unit'] == 'cents' and month['currency'] == 'CNY')
        check(all(integer(c['records']) for c in status['channels'].values()))
        records = sum(c['records'] for c in status['channels'].values())
        count, net = month['net']['n'], month['net']['cents']
        check(integer(count) and integer(net) and records >= month['records'] >= count)
        check((count, net) == (data['count'], data['net']),
              '本月笔数或净消费与开源版账本不一致，请核对分类及保存状态。')
        return dict(ok=True, revision=status['revision'], count=count, net=net, records=records)
    finally:
        if process.poll() is None:
            process.kill()
        process.wait(timeout=1)
        process.stdin.close()
        process.stdout.close()


if __name__ == '__main__':
    signal.signal(signal.SIGALRM, deadline)
    signal.alarm(9)
    try:
        check(len(sys.argv) == 1, '核验服务不接受额外参数。')
        answer = verify()
    except VerifyError as e:
        answer = dict(ok=False, error=str(e))
    except (TimeoutError, subprocess.TimeoutExpired):
        answer = dict(ok=False, error='本地核验超时，请稍后重试。')
    except Exception:
        answer = dict(ok=False, error='未完成本地账本核验，请检查输入和应用版本。')
    finally:
        signal.alarm(0)
    sys.stdout.buffer.write((json.dumps(answer, ensure_ascii=False, separators=(',', ':')) + '\n').encode('utf-8'))
