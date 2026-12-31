import Foundation
import SQLite3

typealias JSONObject = [String: Any]

struct LedgerError: LocalizedError {
    let message: String
    init(_ message: String) { self.message = message }
    var errorDescription: String? { message }
}

private let transient = unsafeBitCast(-1, to: sqlite3_destructor_type.self)

// Never redirect a new installation to another ledger, including via dangling links.
private func refuseLink(_ url: URL) throws {
    let files = FileManager.default
    let path = url.path
    let error = LedgerError("账本目录、备份目录和数据库必须是本机普通文件或目录，不能是符号链接。")
    if (try? files.destinationOfSymbolicLink(atPath: path)) != nil { throw error }
    if files.fileExists(atPath: path) {
        let attrs = try URL(fileURLWithPath: path).resourceValues(forKeys: [.isSymbolicLinkKey])
        guard attrs.isSymbolicLink == false else { throw error }
    }
}

private final class SQLiteFile {
    let handle: OpaquePointer

    init(_ url: URL, readOnly: Bool = false) throws {
        try refuseLink(url)
        var db: OpaquePointer?
        let access = readOnly ? SQLITE_OPEN_READONLY : (SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE)
        let code = sqlite3_open_v2(url.path, &db, access | SQLITE_OPEN_FULLMUTEX | SQLITE_OPEN_NOFOLLOW, nil)
        guard code == SQLITE_OK, let handle = db else {
            if let db = db { sqlite3_close(db) }
            throw LedgerError("无法打开账本文件，请检查文件权限。")
        }
        self.handle = handle
        sqlite3_busy_timeout(handle, 3000)
        try execute("PRAGMA trusted_schema = OFF")
    }

    deinit { sqlite3_close(handle) }

    func failure() -> LedgerError {
        switch sqlite3_errcode(handle) {
        case SQLITE_FULL: return LedgerError("磁盘空间不足，账本未保存。")
        case SQLITE_BUSY, SQLITE_LOCKED: return LedgerError("账本正在使用中，请稍后再试。")
        case SQLITE_CORRUPT, SQLITE_NOTADB: return LedgerError("无法读取账本，请检查文件或选择本地备份。")
        case SQLITE_CONSTRAINT: return LedgerError("数据重复或金额不合法，本次修改已取消。")
        default: return LedgerError("账本操作失败，请检查文件格式和可用空间。")
        }
    }

    func execute(_ sql: String) throws {
        guard sqlite3_exec(handle, sql, nil, nil, nil) == SQLITE_OK else { throw failure() }
    }

    func prepare(_ sql: String) throws -> OpaquePointer {
        var statement: OpaquePointer?
        guard sqlite3_prepare_v2(handle, sql, -1, &statement, nil) == SQLITE_OK,
              let statement = statement else { throw failure() }
        return statement
    }

    func bind(_ value: String, to s: OpaquePointer, at i: Int32) throws {
        guard !value.utf8.contains(0) else { throw LedgerError("交易中含有不支持的字符。") }
        guard sqlite3_bind_text(s, i, value, -1, transient) == SQLITE_OK else { throw failure() }
    }

    func text(_ s: OpaquePointer, _ i: Int32) throws -> String {
        guard let raw = sqlite3_column_text(s, i) else { throw failure() }
        return String(cString: raw)
    }

    func revision() throws -> Int {
        let s = try prepare("SELECT COALESCE(MAX(rev), 0) FROM ledger")
        defer { sqlite3_finalize(s) }
        guard sqlite3_step(s) == SQLITE_ROW else { throw failure() }
        return Int(sqlite3_column_int64(s, 0))
    }

    func snapshot() throws -> JSONObject {
        let s = try prepare("SELECT rev, document FROM ledger WHERE id=1")
        defer { sqlite3_finalize(s) }
        switch sqlite3_step(s) {
        case SQLITE_DONE:
            return ["rev": 0, "db": NSNull()]
        case SQLITE_ROW:
            let json = try text(s, 1)
            guard let doc = try JSONSerialization.jsonObject(with: Data(json.utf8)) as? JSONObject,
                  doc["adds"] is [[Any]], doc["rules"] is [[Any]], doc["changes"] is JSONObject else {
                throw LedgerError("账本格式不兼容。")
            }
            return ["rev": Int(sqlite3_column_int64(s, 0)), "db": doc]
        default:
            throw failure()
        }
    }

    func rows() throws -> [JSONObject] {
        let s = try prepare("SELECT id, source, time, kind, merchant, gross, refund, category, origin FROM transactions")
        defer { sqlite3_finalize(s) }
        var rows: [JSONObject] = []
        while true {
            switch sqlite3_step(s) {
            case SQLITE_DONE: return rows
            case SQLITE_ROW:
                let entry: JSONObject = [
                    "id": try text(s, 0), "source": try text(s, 1), "time": try text(s, 2),
                    "kind": Int(sqlite3_column_int64(s, 3)), "merchant": try text(s, 4),
                    "gross": Int(sqlite3_column_int64(s, 5)), "refund": Int(sqlite3_column_int64(s, 6)),
                    "category": try text(s, 7), "origin": try text(s, 8)
                ]
                rows.append(entry)
            default: throw failure()
            }
        }
    }
}

// All writes run on one queue. A stale window cannot overwrite a newer revision.
final class LedgerStore {
    let home: URL
    let backups: URL
    private let db: SQLiteFile
    private let files = FileManager.default

    init(home: URL) throws {
        let backupDirectory = home.appendingPathComponent("Backups", isDirectory: true)
        self.home = home
        self.backups = backupDirectory
        try refuseLink(home)
        try FileManager.default.createDirectory(
            at: home, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700]
        )
        try refuseLink(home)
        try refuseLink(backupDirectory)
        self.db = try SQLiteFile(home.appendingPathComponent("ledger.sqlite"))
        try db.execute("""
            PRAGMA synchronous=FULL;
            PRAGMA fullfsync=ON;
            CREATE TABLE IF NOT EXISTS ledger (
              id INTEGER PRIMARY KEY CHECK(id=1),
              rev INTEGER NOT NULL,
              document TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS transactions (
              id TEXT PRIMARY KEY NOT NULL,
              source TEXT NOT NULL, time TEXT NOT NULL, kind INTEGER NOT NULL,
              merchant TEXT NOT NULL, gross INTEGER NOT NULL CHECK(gross >= 0),
              refund INTEGER NOT NULL CHECK(refund >= 0 AND refund <= gross),
              category TEXT NOT NULL, origin TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_source_time ON transactions(source, time);
            """)
    }

    func snapshot() throws -> JSONObject { try db.snapshot() }

    private func replaceRows(_ rows: [JSONObject]) throws {
        try db.execute("DELETE FROM transactions")
        let s = try db.prepare("INSERT INTO transactions (id,source,time,kind,merchant,gross,refund,category,origin) VALUES (?,?,?,?,?,?,?,?,?)")
        defer { sqlite3_finalize(s) }
        for row in rows {
            guard let id = row["id"] as? String, !id.isEmpty,
                  let source = row["source"] as? String, let time = row["time"] as? String,
                  let kind = row["kind"] as? Int, let merchant = row["merchant"] as? String,
                  let gross = row["gross"] as? Int, let refund = row["refund"] as? Int,
                  let category = row["category"] as? String, let origin = row["origin"] as? String else {
                throw LedgerError("交易字段不完整，本次修改已取消。")
            }
            sqlite3_reset(s)
            sqlite3_clear_bindings(s)
            try db.bind(id, to: s, at: 1)
            try db.bind(source, to: s, at: 2)
            try db.bind(time, to: s, at: 3)
            sqlite3_bind_int64(s, 4, Int64(kind))
            try db.bind(merchant, to: s, at: 5)
            sqlite3_bind_int64(s, 6, Int64(gross))
            sqlite3_bind_int64(s, 7, Int64(refund))
            try db.bind(category, to: s, at: 8)
            try db.bind(origin, to: s, at: 9)
            guard sqlite3_step(s) == SQLITE_DONE else { throw db.failure() }
        }
    }

    func save(_ message: JSONObject) throws -> JSONObject {
        try refuseLink(home)
        try refuseLink(home.appendingPathComponent("ledger.sqlite"))
        guard let rev = message["rev"] as? Int, rev >= 0, rev < 9_007_199_254_740_991,
              let doc = message["db"] as? JSONObject, let rows = message["rows"] as? [JSONObject],
              let adds = doc["adds"] as? [[Any]], adds.count == rows.count,
              doc["rules"] is [[Any]], doc["changes"] is JSONObject,
              JSONSerialization.isValidJSONObject(doc),
              let json = String(data: try JSONSerialization.data(withJSONObject: doc), encoding: .utf8) else {
            throw LedgerError("无法识别账本格式，本次修改未保存。")
        }
        try db.execute("BEGIN IMMEDIATE")
        var committed = false
        defer { if !committed { try? db.execute("ROLLBACK") } }
        guard try db.revision() == rev else {
            throw LedgerError("其他窗口已修改账本。请导出当前备份并重开应用核对。")
        }
        try replaceRows(rows)
        let s = try db.prepare("INSERT OR REPLACE INTO ledger(id,rev,document) VALUES (1,?,?)")
        defer { sqlite3_finalize(s) }
        sqlite3_bind_int64(s, 1, Int64(rev + 1))
        try db.bind(json, to: s, at: 2)
        guard sqlite3_step(s) == SQLITE_DONE else { throw db.failure() }
        try db.execute("COMMIT")
        committed = true
        var reply: JSONObject = ["ok": true, "rev": rev + 1]
        do { try makeBackup(rev + 1) } catch {
            reply["warning"] = "已保存当前账本，但本次自动备份未成功。请检查空间或导出 JSON 备份。"
        }
        return reply
    }

    private func backupName(_ revision: Int) -> String {
        String(format: "ledger-%016lld.sqlite", Int64(revision))
    }

    func backupFiles() throws -> [URL] {
        try refuseLink(home)
        try refuseLink(backups)
        guard files.fileExists(atPath: backups.path) else { return [] }
        return try files.contentsOfDirectory(
            at: backups, includingPropertiesForKeys: [.isSymbolicLinkKey, .isRegularFileKey]
        ).filter { url in
            let name = url.lastPathComponent
            guard name.range(of: #"^ledger-[0-9]{16}\.sqlite$"#, options: .regularExpression) != nil,
                  let values = try? url.resourceValues(forKeys: [.isSymbolicLinkKey, .isRegularFileKey]) else { return false }
            return values.isSymbolicLink == false && values.isRegularFile == true
        }.sorted { $0.lastPathComponent > $1.lastPathComponent }
    }

    private func makeBackup(_ rev: Int) throws {
        try refuseLink(home)
        try refuseLink(backups)
        try files.createDirectory(at: backups, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        try refuseLink(backups)
        let temp = backups.appendingPathComponent("." + UUID().uuidString)
        defer { try? files.removeItem(at: temp) }
        do {
            let dest = try SQLiteFile(temp)
            guard let task = sqlite3_backup_init(dest.handle, "main", db.handle, "main") else { throw dest.failure() }
            let result = sqlite3_backup_step(task, -1)
            let finished = sqlite3_backup_finish(task)
            guard result == SQLITE_DONE, finished == SQLITE_OK else { throw dest.failure() }
        }
        try files.moveItem(at: temp, to: backups.appendingPathComponent(backupName(rev)))
        for previous in try backupFiles().dropFirst(8) { try? files.removeItem(at: previous) }
    }

    func restore(_ file: URL, expectedRevision: Int) throws -> JSONObject {
        guard try db.revision() == expectedRevision else {
            throw LedgerError("其他窗口已修改账本，请重开应用后再恢复。")
        }
        guard try backupFiles().contains(where: { $0.standardizedFileURL == file.standardizedFileURL }) else {
            throw LedgerError("请选择当前应用生成的备份。")
        }
        let backup = try SQLiteFile(file, readOnly: true)
        let saved = try backup.snapshot()
        guard let doc = saved["db"] as? JSONObject else { throw LedgerError("这是一个空备份。") }
        let rows = try backup.rows()
        // Preserve the pre-restore version even if the previous automatic backup failed.
        let original = backups.appendingPathComponent(backupName(expectedRevision))
        try refuseLink(original)
        if expectedRevision > 0 && !files.fileExists(atPath: original.path) {
            try makeBackup(expectedRevision)
        }
        return try save(["rev": expectedRevision, "db": doc, "rows": rows])
    }
}

