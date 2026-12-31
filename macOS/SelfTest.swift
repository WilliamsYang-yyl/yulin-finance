import Foundation

/// Runs only with --self-test. Never opens the application's real data directory.
func ledgerSelfTest() throws {
    // SQLite's NOFOLLOW option needs the real macOS temp path, including /private.
    guard let path = realpath(FileManager.default.temporaryDirectory.path, nil) else {
        throw LedgerError("无法获取临时目录。")
    }
    defer { free(path) }
    let root = URL(fileURLWithPath: String(cString: path), isDirectory: true)
        .appendingPathComponent(UUID().uuidString, isDirectory: true)
    defer { try? FileManager.default.removeItem(at: root) }
    let store = try LedgerStore(home: root)

    func check(_ ok: Bool) throws {
        if !ok { throw LedgerError("本地账本自检失败。") }
    }
    func mustReject(_ body: JSONObject) throws {
        do { _ = try store.save(body) } catch { return }
        throw LedgerError("错误的写入未被拒绝。")
    }
    func message(_ rev: Int, _ rows: [JSONObject]) -> JSONObject {
        let doc: JSONObject = [
            "adds": rows.map { [$0["id"]!] as [Any] },
            "rules": [[Any]](),
            "changes": JSONObject()
        ]
        return ["db": doc, "rows": rows, "rev": rev]
    }

    let empty = try store.snapshot()
    try check(empty["db"] is NSNull && empty["rev"] as? Int == 0)
    try check(store.backupFiles().isEmpty)
    let first = try store.save(message(0, []))
    try check(first["rev"] as? Int == 1 && first["warning"] == nil)
    let blankFile = try store.backupFiles()[0]

    // Artificial sentinel for checking the transaction index and rollback logic.
    let row: JSONObject = [
        "id": "synthetic", "source": "test", "time": "", "kind": 0, "merchant": "",
        "gross": 1, "refund": 0, "category": "", "origin": ""
    ]
    let second = try store.save(message(1, [row]))
    try check(second["rev"] as? Int == 2 && second["warning"] == nil)
    let savedFile = try store.backupFiles()[0]
    let reopened = try LedgerStore(home: root)
    let saved = try reopened.snapshot()
    let document = saved["db"] as? JSONObject
    try check((document?["adds"] as? [[Any]])?.count == 1)
    try mustReject(message(1, []))
    try mustReject(message(2, [row, row]))
    var invalid = row
    invalid["refund"] = 2
    try mustReject(message(2, [invalid]))
    try check(reopened.snapshot()["rev"] as? Int == 2)

    _ = try store.restore(blankFile, expectedRevision: 2)
    let blank = try reopened.snapshot()["db"] as? JSONObject
    try check((blank?["adds"] as? [[Any]])?.count == 0)
    _ = try store.restore(savedFile, expectedRevision: 3)
    let restored = try reopened.snapshot()["db"] as? JSONObject
    try check((restored?["adds"] as? [[Any]])?.count == 1)
    for rev in 4..<10 { _ = try store.save(message(rev, [])) }
    try check(store.backupFiles().count == 8)
    try check(reopened.snapshot()["rev"] as? Int == 10)

    // Redirect attempts must fail, even when the target does not yet exist.
    func rejectDirectory(_ url: URL) throws {
        do { _ = try LedgerStore(home: url) } catch { return }
        throw LedgerError("未拒绝符号链接。")
    }
    let files = FileManager.default
    let alias = root.appendingPathComponent("alias")
    try files.createSymbolicLink(at: alias, withDestinationURL: root)
    try rejectDirectory(alias)
    let other = root.appendingPathComponent("other")
    try files.createDirectory(at: other, withIntermediateDirectories: false)
    let shadow = other.appendingPathComponent("ledger.sqlite")
    let missing = root.appendingPathComponent("missing")
    try files.createSymbolicLink(at: shadow, withDestinationURL: missing)
    try rejectDirectory(other)
    try check(!files.fileExists(atPath: missing.path))
    try files.removeItem(at: shadow)
    try files.createSymbolicLink(at: other.appendingPathComponent("Backups"), withDestinationURL: root)
    try rejectDirectory(other)
}
