import Cocoa
import Darwin

enum LocalOperation: String {
    case verify = "verifyLedger", status = "codexStatus", review = "codexReview"
}

/// Only fixed, bundled programs can run. Data travels over pipes and never appears
/// in the process arguments, shell history, environment or diagnostic messages.
enum LocalBridge {
    @MainActor
    static func approve(_ summary: String) -> Bool {
        let alert = NSAlert()
        alert.messageText = "将这份汇总发送给 OpenAI？"
        alert.informativeText = "确认后，应用会使用本机已登录的 Codex 发送下方完整文本并消耗 Codex 用量。类别名称也可能包含个人信息，请先检查。"
        alert.addButton(withTitle: "取消")
        alert.addButton(withTitle: "发送并分析")
        let scroll = NSScrollView(frame: NSRect(x: 0, y: 0, width: 480, height: 300))
        scroll.hasVerticalScroller = true
        scroll.borderType = .bezelBorder
        let preview = NSTextView(frame: NSRect(origin: .zero, size: scroll.contentSize))
        preview.isEditable = false
        preview.isRichText = false
        preview.isVerticallyResizable = true
        preview.isHorizontallyResizable = false
        preview.autoresizingMask = [.width]
        preview.textContainer?.widthTracksTextView = true
        preview.textContainerInset = NSSize(width: 8, height: 8)
        preview.font = NSFont.monospacedSystemFont(ofSize: 12, weight: .regular)
        preview.string = summary
        scroll.documentView = preview
        alert.accessoryView = scroll
        return alert.runModal() == .alertSecondButtonReturn
    }

    @MainActor
    static func input(_ op: LocalOperation, _ message: JSONObject) throws -> Data? {
        switch op {
        case .status:
            return Data()
        case .verify:
            guard let p = message["params"] as? JSONObject, let month = p["month"] as? String,
                  month.range(of: #"^[0-9]{4}-(0[1-9]|1[0-2])$"#, options: .regularExpression) != nil,
                  let rev = p["revision"] as? Int, let net = p["net"] as? Int,
                  let count = p["count"] as? Int, rev >= 0, count >= 0 else {
                throw LedgerError("校验参数无效。")
            }
            let params: JSONObject = ["month": month, "revision": rev, "net": net, "count": count]
            return try JSONSerialization.data(withJSONObject: params)
        case .review:
            guard let summary = message["summary"] as? String,
                  summary.utf8.count <= 16_384, summary.contains("类别 | 本期笔数"),
                  !summary.contains("\u{0}") else {
                throw LedgerError("汇总格式不正确或内容过长，请精简类别后重试。")
            }
            return approve(summary) ? Data(summary.utf8) : nil
        }
    }

    // This method runs on a worker queue. Drain stdout concurrently with writing stdin.
    private final class Reader {
        var data = Data()
        func drain(_ pipe: Pipe) {
            let file = pipe.fileHandleForReading
            defer { try? file.close() }
            while let chunk = try? file.read(upToCount: 8192), !chunk.isEmpty {
                if data.count < 262_144 { data.append(chunk) }
            }
        }
    }

    static func run(_ op: LocalOperation, input: Data) throws -> JSONObject {
        guard let root = Bundle.main.resourceURL else { throw LedgerError("找不到应用资源。") }
        let script = root.appendingPathComponent(op == .verify ? "verify_ledger.py" : "codex_review.py")
        let child = Process()
        child.executableURL = URL(fileURLWithPath: "/usr/bin/python3")
        child.arguments = ["-I", "-B", "-X", "utf8", script.path] + (op == .status ? ["--status"] : [])
        child.currentDirectoryURL = root
        let stdin = Pipe()
        let stdout = Pipe()
        child.standardInput = stdin
        child.standardOutput = stdout
        child.standardError = FileHandle.nullDevice
        let done = DispatchSemaphore(value: 0)
        child.terminationHandler = { _ in done.signal() }
        do { try child.run() } catch {
            throw LedgerError("无法运行本地组件，请检查 Python 3 和开发者命令行工具。")
        }
        let reader = Reader()
        let drained = DispatchSemaphore(value: 0)
        DispatchQueue.global(qos: .userInitiated).async {
            reader.drain(stdout)
            drained.signal()
        }
        DispatchQueue.global(qos: .userInitiated).async {
            let file = stdin.fileHandleForWriting
            defer { try? file.close() }
            if !input.isEmpty { try? file.write(contentsOf: input) }
        }
        if done.wait(timeout: .now() + 115) == .timedOut {
            if child.isRunning { child.terminate() }
            if done.wait(timeout: .now() + 1) == .timedOut, child.isRunning {
                kill(child.processIdentifier, SIGKILL)
            }
            throw LedgerError("本地组件响应超时，请稍后重试。")
        }
        guard drained.wait(timeout: .now() + 2) == .success, reader.data.count < 262_144,
              let result = try? JSONSerialization.jsonObject(with: reader.data) as? JSONObject,
              result["ok"] is Bool, child.terminationStatus == 0 || result["ok"] as? Bool == false else {
            throw LedgerError("本地组件没有返回有效结果，请检查安装和运行环境。")
        }
        return result
    }
}
