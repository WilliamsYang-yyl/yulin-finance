import Cocoa
import WebKit
import UniformTypeIdentifiers

@MainActor
final class Desktop: NSObject, NSApplicationDelegate, NSWindowDelegate,
                     WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    private let writer = DispatchQueue(label: "org.yulinfinance.opensource.sqlite")
    private var ledger: LedgerStore!
    private var window: NSWindow!
    private var web: WKWebView!
    private var page: URL!
    private var revision = 0
    private var saving = false
    private var restoring = false
    private var checkingQuit = false
    private var operations = Set<String>()

    func applicationDidFinishLaunching(_ notification: Notification) {
        do {
            guard let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first,
                  let resources = Bundle.main.resourceURL else {
                throw LedgerError("找不到应用目录。")
            }
            page = resources.appendingPathComponent("web/index.html").standardizedFileURL
            guard FileManager.default.isReadableFile(atPath: page.path) else {
                throw LedgerError("缺少界面文件，请重新构建应用。")
            }
            ledger = try LedgerStore(home: support.resolvingSymlinksInPath()
                .appendingPathComponent("YulinFinanceOpen", isDirectory: true))
            window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1200, height: 790),
                              styleMask: [.titled, .resizable, .closable, .miniaturizable],
                              backing: .buffered, defer: false)
            window.title = "Yulin Finance"
            window.minSize = NSSize(width: 850, height: 570)
            window.isReleasedWhenClosed = false
            window.delegate = self
            window.center()
            makeMenus()
            try loadLedger(ledger.snapshot())
            window.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps: true)
        } catch {
            notice("无法打开 Yulin Finance", (error as? LedgerError)?.message ?? "请检查应用文件和本地账本目录的权限。")
            NSApp.terminate(nil)
        }
    }

    private func makeMenus() {
        let bar = NSMenu()
        func submenu(_ title: String) -> NSMenu {
            let root = NSMenuItem()
            let menu = NSMenu(title: title)
            bar.addItem(root)
            root.submenu = menu
            return menu
        }
        let app = submenu("Yulin Finance")
        app.addItem(withTitle: "关于 Yulin Finance", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        app.addItem(.separator())
        app.addItem(withTitle: "隐藏 Yulin Finance", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        app.addItem(withTitle: "退出 Yulin Finance", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let file = submenu("账本")
        file.addItem(withTitle: "打开本地账本文件夹", action: #selector(reveal), keyEquivalent: "").target = self
        file.addItem(withTitle: "从自动备份恢复…", action: #selector(restore), keyEquivalent: "").target = self
        file.addItem(.separator())
        file.addItem(withTitle: "关闭窗口", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        let edit = submenu("编辑")
        for (title, action, key) in [("撤销", "undo:", "z"), ("重做", "redo:", "Z"),
                                     ("剪切", "cut:", "x"), ("复制", "copy:", "c"),
                                     ("粘贴", "paste:", "v"), ("全选", "selectAll:", "a")] {
            edit.addItem(withTitle: title, action: NSSelectorFromString(action), keyEquivalent: key)
        }
        let windows = submenu("窗口")
        windows.addItem(withTitle: "最小化", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        windows.addItem(withTitle: "缩放", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        NSApp.mainMenu = bar
        NSApp.windowsMenu = windows
    }

    private func notice(_ title: String, _ detail: String) {
        let alert = NSAlert()
        alert.messageText = title
        alert.informativeText = detail
        alert.addButton(withTitle: "确定")
        alert.runModal()
    }

    private func loadLedger(_ snapshot: JSONObject) throws {
        let base64 = try JSONSerialization.data(withJSONObject: snapshot).base64EncodedString()
        // Only ASCII base64 is embedded, never merchant or memo text as JavaScript.
        let script = """
        window.__YULIN__ = JSON.parse(new TextDecoder().decode(
            Uint8Array.from(atob('\(base64)'), c => c.charCodeAt(0))));
        """
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.addUserScript(
            WKUserScript(source: script, injectionTime: .atDocumentStart, forMainFrameOnly: true)
        )
        config.userContentController.add(self, name: "ledger")
        web?.configuration.userContentController.removeScriptMessageHandler(forName: "ledger")
        revision = snapshot["rev"] as? Int ?? 0
        web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.uiDelegate = self
        window.contentView = web
        web.loadFileURL(page, allowingReadAccessTo: page.deletingLastPathComponent())
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let local = action.targetFrame?.isMainFrame == true && action.request.url?.standardizedFileURL == page
        decisionHandler(local && action.navigationType == .other ? .allow : .cancel)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        guard webView === web else { return }
        notice("界面进程已停止", "请退出并重新打开应用以读取最近一次保存的账本。")
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        guard frame.isMainFrame, webView === web else { completionHandler(nil); return }
        let panel = NSOpenPanel()
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.beginSheetModal(for: window) { response in
            completionHandler(response == .OK ? panel.urls : nil)
        }
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        notice("Yulin Finance", message)
        completionHandler()
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = NSAlert()
        alert.messageText = "Yulin Finance"
        alert.informativeText = message
        alert.addButton(withTitle: "取消")
        alert.addButton(withTitle: "确定")
        completionHandler(alert.runModal() == .alertSecondButtonReturn)
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String,
                 defaultText: String?, initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping (String?) -> Void) {
        let alert = NSAlert()
        alert.messageText = prompt
        let input = NSTextField(frame: NSRect(x: 0, y: 0, width: 320, height: 26))
        input.stringValue = defaultText ?? ""
        alert.accessoryView = input
        alert.addButton(withTitle: "确定")
        alert.addButton(withTitle: "取消")
        alert.window.initialFirstResponder = input
        completionHandler(alert.runModal() == .alertFirstButtonReturn ? input.stringValue : nil)
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "ledger", message.webView === web, message.frameInfo.isMainFrame,
              web.url?.standardizedFileURL == page,
              let body = message.body as? JSONObject, let action = body["action"] as? String else { return }
        switch action {
        case "save":
            save(body)
        case "download":
            if let name = body["name"] as? String, let text = body["text"] as? String {
                download(name, text: text)
            }
        case "copy":
            if let text = body["text"] as? String {
                NSPasteboard.general.clearContents()
                NSPasteboard.general.setString(text, forType: .string)
            }
        default:
            if let op = LocalOperation(rawValue: action), let ticket = body["ticket"] as? Int {
                local(op, ticket: ticket, body: body)
            }
        }
    }

    private func saved(_ reply: JSONObject) {
        if let rev = reply["rev"] as? Int { revision = rev }
        web.callAsyncJavaScript("window.yulinSaved(result)", arguments: ["result": reply], in: nil, in: .page) { _ in }
    }

    private func save(_ body: JSONObject) {
        guard !saving && !restoring else {
            saved(["ok": false, "error": "正在写入账本，请稍后重试。"])
            return
        }
        saving = true
        let store = ledger!
        writer.async {
            let result: JSONObject
            do { result = try store.save(body) } catch {
                result = ["ok": false, "error": (error as? LedgerError)?.message ?? "无法保存账本。"]
            }
            DispatchQueue.main.async {
                self.saving = false
                self.saved(result)
            }
        }
    }

    private func download(_ name: String, text: String) {
        let filename = (name as NSString).lastPathComponent
        let ext = (filename as NSString).pathExtension.lowercased()
        guard ["json", "csv", "md", "txt"].contains(ext) else {
            notice("无法导出", "请选择 JSON、CSV、Markdown 或 TXT 格式。")
            return
        }
        let panel = NSSavePanel()
        panel.nameFieldStringValue = filename
        if let type = UTType(filenameExtension: ext) { panel.allowedContentTypes = [type] }
        panel.beginSheetModal(for: window) { result in
            guard result == .OK, let url = panel.url else { return }
            do { try Data(text.utf8).write(to: url, options: .atomic) }
            catch { self.notice("导出失败", "请检查目标目录和磁盘空间。") }
        }
    }

    private func local(_ op: LocalOperation, ticket: Int, body: JSONObject) {
        func finish(_ value: JSONObject) {
            web.callAsyncJavaScript("window.yulinLocalDone(op,ticket,result)",
                arguments: ["op": op.rawValue, "ticket": ticket, "result": value], in: nil, in: .page) { _ in }
        }
        guard !restoring, operations.insert(op.rawValue).inserted else {
            finish(["ok": false, "error": "已有任务在运行，请稍后再试。"])
            return
        }
        func complete(_ value: JSONObject) {
            operations.remove(op.rawValue)
            finish(value)
        }
        do {
            guard let data = try LocalBridge.input(op, body) else {
                complete(["ok": false, "cancelled": true])
                return
            }
            DispatchQueue.global(qos: .userInitiated).async {
                let result: JSONObject
                do { result = try LocalBridge.run(op, input: data) } catch {
                    result = ["ok": false, "error": (error as? LedgerError)?.message ?? "本地组件执行失败。"]
                }
                DispatchQueue.main.async { complete(result) }
            }
        } catch {
            complete(["ok": false, "error": (error as? LedgerError)?.message ?? "请求参数无效。"])
        }
    }

    @objc private func reveal() { NSWorkspace.shared.open(ledger.home) }

    private func canClose(_ callback: @escaping (Bool) -> Void) {
        web.evaluateJavaScript("typeof window.yulinCanClose === 'function' ? !!window.yulinCanClose() : true") { value, error in
            callback(error == nil && value as? Bool == true && !self.saving)
        }
    }

    @objc private func restore() {
        guard !saving, !restoring, operations.isEmpty else {
            notice("暂时无法恢复", "请等当前任务完成。")
            return
        }
        guard let files = try? ledger.backupFiles(), !files.isEmpty else {
            notice("还没有自动备份", "每次保存后，本机会保留最近八个版本。")
            return
        }
        let alert = NSAlert()
        alert.messageText = "恢复自动备份"
        alert.informativeText = "当前账本将替换为所选版本的记录和分类规则。请先导出重要数据。"
        let menu = NSPopUpButton(frame: NSRect(x: 0, y: 0, width: 390, height: 26))
        let formatter = DateFormatter()
        formatter.dateFormat = "yyyy-MM-dd HH:mm:ss"
        for file in files {
            let modified = try? file.resourceValues(forKeys: [.contentModificationDateKey])
            let date = modified?.contentModificationDate.map { formatter.string(from: $0) } ?? ""
            menu.addItem(withTitle: date + "  ·  " + file.lastPathComponent)
        }
        alert.accessoryView = menu
        alert.addButton(withTitle: "取消")
        alert.addButton(withTitle: "恢复所选版本")
        guard alert.runModal() == .alertSecondButtonReturn, files.indices.contains(menu.indexOfSelectedItem) else { return }
        let file = files[menu.indexOfSelectedItem]
        canClose { ready in
            guard ready, !self.restoring, self.operations.isEmpty else {
                self.notice("暂时无法恢复", "请先保存修改或等待当前任务完成。")
                return
            }
            self.restoring = true
            defer { self.restoring = false }
            do {
                let reply = try self.ledger.restore(file, expectedRevision: self.revision)
                try self.loadLedger(self.ledger.snapshot())
                if let warning = reply["warning"] as? String { self.notice("已恢复", warning) }
            } catch {
                self.notice("恢复失败", (error as? LedgerError)?.message ?? "无法读取备份，请检查文件。")
            }
        }
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        NSApp.terminate(nil)
        return false
    }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        if web == nil { return .terminateNow }
        guard !saving, !restoring, !checkingQuit else {
            NSSound.beep()
            return .terminateCancel
        }
        checkingQuit = true
        canClose { ready in
            var quit = ready
            if !ready && !self.saving {
                let alert = NSAlert()
                alert.messageText = "可能存在未保存的更改"
                alert.informativeText = "请返回账本检查保存状态。若现在退出，未保存的修改将丢失。"
                alert.addButton(withTitle: "返回账本")
                alert.addButton(withTitle: "放弃未保存的修改并退出")
                quit = alert.runModal() == .alertSecondButtonReturn
            }
            self.checkingQuit = false
            sender.reply(toApplicationShouldTerminate: quit && !self.saving)
        }
        return .terminateLater
    }
}

umask(0o077)
signal(SIGPIPE, SIG_IGN)
#if YULIN_SELF_TEST
if CommandLine.arguments.contains("--self-test") {
    do {
        try ledgerSelfTest()
        print("Yulin Finance SQLite self-test passed")
        exit(0)
    } catch {
        fputs("Yulin Finance SQLite self-test failed\n", stderr)
        exit(1)
    }
}
exit(1)
#else
// The executable enters AppKit on the main thread.
MainActor.assumeIsolated {
    let application = NSApplication.shared
    let delegate = Desktop()
    application.setActivationPolicy(.regular)
    application.delegate = delegate
    withExtendedLifetime(delegate) { application.run() }
}
#endif
