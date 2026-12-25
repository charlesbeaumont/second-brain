import SwiftUI

struct AssignSheet: View {
  @Bindable var model: BrainModel
  let theme: BrainTheme
  let snippetId: String
  var onClose: (() -> Void)? = nil

  @Environment(\.dismiss) private var dismiss
  @State private var draftBody = ""
  @State private var loadedInitialBody = false
  @State private var query = ""
  @State private var createType: EntityType = .project
  @State private var frozenEntityIds: [String] = []
  @State private var suggestions: [LocalTagSuggestion] = []

  private func closePanel() {
    if let onClose { onClose() } else { dismiss() }
  }

  private var snippet: BrainSnippet? {
    model.snippets.first { $0.uuid == snippetId }
  }

  private func saveAndFlush(_ current: BrainSnippet) {
    if draftBody != current.body && !draftBody.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
      model.editBody(current, body: draftBody)
    } else if model.hasPendingPush {
      model.flushIfPending()
    }
  }

  var body: some View {
    NavigationStack {
      if let snippet {
        VStack(spacing: 0) {
          TextEditor(text: $draftBody)
            .font(.system(size: 15))
            .foregroundStyle(theme.fg)
            .scrollContentBackground(.hidden)
            .frame(minHeight: 88, maxHeight: 140)
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
            .background(theme.surface)

          Divider().overlay(theme.border)

          TextField("Filter person, project, topic, or kind…", text: $query)
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
            .font(.system(size: 14))
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
            .background(theme.bg)

          Divider().overlay(theme.border)

          List {
            Section("Kind") {
              ForEach(SnippetKind.allCases, id: \.self) { option in
                let active = snippet.kind == option
                Button {
                  model.setKind(snippet, kind: option)
                } label: {
                  HStack {
                    Image(systemName: active ? "largecircle.fill.circle" : "circle")
                      .foregroundStyle(active ? theme.accent : theme.fgDim)
                    Text(option == .thread ? "Thread (on radar)" : option.label)
                      .foregroundStyle(theme.fg)
                  }
                }
                .listRowBackground(theme.surface)
              }
            }

            Section("Labels") {
              let trimmedQuery = query.trimmingCharacters(in: .whitespacesAndNewlines)
              let visibleSuggestions = trimmedQuery.isEmpty
                ? suggestions.filter { !snippet.tags.contains($0.entity.tagRef) }
                : []
              if !visibleSuggestions.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                  HStack(spacing: 6) {
                    Image(systemName: "sparkles")
                      .font(.system(size: 11, weight: .medium))
                      .foregroundStyle(theme.fgDim)
                    ForEach(visibleSuggestions) { sug in
                      let tone = theme.chipColors(for: sug.entity.type)
                      Button {
                        model.toggleTag(snippet, entity: sug.entity)
                      } label: {
                        Text("+ \(sug.entity.name)")
                          .font(.system(size: 12, weight: .medium))
                          .foregroundStyle(tone.fg)
                          .padding(.horizontal, 9)
                          .padding(.vertical, 4)
                          .background(tone.bg, in: Capsule())
                      }
                      .buttonStyle(.plain)
                    }
                  }
                  .padding(.vertical, 2)
                }
                .listRowBackground(theme.surface)
              }

              ForEach(matchingEntities(for: snippet)) { entity in
                let checked = snippet.tags.contains(entity.tagRef)
                let tone = theme.chipColors(for: entity.type)
                Button {
                  model.toggleTag(snippet, entity: entity)
                } label: {
                  HStack {
                    Image(systemName: checked ? "checkmark.square.fill" : "square")
                      .foregroundStyle(checked ? theme.accent : theme.fgDim)
                    Text(entity.name)
                      .fontWeight(checked ? .semibold : .regular)
                      .foregroundStyle(theme.fg)
                    Spacer()
                    Text(entity.type.label)
                      .font(.system(size: 11, weight: .medium))
                      .foregroundStyle(tone.fg)
                      .padding(.horizontal, 8)
                      .padding(.vertical, 2)
                      .background(tone.bg, in: Capsule())
                  }
                }
                .listRowBackground(theme.surface)
              }

              let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines)
              if !trimmed.isEmpty && !model.entities.contains(where: { $0.name.caseInsensitiveCompare(trimmed) == .orderedSame }) {
                VStack(alignment: .leading, spacing: 8) {
                  Picker("Type", selection: $createType) {
                    ForEach(EntityType.allCases, id: \.self) { t in
                      Text(t.label).tag(t)
                    }
                  }
                  .pickerStyle(.segmented)

                  Button("+ Create \(createType.label): \"\(trimmed)\"") {
                    model.createAndAddTag(snippet, type: createType, name: trimmed)
                    query = ""
                  }
                  .foregroundStyle(theme.accent)
                  .fontWeight(.medium)
                }
                .padding(.vertical, 4)
                .listRowBackground(theme.surface)
              }
            }
          }
          .listStyle(.insetGrouped)
          .scrollContentBackground(.hidden)
        }
        .background(theme.bg)
        .navigationTitle("Edit")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
          ToolbarItemGroup(placement: .cancellationAction) {
            if onClose != nil {
              Button {
                saveAndFlush(snippet)
                closePanel()
              } label: {
                Image(systemName: "chevron.left")
                  .font(.system(size: 16, weight: .semibold))
                  .foregroundStyle(theme.fgSecondary)
              }
              .accessibilityLabel("Back")
            }
            if snippet.isArchived {
              Button(role: .destructive) {
                model.deleteSnippet(snippet)
                closePanel()
              } label: {
                Image(systemName: "trash")
                  .foregroundStyle(.red)
              }
              .accessibilityLabel("Delete permanently")

              Button {
                model.toggleArchive(snippet)
                closePanel()
              } label: {
                Image(systemName: "arrow.uturn.backward")
                  .foregroundStyle(theme.fgSecondary)
              }
              .accessibilityLabel("Restore snippet")
            } else {
              Button {
                model.toggleArchive(snippet)
                closePanel()
              } label: {
                Image(systemName: "archivebox")
                  .foregroundStyle(theme.fgSecondary)
              }
              .accessibilityLabel("Archive snippet")
            }
          }
          ToolbarItem(placement: .confirmationAction) {
            Button("Done") {
              saveAndFlush(snippet)
              closePanel()
            }
            .fontWeight(.semibold)
          }
        }
        .onAppear {
          if !loadedInitialBody {
            draftBody = snippet.body
            loadedInitialBody = true
          }
          if frozenEntityIds.isEmpty {
            let attached = Set(snippet.tags.map(\.id))
            let mru = model.mruTags
            frozenEntityIds = model.entities
              .filter { !$0.isArchived || attached.contains($0.id) }
              .sorted { a, b in
                let aAtt = attached.contains(a.id) ? 1 : 0
                let bAtt = attached.contains(b.id) ? 1 : 0
                if aAtt != bAtt { return aAtt > bAtt }
                let aMru = mru[a.id] ?? 0
                let bMru = mru[b.id] ?? 0
                if aMru != bMru { return aMru > bMru }
                if a.snippetCount != b.snippetCount { return a.snippetCount > b.snippetCount }
                return a.name.localizedCaseInsensitiveCompare(b.name) == .orderedAscending
              }
              .map(\.id)
          }
        }
        .task(id: snippet.uuid) {
          suggestions = await model.suggestTags(for: snippet)
        }
        .onDisappear {
          if let current = self.snippet {
            saveAndFlush(current)
          }
        }
      }
    }
  }

  private func matchingEntities(for snippet: BrainSnippet) -> [BrainEntity] {
    let q = query.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    if !q.isEmpty {
      return model.entities.filter { $0.name.lowercased().contains(q) || $0.slug.contains(q) }
    }
    let byId = Dictionary(uniqueKeysWithValues: model.entities.map { ($0.id, $0) })
    var ordered: [BrainEntity] = []
    var seen = Set<String>()
    for id in frozenEntityIds {
      if let entity = byId[id] {
        ordered.append(entity)
        seen.insert(id)
      }
    }
    for entity in model.entities where !entity.isArchived && !seen.contains(entity.id) {
      ordered.append(entity)
    }
    return ordered
  }
}
