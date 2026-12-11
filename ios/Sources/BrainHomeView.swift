import SwiftUI

struct BrainHomeView: View {
  @Bindable var model: BrainModel
  @Environment(\.colorScheme) private var colorScheme
  @Environment(\.scenePhase) private var scenePhase

  @State private var capturePresented = false
  @State private var settingsPresented = false
  @State private var assigningSnippet: BrainSnippet?

  private var theme: BrainTheme {
    BrainTheme.resolved(name: model.themeName, colorScheme: colorScheme)
  }

  var body: some View {
    ZStack(alignment: .bottomTrailing) {
      theme.bg.ignoresSafeArea()

      VStack(spacing: 0) {
        headerBar
        tabsBar
        if let selected = model.selectedEntity {
          selectedEntityBar(selected)
        }
        Divider().overlay(theme.border)
        contentBody
      }

      Button {
        capturePresented = true
      } label: {
        Image(systemName: "plus")
          .font(.system(size: 20, weight: .semibold))
          .foregroundStyle(.white)
          .frame(width: 52, height: 52)
          .background(theme.accent, in: Circle())
          .shadow(color: .black.opacity(0.22), radius: 10, y: 4)
      }
      .padding(.trailing, 20)
      .padding(.bottom, 22)
      .accessibilityLabel("New capture")
    }
    .preferredColorScheme(model.themeName == "System" ? nil : (theme.isDark ? .dark : .light))
    .onChange(of: scenePhase) { _, phase in
      if phase == .active {
        Task { await model.syncNow() }
      } else if phase == .background {
        model.flushIfPending()
      }
    }
    .sheet(isPresented: $capturePresented) {
      CaptureSheet(model: model, theme: theme, initialTag: model.selectedEntity?.tagRef)
    }
    .sheet(item: $assigningSnippet) { snippet in
      AssignSheet(model: model, theme: theme, snippetId: snippet.uuid)
    }
    .sheet(isPresented: $settingsPresented) {
      SettingsSheet(model: model, theme: theme)
    }
  }

  private var headerBar: some View {
    HStack(spacing: 10) {
      HStack(spacing: 8) {
        Image(systemName: "magnifyingglass")
          .font(.system(size: 14, weight: .medium))
          .foregroundStyle(theme.fgDim)
        TextField("Search snippets & tags…", text: $model.searchText)
          .textInputAutocapitalization(.never)
          .autocorrectionDisabled()
          .font(.system(size: 15))
          .foregroundStyle(theme.fg)
        if !model.searchText.isEmpty {
          Button {
            model.searchText = ""
          } label: {
            Image(systemName: "xmark.circle.fill")
              .foregroundStyle(theme.fgDim)
          }
        }
      }
      .padding(.horizontal, 12)
      .frame(height: 40)
      .background(theme.surface, in: RoundedRectangle(cornerRadius: 10))
      .overlay(RoundedRectangle(cornerRadius: 10).stroke(theme.border, lineWidth: 1))

      Button {
        Task { await model.syncNow() }
      } label: {
        ZStack(alignment: .topTrailing) {
          Group {
            if model.isSyncing {
              ProgressView()
                .controlSize(.small)
            } else {
              Image(systemName: "arrow.clockwise")
                .font(.system(size: 15, weight: .medium))
                .foregroundStyle(theme.fgSecondary)
            }
          }
          .frame(width: 38, height: 38)
          .background(theme.surface, in: RoundedRectangle(cornerRadius: 10))
          .overlay(RoundedRectangle(cornerRadius: 10).stroke(theme.border, lineWidth: 1))

          if model.lastError != nil {
            Circle()
              .fill(.red)
              .frame(width: 8, height: 8)
              .offset(x: 2, y: -2)
          } else if model.hasPendingPush && !model.isSyncing {
            Circle()
              .fill(theme.accent)
              .frame(width: 7, height: 7)
              .offset(x: 2, y: -2)
          }
        }
      }
      .disabled(model.isSyncing)
      .accessibilityLabel("Sync now")

      Button {
        settingsPresented = true
      } label: {
        Image(systemName: "slider.horizontal.3")
          .font(.system(size: 16, weight: .medium))
          .foregroundStyle(theme.fgSecondary)
          .frame(width: 38, height: 38)
          .background(theme.surface, in: RoundedRectangle(cornerRadius: 10))
          .overlay(RoundedRectangle(cornerRadius: 10).stroke(theme.border, lineWidth: 1))
      }
      .accessibilityLabel("Settings")
    }
    .padding(.horizontal, 16)
    .padding(.top, 10)
    .padding(.bottom, 8)
  }

  private var tabsBar: some View {
    ScrollView(.horizontal, showsIndicators: false) {
      HStack(spacing: 4) {
        ForEach(BrainTab.allCases) { tab in
          let active = model.activeTab == tab
          let count: Int? = switch tab {
          case .inbox: model.inboxCount > 0 ? model.inboxCount : nil
          case .threads: model.openThreadCount > 0 ? model.openThreadCount : nil
          default: nil
          }
          Button {
            model.activeTab = tab
            model.selectedEntity = nil
            if tab == .date { model.daysVisible = 30 }
          } label: {
            HStack(spacing: 4) {
              Text(tab.title)
                .font(.system(size: 13, weight: active ? .semibold : .medium))
              if let count {
                Text("(\(count))")
                  .font(.system(size: 11))
                  .foregroundStyle(theme.fgDim)
              }
            }
            .foregroundStyle(active ? theme.fg : theme.fgSecondary)
            .padding(.horizontal, 11)
            .padding(.vertical, 6)
            .background(active ? theme.hover : .clear, in: RoundedRectangle(cornerRadius: 8))
          }
        }
      }
      .padding(.horizontal, 16)
    }
    .padding(.bottom, 8)
  }

  private func selectedEntityBar(_ entity: BrainEntity) -> some View {
    HStack {
      Button {
        model.selectedEntity = nil
      } label: {
        HStack(spacing: 4) {
          Image(systemName: "chevron.left")
            .font(.system(size: 12, weight: .semibold))
          Text("All \(entity.type.pluralLabel)")
            .font(.system(size: 13, weight: .medium))
        }
        .foregroundStyle(theme.fgSecondary)
      }
      Spacer()
      Text(entity.name)
        .font(.system(size: 14, weight: .semibold))
        .foregroundStyle(theme.fg)
    }
    .padding(.horizontal, 16)
    .padding(.vertical, 8)
    .background(theme.surface)
  }

  @ViewBuilder
  private var contentBody: some View {
    if !model.isCloudConfigured && model.snippets.isEmpty {
      VStack(spacing: 14) {
        Spacer()
        Text("Connect Cloudflare Sync")
          .font(.system(size: 17, weight: .semibold))
          .foregroundStyle(theme.fg)
        Text("Enter your Cloudflare Worker URL and secret token in Settings to sync your Mac snippets and capture from iPhone.")
          .font(.system(size: 14))
          .foregroundStyle(theme.fgSecondary)
          .multilineTextAlignment(.center)
          .padding(.horizontal, 32)
        Button("Open Settings") {
          settingsPresented = true
        }
        .font(.system(size: 14, weight: .semibold))
        .foregroundStyle(.white)
        .padding(.horizontal, 18)
        .padding(.vertical, 10)
        .background(theme.accent, in: RoundedRectangle(cornerRadius: 9))
        Spacer()
      }
    } else if model.showingDirectory {
      entityDirectory
    } else {
      snippetList
    }
  }

  private var entityDirectory: some View {
    let items = model.directoryEntities()
    return ScrollView {
      LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 10) {
        ForEach(items) { entity in
          let chip = theme.chipColors(for: entity.type)
          Button {
            model.selectedEntity = entity
          } label: {
            VStack(alignment: .leading, spacing: 6) {
              Text(entity.name)
                .font(.system(size: 14, weight: .medium))
                .foregroundStyle(theme.fg)
                .lineLimit(1)
              HStack(spacing: 6) {
                if entity.openThreadCount > 0 {
                  HStack(spacing: 4) {
                    Circle().fill(theme.accent).frame(width: 6, height: 6)
                    Text("\(entity.openThreadCount)")
                      .font(.system(size: 11, weight: .medium))
                      .foregroundStyle(theme.accent)
                  }
                }
                Spacer()
                Text("\(entity.snippetCount)")
                  .font(.system(size: 11, weight: .medium))
                  .foregroundStyle(chip.fg)
                  .padding(.horizontal, 7)
                  .padding(.vertical, 2)
                  .background(chip.bg, in: Capsule())
              }
            }
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(theme.surface, in: RoundedRectangle(cornerRadius: 10))
            .overlay(RoundedRectangle(cornerRadius: 10).stroke(theme.border, lineWidth: 1))
          }
        }
      }
      .padding(16)
      .padding(.bottom, 72)
    }
    .refreshable { await model.syncNow() }
  }

  private var snippetList: some View {
    let computed = model.sections()
    return ScrollView {
      LazyVStack(alignment: .leading, spacing: 0, pinnedViews: [.sectionHeaders]) {
        if model.activeTab == .logbook && !model.archivedSnippets.isEmpty {
          HStack {
            Spacer()
            Button("Empty Logbook", role: .destructive) {
              model.emptyLogbook()
            }
            .font(.system(size: 12, weight: .medium))
            .padding(.horizontal, 16)
            .padding(.top, 10)
          }
        }
        ForEach(computed.sections) { section in
          Section {
            ForEach(section.items) { snippet in
              snippetRow(snippet)
              Divider().overlay(theme.border).padding(.leading, 36)
            }
          } header: {
            HStack {
              HStack(spacing: 8) {
                Text(section.title.uppercased())
                  .font(.system(size: 11, weight: .semibold))
                  .tracking(0.6)
                  .foregroundStyle(theme.fgSecondary)
                if let sub = section.subtitle {
                  Text(sub)
                    .font(.system(size: 11))
                    .foregroundStyle(theme.fgDim)
                }
              }
              Spacer()
              Text("\(section.items.count)")
                .font(.system(size: 11, weight: .medium))
                .foregroundStyle(theme.fgDim)
            }
            .padding(.horizontal, 16)
            .padding(.top, 14)
            .padding(.bottom, 6)
            .background(theme.bg)
            .overlay(alignment: .bottom) {
              Rectangle().fill(theme.border).frame(height: 1)
            }
          }
        }

        if computed.remainingOlder > 0 {
          HStack {
            Spacer()
            Button("Load more (+2 months · \(computed.remainingOlder) earlier)") {
              model.loadMoreMonths()
            }
            .font(.system(size: 13, weight: .medium))
            .foregroundStyle(theme.fgSecondary)
            .padding(.horizontal, 16)
            .padding(.vertical, 9)
            .background(theme.surface, in: RoundedRectangle(cornerRadius: 8))
            .overlay(RoundedRectangle(cornerRadius: 8).stroke(theme.border, lineWidth: 1))
            Spacer()
          }
          .padding(.vertical, 20)
        }
      }
      .padding(.bottom, 84)
    }
    .refreshable { await model.syncNow() }
  }

  private func snippetRow(_ snippet: BrainSnippet) -> some View {
    let isThread = snippet.kind == .thread
    let isResolved = isThread && snippet.status == .resolved

    return HStack(alignment: .top, spacing: 10) {
      if isThread {
        Button {
          model.toggleThread(snippet)
        } label: {
          Circle()
            .fill(isResolved ? .clear : theme.accent)
            .overlay(Circle().stroke(isResolved ? theme.fgDim : theme.accent, lineWidth: 1.5))
            .frame(width: 9, height: 9)
            .frame(width: 20, height: 22)
        }
        .accessibilityLabel(isResolved ? "Reopen thread" : "Resolve thread")
      } else {
        Color.clear.frame(width: 20, height: 1)
      }

      VStack(alignment: .leading, spacing: 6) {
        markdownText(snippet.body)
          .font(.system(size: 15))
          .foregroundStyle(isResolved ? theme.fgDim : theme.fg)
          .tint(theme.accent)
          .frame(maxWidth: .infinity, alignment: .leading)

        HStack(alignment: .center, spacing: 6) {
          if snippet.kind == .decision || !snippet.tags.isEmpty {
            FlowChips(spacing: 5) {
              if snippet.kind == .decision {
                let dec = theme.decisionChip
                Button("decision") { assigningSnippet = snippet }
                  .font(.system(size: 11, weight: .medium))
                  .foregroundStyle(dec.fg)
                  .padding(.horizontal, 8)
                  .padding(.vertical, 3)
                  .background(dec.bg, in: Capsule())
              }
              ForEach(snippet.tags) { tag in
                let tone = theme.chipColors(for: tag.type)
                let name = model.entity(for: tag)?.name ?? tag.slug
                Button(name) { assigningSnippet = snippet }
                  .font(.system(size: 11, weight: .medium))
                  .foregroundStyle(tone.fg)
                  .padding(.horizontal, 8)
                  .padding(.vertical, 3)
                  .background(tone.bg, in: Capsule())
              }
            }
          }
          Spacer(minLength: 4)
          Text(shortDate(snippet.createdDate))
            .font(.system(size: 11))
            .monospacedDigit()
            .foregroundStyle(theme.fgDim)
        }
      }
    }
    .padding(.horizontal, 16)
    .padding(.vertical, 11)
    .contentShape(Rectangle())
    .onTapGesture {
      assigningSnippet = snippet
    }
  }

  private func shortDate(_ date: Date) -> String {
    let cal = Calendar.current
    let fmt = DateFormatter()
    fmt.dateFormat = cal.component(.year, from: date) == cal.component(.year, from: Date()) ? "MMM d" : "MMM d ''yy"
    return fmt.string(from: date)
  }

  private func markdownText(_ raw: String) -> Text {
    if let attributed = try? AttributedString(
      markdown: raw,
      options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace)
    ) {
      return Text(attributed)
    }
    return Text(raw)
  }
}

/// Simple horizontal wrapping layout for entity chips (iOS 16+ Layout protocol).
struct FlowChips: Layout {
  var spacing: CGFloat = 5

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    let maxW = proposal.width ?? .infinity
    var x: CGFloat = 0
    var y: CGFloat = 0
    var rowH: CGFloat = 0
    for view in subviews {
      let s = view.sizeThatFits(.unspecified)
      if x > 0 && x + s.width > maxW {
        x = 0
        y += rowH + spacing
        rowH = 0
      }
      x += s.width + spacing
      rowH = max(rowH, s.height)
    }
    return CGSize(width: min(maxW, max(x, 0)), height: y + rowH)
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    var x = bounds.minX
    var y = bounds.minY
    var rowH: CGFloat = 0
    for view in subviews {
      let s = view.sizeThatFits(.unspecified)
      if x > bounds.minX && x + s.width > bounds.maxX {
        x = bounds.minX
        y += rowH + spacing
        rowH = 0
      }
      view.place(at: CGPoint(x: x, y: y), proposal: .unspecified)
      x += s.width + spacing
      rowH = max(rowH, s.height)
    }
  }
}
