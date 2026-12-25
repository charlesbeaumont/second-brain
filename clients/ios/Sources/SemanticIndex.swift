import Accelerate
import Foundation
import NaturalLanguage

struct SemanticHit: Sendable {
  let uuid: String
  let score: Double
}

struct LocalTagSuggestion: Identifiable, Sendable {
  let entity: BrainEntity
  let score: Double
  var id: String { entity.id }
}

private struct IndexedSnippet: Sendable {
  let uuid: String
  let bodyHash: Int
  let lang: String // "en" or "nl"
  let vector: [Float]
}

/// 100% on-device bilingual (English + Dutch) semantic search & k-NN tag decision model
/// powered by Apple's NaturalLanguage `NLEmbedding` + Accelerate `vDSP`.
actor SemanticIndex {
  private var enEmbedding: NLEmbedding?
  private var nlEmbedding: NLEmbedding?
  private var loadedModels = false
  private var cache: [String: IndexedSnippet] = [:]

  private func ensureModels() {
    guard !loadedModels else { return }
    loadedModels = true
    enEmbedding = NLEmbedding.sentenceEmbedding(for: .english)
    nlEmbedding = NLEmbedding.sentenceEmbedding(for: .dutch)
  }

  private func detectLang(for text: String) -> String {
    let recognizer = NLLanguageRecognizer()
    recognizer.processString(text)
    if recognizer.dominantLanguage == .dutch, nlEmbedding != nil {
      return "nl"
    }
    return enEmbedding != nil ? "en" : (nlEmbedding != nil ? "nl" : "en")
  }

  private func normalizedVector(for text: String, lang: String) -> [Float]? {
    let model = (lang == "nl" ? nlEmbedding : enEmbedding) ?? enEmbedding ?? nlEmbedding
    guard let model, let raw = model.vector(for: text) else { return nil }
    var floats = raw.map { Float($0) }
    var sumSq: Float = 0
    vDSP_svesq(floats, 1, &sumSq, vDSP_Length(floats.count))
    let norm = sqrt(sumSq)
    guard norm > 1e-6 else { return nil }
    var inv = 1.0 / norm
    vDSP_vsmul(floats, 1, &inv, &floats, 1, vDSP_Length(floats.count))
    return floats
  }

  private func dot(_ a: [Float], _ b: [Float]) -> Double {
    guard a.count == b.count, !a.isEmpty else { return 0 }
    var result: Float = 0
    vDSP_dotpr(a, 1, b, 1, &result, vDSP_Length(a.count))
    return Double(result)
  }

  /// Incrementally indexes new or edited snippets on-device (cached by uuid + body hash).
  func index(snippets: [BrainSnippet]) {
    ensureModels()
    guard enEmbedding != nil || nlEmbedding != nil else { return }

    let activeIds = Set(snippets.map(\.uuid))
    for key in cache.keys where !activeIds.contains(key) {
      cache.removeValue(forKey: key)
    }

    for snippet in snippets {
      let clean = snippet.body.trimmingCharacters(in: .whitespacesAndNewlines)
      guard clean.count >= 4 else { continue }
      let hash = clean.hashValue
      if let existing = cache[snippet.uuid], existing.bodyHash == hash { continue }
      let sample = String(clean.prefix(1000))
      let lang = detectLang(for: sample)
      if let vec = normalizedVector(for: sample, lang: lang) {
        cache[snippet.uuid] = IndexedSnippet(uuid: snippet.uuid, bodyHash: hash, lang: lang, vector: vec)
      }
    }
  }

  /// Returns semantically similar snippet UUIDs above cosine similarity threshold.
  func search(
    query: String,
    candidates: [BrainSnippet],
    excluding exactUuids: Set<String>,
    threshold: Double = 0.56,
    limit: Int = 20
  ) -> [SemanticHit] {
    ensureModels()
    let clean = query.trimmingCharacters(in: .whitespacesAndNewlines)
    guard clean.count >= 3 else { return [] }

    let qEn = normalizedVector(for: clean, lang: "en")
    let qNl = normalizedVector(for: clean, lang: "nl")
    guard qEn != nil || qNl != nil else { return [] }

    var hits: [SemanticHit] = []
    for snippet in candidates {
      guard !exactUuids.contains(snippet.uuid) else { continue }
      guard let entry = cache[snippet.uuid] else { continue }
      let qVec = entry.lang == "nl" ? (qNl ?? qEn) : (qEn ?? qNl)
      guard let qVec else { continue }
      let sim = dot(qVec, entry.vector)
      if sim >= threshold {
        hits.append(SemanticHit(uuid: snippet.uuid, score: sim))
      }
    }
    hits.sort { $0.score > $1.score }
    return Array(hits.prefix(limit))
  }

  /// Pure local decision model: weighted k-NN voting from nearest tagged snippets + direct name mentions.
  func suggestTags(
    for snippet: BrainSnippet,
    allSnippets: [BrainSnippet],
    entities: [BrainEntity],
    maxSuggestions: Int = 3
  ) -> [LocalTagSuggestion] {
    ensureModels()
    let activeEntities = entities.filter { !$0.isArchived && !($0.type == .project && $0.status == .done) }
    guard !activeEntities.isEmpty else { return [] }

    let excluded = Set(snippet.tags.map(\.id))
    let byId = Dictionary(uniqueKeysWithValues: activeEntities.map { ($0.id, $0) })

    var firstNameCounts: [String: Int] = [:]
    for e in activeEntities where e.type == .person {
      if let first = e.name.trimmingCharacters(in: .whitespaces).split(separator: " ").first?.lowercased(),
         first.count >= 4 {
        firstNameCounts[first, default: 0] += 1
      }
    }

    var scores: [String: Double] = [:]

    // 1. Weighted k-NN cosine similarity votes from nearest already-tagged snippets
    let queryEntry: IndexedSnippet? = {
      if let cached = cache[snippet.uuid] { return cached }
      let clean = snippet.body.trimmingCharacters(in: .whitespacesAndNewlines)
      guard clean.count >= 4 else { return nil }
      let sample = String(clean.prefix(1000))
      let lang = detectLang(for: sample)
      guard let vec = normalizedVector(for: sample, lang: lang) else { return nil }
      return IndexedSnippet(uuid: snippet.uuid, bodyHash: clean.hashValue, lang: lang, vector: vec)
    }()

    if let q = queryEntry {
      var neighbors: [(sim: Double, tags: [String])] = []
      for other in allSnippets {
        guard other.uuid != snippet.uuid, !other.isArchived, !other.isUnassigned else { continue }
        guard let otherEntry = cache[other.uuid], otherEntry.lang == q.lang else { continue }
        let sim = dot(q.vector, otherEntry.vector)
        guard sim >= 0.46 else { continue }
        let validTags = other.tags.map(\.id).filter { byId[$0] != nil && !excluded.contains($0) }
        if !validTags.isEmpty {
          neighbors.append((sim, validTags))
        }
      }
      neighbors.sort { $0.sim > $1.sim }
      for neighbor in neighbors.prefix(16) {
        let excess = max(0, neighbor.sim - 0.36)
        let vote = (excess * excess * 4.0) / sqrt(Double(neighbor.tags.count))
        for key in neighbor.tags {
          scores[key, default: 0] += vote
        }
      }
    }

    // 2. Direct entity-name mention boost
    let bodyLower = snippet.body.lowercased()
    for entity in activeEntities where !excluded.contains(entity.id) {
      var boost = 0.0
      if containsWholePhrase(bodyLower, phrase: entity.name) {
        boost = 0.65
      } else if entity.type == .person,
                let first = entity.name.trimmingCharacters(in: .whitespaces).split(separator: " ").first?.lowercased(),
                first.count >= 4,
                firstNameCounts[first] == 1,
                containsWholePhrase(bodyLower, phrase: first) {
        boost = 0.55
      }
      if boost > 0 {
        scores[entity.id, default: 0] += boost
      }
    }

    var ranked: [LocalTagSuggestion] = []
    for (key, raw) in scores where raw >= 0.24 {
      if let entity = byId[key] {
        ranked.append(LocalTagSuggestion(entity: entity, score: min(1.0, raw)))
      }
    }
    ranked.sort {
      if $0.score != $1.score { return $0.score > $1.score }
      return $0.entity.name.localizedCaseInsensitiveCompare($1.entity.name) == .orderedAscending
    }
    return Array(ranked.prefix(maxSuggestions))
  }

  private func containsWholePhrase(_ haystackLower: String, phrase: String) -> Bool {
    let clean = phrase.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    guard clean.count >= 3 else { return false }
    let escaped = NSRegularExpression.escapedPattern(for: clean)
    return haystackLower.range(
      of: "(?:^|[^\\p{L}\\p{N}])\(escaped)(?:$|[^\\p{L}\\p{N}])",
      options: .regularExpression
    ) != nil
  }
}
