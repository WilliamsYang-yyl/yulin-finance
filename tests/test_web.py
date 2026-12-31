"""Offline smoke test. The only transactions are generated in memory here."""
import csv
import io
import json
import os
from pathlib import Path
import sys

from playwright.sync_api import expect, sync_playwright


def bill(name, rows, encoding="utf-8"):
    stream = io.StringIO()
    csv.writer(stream).writerows(rows)
    return {"name": name + ".csv", "mimeType": "text/csv",
            "buffer": stream.getvalue().encode(encoding)}


def wechat(amount="12.34"):
    return bill("wx", [
        ["交易时间", "交易类型", "交易对方", "商品", "收/支", "金额(元)", "当前状态", "交易单号"],
        *[[f"2035-{m:02d}-02 08:00:00", "商户消费", "虚构测试咖啡馆", "咖啡",
           "支出", amount if m == 12 else f"{m}.00", "支付成功", f"TEST-PAY-{m}"]
          for m in range(9, 13)]
    ])


# A payment can share an order number with an unrelated payment on another platform.
ALIPAY = bill("ali", [
    ["交易时间", "交易分类", "交易对方", "商品说明", "收/支", "金额", "交易状态",
     "交易订单号", "原交易订单号", "支付方式"],
    ["2035-12-03 12:00:00", "餐饮美食", "虚构测试饭店", "套餐,午餐", "支出",
     "16.00", "交易成功", "TEST-PAY-12", "", "测试银行储蓄卡(1234)"],
    ["2035-12-04 12:00:00", "退款", "虚构测试饭店", "部分退款", "收入",
     "3.50", "退回成功", "TEST-RETURN", "TEST-PAY-12", "测试银行储蓄卡(1234)"]
], "gb18030")

BANK = bill("bank", [
    ["交易日期", "交易金额", "摘要", "交易对方", "银行流水号"],
    ["2035-12-03", "-16.00", "快捷消费", "虚构测试饭店", "TEST-OUT"],
    ["2035-12-04", "+3.50", "消费退款", "虚构测试饭店", "TEST-IN"]
])


def backup(page):
    page.locator(".yy-mast .yy-settings").click()
    with page.expect_download() as event:
        page.locator('[data-a="backup"]').click()
    return json.loads(event.value.path().read_text(encoding="utf-8"))["db"]


def upload(page, files):
    page.locator(".yy-mast .yy-upload").click()
    page.locator("#files").set_input_files(files)


def run(browser, url):
    failures = []
    context = browser.new_context(offline=True, service_workers="block", locale="zh-CN",
                                  reduced_motion="reduce", timezone_id="Asia/Shanghai")
    context.on("request", lambda r: failures.append("unexpected request")
               if not r.url.startswith(("file:", "data:", "blob:")) else None)
    page = context.new_page()
    page.on("pageerror", lambda e: failures.append(str(e)))
    page.set_default_timeout(8000)
    page.goto(url)
    empty = backup(page)
    for key in ("adds", "rules", "changes", "refundLinks"):
        assert not empty.get(key), key
    assert not any(empty["bank"].get(k) for k in
                   ("list", "accounts", "proof", "actions", "origins", "route"))

    upload(page, [wechat(), ALIPAY])
    expect(page.locator("body")).to_contain_text("新增 6 笔")
    before = backup(page)
    assert len(before["adds"]) == len({row[6] for row in before["adds"]}) == 6
    assert "TEST-PAY" not in json.dumps(before)
    upload(page, [wechat(), ALIPAY])
    expect(page.locator("body")).to_contain_text("跳过重复 6 笔")
    assert backup(page) == before
    upload(page, wechat("88.00"))
    expect(page.locator("body")).to_contain_text("本批未导入")
    assert backup(page) == before

    # Bank copies of a payment and its partial refund must not count twice.
    for attempt in range(2):
        upload(page, BANK)
        page.locator("#siName").fill("测试银行")
        page.locator("#siLast").fill("1234")
        page.locator('#sheetForm button[type="submit"]').click()
        if attempt == 0:
            expect(page.locator(".bkNotice")).to_contain_text("平台已有 2 笔")
            page.locator('[data-a="bkAdopt"]').click()
        else:
            expect(page.locator(".bkNotice")).to_contain_text("跳过重复 2 笔")
    assert len(backup(page)["bank"]["list"]) == 2
    page.reload()
    html = page.locator("html")
    expect(html).to_have_attribute("data-page", "monthly")
    for mode in "ACDB":
        page.locator(f'.yy-mast [data-yy-theme="{mode}"]').click()
        expect(html).to_have_attribute("data-theme", mode)
        expect(page.locator(".yy-amount")).to_have_text("24.84")

    page.locator('.yy-mast [data-v="agent"]').click()
    columns = page.locator(".ylColumn")
    expect(columns.locator("strong")).to_have_text(["9.00", "10.00", "11.00", "24.84"])
    columns.nth(1).click()
    expect(page.locator(".ylColumn.active strong")).to_have_text("10.00")
    page.reload()
    expect(html).to_have_attribute("data-theme", "B")
    expect(html).to_have_attribute("data-page", "monthly")
    expect(page.locator(".yy-amount")).to_have_text("24.84")
    context.close()
    assert not failures, failures


if __name__ == "__main__":
    default = Path(__file__).resolve().parents[1] / "dist" / "Year-by-Year.html"
    path = Path(sys.argv[1]) if len(sys.argv) > 1 else default
    with sync_playwright() as toolkit:
        chromium = toolkit.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"),
                                           chromium_sandbox=True, headless=True)
        try:
            run(chromium, path.resolve(strict=True).as_uri())
        finally:
            chromium.close()
    print("PASS empty book, import, conflict, duplicate, refund, history, theme, reload")
