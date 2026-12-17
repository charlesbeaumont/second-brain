import Foundation

enum EntityType: String, Codable, CaseIterable, Hashable, Sendable {
  case person
  case project
  case topic

  var label: String {
    switch self {
    case .person: "Person"
    case .project: "Project"
    case .topic: "Topic"
    }
  }

  var pluralLabel: String {
    switch self {
    case .person: "People"
    case .project: "Projects"
    case .topic: "Topics"
    }
  }
}

enum SnippetKind: String, Codable, CaseIterable, Hashable, Sendable {
  case thought
  case decision
  case thread

  var label: String {
    switch self {
    case .thought: "Thought"
    case .decision: "Decision"
    case .thread: "Thread"
    }
  }
}

enum ThreadStatus: String, Codable, Hashable, Sendable {
  case open
  case resolved
}

enum ProjectScope: String, Codable, Hashable, Sendable {
  case work
  case personal
}

enum ProjectStatus: String, Codable, Hashable, Sendable {
  case active
  case paused
  case done
}

struct TagRef: Hashable, Identifiable, Sendable {
  let type: EntityType
  let slug: String

  var id: String { "\(type.rawValue):\(slug)" }
}

func slugify(_ input: String) -> String {
  let folded = input
    .folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "en_US_POSIX"))
    .trimmingCharacters(in: .whitespacesAndNewlines)
  var out = ""
  var prevDash = false
  for scalar in folded.unicodeScalars {
    if (scalar.value >= 97 && scalar.value <= 122) || (scalar.value >= 48 && scalar.value <= 57) {
      out.unicodeScalars.append(scalar)
      prevDash = false
    } else if !prevDash && !out.isEmpty {
      out.append("-")
      prevDash = true
    }
  }
  while out.hasSuffix("-") { out.removeLast() }
  return out
}

private func shortHexId(chars: Int = 8) -> String {
  String(UUID().uuidString.replacingOccurrences(of: "-", with: "").lowercased().prefix(chars))
}

func deviceIdFromFilename(_ filename: String) -> String {
  var base = filename
  if base.hasSuffix(".jsonl") { base.removeLast(6) }
  if let range = base.range(of: #"-\d{4}-\d{2}$"#, options: .regularExpression) {
    base.removeSubrange(range)
  }
  return base.isEmpty ? "unknown" : base
}

/// Wire-compatible 1-to-1 mirror of `packages/core/oplog.ts` (compact v2 + legacy v1 JSONL).
struct BrainOp: Codable, Sendable {
  let id: String
  let ts: Double
  let dev: String
  let op: String

  var entityType: EntityType?
  var slug: String?
  var name: String?
  var role: String?
  var description: String?
  var scope: ProjectScope?
  var status: String?

  var uuid: String?
  var body: String?
  var kind: SnippetKind?
  var resolvedAt: Double?
  var archivedAt: Double?
  var createdAt: Double?
  var tags: [[String]]?
  var prefKey: String?
  var prefValueJson: String?

  static func entityUpsert(
    dev: String,
    ts: Double = Date().timeIntervalSince1970 * 1000,
    entityType: EntityType,
    slug: String,
    name: String,
    role: String? = nil,
    description: String? = nil,
    scope: ProjectScope? = nil,
    projectStatus: ProjectStatus? = nil,
    archivedAt: Double? = nil
  ) -> BrainOp {
    BrainOp(
      id: shortHexId(chars: 8),
      ts: ts,
      dev: dev,
      op: "entity.upsert",
      entityType: entityType,
      slug: slug,
      name: name,
      role: role,
      description: description,
      scope: scope,
      status: projectStatus?.rawValue,
      archivedAt: archivedAt
    )
  }

  static func prefSet(
    dev: String,
    ts: Double = Date().timeIntervalSince1970 * 1000,
    key: String,
    valueJson: String
  ) -> BrainOp {
    BrainOp(
      id: shortHexId(chars: 8),
      ts: ts,
      dev: dev,
      op: "pref.set",
      prefKey: key,
      prefValueJson: valueJson
    )
  }

  static func snippetCreate(
    dev: String,
    ts: Double = Date().timeIntervalSince1970 * 1000,
    uuid: String? = nil,
    body: String,
    kind: SnippetKind = .thought,
    status: ThreadStatus = .open,
    createdAt: Double? = nil,
    tags: [TagRef] = []
  ) -> BrainOp {
    let sid = uuid ?? shortHexId(chars: 12)
    return BrainOp(
      id: sid,
      ts: ts,
      dev: dev,
      op: "snippet.create",
      status: status.rawValue,
      uuid: sid,
      body: body,
      kind: kind,
      createdAt: createdAt ?? ts,
      tags: tags.isEmpty ? nil : tags.map { [$0.type.rawValue, $0.slug] }
    )
  }

  static func snippetSetBody(dev: String, ts: Double = Date().timeIntervalSince1970 * 1000, uuid: String, body: String) -> BrainOp {
    BrainOp(id: shortHexId(chars: 8), ts: ts, dev: dev, op: "snippet.setBody", uuid: uuid, body: body)
  }

  static func snippetSetKind(dev: String, ts: Double = Date().timeIntervalSince1970 * 1000, uuid: String, kind: SnippetKind) -> BrainOp {
    BrainOp(id: shortHexId(chars: 8), ts: ts, dev: dev, op: "snippet.setKind", uuid: uuid, kind: kind)
  }

  static func snippetSetStatus(
    dev: String,
    ts: Double = Date().timeIntervalSince1970 * 1000,
    uuid: String,
    status: ThreadStatus,
    resolvedAt: Double? = nil
  ) -> BrainOp {
    BrainOp(
      id: shortHexId(chars: 8),
      ts: ts,
      dev: dev,
      op: "snippet.setStatus",
      status: status.rawValue,
      uuid: uuid,
      resolvedAt: status == .resolved ? (resolvedAt ?? ts) : nil
    )
  }

  static func snippetAddTag(dev: String, ts: Double = Date().timeIntervalSince1970 * 1000, uuid: String, tag: TagRef) -> BrainOp {
    BrainOp(id: shortHexId(chars: 8), ts: ts, dev: dev, op: "snippet.addTag", entityType: tag.type, slug: tag.slug, uuid: uuid)
  }

  static func snippetRemoveTag(dev: String, ts: Double = Date().timeIntervalSince1970 * 1000, uuid: String, tag: TagRef) -> BrainOp {
    BrainOp(id: shortHexId(chars: 8), ts: ts, dev: dev, op: "snippet.removeTag", entityType: tag.type, slug: tag.slug, uuid: uuid)
  }

  static func snippetArchive(dev: String, ts: Double = Date().timeIntervalSince1970 * 1000, uuid: String) -> BrainOp {
    BrainOp(id: shortHexId(chars: 8), ts: ts, dev: dev, op: "snippet.archive", uuid: uuid, archivedAt: ts)
  }

  static func snippetUnarchive(dev: String, ts: Double = Date().timeIntervalSince1970 * 1000, uuid: String) -> BrainOp {
    BrainOp(id: shortHexId(chars: 8), ts: ts, dev: dev, op: "snippet.unarchive", uuid: uuid)
  }

  static func snippetDelete(dev: String, ts: Double = Date().timeIntervalSince1970 * 1000, uuid: String) -> BrainOp {
    BrainOp(id: shortHexId(chars: 8), ts: ts, dev: dev, op: "snippet.delete", uuid: uuid)
  }
}

struct Stamp: Comparable, Sendable {
  let ts: Double
  let dev: String
  let id: String

  static func < (lhs: Stamp, rhs: Stamp) -> Bool {
    if lhs.ts != rhs.ts { return lhs.ts < rhs.ts }
    if lhs.dev != rhs.dev { return lhs.dev < rhs.dev }
    return lhs.id < rhs.id
  }
}

struct BrainEntity: Identifiable, Hashable, Sendable {
  let type: EntityType
  let slug: String
  let name: String
  let role: String?
  let description: String?
  let scope: ProjectScope
  let status: ProjectStatus
  let archivedAt: Double?
  var snippetCount: Int = 0
  var openThreadCount: Int = 0
  var latestAt: Double = 0

  var id: String { "\(type.rawValue):\(slug)" }
  var tagRef: TagRef { TagRef(type: type, slug: slug) }
  var isArchived: Bool { archivedAt != nil }
}

struct BrainSnippet: Identifiable, Hashable, Sendable {
  let uuid: String
  let body: String
  let kind: SnippetKind
  let status: ThreadStatus
  let resolvedAt: Double?
  let archivedAt: Double?
  let createdAt: Double
  let tags: [TagRef]

  var id: String { uuid }
  var isArchived: Bool { archivedAt != nil }
  var isUnassigned: Bool { tags.isEmpty }
  var createdDate: Date { Date(timeIntervalSince1970: createdAt / 1000) }
}

struct MaterializedBrain: Sendable {
  let entities: [BrainEntity]
  let snippets: [BrainSnippet]
  let prefs: [String: String]
  let opCount: Int
}

private func entityCode(_ t: EntityType) -> String {
  switch t {
  case .person: "p"
  case .project: "j"
  case .topic: "t"
  }
}

private func entityFromCode(_ code: String) -> EntityType? {
  switch code {
  case "p": .person
  case "j": .project
  case "t": .topic
  default: nil
  }
}

private func kindCode(_ k: SnippetKind) -> String {
  switch k {
  case .thought: "t"
  case .decision: "d"
  case .thread: "r"
  }
}

private func kindFromCode(_ code: String) -> SnippetKind? {
  switch code {
  case "t": .thought
  case "d": .decision
  case "r": .thread
  default: nil
  }
}

private func decodeCompactTag(_ raw: String) -> (EntityType, String)? {
  guard raw.count > 2, raw[raw.index(after: raw.startIndex)] == ":" else { return nil }
  let prefix = String(raw[raw.startIndex])
  guard let type = entityFromCode(prefix) else { return nil }
  let slug = String(raw.dropFirst(2))
  return slug.isEmpty ? nil : (type, slug)
}

private func parseCompactOp(_ dict: [String: Any], defaultDev: String) -> BrainOp? {
  guard let code = dict["o"] as? String, let tsNum = dict["t"] as? NSNumber else { return nil }
  let ts = tsNum.doubleValue
  let dev = (dict["dv"] as? String) ?? defaultDev

  switch code {
  case "eu":
    guard let eStr = dict["e"] as? String, let eType = entityFromCode(eStr),
          let slug = dict["l"] as? String, let name = dict["n"] as? String,
          let id = dict["i"] as? String
    else { return nil }
    let scope = (dict["sc"] as? String).flatMap(ProjectScope.init(rawValue:))
    let arVal = (dict["ar"] as? NSNumber)?.doubleValue
    return BrainOp(
      id: id, ts: ts, dev: dev, op: "entity.upsert",
      entityType: eType, slug: slug, name: name,
      role: dict["ro"] as? String,
      description: dict["d"] as? String,
      scope: scope,
      status: dict["st"] as? String,
      archivedAt: arVal
    )

  case "ed":
    guard let eStr = dict["e"] as? String, let eType = entityFromCode(eStr),
          let slug = dict["l"] as? String, let id = dict["i"] as? String
    else { return nil }
    return BrainOp(id: id, ts: ts, dev: dev, op: "entity.delete", entityType: eType, slug: slug)

  case "sc":
    guard let uuid = dict["u"] as? String, let body = dict["b"] as? String else { return nil }
    let id = (dict["i"] as? String) ?? uuid
    let kind = (dict["k"] as? String).flatMap(kindFromCode) ?? .thought
    let resolved = (dict["s"] as? String) == "x"
    let status = resolved ? "resolved" : "open"
    let resolvedAt = resolved ? ((dict["ra"] as? NSNumber)?.doubleValue ?? ts) : nil
    let createdAt = (dict["c"] as? NSNumber)?.doubleValue ?? ts
    var tags: [[String]] = []
    if let rawTags = dict["g"] as? [String] {
      for item in rawTags {
        if let (et, sl) = decodeCompactTag(item) {
          tags.append([et.rawValue, sl])
        }
      }
    }
    return BrainOp(
      id: id, ts: ts, dev: dev, op: "snippet.create",
      status: status, uuid: uuid, body: body, kind: kind,
      resolvedAt: resolvedAt,
      archivedAt: (dict["ar"] as? NSNumber)?.doubleValue,
      createdAt: createdAt,
      tags: tags.isEmpty ? nil : tags
    )

  case "sb":
    guard let id = dict["i"] as? String, let uuid = dict["u"] as? String, let body = dict["b"] as? String else { return nil }
    return BrainOp(id: id, ts: ts, dev: dev, op: "snippet.setBody", uuid: uuid, body: body)

  case "sk":
    guard let id = dict["i"] as? String, let uuid = dict["u"] as? String,
          let kStr = dict["k"] as? String, let kind = kindFromCode(kStr)
    else { return nil }
    return BrainOp(id: id, ts: ts, dev: dev, op: "snippet.setKind", uuid: uuid, kind: kind)

  case "ss":
    guard let id = dict["i"] as? String, let uuid = dict["u"] as? String else { return nil }
    let resolved = (dict["s"] as? String) == "x"
    return BrainOp(
      id: id, ts: ts, dev: dev, op: "snippet.setStatus",
      status: resolved ? "resolved" : "open", uuid: uuid,
      resolvedAt: resolved ? ((dict["ra"] as? NSNumber)?.doubleValue ?? ts) : nil
    )

  case "st", "sr":
    guard let id = dict["i"] as? String, let uuid = dict["u"] as? String,
          let gStr = dict["g"] as? String, let (et, sl) = decodeCompactTag(gStr)
    else { return nil }
    return BrainOp(
      id: id, ts: ts, dev: dev,
      op: code == "st" ? "snippet.addTag" : "snippet.removeTag",
      entityType: et, slug: sl, uuid: uuid
    )

  case "sa":
    guard let id = dict["i"] as? String, let uuid = dict["u"] as? String else { return nil }
    return BrainOp(id: id, ts: ts, dev: dev, op: "snippet.archive", uuid: uuid, archivedAt: (dict["ar"] as? NSNumber)?.doubleValue ?? ts)

  case "su":
    guard let id = dict["i"] as? String, let uuid = dict["u"] as? String else { return nil }
    return BrainOp(id: id, ts: ts, dev: dev, op: "snippet.unarchive", uuid: uuid)

  case "sd":
    guard let id = dict["i"] as? String, let uuid = dict["u"] as? String else { return nil }
    return BrainOp(id: id, ts: ts, dev: dev, op: "snippet.delete", uuid: uuid)

  case "ps":
    guard let id = dict["i"] as? String, let key = dict["k"] as? String else { return nil }
    let rawVal = dict["v"]
    var valJson = "null"
    if let rawVal, JSONSerialization.isValidJSONObject(rawVal),
       let data = try? JSONSerialization.data(withJSONObject: rawVal, options: [.sortedKeys]),
       let str = String(data: data, encoding: .utf8) {
      valJson = str
    } else if let str = rawVal as? String,
              let data = try? JSONEncoder().encode(str),
              let encoded = String(data: data, encoding: .utf8) {
      valJson = encoded
    } else if let num = rawVal as? NSNumber {
      valJson = num.stringValue
    }
    return BrainOp(id: id, ts: ts, dev: dev, op: "pref.set", prefKey: key, prefValueJson: valJson)

  default:
    return nil
  }
}

/// Parses both compact v2 JSONL and legacy v1 verbose JSONL lines.
func parseJsonlOps(_ text: String, defaultDev: String = "unknown") -> [BrainOp] {
  let decoder = JSONDecoder()
  var ops: [BrainOp] = []
  for rawLine in text.split(whereSeparator: \.isNewline) {
    let line = rawLine.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !line.isEmpty, let data = line.data(using: .utf8) else { continue }
    if let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
       obj["o"] is String
    {
      if let op = parseCompactOp(obj, defaultDev: defaultDev) {
        ops.append(op)
      }
      continue
    }
    if let op = try? decoder.decode(BrainOp.self, from: data) {
      ops.append(op)
    }
  }
  return ops
}

/// Compact keyed JSONL v2 serializer matching `packages/core/oplog.ts` byte-for-byte in structure.
func serializeOp(_ op: BrainOp) -> String? {
  let tsInt = Int64(op.ts.rounded())
  var dict: [String: Any] = ["t": tsInt]

  switch op.op {
  case "entity.upsert":
    guard let eType = op.entityType, let slug = op.slug, let name = op.name else { return nil }
    dict["o"] = "eu"
    dict["i"] = op.id
    dict["e"] = entityCode(eType)
    dict["l"] = slug
    dict["n"] = name
    if let ro = op.role, !ro.isEmpty { dict["ro"] = ro }
    if let d = op.description, !d.isEmpty { dict["d"] = d }
    if let sc = op.scope { dict["sc"] = sc.rawValue }
    if let st = op.status, st != "active" { dict["st"] = st }
    if let ar = op.archivedAt { dict["ar"] = Int64(ar.rounded()) }

  case "entity.delete":
    guard let eType = op.entityType, let slug = op.slug else { return nil }
    dict["o"] = "ed"
    dict["i"] = op.id
    dict["e"] = entityCode(eType)
    dict["l"] = slug

  case "snippet.create":
    guard let uuid = op.uuid, let body = op.body else { return nil }
    dict["o"] = "sc"
    if op.id != uuid { dict["i"] = op.id }
    dict["u"] = uuid
    dict["b"] = body
    if let k = op.kind, k != .thought { dict["k"] = kindCode(k) }
    if op.status == "resolved" {
      dict["s"] = "x"
      if let ra = op.resolvedAt, Int64(ra.rounded()) != tsInt { dict["ra"] = Int64(ra.rounded()) }
    }
    if let ar = op.archivedAt { dict["ar"] = Int64(ar.rounded()) }
    if let c = op.createdAt, Int64(c.rounded()) != tsInt { dict["c"] = Int64(c.rounded()) }
    if let tags = op.tags, !tags.isEmpty {
      let compact = tags.compactMap { pair -> String? in
        guard pair.count == 2, let et = EntityType(rawValue: pair[0]) else { return nil }
        return "\(entityCode(et)):\(pair[1])"
      }
      if !compact.isEmpty { dict["g"] = compact }
    }

  case "snippet.setBody":
    guard let uuid = op.uuid, let body = op.body else { return nil }
    dict["o"] = "sb"
    dict["i"] = op.id
    dict["u"] = uuid
    dict["b"] = body

  case "snippet.setKind":
    guard let uuid = op.uuid, let kind = op.kind else { return nil }
    dict["o"] = "sk"
    dict["i"] = op.id
    dict["u"] = uuid
    dict["k"] = kindCode(kind)

  case "snippet.setStatus":
    guard let uuid = op.uuid else { return nil }
    dict["o"] = "ss"
    dict["i"] = op.id
    dict["u"] = uuid
    let resolved = op.status == "resolved"
    dict["s"] = resolved ? "x" : "o"
    if resolved, let ra = op.resolvedAt, Int64(ra.rounded()) != tsInt {
      dict["ra"] = Int64(ra.rounded())
    }

  case "snippet.addTag", "snippet.removeTag":
    guard let uuid = op.uuid, let eType = op.entityType, let slug = op.slug else { return nil }
    dict["o"] = op.op == "snippet.addTag" ? "st" : "sr"
    dict["i"] = op.id
    dict["u"] = uuid
    dict["g"] = "\(entityCode(eType)):\(slug)"

  case "snippet.archive":
    guard let uuid = op.uuid else { return nil }
    dict["o"] = "sa"
    dict["i"] = op.id
    dict["u"] = uuid
    if let ar = op.archivedAt, Int64(ar.rounded()) != tsInt { dict["ar"] = Int64(ar.rounded()) }

  case "snippet.unarchive":
    guard let uuid = op.uuid else { return nil }
    dict["o"] = "su"
    dict["i"] = op.id
    dict["u"] = uuid

  case "snippet.delete":
    guard let uuid = op.uuid else { return nil }
    dict["o"] = "sd"
    dict["i"] = op.id
    dict["u"] = uuid

  case "pref.set":
    guard let key = op.prefKey else { return nil }
    dict["o"] = "ps"
    dict["i"] = op.id
    dict["k"] = key
    if let jsonStr = op.prefValueJson,
       let data = jsonStr.data(using: .utf8),
       let obj = try? JSONSerialization.jsonObject(with: data, options: [.fragmentsAllowed]) {
      dict["v"] = obj
    } else {
      dict["v"] = NSNull()
    }

  default:
    return nil
  }

  guard let data = try? JSONSerialization.data(withJSONObject: dict, options: [.sortedKeys]) else {
    return nil
  }
  return String(data: data, encoding: .utf8)
}

func reduceOps(_ rawOps: [BrainOp]) -> MaterializedBrain {
  var seen = Set<String>()
  var unique: [BrainOp] = []
  unique.reserveCapacity(rawOps.count)
  for op in rawOps where !seen.contains(op.id) {
    seen.insert(op.id)
    unique.append(op)
  }
  unique.sort { Stamp(ts: $0.ts, dev: $0.dev, id: $0.id) < Stamp(ts: $1.ts, dev: $1.dev, id: $1.id) }

  struct EntityAcc {
    let type: EntityType
    let slug: String
    var name: String
    var nameStamp: Stamp?
    var role: String?
    var roleStamp: Stamp?
    var description: String?
    var descriptionStamp: Stamp?
    var scope: ProjectScope = .work
    var scopeStamp: Stamp?
    var status: ProjectStatus = .active
    var statusStamp: Stamp?
    var archivedAt: Double?
    var archiveStamp: Stamp?
    var latestAt: Double = 0
    var aliveStamp: Stamp?
    var deletedStamp: Stamp?
  }

  struct TagEntry {
    let tag: TagRef
    var present: Bool
    var stamp: Stamp
  }

  struct SnippetAcc {
    let uuid: String
    var body: String = ""
    var bodyStamp: Stamp?
    var kind: SnippetKind = .thought
    var kindStamp: Stamp?
    var status: ThreadStatus = .open
    var resolvedAt: Double?
    var statusStamp: Stamp?
    var archivedAt: Double?
    var archiveStamp: Stamp?
    var createdAt: Double
    var updatedAt: Double
    var createdStamp: Stamp?
    var tags: [String: TagEntry] = [:]
    var deletedStamp: Stamp?
  }

  var entityMap: [String: EntityAcc] = [:]
  var snippetMap: [String: SnippetAcc] = [:]
  var prefMap: [String: (valueJson: String, stamp: Stamp)] = [:]

  func isNewer(_ cand: Stamp, than cur: Stamp?) -> Bool {
    guard let cur else { return true }
    return cand > cur
  }

  func ensureEntity(_ type: EntityType, _ rawSlug: String, fallbackName: String? = nil) -> String {
    let s = slugify(rawSlug)
    guard !s.isEmpty else { return "" }
    let key = "\(type.rawValue):\(s)"
    if entityMap[key] == nil {
      let cleanName = fallbackName?.trimmingCharacters(in: .whitespacesAndNewlines)
      entityMap[key] = EntityAcc(type: type, slug: s, name: (cleanName?.isEmpty == false ? cleanName! : s))
    }
    return key
  }

  func ensureSnippet(_ uuid: String, fallbackCreatedAt: Double) {
    if snippetMap[uuid] == nil {
      snippetMap[uuid] = SnippetAcc(uuid: uuid, createdAt: fallbackCreatedAt, updatedAt: fallbackCreatedAt)
    }
  }

  for op in unique {
    let stamp = Stamp(ts: op.ts, dev: op.dev, id: op.id)

    switch op.op {
    case "entity.upsert":
      guard let type = op.entityType, let rawSlug = op.slug else { continue }
      let key = ensureEntity(type, rawSlug, fallbackName: op.name)
      guard var acc = entityMap[key] else { continue }
      if op.ts > acc.latestAt { acc.latestAt = op.ts }
      if isNewer(stamp, than: acc.aliveStamp) { acc.aliveStamp = stamp }
      if let n = op.name?.trimmingCharacters(in: .whitespacesAndNewlines), !n.isEmpty, isNewer(stamp, than: acc.nameStamp) {
        acc.name = n
        acc.nameStamp = stamp
      }
      if let r = op.role, isNewer(stamp, than: acc.roleStamp) {
        acc.role = r
        acc.roleStamp = stamp
      }
      if let d = op.description, isNewer(stamp, than: acc.descriptionStamp) {
        acc.description = d
        acc.descriptionStamp = stamp
      }
      if let sc = op.scope, isNewer(stamp, than: acc.scopeStamp) {
        acc.scope = sc
        acc.scopeStamp = stamp
      }
      if let stRaw = op.status, let st = ProjectStatus(rawValue: stRaw), isNewer(stamp, than: acc.statusStamp) {
        acc.status = st
        acc.statusStamp = stamp
      }
      if let ar = op.archivedAt, isNewer(stamp, than: acc.archiveStamp) {
        acc.archivedAt = ar > 0 ? ar : nil
        acc.archiveStamp = stamp
      }
      entityMap[key] = acc

    case "entity.delete":
      guard let type = op.entityType, let rawSlug = op.slug else { continue }
      let key = ensureEntity(type, rawSlug)
      guard var acc = entityMap[key] else { continue }
      if isNewer(stamp, than: acc.deletedStamp) { acc.deletedStamp = stamp }
      entityMap[key] = acc

    case "snippet.create":
      guard let uuid = op.uuid, let body = op.body else { continue }
      let created = op.createdAt ?? op.ts
      ensureSnippet(uuid, fallbackCreatedAt: created)
      guard var acc = snippetMap[uuid] else { continue }
      if acc.createdStamp == nil || created < acc.createdAt {
        acc.createdAt = created
        acc.createdStamp = stamp
      }
      if op.ts > acc.updatedAt { acc.updatedAt = op.ts }
      if isNewer(stamp, than: acc.bodyStamp) {
        acc.body = body
        acc.bodyStamp = stamp
      }
      if let k = op.kind, isNewer(stamp, than: acc.kindStamp) {
        acc.kind = k
        acc.kindStamp = stamp
      }
      if let stRaw = op.status, let st = ThreadStatus(rawValue: stRaw), isNewer(stamp, than: acc.statusStamp) {
        acc.status = st
        acc.resolvedAt = st == .resolved ? (op.resolvedAt ?? op.ts) : nil
        acc.statusStamp = stamp
      }
      if let ar = op.archivedAt, isNewer(stamp, than: acc.archiveStamp) {
        acc.archivedAt = ar
        acc.archiveStamp = stamp
      }
      if let rawTags = op.tags {
        for pair in rawTags where pair.count == 2 {
          guard let eType = EntityType(rawValue: pair[0]) else { continue }
          let key = ensureEntity(eType, pair[1])
          guard !key.isEmpty, let normSlug = entityMap[key]?.slug else { continue }
          let tag = TagRef(type: eType, slug: normSlug)
          if isNewer(stamp, than: acc.tags[key]?.stamp) {
            acc.tags[key] = TagEntry(tag: tag, present: true, stamp: stamp)
          }
        }
      }
      snippetMap[uuid] = acc

    case "snippet.setBody":
      guard let uuid = op.uuid, let body = op.body else { continue }
      ensureSnippet(uuid, fallbackCreatedAt: op.ts)
      guard var acc = snippetMap[uuid] else { continue }
      if isNewer(stamp, than: acc.bodyStamp) {
        acc.body = body
        acc.bodyStamp = stamp
      }
      if op.ts > acc.updatedAt { acc.updatedAt = op.ts }
      snippetMap[uuid] = acc

    case "snippet.setKind":
      guard let uuid = op.uuid, let kind = op.kind else { continue }
      ensureSnippet(uuid, fallbackCreatedAt: op.ts)
      guard var acc = snippetMap[uuid] else { continue }
      if isNewer(stamp, than: acc.kindStamp) {
        acc.kind = kind
        acc.kindStamp = stamp
        if kind != .thread && isNewer(stamp, than: acc.statusStamp) {
          acc.status = .open
          acc.resolvedAt = nil
          acc.statusStamp = stamp
        }
      }
      snippetMap[uuid] = acc

    case "snippet.setStatus":
      guard let uuid = op.uuid, let stRaw = op.status, let st = ThreadStatus(rawValue: stRaw) else { continue }
      ensureSnippet(uuid, fallbackCreatedAt: op.ts)
      guard var acc = snippetMap[uuid] else { continue }
      if isNewer(stamp, than: acc.statusStamp) {
        acc.status = st
        acc.resolvedAt = st == .resolved ? (op.resolvedAt ?? op.ts) : nil
        acc.statusStamp = stamp
      }
      snippetMap[uuid] = acc

    case "snippet.addTag":
      guard let uuid = op.uuid, let eType = op.entityType, let rawSlug = op.slug else { continue }
      ensureSnippet(uuid, fallbackCreatedAt: op.ts)
      let key = ensureEntity(eType, rawSlug)
      guard !key.isEmpty, let normSlug = entityMap[key]?.slug, var acc = snippetMap[uuid] else { continue }
      if isNewer(stamp, than: acc.tags[key]?.stamp) {
        acc.tags[key] = TagEntry(tag: TagRef(type: eType, slug: normSlug), present: true, stamp: stamp)
      }
      snippetMap[uuid] = acc

    case "snippet.removeTag":
      guard let uuid = op.uuid, let eType = op.entityType, let rawSlug = op.slug else { continue }
      ensureSnippet(uuid, fallbackCreatedAt: op.ts)
      let normSlug = slugify(rawSlug)
      let key = "\(eType.rawValue):\(normSlug)"
      guard !normSlug.isEmpty, var acc = snippetMap[uuid] else { continue }
      if isNewer(stamp, than: acc.tags[key]?.stamp) {
        acc.tags[key] = TagEntry(tag: TagRef(type: eType, slug: normSlug), present: false, stamp: stamp)
      }
      snippetMap[uuid] = acc

    case "snippet.archive":
      guard let uuid = op.uuid else { continue }
      ensureSnippet(uuid, fallbackCreatedAt: op.ts)
      guard var acc = snippetMap[uuid] else { continue }
      if isNewer(stamp, than: acc.archiveStamp) {
        acc.archivedAt = op.archivedAt ?? op.ts
        acc.archiveStamp = stamp
      }
      snippetMap[uuid] = acc

    case "snippet.unarchive":
      guard let uuid = op.uuid else { continue }
      ensureSnippet(uuid, fallbackCreatedAt: op.ts)
      guard var acc = snippetMap[uuid] else { continue }
      if isNewer(stamp, than: acc.archiveStamp) {
        acc.archivedAt = nil
        acc.archiveStamp = stamp
      }
      snippetMap[uuid] = acc

    case "snippet.delete":
      guard let uuid = op.uuid else { continue }
      ensureSnippet(uuid, fallbackCreatedAt: op.ts)
      guard var acc = snippetMap[uuid] else { continue }
      if isNewer(stamp, than: acc.deletedStamp) { acc.deletedStamp = stamp }
      snippetMap[uuid] = acc

    case "pref.set":
      guard let key = op.prefKey, let valJson = op.prefValueJson else { continue }
      if isNewer(stamp, than: prefMap[key]?.stamp) {
        prefMap[key] = (valJson, stamp)
      }

    default:
      break
    }
  }

  var deletedEntities = Set<String>()
  var livingEntities: [String: BrainEntity] = [:]
  for (key, acc) in entityMap {
    let deleted: Bool
    if let del = acc.deletedStamp {
      deleted = acc.aliveStamp.map { del > $0 } ?? true
    } else {
      deleted = false
    }
    if deleted {
      deletedEntities.insert(key)
    } else {
      livingEntities[key] = BrainEntity(
        type: acc.type,
        slug: acc.slug,
        name: acc.name,
        role: acc.role,
        description: acc.description,
        scope: acc.scope,
        status: acc.status,
        archivedAt: acc.archivedAt,
        latestAt: acc.latestAt
      )
    }
  }

  var snippets: [BrainSnippet] = []
  for acc in snippetMap.values {
    guard acc.deletedStamp == nil else { continue }
    guard !acc.body.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { continue }
    var activeTags: [TagRef] = []
    for entry in acc.tags.values where entry.present && !deletedEntities.contains(entry.tag.id) {
      activeTags.append(entry.tag)
    }
    activeTags.sort { a, b in
      a.type == b.type ? a.slug < b.slug : a.type.rawValue < b.type.rawValue
    }

    let isOpenThread = acc.archivedAt == nil && acc.kind == .thread && acc.status == .open
    let activityTs = max(acc.createdAt, acc.updatedAt)
    if acc.archivedAt == nil {
      for tag in activeTags {
        livingEntities[tag.id]?.snippetCount += 1
        if isOpenThread { livingEntities[tag.id]?.openThreadCount += 1 }
        if activityTs > (livingEntities[tag.id]?.latestAt ?? 0) {
          livingEntities[tag.id]?.latestAt = activityTs
        }
      }
    }

    snippets.append(
      BrainSnippet(
        uuid: acc.uuid,
        body: acc.body,
        kind: acc.kind,
        status: acc.kind == .thread ? acc.status : .open,
        resolvedAt: acc.kind == .thread && acc.status == .resolved ? acc.resolvedAt : nil,
        archivedAt: acc.archivedAt,
        createdAt: acc.createdAt,
        tags: activeTags
      )
    )
  }

  snippets.sort {
    if $0.createdAt != $1.createdAt { return $0.createdAt > $1.createdAt }
    return $0.uuid < $1.uuid
  }
  let entities = livingEntities.values.sorted {
    if $0.latestAt != $1.latestAt { return $0.latestAt > $1.latestAt }
    if $0.snippetCount != $1.snippetCount { return $0.snippetCount > $1.snippetCount }
    return $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending
  }

  let prefs = prefMap.mapValues(\.valueJson)
  return MaterializedBrain(entities: entities, snippets: snippets, prefs: prefs, opCount: unique.count)
}
