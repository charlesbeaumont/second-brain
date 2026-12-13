import Foundation
import Observation
import UIKit

enum BrainTab: String, CaseIterable, Identifiable, Sendable {
  case inbox
  case date
  case people
  case projects
  case topics
  case threads
  case logbook

  var id: String { rawValue }

  var title: String {
    switch self {
    case .inbox: "Inbox"
    case .date: "Date"
    case .people: "People"
    case .projects: "Projects"
    case .topics: "Topics"
    case .threads: "Threads"
    case .logbook: "Logbook"
    }
  }

  var entityType: EntityType? {
    switch self {
    case .people: .person
    case .projects: .project
    case .topics: .topic
    default: nil
    }
  }
}

struct SnippetSection: Identifiable {
  let id: String
  let title: String
  let subtitle: String?
  let items: [BrainSnippet]
}

@Observable
@MainActor
final class BrainModel {
  static let pushDebounceSeconds: UInt64 = 1

  let store = SyncStore()

  var entities: [BrainEntity] = []
  var snippets: [BrainSnippet] = []
  var opCount: Int = 0
  var fileCount: Int = 0
  var lastPulledSeq: Int = 0
  var lastSyncedAt: Date?
  var isSyncing: Bool = false
  var hasPendingPush: Bool = false
  var lastError: String?

  var activeTab: BrainTab = .date {
    didSet { if activeTab != oldValue { pinnedThreadStatus.removeAll() } }
  }
  var searchText: String = ""
  var selectedEntity: BrainEntity? {
    didSet { if selectedEntity?.id != oldValue?.id { pinnedThreadStatus.removeAll() } }
  }
  var daysVisible: Int = 30
  var pinnedThreadStatus: [String: ThreadStatus] = [:]
  var themeName: String = UserDefaults.standard.string(forKey: "second-brain.theme") ?? "System" {
    didSet { UserDefaults.standard.set(themeName, forKey: "second-brain.theme") }
  }

  private var entityLookup: [String: BrainEntity] = [:]
  private var debounceTask: Task<Void, Never>?

  init() {
    reloadLocal()
  }

  var isCloudConfigured: Bool {
    store.isConfigured
  }

  func reloadLocal() {
    let loaded = store.loadAll()
    entities = loaded.brain.entities
    snippets = loaded.brain.snippets
    opCount = loaded.brain.opCount
    fileCount = loaded.fileCount
    lastPulledSeq = loaded.lastPulledSeq
    lastSyncedAt = loaded.lastSyncedAt
    entityLookup = Dictionary(uniqueKeysWithValues: entities.map { ($0.id, $0) })
  }

  func syncNow(fromDebounce: Bool = false, fullPull: Bool = false) async {
    if !fromDebounce {
      debounceTask?.cancel()
    }
    debounceTask = nil
    guard isCloudConfigured else {
      reloadLocal()
      return
    }
    guard !isSyncing else { return }
    isSyncing = true
    defer { isSyncing = false }

    do {
      let storeRef = store
      // Detach from SwiftUI .refreshable gesture task so releasing pull-to-refresh never aborts the request
      _ = try await Task.detached(priority: .userInitiated) {
        try await storeRef.syncWithCloud(fullPull: fullPull)
      }.value
      hasPendingPush = false
      lastError = nil
      reloadLocal()
    } catch is CancellationError {
      return
    } catch let urlErr as URLError where urlErr.code == .cancelled {
      return
    } catch {
      lastError = error.localizedDescription
    }
  }

  func flushIfPending() {
    guard hasPendingPush, isCloudConfigured else { return }
    debounceTask?.cancel()
    debounceTask = nil
    var bgTaskId: UIBackgroundTaskIdentifier = .invalid
    bgTaskId = UIApplication.shared.beginBackgroundTask(withName: "SecondBrainCloudPush") {
      if bgTaskId != .invalid {
        UIApplication.shared.endBackgroundTask(bgTaskId)
        bgTaskId = .invalid
      }
    }
    Task { @MainActor in
      defer {
        if bgTaskId != .invalid {
          UIApplication.shared.endBackgroundTask(bgTaskId)
          bgTaskId = .invalid
        }
      }
      await self.syncNow(fromDebounce: true)
    }
  }

  private func scheduleDebouncedPush() {
    hasPendingPush = true
    guard isCloudConfigured else { return }
    debounceTask?.cancel()
    debounceTask = Task { [weak self] in
      try? await Task.sleep(nanoseconds: Self.pushDebounceSeconds * 1_000_000_000)
      guard !Task.isCancelled, let self else { return }
      await self.syncNow(fromDebounce: true)
    }
  }

  func connectCloud(url: String, token: String, encryptionKey: String? = nil) async {
    guard !isSyncing else { return }
    isSyncing = true
    lastError = nil
    do {
      _ = try await store.verifyAndSave(url: url, token: token, encryptionKey: encryptionKey)
      isSyncing = false
      await syncNow(fullPull: true)
    } catch {
      isSyncing = false
      lastError = error.localizedDescription
    }
  }

  func disconnectCloud() {
    debounceTask?.cancel()
    debounceTask = nil
    store.disconnect()
    lastPulledSeq = 0
    lastSyncedAt = nil
    lastError = nil
  }

  func entity(for ref: TagRef) -> BrainEntity? {
    entityLookup[ref.id]
  }

  var openThreadCount: Int {
    snippets.filter { !$0.isArchived && $0.kind == .thread && $0.status == .open }.count
  }

  var inboxCount: Int {
    snippets.filter { !$0.isArchived && $0.isUnassigned }.count
  }

  var archivedSnippets: [BrainSnippet] {
    snippets.filter(\.isArchived)
  }

  var showingDirectory: Bool {
    activeTab.entityType != nil && selectedEntity == nil && searchText.trimmingCharacters(in: .whitespaces).isEmpty
  }

  func directoryEntities() -> [BrainEntity] {
    guard let type = activeTab.entityType else { return [] }
    return entities.filter { $0.type == type }
  }

  func filteredSnippets() -> [BrainSnippet] {
    let q = searchText.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    return snippets.filter { snippet in
      if activeTab == .logbook {
        if !snippet.isArchived { return false }
      } else if snippet.isArchived {
        return false
      }
      if let sel = selectedEntity, !snippet.tags.contains(sel.tagRef) { return false }
      if activeTab == .inbox && !snippet.isUnassigned { return false }
      if activeTab == .threads && snippet.kind != .thread { return false }
      if !q.isEmpty {
        if snippet.body.lowercased().contains(q) { return true }
        if snippet.kind.rawValue.hasPrefix(q) { return true }
        for tag in snippet.tags {
          if let name = entityLookup[tag.id]?.name.lowercased(), name.contains(q) { return true }
          if tag.slug.contains(q) { return true }
        }
        return false
      }
      return true
    }
  }

  func sections() -> (sections: [SnippetSection], remainingOlder: Int) {
    let items = filteredSnippets()
    let q = searchText.trimmingCharacters(in: .whitespacesAndNewlines)

    if activeTab == .logbook {
      let sorted = items.sorted { ($0.archivedAt ?? $0.createdAt) > ($1.archivedAt ?? $1.createdAt) }
      return (sorted.isEmpty ? [] : [SnippetSection(id: "logbook", title: "Logbook", subtitle: nil, items: sorted)], 0)
    }

    if activeTab == .inbox {
      return (items.isEmpty ? [] : [SnippetSection(id: "inbox", title: "Inbox", subtitle: nil, items: items)], 0)
    }

    if activeTab == .threads {
      let open = items.filter { (pinnedThreadStatus[$0.uuid] ?? $0.status) == .open }
      let resolved = items.filter { (pinnedThreadStatus[$0.uuid] ?? $0.status) == .resolved }
      var out: [SnippetSection] = []
      if !open.isEmpty { out.append(SnippetSection(id: "open", title: "Active threads", subtitle: nil, items: open)) }
      if !resolved.isEmpty { out.append(SnippetSection(id: "resolved", title: "Resolved", subtitle: nil, items: resolved)) }
      return (out, 0)
    }

    var visible = items
    var remaining = 0
    if activeTab == .date && q.isEmpty && selectedEntity == nil {
      let cal = Calendar.current
      let startOfToday = cal.startOfDay(for: Date())
      let cutoff = cal.date(byAdding: .day, value: -(daysVisible - 1), to: startOfToday) ?? startOfToday
      let cutoffMs = cutoff.timeIntervalSince1970 * 1000
      visible = items.filter { $0.createdAt >= cutoffMs }
      remaining = items.count - visible.count
    }

    var cal = Calendar(identifier: .gregorian)
    cal.firstWeekday = 2
    let nowWeekStart = weekStart(for: Date(), calendar: cal)
    let fmt = DateFormatter()
    fmt.dateFormat = "MMM d"

    var orderedKeys: [Date] = []
    var buckets: [Date: [BrainSnippet]] = [:]
    for item in visible {
      let ws = weekStart(for: item.createdDate, calendar: cal)
      if buckets[ws] == nil { orderedKeys.append(ws) }
      buckets[ws, default: []].append(item)
    }

    let result = orderedKeys.map { ws -> SnippetSection in
      let diffWeeks = cal.dateComponents([.weekOfYear], from: ws, to: nowWeekStart).weekOfYear ?? 0
      let end = cal.date(byAdding: .day, value: 6, to: ws) ?? ws
      let range = "\(fmt.string(from: ws)) – \(fmt.string(from: end))"
      let title: String
      if diffWeeks <= 0 { title = "This week" }
      else if diffWeeks == 1 { title = "Last week" }
      else { title = "Week of \(fmt.string(from: ws))" }
      let sortedItems = (buckets[ws] ?? []).sorted { a, b in
        let aStatus = pinnedThreadStatus[a.uuid] ?? a.status
        let bStatus = pinnedThreadStatus[b.uuid] ?? b.status
        let aOpen = (a.kind == .thread && aStatus == .open) ? 1 : 0
        let bOpen = (b.kind == .thread && bStatus == .open) ? 1 : 0
        if selectedEntity != nil && aOpen != bOpen { return aOpen > bOpen }
        return a.createdAt > b.createdAt
      }
      return SnippetSection(id: "w-\(ws.timeIntervalSince1970)", title: title, subtitle: range, items: sortedItems)
    }
    return (result, remaining)
  }

  private func weekStart(for date: Date, calendar: Calendar) -> Date {
    let comps = calendar.dateComponents([.yearForWeekOfYear, .weekOfYear], from: date)
    return calendar.date(from: comps) ?? calendar.startOfDay(for: date)
  }

  func loadMoreMonths() {
    daysVisible += 60
  }

  // MARK: - Mutations (instant local append; immediate push for capture/edit/delete, 20s debounce for rapid tag toggles)

  private func commit(_ ops: [BrainOp], immediate: Bool = false) {
    do {
      try store.append(ops)
      lastError = nil
      reloadLocal()
      if immediate {
        hasPendingPush = true
        flushIfPending()
      } else {
        scheduleDebouncedPush()
      }
    } catch {
      lastError = error.localizedDescription
    }
  }

  func capture(body: String, kind: SnippetKind, tags: [TagRef], newEntities: [(EntityType, String)] = []) {
    let trimmed = body.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmed.isEmpty else { return }
    var ops: [BrainOp] = []
    var allTags = tags
    for (type, name) in newEntities {
      let s = slugify(name)
      guard !s.isEmpty else { continue }
      ops.append(.entityUpsert(dev: store.deviceId, entityType: type, slug: s, name: name))
      let ref = TagRef(type: type, slug: s)
      if !allTags.contains(ref) { allTags.append(ref) }
    }
    ops.append(.snippetCreate(dev: store.deviceId, body: body, kind: kind, status: .open, tags: allTags))
    commit(ops, immediate: true)
  }

  func editBody(_ snippet: BrainSnippet, body: String) {
    let trimmed = body.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmed.isEmpty, body != snippet.body else { return }
    commit([.snippetSetBody(dev: store.deviceId, uuid: snippet.uuid, body: body)], immediate: true)
  }

  func toggleThread(_ snippet: BrainSnippet) {
    guard snippet.kind == .thread else { return }
    if pinnedThreadStatus[snippet.uuid] == nil {
      pinnedThreadStatus[snippet.uuid] = snippet.status
    }
    let next: ThreadStatus = snippet.status == .resolved ? .open : .resolved
    commit([.snippetSetStatus(dev: store.deviceId, uuid: snippet.uuid, status: next)])
  }

  func setKind(_ snippet: BrainSnippet, kind: SnippetKind) {
    commit([.snippetSetKind(dev: store.deviceId, uuid: snippet.uuid, kind: kind)])
  }

  func toggleTag(_ snippet: BrainSnippet, entity: BrainEntity) {
    if snippet.tags.contains(entity.tagRef) {
      commit([.snippetRemoveTag(dev: store.deviceId, uuid: snippet.uuid, tag: entity.tagRef)])
    } else {
      commit([.snippetAddTag(dev: store.deviceId, uuid: snippet.uuid, tag: entity.tagRef)])
    }
  }

  func createAndAddTag(_ snippet: BrainSnippet, type: EntityType, name: String) {
    let clean = name.trimmingCharacters(in: .whitespacesAndNewlines)
    let s = slugify(clean)
    guard !clean.isEmpty, !s.isEmpty else { return }
    let tag = TagRef(type: type, slug: s)
    commit([
      .entityUpsert(dev: store.deviceId, entityType: type, slug: s, name: clean),
      .snippetAddTag(dev: store.deviceId, uuid: snippet.uuid, tag: tag),
    ])
  }

  func toggleArchive(_ snippet: BrainSnippet) {
    let op: BrainOp = snippet.isArchived
      ? .snippetUnarchive(dev: store.deviceId, uuid: snippet.uuid)
      : .snippetArchive(dev: store.deviceId, uuid: snippet.uuid)
    commit([op], immediate: true)
  }

  func emptyLogbook() {
    let ops = archivedSnippets.map { BrainOp.snippetDelete(dev: store.deviceId, uuid: $0.uuid) }
    guard !ops.isEmpty else { return }
    commit(ops, immediate: true)
  }

  func bulkArchive(_ uuids: Set<String>) {
    let ops = uuids.map { BrainOp.snippetArchive(dev: store.deviceId, uuid: $0) }
    guard !ops.isEmpty else { return }
    commit(ops, immediate: true)
  }

  func bulkUnarchive(_ uuids: Set<String>) {
    let ops = uuids.map { BrainOp.snippetUnarchive(dev: store.deviceId, uuid: $0) }
    guard !ops.isEmpty else { return }
    commit(ops, immediate: true)
  }

  func bulkDelete(_ uuids: Set<String>) {
    let ops = uuids.map { BrainOp.snippetDelete(dev: store.deviceId, uuid: $0) }
    guard !ops.isEmpty else { return }
    commit(ops, immediate: true)
  }

  func bulkSetKind(_ uuids: Set<String>, kind: SnippetKind) {
    let ops = uuids.map { BrainOp.snippetSetKind(dev: store.deviceId, uuid: $0, kind: kind) }
    guard !ops.isEmpty else { return }
    commit(ops, immediate: true)
  }

  func bulkAddTag(_ uuids: Set<String>, entity: BrainEntity) {
    let ops = uuids.map { BrainOp.snippetAddTag(dev: store.deviceId, uuid: $0, tag: entity.tagRef) }
    guard !ops.isEmpty else { return }
    commit(ops, immediate: true)
  }

  func deleteSnippet(_ snippet: BrainSnippet) {
    commit([.snippetDelete(dev: store.deviceId, uuid: snippet.uuid)], immediate: true)
  }
}
