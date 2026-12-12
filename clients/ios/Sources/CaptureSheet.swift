import SwiftUI

struct CaptureSheet: View {
  @Bindable var model: BrainModel
  let theme: BrainTheme
  let initialTag: TagRef?
  var initialText: String = ""

  @Environment(\.dismiss) private var dismiss
  @FocusState private var bodyFocused: Bool

  @State private var bodyText: String
  @State private var kind: SnippetKind = .thought
  @State private var selectedTags: Set<TagRef> = []
  @State private var tagFilter = ""

  init(model: BrainModel, theme: BrainTheme, initialTag: TagRef?, initialText: String = "") {
    self.model = model
    self.theme = theme
    self.initialTag = initialTag
    self.initialText = initialText
    _bodyText = State(initialValue: initialText)
  }

  var body: some View {
    NavigationStack {
      VStack(spacing: 0) {
        TextEditor(text: $bodyText)
          .focused($bodyFocused)
          .font(.system(size: 16))
          .foregroundStyle(theme.fg)
          .scrollContentBackground(.hidden)
          .frame(minHeight: 74, maxHeight: 112)
          .padding(.horizontal, 14)
          .padding(.vertical, 10)
          .background(theme.surface)

        Divider().overlay(theme.border)

        HStack(spacing: 10) {
          ForEach(SnippetKind.allCases, id: \.self) { option in
            let active = kind == option
            Button(option.label) { kind = option }
              .font(.system(size: 13, weight: active ? .semibold : .regular))
              .foregroundStyle(active ? theme.accent : theme.fgSecondary)
              .padding(.horizontal, 14)
              .padding(.vertical, 8)
              .background(active ? theme.hover : .clear, in: Capsule())
              .overlay(Capsule().stroke(active ? theme.accent : theme.border, lineWidth: 1))
          }
          Spacer()
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 14)

        Divider().overlay(theme.border)

        HStack(spacing: DS.Space.sm) {
          Image(systemName: "magnifyingglass")
            .font(.system(size: 13, weight: .medium))
            .foregroundStyle(theme.fgDim)
          TextField("Filter labels…", text: $tagFilter)
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
            .font(DS.Font.input)
            .foregroundStyle(theme.fg)
        }
        .padding(.horizontal, DS.Space.md)
        .padding(.vertical, 10)
        .background(theme.surface, in: RoundedRectangle(cornerRadius: DS.Radius.md))
        .overlay(RoundedRectangle(cornerRadius: DS.Radius.md).stroke(theme.border, lineWidth: 1))
        .padding(.horizontal, DS.Space.lg)
        .padding(.vertical, DS.Space.md)

        List {
          ForEach(filteredEntities) { entity in
            let on = selectedTags.contains(entity.tagRef)
            let tone = theme.chipColors(for: entity.type)
            Button {
              if on { selectedTags.remove(entity.tagRef) }
              else { selectedTags.insert(entity.tagRef) }
            } label: {
              HStack {
                Image(systemName: on ? "checkmark.square.fill" : "square")
                  .foregroundStyle(on ? theme.accent : theme.fgDim)
                Text(entity.name)
                  .foregroundStyle(theme.fg)
                Spacer()
                Text(entity.type.label)
                  .font(.system(size: 11, weight: .medium))
                  .foregroundStyle(tone.fg)
                  .padding(.horizontal, 8)
                  .padding(.vertical, 2)
                  .background(tone.bg, in: Capsule())
              }
              .padding(.vertical, 3)
            }
            .listRowBackground(theme.surface)
          }
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
      }
      .background(theme.bg)
      .navigationTitle("New Capture")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button("Cancel") { dismiss() }
        }
        ToolbarItem(placement: .confirmationAction) {
          Button("Capture") {
            model.capture(body: bodyText, kind: kind, tags: Array(selectedTags))
            dismiss()
          }
          .fontWeight(.semibold)
          .disabled(bodyText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
        }
      }
    }
    .onAppear {
      if let initialTag { selectedTags.insert(initialTag) }
      if !initialText.isEmpty && bodyText.isEmpty {
        bodyText = initialText
      }
      bodyFocused = true
    }
  }

  private var filteredEntities: [BrainEntity] {
    let q = tagFilter.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    if q.isEmpty { return model.entities }
    return model.entities.filter { $0.name.lowercased().contains(q) || $0.slug.contains(q) }
  }
}
