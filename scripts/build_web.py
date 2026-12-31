"""Assemble the offline page from shipped assets only. Requires Python 3.9+."""
from base64 import b64encode
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / 'web'

def render():
    html = (WEB / 'template.html').read_text(encoding='utf-8').replace('这是源码模板。请运行 python3 scripts/build_web.py 后打开 dist/Year-by-Year.html。', '正在读取本地账本…')
    css = (WEB / 'styles.css').read_text(encoding='utf-8')
    def embed(m):
        data = (WEB / 'assets' / m.group(1)).read_bytes()
        return b64encode(data).decode('ascii')
    css = re.sub(r'%%(type-[1-5]\.ttf|mountain\.jpg)%%', embed, css)
    if '%%' in css:
        raise ValueError('Unresolved asset')
    for tag, body in [('STYLES',css),('NOTICES',(ROOT/'THIRD_PARTY_NOTICES.md').read_text(encoding='utf-8')),
                      ('ECHARTS',(WEB/'echarts.min.js').read_text(encoding='utf-8')),
                      ('APP',(WEB/'app.js').read_text(encoding='utf-8'))]:
        token = '<!--'+tag+'-->'
        if html.count(token)!=1 or '</script' in body.lower() or '</style' in body.lower():
            raise ValueError('Invalid inline content for '+tag)
        html = html.replace(token, body)
    return html.encode('utf-8')

if __name__ == '__main__':
    result = render()
    out = ROOT / 'dist' / 'Year-by-Year.html'
    out.parent.mkdir(exist_ok=True)
    out.write_bytes(result)
    print(out.name, len(result), 'bytes')
