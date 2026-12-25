import Foundation

struct CloudSyncOutcome: Sendable {
  let pulled: Int
  let pushed: Int
  let tooLarge: Int
  let latestSeq: Int
}

private struct CloudStateFile: Codable {
  var lastPulledSeq: Int
  var pushedIds: [String]
  var lastSyncedAt: Double?
}

private struct RemoteOpRow: Decodable {
  let seq: Int
  let id: String
  let dev: String
  let ts: Double
  let payload: String
}

private struct PullResponse: Decodable {
  let ops: [RemoteOpRow]
  let latestSeq: Int
  let hasMore: Bool
}

private struct PushOpPayload: Encodable {
  let id: String
  let dev: String
  let ts: Int64
  let payload: String
}

private struct PushBody: Encodable {
  let ops: [PushOpPayload]
}

private struct PushResponse: Decodable {
  let latestSeq: Int
  let inserted: Int
}

private struct HealthResponse: Decodable {
  let ok: Bool
  let latestSeq: Int?
}

/// Offline-first local op-log store + Cloudflare Worker / D1 delta sync.
/// Pulls only `seq > lastPulledSeq` and pushes only unconfirmed local op IDs.
final class SyncStore: @unchecked Sendable {
  private static let deviceIdKey = "second-brain.device-id"
  private static let pushBatchSize = 200
  private static let pushBatchBytes = 200 * 1024

  let deviceId: String

  init() {
    if let saved = UserDefaults.standard.string(forKey: Self.deviceIdKey), !saved.isEmpty {
      deviceId = saved
    } else {
      let short = String(UUID().uuidString.prefix(8)).lowercased()
      let id = "iphone-\(short)"
      UserDefaults.standard.set(id, forKey: Self.deviceIdKey)
      deviceId = id
    }
  }

  var storedConfig: CloudSyncConfig? {
    KeychainStore.loadConfig()
  }

  var isConfigured: Bool {
    guard let cfg = storedConfig else { return false }
    return !cfg.url.isEmpty && !cfg.token.isEmpty
  }

  private func normalizeUrl(_ raw: String) -> String {
    var trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
    while trimmed.hasSuffix("/") { trimmed.removeLast() }
    return trimmed
  }

  func verifyAndSave(url rawUrl: String, token rawToken: String, encryptionKey rawKey: String? = nil) async throws -> Int {
    let url = normalizeUrl(rawUrl)
    let token = rawToken.trimmingCharacters(in: .whitespacesAndNewlines)
    let encKey = rawKey?.trimmingCharacters(in: .whitespacesAndNewlines)
    let cleanEncKey = (encKey?.isEmpty == false) ? encKey : nil
    guard !url.isEmpty, !token.isEmpty, let healthUrl = URL(string: "\(url)/health") else {
      throw NSError(domain: "CloudSync", code: 1, userInfo: [NSLocalizedDescriptionKey: "Enter a valid Sync URL and Secret Token"])
    }

    var req = URLRequest(url: healthUrl)
    req.timeoutInterval = 15
    req.cachePolicy = .reloadIgnoringLocalCacheData
    req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")

    let (data, resp) = try await URLSession.shared.data(for: req)
    guard let http = resp as? HTTPURLResponse, (200...299).contains(http.statusCode) else {
      let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
      throw NSError(domain: "CloudSync", code: code, userInfo: [NSLocalizedDescriptionKey: "Connection failed (HTTP \(code)). Check URL & token."])
    }
    let decoded = try JSONDecoder().decode(HealthResponse.self, from: data)
    guard decoded.ok else {
      throw NSError(domain: "CloudSync", code: 2, userInfo: [NSLocalizedDescriptionKey: "Unexpected health check response"])
    }

    try KeychainStore.saveConfig(CloudSyncConfig(url: url, token: token, encryptionKey: cleanEncKey))
    try? FileManager.default.removeItem(at: stateFileUrl)
    return decoded.latestSeq ?? 0
  }

  func disconnect() {
    KeychainStore.deleteConfig()
    try? FileManager.default.removeItem(at: stateFileUrl)
  }

  // MARK: - Local Op-Log Cache

  private var syncRootUrl: URL {
    FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
      .appendingPathComponent("sync", isDirectory: true)
  }

  private var eventsDirUrl: URL {
    syncRootUrl.appendingPathComponent("events", isDirectory: true)
  }

  private var stateFileUrl: URL {
    syncRootUrl.appendingPathComponent("cloud-state.json")
  }

  func shardFilename(dev: String, for date: Date = Date()) -> String {
    var cal = Calendar(identifier: .gregorian)
    cal.timeZone = TimeZone(secondsFromGMT: 0)!
    let comps = cal.dateComponents([.year, .month], from: date)
    let yyyy = comps.year ?? 2026
    let mm = String(format: "%02d", comps.month ?? 1)
    return "\(dev)-\(yyyy)-\(mm).jsonl"
  }

  private func loadAllOps() -> (ops: [BrainOp], fileCount: Int) {
    let fm = FileManager.default
    guard fm.fileExists(atPath: eventsDirUrl.path) else { return ([], 0) }
    let urls = (try? fm.contentsOfDirectory(at: eventsDirUrl, includingPropertiesForKeys: nil)) ?? []
    var ops: [BrainOp] = []
    var fileCount = 0
    for url in urls.sorted(by: { $0.lastPathComponent < $1.lastPathComponent }) {
      guard url.pathExtension == "jsonl", !url.lastPathComponent.hasPrefix(".") else { continue }
      if let text = try? String(contentsOf: url, encoding: .utf8) {
        ops.append(contentsOf: parseJsonlOps(text, defaultDev: deviceIdFromFilename(url.lastPathComponent)))
        fileCount += 1
      }
    }
    return (ops, fileCount)
  }

  func loadAll() -> (brain: MaterializedBrain, fileCount: Int, lastPulledSeq: Int, lastSyncedAt: Date?) {
    let state = loadState()
    let lastSynced = state.lastSyncedAt.map { Date(timeIntervalSince1970: $0 / 1000) }
    let loaded = loadAllOps()
    return (reduceOps(loaded.ops), loaded.fileCount, state.lastPulledSeq, lastSynced)
  }

  func append(_ ops: [BrainOp]) throws {
    guard !ops.isEmpty else { return }
    let lines = ops.compactMap(serializeOp)
    guard !lines.isEmpty else { return }
    try appendLines(lines, shard: shardFilename(dev: deviceId))
  }

  private func appendLines(_ lines: [String], shard: String) throws {
    guard !lines.isEmpty else { return }
    let chunk = Data((lines.joined(separator: "\n") + "\n").utf8)
    let fm = FileManager.default
    try fm.createDirectory(at: eventsDirUrl, withIntermediateDirectories: true)
    let fileUrl = eventsDirUrl.appendingPathComponent(shard)
    if fm.fileExists(atPath: fileUrl.path) {
      let handle = try FileHandle(forWritingTo: fileUrl)
      defer { try? handle.close() }
      try handle.seekToEnd()
      try handle.write(contentsOf: chunk)
    } else {
      try chunk.write(to: fileUrl, options: .atomic)
    }
  }

  private func loadState() -> CloudStateFile {
    guard let data = try? Data(contentsOf: stateFileUrl),
          let decoded = try? JSONDecoder().decode(CloudStateFile.self, from: data)
    else {
      return CloudStateFile(lastPulledSeq: 0, pushedIds: [], lastSyncedAt: nil)
    }
    return decoded
  }

  private func saveState(_ state: CloudStateFile) {
    try? FileManager.default.createDirectory(at: syncRootUrl, withIntermediateDirectories: true)
    if let data = try? JSONEncoder().encode(state) {
      try? data.write(to: stateFileUrl, options: .atomic)
    }
  }

  // MARK: - Cloudflare D1 Sync

  private func pushBatches(_ ops: [BrainOp], encryptionKey: String?) throws -> [[PushOpPayload]] {
    let encKey = encryptionKey?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
    var batches: [[PushOpPayload]] = []
    var current: [PushOpPayload] = []
    var bytes = 0
    for op in ops {
      guard let raw = serializeOp(op) else { continue }
      let payload = encKey.isEmpty ? raw : try OpCrypto.encrypt(raw, secret: encKey)
      let item = PushOpPayload(id: op.id, dev: op.dev, ts: Int64(op.ts.rounded()), payload: payload)
      let size = try JSONEncoder().encode(item).count + 1
      if !current.isEmpty && (current.count >= Self.pushBatchSize || bytes + size > Self.pushBatchBytes) {
        batches.append(current)
        current = []
        bytes = 0
      }
      current.append(item)
      bytes += size
    }
    if !current.isEmpty { batches.append(current) }
    return batches
  }

  func syncWithCloud(fullPull: Bool = false) async throws -> CloudSyncOutcome {
    guard let config = storedConfig, !config.url.isEmpty, !config.token.isEmpty else {
      return CloudSyncOutcome(pulled: 0, pushed: 0, tooLarge: 0, latestSeq: 0)
    }

    let baseUrl = normalizeUrl(config.url)
    var state = loadState()
    var pushedSet = Set(state.pushedIds)

    let loaded = loadAllOps()
    var localIds = Set(loaded.ops.map(\.id))

    var pulled = 0
    var pushed = 0
    var since = fullPull ? 0 : state.lastPulledSeq
    var latestSeq = state.lastPulledSeq

    // 1. Pull only new ops since `lastPulledSeq` (recording device watermark on D1)
    let encodedDev = deviceId.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? deviceId
    var hasMore = true
    while hasMore {
      guard let url = URL(string: "\(baseUrl)/ops?since=\(since)&limit=2000&dev=\(encodedDev)") else {
        throw URLError(.badURL)
      }
      var req = URLRequest(url: url)
      req.timeoutInterval = 15
      req.cachePolicy = .reloadIgnoringLocalCacheData
      req.setValue("Bearer \(config.token)", forHTTPHeaderField: "Authorization")

      let (data, resp) = try await URLSession.shared.data(for: req)
      guard let http = resp as? HTTPURLResponse, (200...299).contains(http.statusCode) else {
        let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
        throw NSError(domain: "CloudSync", code: code, userInfo: [NSLocalizedDescriptionKey: "Sync pull failed (HTTP \(code))"])
      }
      let page = try JSONDecoder().decode(PullResponse.self, from: data)

      var byShard: [String: [String]] = [:]
      for row in page.ops {
        pushedSet.insert(row.id)
        if row.seq > since { since = row.seq }
        if !localIds.insert(row.id).inserted { continue }

        let plainPayload = try OpCrypto.decrypt(row.payload, secret: config.encryptionKey)
        let parsed = parseJsonlOps(plainPayload, defaultDev: row.dev)
        guard let op = parsed.first, let line = serializeOp(op) else { continue }
        let shard = shardFilename(dev: row.dev, for: Date(timeIntervalSince1970: row.ts / 1000))
        byShard[shard, default: []].append(line)
        pulled += 1
      }

      for (shard, lines) in byShard {
        try appendLines(lines, shard: shard)
      }

      // Only rows this device actually read may move the cursor: the server's
      // latestSeq can already include ops another device pushed in between.
      state.lastPulledSeq = max(state.lastPulledSeq, since)
      state.pushedIds = Array(pushedSet)
      saveState(state)
      latestSeq = max(latestSeq, page.latestSeq)
      hasMore = page.hasMore
    }

    // 2. Push unconfirmed local ops in batches
    var toPush: [BrainOp] = []
    var seenPush = Set<String>()
    for op in loaded.ops {
      if pushedSet.contains(op.id) || !seenPush.insert(op.id).inserted { continue }
      toPush.append(op)
    }

    var tooLarge = 0
    if !toPush.isEmpty {
      guard let pushUrl = URL(string: "\(baseUrl)/ops") else { throw URLError(.badURL) }

      func post(_ batch: [PushOpPayload]) async throws -> Int {
        var req = URLRequest(url: pushUrl)
        req.httpMethod = "POST"
        req.timeoutInterval = 15
        req.cachePolicy = .reloadIgnoringLocalCacheData
        req.setValue("Bearer \(config.token)", forHTTPHeaderField: "Authorization")
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try JSONEncoder().encode(PushBody(ops: batch))

        let (data, resp) = try await URLSession.shared.data(for: req)
        let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
        if code == 400 || code == 413 { return code }
        guard (200...299).contains(code) else {
          throw NSError(domain: "CloudSync", code: code, userInfo: [NSLocalizedDescriptionKey: "Sync push failed (HTTP \(code))"])
        }
        let pushResp = try JSONDecoder().decode(PushResponse.self, from: data)
        for op in batch { pushedSet.insert(op.id) }
        pushed += batch.count
        latestSeq = max(latestSeq, pushResp.latestSeq)
        state.pushedIds = Array(pushedSet)
        saveState(state)
        return code
      }

      for batch in try pushBatches(toPush, encryptionKey: config.encryptionKey) {
        if (200...299).contains(try await post(batch)) { continue }
        // One op the server refuses must not hold back the others
        for single in batch {
          if batch.count > 1, (200...299).contains(try await post([single])) { continue }
          tooLarge += 1
        }
      }
    }

    state.lastSyncedAt = Date().timeIntervalSince1970 * 1000
    saveState(state)

    return CloudSyncOutcome(pulled: pulled, pushed: pushed, tooLarge: tooLarge, latestSeq: latestSeq)
  }
}
