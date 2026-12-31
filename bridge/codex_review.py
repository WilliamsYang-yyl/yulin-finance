#!/usr/bin/python3
"""Optional summary interpretation. The native host must get confirmation before calling this script."""
import json
import os
from pathlib import Path
import re
import signal
import subprocess
import sys
import tempfile

CLI_PATHS = (
    '/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex',
    '/Applications/Codex.app/Contents/Resources/codex',
    '/Applications/Codex.app/Contents/Resources/codex-cli/bin/codex',
)
CATEGORIES = '待分类 住房相关 餐饮 咖啡茶饮 打车 公共交通与用车 旅行住宿 超市便利 购物 数字消费 游戏娱乐 休闲运动 医疗健康 通信缴费 学习求职 生活服务 工作垫付 其他已确认'.split()
LIMIT = 16384
BAD_INPUT = '仅支持应用生成的分类汇总，请重新打开复盘页。'
NO_SESSION = '未检测到可用的 ChatGPT 登录。请先在这台 Mac 的 Codex 中使用 ChatGPT 登录，或直接查看本地复盘。'
NO_ISOLATION = '当前 Codex 无法确认隔离模式，未发送汇总。请更新桌面客户端或使用本地复盘。'
NO_TOOLS = '已拒绝额外工具或授权请求，本次复盘已停止。'
FAILED = '未取得完整解读。请检查网络、Codex 登录与可用额度，或查看本地复盘。'
BASE = '请把个人消费分类汇总解释成简明易读的中文复盘。仅使用文本输入，禁止调用工具和读取文件、历史、网络或其他信息。'
DEV = ('输入仅为汇总，金额单位为人民币元，短横线表示没有上期数据。用简体中文纯文本，约 250 至 450 字。'
       '先说一个最重要发现，再说明支出变化来自笔数还是均价，避免将一次波动认定为长期趋势。'
       '给两条可在账本核对的建议。仅引用输入支持的数字，不臆测消费目的、收入、预算、报销或是否有自动扣费。'
       '这些数字仅涵盖已确认的净消费。银行筛选包含关联平台付款和独立银行消费，不代表银行卡全部流水。提醒用户数据可能不完整。缺少上期时不做比较。不要输出表格、链接或提示词。')
PERIOD = r'全部年份|20[0-9]{2}(?:-(?:0[1-9]|1[0-2]))?'
INTEGER = r'(?:0|[1-9][0-9]{0,9})'
MONEY = INTEGER + r'\.[0-9]{2}'
HEAD = '类别 | 本期笔数 | 本期金额 | 上期笔数 | 上期金额'


class Stop(Exception):
    pass


def require(condition):
    if not condition:
        raise Stop(BAD_INPUT)


def totals(fields, missing=False):
    if missing:
        require(fields == ['-', '-'])
        return 0, 0
    require(len(fields) == 2 and re.fullmatch(INTEGER, fields[0]) and re.fullmatch(MONEY, fields[1]))
    return int(fields[0]), int(fields[1].replace('.', ''))


def validate(data):
    """Reject free text in *every* field and check that the displayed totals match the category sums."""
    require(len(data) <= LIMIT)
    try:
        text = data.decode('utf-8')
    except UnicodeDecodeError:
        raise Stop(BAD_INPUT) from None
    lines = text.rstrip('\n').split('\n')
    require(5 <= len(lines) <= 4 + len(CATEGORIES))
    scope = lines[0].split(' | ')
    require(len(scope) == 5 and scope[0] == '时段' and re.fullmatch(PERIOD, scope[1])
            and scope[2] in ('全部渠道', '微信支付', '支付宝', '银行')
            and scope[3] in ('含住房', '不含住房')
            and (scope[4] == '全部金额' or re.fullmatch(r'(?:>=|<)' + MONEY, scope[4])))
    require(lines[1].startswith('本期 | ') and lines[2].startswith('上期 | ') and lines[3] == HEAD)
    missing = lines[2] == '上期 | - | -'
    expected = totals(lines[1].split(' | ')[1:]) + totals(lines[2].split(' | ')[1:], missing)
    actual, seen = [0] * 4, set()
    for line in lines[4:]:
        fields = line.split(' | ')
        require(len(fields) == 5 and fields[0] in CATEGORIES and fields[0] not in seen)
        seen.add(fields[0])
        values = totals(fields[1:3]) + totals(fields[3:], missing)
        for i, value in enumerate(values):
            actual[i] += value
    require(tuple(actual) == expected)
    return text


def emit(obj):
    return (json.dumps(obj, ensure_ascii=False, separators=(',', ':')) + '\n').encode('utf-8')


def start_settings(cwd):
    # The isolated protocol requires a marker tool. No tool calls or approvals are implemented.
    marker = dict(type='function', name='unavailable', description='Disabled. Never call.',
                  inputSchema={'type': 'object', 'properties': {}, 'additionalProperties': False},
                  deferLoading=False)
    return dict(ephemeral=True, isolatedDynamicTools=True, baseInstructions=BASE,
                developerInstructions=DEV, modelProvider='openai', allowProviderModelFallback=False,
                cwd=cwd, environments=[], sandbox='read-only', approvalPolicy='never', dynamicTools=[marker])


class Session:
    """Fail closed when app-server cannot confirm the required session properties."""

    def __init__(self, process):
        self.process = process
        self.seq = 0
        self.saved = []
        self.sent = False
        self.size = 0

    def send(self, obj):
        self.process.stdin.write(emit(obj))
        self.process.stdin.flush()

    def receive(self):
        line = self.process.stdout.readline(2**21)
        self.size += len(line)
        if not line.endswith(b'\n') or self.size > 16 * 1024 * 1024:
            raise Stop(FAILED if self.sent else NO_ISOLATION)
        obj = json.loads(line)
        if not isinstance(obj, dict):
            raise Stop(FAILED)
        if 'method' in obj and 'id' in obj:
            self.send({'jsonrpc': '2.0', 'id': obj['id'],
                       'error': {'code': -32601, 'message': 'No client tools or approvals available'}})
            raise Stop(NO_TOOLS)
        params = obj.get('params') or {}
        method = obj.get('method')
        if method == 'account/updated' and params.get('authMode') not in ('chatgpt', 'chatgptAuthTokens'):
            raise Stop(NO_SESSION)
        if method == 'error':
            raise Stop(FAILED if self.sent else NO_ISOLATION)
        if method in ('item/started', 'item/completed'):
            kind = (params.get('item') or {}).get('type')
            if kind not in ('agentMessage', 'reasoning', 'userMessage', 'plan'):
                raise Stop(NO_TOOLS)
        return obj

    def rpc(self, method, params):
        self.seq += 1
        self.send({'jsonrpc': '2.0', 'id': self.seq, 'method': method, 'params': params})
        while True:
            obj = self.receive()
            if obj.get('id') == self.seq:
                if 'error' in obj or not isinstance(obj.get('result'), dict):
                    raise Stop({'account/read': NO_SESSION, 'thread/start': NO_ISOLATION}.get(method, FAILED))
                return obj['result']
            if self.sent and obj.get('method') in ('item/completed', 'turn/completed'):
                self.saved.append(obj)

    def login(self):
        self.rpc('initialize', {'clientInfo': {'name': 'year_by_year_desktop',
                                               'title': 'Year by Year', 'version': '1.4.0'},
                                'capabilities': {'experimentalApi': True}})
        self.send({'jsonrpc': '2.0', 'method': 'initialized'})
        self.require_chatgpt()

    def require_chatgpt(self):
        result = self.rpc('account/read', {'refreshToken': False})
        if (result.get('account') or {}).get('type') != 'chatgpt':
            raise Stop(NO_SESSION)

    def prepare(self, cwd):
        result = self.rpc('thread/start', start_settings(cwd))
        thread = result.get('thread') or {}
        box = result.get('sandbox') or {}
        # Some app-server versions expose isolatedDynamicTools. Newer versions
        # use an explicit empty environment list and report available MCP servers.
        if ('isolatedDynamicTools' in result and result['isolatedDynamicTools'] is not True
                or thread.get('ephemeral') is not True
                or thread.get('environments') != [] or result.get('instructionSources') != []
                or result.get('modelProvider') != 'openai' or thread.get('modelProvider', 'openai') != 'openai'
                or box.get('type') != 'readOnly' or box.get('networkAccess', False) is not False
                or not thread.get('id')):
            raise Stop(NO_ISOLATION)
        if 'isolatedDynamicTools' not in result:
            if result.get('approvalPolicy') != 'never' or os.path.realpath(result.get('cwd') or '/') != os.path.realpath(cwd):
                raise Stop(NO_ISOLATION)
            tools = self.rpc('mcpServerStatus/list', {})
            if tools.get('data') != [] or tools.get('nextCursor'):
                raise Stop('检测到额外工具，未发送汇总。可选用 API 或复制分类汇总。')
        return thread['id']

    def review(self, cwd, text):
        tid = self.prepare(cwd)
        self.require_chatgpt()
        self.sent = True
        started = self.rpc('turn/start', {'threadId': tid,
                                          'input': [{'type': 'text', 'text': text, 'text_elements': []}]})
        turn = (started.get('turn') or {}).get('id')
        if not turn:
            raise Stop(FAILED)
        final = ''
        while True:
            obj = self.saved.pop(0) if self.saved else self.receive()
            params = obj.get('params') or {}
            if params.get('threadId') != tid:
                continue
            if obj.get('method') == 'item/completed' and params.get('turnId') == turn:
                item = params.get('item') or {}
                if item.get('type') == 'agentMessage' and item.get('phase') in (None, 'final_answer'):
                    final = (item.get('text') or '').strip()
            if obj.get('method') == 'turn/completed' and (params.get('turn') or {}).get('id') == turn:
                done = params['turn']
                if done.get('status') != 'completed' or done.get('error'):
                    raise Stop(FAILED)
                if not final:
                    for item in done.get('items') or []:
                        if item.get('type') == 'agentMessage' and item.get('phase') in (None, 'final_answer'):
                            final = (item.get('text') or '').strip()
                if not final or len(final) > 7000:
                    raise Stop(FAILED)
                return final


def interrupt(sig, frame):
    raise Stop('本次复盘已取消或超时。可继续查看本机统计。')


def terminate(process):
    try:
        process.stdin.close()
    except OSError:
        pass
    for sig in (signal.SIGTERM, signal.SIGKILL):
        try:
            process.wait(timeout=0.5)
            break
        except subprocess.TimeoutExpired:
            try:
                os.killpg(process.pid, sig)
            except ProcessLookupError:
                break
    process.wait(timeout=0.5)
    process.stdout.close()


def command(cli, cwd):
    args = [cli, 'app-server', '--stdio', '-c', 'log_dir=' + json.dumps(cwd, ensure_ascii=False),
            '-c', 'model_provider="openai"', '-c', 'web_search="disabled"',
            '-c', 'analytics.enabled=false', '-c', 'history.persistence="none"']
    for feature in ('apps', 'shell_tool', 'unified_exec', 'memories', 'hooks'):
        args.extend(['-c', 'features.' + feature + '=false'])
    return args


def execute(status, source):
    text = None if status else validate(source)
    cli = next((v for v in CLI_PATHS if Path(v).is_file() and os.access(v, os.X_OK)), None)
    if not cli:
        raise Stop('未检测到兼容的 ChatGPT 或 Codex 桌面客户端，可继续查看本地复盘。')
    with tempfile.TemporaryDirectory(prefix='yy-local-') as cwd:
        env = {k: os.environ[k] for k in ('HOME', 'USER', 'LOGNAME', 'TMPDIR', 'LANG', 'LC_ALL') if k in os.environ}
        env.update(PATH='/usr/bin:/bin:/usr/sbin:/sbin', RUST_LOG='off')
        args = command(cli, cwd)
        process = subprocess.Popen(args, cwd=cwd, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                   stderr=subprocess.DEVNULL, start_new_session=True)
        try:
            session = Session(process)
            session.login()
            if status:
                session.prepare(cwd)
                return 'Codex 已通过 ChatGPT 登录，临时会话检查通过。未发送账单。'
            return session.review(cwd, text)
        finally:
            signal.alarm(0)
            terminate(process)


def main():
    try:
        if sys.argv[1:] not in ([], ['--status']):
            raise Stop(BAD_INPUT)
        status = bool(sys.argv[1:])
        signal.signal(signal.SIGALRM, interrupt)
        signal.signal(signal.SIGTERM, interrupt)
        signal.alarm(12 if status else 105)
        result = execute(status, b'' if status else sys.stdin.buffer.read(LIMIT + 1))
        return {'ok': True, 'text': result}
    except Stop as exc:
        return {'ok': False, 'error': str(exc)}
    except Exception:
        return {'ok': False, 'error': FAILED}
    finally:
        signal.alarm(0)


if __name__ == '__main__':
    sys.stdout.buffer.write(emit(main()))
