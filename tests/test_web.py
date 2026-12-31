"""浏览器回归测试。只在临时浏览器上下文中使用内存生成的虚构账单。

python3 tests/test_web.py                     # 分文件版
python3 tests/test_web.py path/to/build.html  # 单文件版
"""

import csv
import io
import json
from pathlib import Path
import shutil
import sys
from xml.sax.saxutils import escape
from zipfile import ZIP_DEFLATED, ZipFile

from playwright.sync_api import Error, expect, sync_playwright


INDEX = Path(__file__).resolve().parents[1] / "web" / "index.html"
KEY = "yulin-open-v1"
PAGES = (
    "yearly", "monthly", "category", "time", "insights", "transactions",
    "agent", "review", "audit", "settings", "home",
)


def wechat(amount="12.34"):
    """创建只含文本单元格的 XLSX。首行是说明，随后是表头和跨月交易。"""
    rows = [
        ["虚构数据，仅用于自动化测试"],
        ["交易时间", "交易类型", "交易对方", "商品", "收/支", "金额(元)", "当前状态", "交易单号"],
        ["2035-02-02 08:00:00", "商户消费", "虚构测试咖啡馆", "咖啡", "支出", amount, "支付成功", "TEST-PAY-A"],
        ["2035-01-02 08:00:00", "商户消费", "虚构测试食堂", "午饭", "支出", "8.00", "支付成功", "TEST-PAY-B"],
    ]
    ns = "http://schemas.openxmlformats.org/"
    main = ns + "spreadsheetml/2006/main"
    rel = ns + "officeDocument/2006/relationships"
    package = ns + "package/2006/"
    mime = "application/vnd.openxmlformats-officedocument.spreadsheetml."
    sheet = []
    for i, row in enumerate(rows, 1):
        cells = "".join(
            f'<c r="{col}{i}" t="inlineStr"><is><t>{escape(value)}</t></is></c>'
            for col, value in zip("ABCDEFGH", row)
        )
        sheet.append(f'<row r="{i}">{cells}</row>')
    data = io.BytesIO()
    with ZipFile(data, "w", ZIP_DEFLATED) as book:
        book.writestr("[Content_Types].xml",
                      f'<Types xmlns="{package}content-types">'
                      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
                      '<Default Extension="xml" ContentType="application/xml"/>'
                      f'<Override PartName="/xl/workbook.xml" ContentType="{mime}sheet.main+xml"/>'
                      f'<Override PartName="/xl/worksheets/sheet1.xml" ContentType="{mime}worksheet+xml"/></Types>')
        for file, kind, target in [
            ("_rels/.rels", "officeDocument", "xl/workbook.xml"),
            ("xl/_rels/workbook.xml.rels", "worksheet", "worksheets/sheet1.xml"),
        ]:
            book.writestr(file, f'<Relationships xmlns="{package}relationships">'
                          f'<Relationship Id="rId1" Type="{rel}/{kind}" Target="{target}"/></Relationships>')
        book.writestr("xl/workbook.xml", f'<workbook xmlns="{main}" xmlns:r="{rel}"><sheets>'
                      '<sheet name="虚构账单" sheetId="1" r:id="rId1"/></sheets></workbook>')
        book.writestr("xl/worksheets/sheet1.xml", f'<worksheet xmlns="{main}"><sheetData>'
                      + "".join(sheet) + "</sheetData></worksheet>")
    return {"name": "test.xlsx", "mimeType": mime + "sheet", "buffer": data.getvalue()}


def alipay():
    """支付单号刻意与另一个渠道相同，退款只应与本渠道的原单匹配。"""
    data = io.StringIO()
    csv.writer(data).writerows([
        ["交易时间", "交易分类", "交易对方", "商品说明", "收/支", "金额", "交易状态", "交易订单号", "原交易订单号"],
        ["2035-02-03 12:00:00", "餐饮美食", "虚构测试饭店", "套餐,午餐", "支出", "16.00", "交易成功", "TEST-PAY-A", ""],
        ["2035-02-04 12:00:00", "退款", "虚构测试饭店", "退款", "收入", "3.50", "退款成功", "TEST-REFUND", "TEST-PAY-A"],
    ])
    return {"name": "test.csv", "mimeType": "text/csv", "buffer": data.getvalue().encode("gb18030")}


def ledger(page):
    return page.evaluate("key => JSON.parse(localStorage.getItem(key))", KEY)


def visit(page, name):
    page.locator(f'[data-a="page"][data-v="{name}"]').first.click()
    expect(page.locator(f'.nav-item.active[data-v="{name}"]')).to_be_visible()


def run(browser, url):
    problems = []

    def open_empty():
        ctx = browser.new_context(offline=True, service_workers="block", viewport={"width": 1366, "height": 900})
        ctx.on("request", lambda r: problems.append("外部请求 " + r.url)
               if not r.url.startswith(("file:", "data:", "blob:")) else None)
        page = ctx.new_page()
        page.on("pageerror", lambda e: problems.append(str(e)))
        page.on("console", lambda msg: problems.append(msg.text) if msg.type == "error" else None)
        page.set_default_timeout(5000)
        # 截获复制结果，不读写实际剪贴板。
        page.add_init_script("""
            Object.defineProperty(navigator, "clipboard", {
                value: {writeText: async text => { window.copiedSummary = text; }}
            });
        """)
        page.goto(url)
        expect(page.locator(".welcome")).to_be_visible()
        empty = ledger(page)
        assert empty is None or (empty["adds"], empty["changes"], empty["rules"]) == ([], {}, [])
        return page

    page = open_empty()
    page.locator("#files").set_input_files([wechat(), alipay()])
    expect(page.locator(".welcome")).to_have_count(0)
    before = ledger(page)
    rows = before["adds"]
    assert len(rows) == len({r[6] for r in rows}) == 4
    assert len([r for r in rows if r[1] == 5]) == 1
    wx = next(r for r in rows if r[3] == 1234)
    ali = next(r for r in rows if r[3] == 1600)
    assert wx[4:6] == [0, 3] and ali[7] == "alipay" and ali[4:6] == [350, 2]
    assert "TEST-PAY" not in json.dumps(before)

    # 相同批次重复导入不改变净额。单号冲突时整批回退。
    page.locator("#files").set_input_files([wechat(), alipay()])
    expect(page.locator("body")).to_contain_text("跳过重复 4 笔")
    assert ledger(page) == before
    page.locator("#files").set_input_files(wechat("88.00"))
    expect(page.locator("body")).to_contain_text("本批未导入")
    assert ledger(page) == before

    for name in PAGES:
        visit(page, name)
        if name == "agent":
            page.locator('[data-a="copy"]').first.click()
            summary = page.evaluate("window.copiedSummary")
            assert "本期 | 2 | 24.84" in summary
            assert "虚构测试" not in summary and "TEST-PAY" not in summary
            assert all(row[6] not in summary for row in rows)
    visit(page, "transactions")
    page.locator(f'select[data-code="{wx[6]}"]').select_option("17")
    page.reload()
    edited = ledger(page)
    assert edited["changes"] == {wx[6]: 17}
    visit(page, "transactions")
    expect(page.locator(f'select[data-code="{wx[6]}"]')).to_have_value("17")
    visit(page, "settings")
    with page.expect_download() as download:
        page.locator('[data-a="backup"]').click()
    raw = download.value.path().read_bytes()
    assert json.loads(raw) == {"version": KEY, "db": edited}
    page.context.close()

    # 新会话不继承任何数据。显式确认才合并备份，撤销回到空账本。
    page = open_empty()
    page.locator("#files").set_input_files({"name": "test.json", "mimeType": "application/json", "buffer": raw})
    confirm = page.locator('[data-a="restore"]')
    expect(confirm).to_be_visible()
    assert not (ledger(page) or {}).get("adds")
    confirm.click()
    assert ledger(page) == edited
    visit(page, "settings")
    page.locator('[data-a="undo"]').click()
    expect(page.locator(".welcome")).to_be_visible()
    assert not ledger(page)["adds"]
    page.context.close()
    assert not problems, "\n".join(problems)


if __name__ == "__main__":
    path = Path(sys.argv[1]) if len(sys.argv) > 1 else INDEX
    with sync_playwright() as api:
        try:
            browser = api.chromium.launch(headless=True)
        except Error:
            chromium = shutil.which("chromium")
            if not chromium:
                raise
            browser = api.chromium.launch(executable_path=chromium, headless=True)
        try:
            run(browser, path.resolve(strict=True).as_uri())
        finally:
            browser.close()
    print(f"{path.name} 离线回归测试通过")
