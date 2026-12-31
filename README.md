<img src="web/icon.svg" alt="蓝色钱包" width="64" height="64">

# Yulin 账单

把微信和支付宝账单拖进来，用本机上的交易记录回答三个问题。这个月花了多少？哪一类涨得最多？是买得更频繁，还是每次花得更多？

开源版第一次启动是空账本。无需注册、配置服务器或填写 API 密钥。账单解析、商户分类、图表和基础复盘在本机完成。

## 下载 v1.0.0

[离线单文件版](https://github.com/WilliamsYang-yyl/yulin-finance/releases/download/v1.0.0/Yulin-Finance-Open.html) · [macOS 版（Apple 芯片）](https://github.com/WilliamsYang-yyl/yulin-finance/releases/download/v1.0.0/Yulin-Finance-macOS-arm64.zip) · [发布说明与校验值](https://github.com/WilliamsYang-yyl/yulin-finance/releases/tag/v1.0.0)

初次使用推荐下载离线单文件版，用电脑浏览器打开。Mac 压缩包适用于 Apple 芯片和 macOS 13 或更高版本，仅有临时签名，未做 Apple 公证。若系统拦截，请使用离线版或从源码自行构建。

## 开始使用

| 方式 | 怎么打开 | 在哪里保存 |
| --- | --- | --- |
| 单文件版 | 下载已有的 `Yulin-Finance-Open.html`，用新版 Chrome 或 Edge 打开。也可以在项目根目录运行 `python3 scripts/build_web.py` 生成 | 当前浏览器的本地存储 |
| 源码预览 | 保留整个 `web/` 目录，打开 `web/index.html`。如浏览器限制本地资源，请用单文件版 | 当前浏览器的本地存储 |
| macOS | 在 Mac 上运行下方构建命令，打开生成的应用 | 当前用户的 SQLite 数据库，另保留最近 8 份自动备份 |

**浏览器里移动文件、更换浏览器或清理网站数据都可能让记录不可见。** 请定期在「设置 → 备份与恢复」导出完整 JSON，尤其是在升级、更换设备或清理磁盘之前。无痕窗口退出后可能清除数据。网页与 Mac 应用不会自动同步。

### 第一次导入

1. 分别从微信支付和支付宝的账单服务导出个人对账明细，收到文件后先在本地解压。支持微信 XLSX 或 CSV、支付宝 CSV，不支持加密压缩包、银行流水和 PDF。
2. 拖入一份或多份账单。程序用渠道和订单指纹去重。存在冲突时整批取消。大文件建议按月分批，单份账单最多 32 MB。
3. 进入「待分类」处理无法判断的记录。同名商户可以批量确认，勾选「记住」只影响同名且还未自动归类的记录。匿名收款和扫码支付不会按金额猜测用途。手动修改优先。
4. 「账单核对」展示从支出到净消费的计算过程。「智能分析」可比较上期、观察小额累积、暂时剔除某一类再比较。没有可比时段或渠道不一致时，页面会提示数据不足。
5. 换设备时单独导入本版的完整 JSON，先看冲突提示再确认合并。交易列表导出的 CSV 只用于查看，不能恢复整个账本。撤销仅保留当前会话最近 20 次操作。

## 统计口径

- 默认净消费为商户与扫码付款扣除原单退款，并排除住房。可打开「含住房」。转账、红包、还款、中性交易和收入另列。
- 关联退款按原付款日冲减。独立退款记录按到账日展示，未能匹配原单的退款不会按相似金额推断。重复导入可更新退款状态。
- 分类由通用关键词和平台类别推断，可能出错。只有已导入的数据参与计算。首末交易日期不代表账单完整覆盖了整个时段，日均按对应月份的自然日计算。请核对跨月、部分月份和不同渠道覆盖范围。
- 金额以人民币分保存。订单指纹用于去重，不能视为匿名化。商户简称、时间、金额、分类、指纹及修正记录均可能识别个人。

## 在 Mac 上构建

需要 macOS 13 或更高版本和 Xcode Command Line Tools（Swift 5.9 或更高版本）。缺少工具时先运行 `xcode-select --install`。在解压后的项目根目录运行以下命令，或双击 `macOS/Build.command`。

```bash
bash macOS/build.sh
```

构建脚本先在临时目录自检 SQLite，再为当前 Mac 架构编译应用，输出 `dist/Yulin Finance.app`。已有同名产物时请先移走旧产物。构建仅做本机临时签名，未做开发者签名或 Apple 公证。分发前请自行实机验证。若系统不支持 XLSX 解压，可先用新版浏览器导入再通过完整 JSON 恢复。

应用在 `~/Library/Application Support/YulinFinanceOpen/` 创建 `ledger.sqlite` 与 `Backups/`。菜单「账本」可查看该目录或恢复自动备份。恢复会替换当前账本，建议先导出当前版本。应用不扫描其他软件目录，也不会自动导入外部数据。

## 隐私和可选功能

默认不连接云端。网页资源均随包提供，不使用远程脚本、字体或统计服务。本地文件和备份没有额外加密。请使用个人设备，避免在共享浏览器、公共托管域名中导入账单。不要把原始文件、备份、应用数据目录或带有真实记录的截图放进仓库、Issue 或公开附件。

- **本地分析** 使用确定性统计和关键词查询。「复制汇总」把时段、筛选条件、分类、笔数和金额放入剪贴板。它不会自动发送。请注意跨设备剪贴板同步。
- **Codex 解读** 是 Mac 端实验功能，需要与本项目兼容的 ChatGPT 或 Codex 桌面客户端、已登录的 Codex CLI 和系统 Python 3。检测连接不发送账本。点「预览并解读」后会展示即将发送的分类汇总，确认才会通过 Codex 交给 OpenAI 并消耗用量。汇总不含商户名、单号或逐笔明细，稀疏分类仍可能暴露个人消费。若客户端无法确认隔离条件，会停止在线解读。本机分析可以独立使用。
- **本机核验与 MCP** 在 Mac 的单月、全部渠道、全部金额且不含住房视图下，用只读程序复核数据库记录数与净额。可选的标准输入输出服务入口为 `python3 -I -B -X utf8 bridge/yulin_ledger.py`。只提供 `ledger_status`、`monthly_spending`、`category_pattern`。无需配置外部客户端。自行接入客户端即允许该客户端读取汇总和活动时段，请仅连接可信客户端。

## 开发与分发

网页部分直接使用 HTML、CSS 和 JavaScript。`web/core.js` 处理文件解析与对账，`web/app.js` 管理视图和本地状态。`macOS/` 提供 Swift、WKWebView 和 SQLite 外壳，`bridge/` 提供可选的 Python 组件。测试仅用虚构样本和临时目录。

在项目根目录使用 Python 3.9 或更高版本运行下列命令。浏览器测试额外需要 Playwright 与 Chromium，安装测试工具时需要联网。

```bash
python3 -B scripts/release.py --check
python3 -B tests/test_bridge.py -v
python3 -B scripts/build_web.py
python3 -m pip install playwright
python3 -m playwright install chromium
python3 -B tests/test_web.py
python3 -B tests/test_web.py dist/Yulin-Finance-Open.html
python3 -B scripts/release.py
```

再次构建前请先移走 `dist/` 内的同名文件。也可在 GitHub Actions 里手动运行 **Check and build**，分别生成网页、源码包与运行器对应架构的 Mac 测试产物。工作流不创建 Release，不要求账单或个人凭证。

仓库按文件名列出可提交和打包的文件。新增公开文件时同时检查 `.gitignore`、`scripts/release.py` 和测试。发布前应检查暂存差异和完整历史，自动扫描无法识别所有手写隐私信息。请勿直接递归压缩工作目录。

## 许可与致谢

项目原创部分使用 MIT 许可。界面布局与样式基于 dtsola 的开源作品改编，图标使用 Lucide，图表使用 Apache ECharts 5.6.0。相关许可和声明见 [LICENSE](LICENSE) 与 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
