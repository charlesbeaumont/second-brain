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

struct EntitySection: Identifiable {
  let id: String
  let title: String?
  let isArchived: Bool
  let items: [BrainEntity]
}

@Observable
@MainActor
final class BrainModel {
  static let pushDebounceSeconds: UInt64 = 1
  private static let mruStorageKey = "second-brain.mru-tags"

  let store = SyncStore()
  let semanticIndex = SemanticIndex()

  var entities: [BrainEntity] = []
  var snippets: [BrainSnippet] = []
  var prefs: [String: String] = [:]
  var semanticScores: [String: Double] = [:]
  var semanticExtraUuids: [String] = []
  var opCount: Int = 0
  var fileCount: Int = 0
  var lastPulledSeq: Int = 0
  var lastSyncedAt: Date?
  var isSyncing: Bool = false
  var hasPendingPush: Bool = false
  var lastError: String?

  var activeTab: BrainTab = .date {
    didSet {
      if activeTab != oldValue {
        pinnedThreadStatus.removeAll()
        retainedUuids.removeAll()
      }
    }
  }
  var searchText: String = "" {
    didSet {
      if searchText != oldValue {
        scheduleSemanticSearch()
      }
    }
  }
  var selectedEntity: BrainEntity? {
    didSet {
      if selectedEntity?.id != oldValue?.id {
        pinnedThreadStatus.removeAll()
        retainedUuids.removeAll()
      }
    }
  }
  var daysVisible: Int = 30
  var pinnedThreadStatus: [String: ThreadStatus] = [:]
  var retainedUuids: Set<String> = []
  var mruTags: [String: Double] =
    (UserDefaults.standard.dictionary(forKey: "second-brain.mru-tags") as? [String: Double]) ?? [:]
  private var applyingSyncedTheme = false
  var themeName: String = UserDefaults.standard.string(forKey: "second-brain.theme") ?? "System" {
    didSet {
      UserDefaults.standard.set(themeName, forKey: "second-brain.theme")
      guard !applyingSyncedTheme, themeName != oldValue else { return }
      syncThemePreference(themeName)
    }
  }

  private var entityLookup: [String: BrainEntity] = [:]
  private var debounceTask: Task<Void, Never>?
  private var indexTask: Task<Void, Never>?
  private var semanticSearchTask: Task<Void, Never>?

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
    prefs = loaded.brain.prefs
    opCount = loaded.brain.opCount
    fileCount = loaded.fileCount
    lastPulledSeq = loaded.lastPulledSeq
    lastSyncedAt = loaded.lastSyncedAt
    entityLookup = Dictionary(uniqueKeysWithValues: entities.map { ($0.id, $0) })
    applySyncedThemeIfPresent()
    scheduleSemanticIndexing()
  }

  private func scheduleSemanticIndexing() {
    let snapshot = snippets
    let idx = semanticIndex
    indexTask?.cancel()
    indexTask = Task.detached(priority: .utility) {
      await idx.index(snippets: snapshot)
      await MainActor.run { [weak self] in
        guard let self, self.searchText.trimmingCharacters(in: .whitespacesAndNewlines).count >= 3 else { return }
        self.scheduleSemanticSearch()
      }
    }
  }

  private func scheduleSemanticSearch() {
    semanticSearchTask?.cancel()
    let q = searchText.trimmingCharacters(in: .whitespacesAndNewlines)
    guard q.count >= 3 else {
      semanticScores = [:]
      semanticExtraUuids = []
      return
    }
    let candidates = baseViewSnippets()
    let exactIds = Set(filteredSnippets().map(\.uuid))
    let idx = semanticIndex
    semanticSearchTask = Task { [weak self] in
      try? await Task.sleep(nanoseconds: 160_000_000)
      guard !Task.isCancelled else { return }
      let hits = await idx.search(query: q, candidates: candidates, excluding: exactIds)
      guard !Task.isCancelled, let self else { return }
      var scores: [String: Double] = [:]
      var uuids: [String] = []
      for hit in hits {
        scores[hit.uuid] = hit.score
        uuids.append(hit.uuid)
      }
      self.semanticScores = scores
      self.semanticExtraUuids = uuids
    }
  }

  func suggestTags(for snippet: BrainSnippet) async -> [LocalTagSuggestion] {
    await semanticIndex.suggestTags(for: snippet, allSnippets: snippets, entities: entities)
  }

  private func applySyncedThemeIfPresent() {
    guard let raw = prefs["theme"], let data = raw.data(using: .utf8),
          let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
          let mode = obj["mode"] as? String
    else { return }
    let resolvedName: String
    if mode == "system" {
      resolvedName = "System"
    } else if mode == "fixed",
              let themeObj = obj["theme"] as? [String: Any],
              let name = themeObj["name"] as? String,
              BrainTheme.presets.contains(where: { $0.name == name }) {
      resolvedName = name
    } else {
      return
    }
    if resolvedName != themeName {
      applyingSyncedTheme = true
      themeName = resolvedName
      applyingSyncedTheme = false
    }
  }

  private func syncThemePreference(_ name: String) {
    let payload: [String: Any]
    if name == "System" {
      payload = ["mode": "system", "lightName": "Ember Light", "darkName": "Ember Dark"]
    } else {
      payload = ["mode": "fixed", "theme": ["name": name]]
    }
    guard let data = try? JSONSerialization.data(withJSONObject: payload, options: [.sortedKeys]),
          let json = String(data: data, encoding: .utf8)
    else { return }
    commit([.prefSet(dev: store.deviceId, key: "theme", valueJson: json)])
  }

  func recordMru(_ tagIds: [String]) {
    guard !tagIds.isEmpty else { return }
    let now = Date().timeIntervalSince1970 * 1000
    for id in tagIds { mruTags[id] = now }
    UserDefaults.standard.set(mruTags, forKey: Self.mruStorageKey)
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
      let outcome = try await Task.detached(priority: .userInitiated) {
        try await storeRef.syncWithCloud(fullPull: fullPull)
      }.value
      hasPendingPush = false
      lastError = outcome.tooLarge > 0 ? "\(outcome.tooLarge) too large to sync" : nil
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
    guard activeTab.entityType != nil, selectedEntity == nil else { return false }
    return directoryQuery.isEmpty || !directoryEntities().isEmpty
  }

  private var directoryQuery: String {
    searchText.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
  }

  func directoryEntities() -> [BrainEntity] {
    guard let type = activeTab.entityType else { return [] }
    let q = directoryQuery
    return entities.filter {
      $0.type == type && (q.isEmpty || $0.name.lowercased().contains(q) || $0.slug.contains(q))
    }
  }

  func openTopDirectoryMatch() {
    guard showingDirectory, !directoryQuery.isEmpty,
          let top = directorySections().first?.items.first else { return }
    openEntity(top)
  }

  func openEntity(_ entity: BrainEntity) {
    selectedEntity = entity
    searchText = ""
  }

  func directorySections() -> [EntitySection] {
    guard let type = activeTab.entityType else { return [] }
    let all = directoryEntities()
    let active = all.filter { !$0.isArchived }
    let archived = all.filter(\.isArchived)
    var sections: [EntitySection] = []

    if (type == .project || type == .topic) && active.contains(where: { $0.scope == .personal }) {
      let work = active.filter { $0.scope != .personal }
      let personal = active.filter { $0.scope == .personal }
      if !work.isEmpty {
        sections.append(EntitySection(id: "work", title: "Work", isArchived: false, items: work))
      }
      if !personal.isEmpty {
        sections.append(EntitySection(id: "personal", title: "Personal", isArchived: false, items: personal))
      }
    } else if !active.isEmpty {
      sections.append(EntitySection(id: "active", title: nil, isArchived: false, items: active))
    }

    if !archived.isEmpty {
      sections.append(EntitySection(id: "archived", title: "Archived", isArchived: true, items: archived))
    }
    return sections
  }

  func isLeaving(_ snippet: BrainSnippet) -> Bool {
    if activeTab == .inbox && !snippet.isUnassigned { return true }
    if activeTab == .threads && (snippet.kind != .thread || snippet.status == .resolved) { return true }
    return false
  }

  private func baseViewSnippets() -> [BrainSnippet] {
    snippets.filter { snippet in
      if activeTab == .logbook {
        if !snippet.isArchived { return false }
      } else if snippet.isArchived {
        return false
      }
      if let sel = selectedEntity, !snippet.tags.contains(sel.tagRef) { return false }
      if activeTab == .inbox && !snippet.isUnassigned && !retainedUuids.contains(snippet.uuid) { return false }
      if activeTab == .threads {
        let isOpen = snippet.kind == .thread && snippet.status == .open
        if !isOpen && !retainedUuids.contains(snippet.uuid) { return false }
      }
      return true
    }
  }

  func filteredSnippets() -> [BrainSnippet] {
    let q = searchText.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    return baseViewSnippets().filter { snippet in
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
    let exactItems = filteredSnippets()
    let q = searchText.trimmingCharacters(in: .whitespacesAndNewlines)
    var items = exactItems
    if q.count >= 3 && !semanticExtraUuids.isEmpty {
      let byUuid = Dictionary(uniqueKeysWithValues: baseViewSnippets().map { ($0.uuid, $0) })
      let exactSet = Set(exactItems.map(\.uuid))
      for uuid in semanticExtraUuids where !exactSet.contains(uuid) {
        if let hit = byUuid[uuid] { items.append(hit) }
      }
    }

    if activeTab == .logbook {
      let sorted = items.sorted { ($0.archivedAt ?? $0.createdAt) > ($1.archivedAt ?? $1.createdAt) }
      return (sorted.isEmpty ? [] : [SnippetSection(id: "logbook", title: "Logbook", subtitle: nil, items: sorted)], 0)
    }

    if activeTab == .inbox {
      return (items.isEmpty ? [] : [SnippetSection(id: "inbox", title: "Inbox", subtitle: nil, items: items)], 0)
    }

    if activeTab == .threads {
      return (items.isEmpty ? [] : [SnippetSection(id: "open", title: "Active threads", subtitle: nil, items: items)], 0)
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
    recordMru(allTags.map(\.id))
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
    if activeTab == .threads && next == .resolved {
      retainedUuids.insert(snippet.uuid)
    }
    commit([.snippetSetStatus(dev: store.deviceId, uuid: snippet.uuid, status: next)])
  }

  func setKind(_ snippet: BrainSnippet, kind: SnippetKind) {
    if activeTab == .threads && kind != .thread {
      retainedUuids.insert(snippet.uuid)
    }
    commit([.snippetSetKind(dev: store.deviceId, uuid: snippet.uuid, kind: kind)])
  }

  func toggleTag(_ snippet: BrainSnippet, entity: BrainEntity) {
    if snippet.tags.contains(entity.tagRef) {
      commit([.snippetRemoveTag(dev: store.deviceId, uuid: snippet.uuid, tag: entity.tagRef)])
    } else {
      if activeTab == .inbox && snippet.isUnassigned {
        retainedUuids.insert(snippet.uuid)
      }
      recordMru([entity.id])
      commit([.snippetAddTag(dev: store.deviceId, uuid: snippet.uuid, tag: entity.tagRef)])
    }
  }

  func createAndAddTag(_ snippet: BrainSnippet, type: EntityType, name: String) {
    let clean = name.trimmingCharacters(in: .whitespacesAndNewlines)
    let s = slugify(clean)
    guard !clean.isEmpty, !s.isEmpty else { return }
    let tag = TagRef(type: type, slug: s)
    if activeTab == .inbox && snippet.isUnassigned {
      retainedUuids.insert(snippet.uuid)
    }
    recordMru([tag.id])
    commit([
      .entityUpsert(dev: store.deviceId, entityType: type, slug: s, name: clean),
      .snippetAddTag(dev: store.deviceId, uuid: snippet.uuid, tag: tag),
    ])
  }

  func toggleArchiveEntity(_ entity: BrainEntity) {
    let nextArchived: Double = entity.isArchived ? 0 : Date().timeIntervalSince1970 * 1000
    commit([
      .entityUpsert(
        dev: store.deviceId,
        entityType: entity.type,
        slug: entity.slug,
        name: entity.name,
        role: entity.role,
        description: entity.description,
        scope: entity.scope,
        projectStatus: entity.status,
        archivedAt: nextArchived
      )
    ], immediate: true)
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
    if activeTab == .inbox {
      for id in uuids { retainedUuids.insert(id) }
    }
    recordMru([entity.id])
    let ops = uuids.map { BrainOp.snippetAddTag(dev: store.deviceId, uuid: $0, tag: entity.tagRef) }
    guard !ops.isEmpty else { return }
    commit(ops, immediate: true)
  }

  func deleteSnippet(_ snippet: BrainSnippet) {
    commit([.snippetDelete(dev: store.deviceId, uuid: snippet.uuid)], immediate: true)
  }
}
