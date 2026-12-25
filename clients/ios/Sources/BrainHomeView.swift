import SwiftUI
import UIKit

private struct CaptureRequest: Identifiable {
  let id = UUID()
  let text: String
}

struct BrainHomeView: View {
  @Bindable var model: BrainModel
  @Environment(\.colorScheme) private var colorScheme
  @Environment(\.scenePhase) private var scenePhase

  @State private var captureRequest: CaptureRequest?
  @State private var settingsPresented = false
  @State private var assigningSnippet: BrainSnippet?
  @State private var panelDragOffset: CGFloat = 0

  private let captureBridge = QuickCaptureBridge.shared

  // Things-style subtle swipe-to-select + bottom bulk action bar
  @State private var selecting = false
  @State private var selectedIds: Set<String> = []
  @State private var bulkTagSheetPresented = false
  @State private var confirmEmptyLogbook = false

  private var theme: BrainTheme {
    BrainTheme.resolved(name: model.themeName, colorScheme: colorScheme)
  }

  var body: some View {
    GeometryReader { geo in
      let screenW = max(geo.size.width, 1)
      let panelOpen = assigningSnippet != nil
      let dismissProgress = panelOpen ? min(max(panelDragOffset / screenW, 0), 1) : 1
      let parallaxOffset = panelOpen ? -screenW * 0.28 * (1 - dismissProgress) : 0
      let dimOpacity = panelOpen ? 0.14 * (1 - dismissProgress) : 0

      ZStack(alignment: .leading) {
        ZStack(alignment: .bottom) {
          theme.bg.ignoresSafeArea()

          VStack(spacing: 0) {
            headerBar
              .zIndex(2)
            tabsBar
              .zIndex(2)
            if let selected = model.selectedEntity {
              selectedEntityBar(selected)
                .zIndex(2)
            }
            Divider().overlay(theme.border)
              .zIndex(2)
            contentBody
              .zIndex(1)
          }

          if selecting {
            bulkActionBar
              .transition(.move(edge: .bottom).combined(with: .opacity))
          } else {
            HStack {
              Spacer()
              Button {
                captureRequest = CaptureRequest(text: "")
              } label: {
                Image(systemName: "plus")
                  .font(.system(size: 20, weight: .semibold))
                  .foregroundStyle(.white)
                  .frame(width: DS.Control.fab, height: DS.Control.fab)
                  .background(theme.accent, in: Circle())
                  .shadow(color: .black.opacity(0.22), radius: 10, y: 4)
              }
              .padding(.trailing, DS.Space.xl)
              .padding(.bottom, DS.Space.xl)
              .accessibilityLabel("New capture")
            }
            .transition(.scale.combined(with: .opacity))
          }
        }
        .offset(x: parallaxOffset)
        .overlay {
          if panelOpen {
            Color.black
              .opacity(dimOpacity)
              .ignoresSafeArea()
              .allowsHitTesting(false)
          }
        }
        .allowsHitTesting(!panelOpen)

        if let snippet = assigningSnippet {
          AssignSheet(
            model: model,
            theme: theme,
            snippetId: snippet.uuid,
            onClose: { closeAssignPanel() }
          )
          .frame(width: geo.size.width, height: geo.size.height)
          .background(theme.bg.ignoresSafeArea())
          .shadow(color: .black.opacity(0.18 * (1 - dismissProgress)), radius: 18, x: -6)
          .offset(x: panelDragOffset)
          .simultaneousGesture(
            DragGesture(minimumDistance: 16, coordinateSpace: .global)
              .onChanged { value in
                let dx = value.translation.width
                let dy = value.translation.height
                guard dx > 0, dx > abs(dy) * 1.4 else { return }
                panelDragOffset = dx
              }
              .onEnded { value in
                guard panelDragOffset > 0 else { return }
                let predicted = value.predictedEndTranslation.width
                if panelDragOffset > screenW * 0.30 || predicted > screenW * 0.45 {
                  withAnimation(.spring(response: 0.32, dampingFraction: 0.88)) {
                    panelDragOffset = screenW
                  }
                  Task { @MainActor in
                    try? await Task.sleep(nanoseconds: 240_000_000)
                    assigningSnippet = nil
                    panelDragOffset = 0
                  }
                } else {
                  withAnimation(.spring(response: 0.30, dampingFraction: 0.86)) {
                    panelDragOffset = 0
                  }
                }
              }
          )
          .transition(.move(edge: .trailing))
          .zIndex(10)
        }
      }
      .animation(.spring(response: 0.34, dampingFraction: 0.88), value: assigningSnippet?.uuid)
    }
    .animation(.spring(response: 0.28, dampingFraction: 0.85), value: selecting)
    .preferredColorScheme(model.themeName == "System" ? nil : (theme.isDark ? .dark : .light))
    .onChange(of: scenePhase) { _, phase in
      if phase == .active {
        Task { await model.syncNow() }
      } else if phase == .background {
        model.flushIfPending()
      }
    }
    .onChange(of: captureBridge.openCaptureTrigger, initial: true) { _, trigger in
      guard trigger > 0 else { return }
      let prefill = captureBridge.pendingCaptureText ?? ""
      captureBridge.pendingCaptureText = nil
      captureRequest = CaptureRequest(text: prefill)
    }
    .sheet(item: $captureRequest) { req in
      CaptureSheet(
        model: model,
        theme: theme,
        initialTag: model.selectedEntity?.tagRef,
        initialText: req.text
      )
    }
    .sheet(isPresented: $settingsPresented) {
      SettingsSheet(model: model, theme: theme)
    }
    .sheet(isPresented: $bulkTagSheetPresented) {
      BulkTagSheet(model: model, theme: theme) { entity in
        model.bulkAddTag(selectedIds, entity: entity)
        exitSelectionMode()
      }
    }
    .alert("Empty Logbook?", isPresented: $confirmEmptyLogbook) {
      Button("Cancel", role: .cancel) {}
      Button("Delete All", role: .destructive) {
        model.emptyLogbook()
      }
    } message: {
      Text("Permanently delete \(model.archivedSnippets.count) archived item\(model.archivedSnippets.count == 1 ? "" : "s")?")
    }
  }

  private func openAssignPanel(for snippet: BrainSnippet) {
    panelDragOffset = 0
    withAnimation(.spring(response: 0.34, dampingFraction: 0.88)) {
      assigningSnippet = snippet
    }
  }

  private func closeAssignPanel() {
    withAnimation(.spring(response: 0.32, dampingFraction: 0.88)) {
      assigningSnippet = nil
      panelDragOffset = 0
    }
  }

  private func exitSelectionMode() {
    withAnimation(.spring(response: 0.26, dampingFraction: 0.86)) {
      selecting = false
      selectedIds.removeAll()
    }
  }

  private func activateSelection(for snippet: BrainSnippet) {
    UIImpactFeedbackGenerator(style: .light).impactOccurred()
    withAnimation(.spring(response: 0.28, dampingFraction: 0.82)) {
      if !selecting {
        selecting = true
        selectedIds = [snippet.uuid]
      } else if selectedIds.contains(snippet.uuid) {
        selectedIds.remove(snippet.uuid)
        if selectedIds.isEmpty { selecting = false }
      } else {
        selectedIds.insert(snippet.uuid)
      }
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
          .submitLabel(.search)
          .onSubmit { model.openTopDirectoryMatch() }
        if !model.searchText.isEmpty {
          Button {
            model.searchText = ""
          } label: {
            Image(systemName: "xmark.circle.fill")
              .foregroundStyle(theme.fgDim)
          }
        }
      }
      .padding(.horizontal, DS.Space.md)
      .frame(height: DS.Control.searchHeight)
      .background(theme.surface, in: RoundedRectangle(cornerRadius: DS.Radius.md))
      .overlay(RoundedRectangle(cornerRadius: DS.Radius.md).stroke(theme.border, lineWidth: 1))

      Button {
        settingsPresented = true
      } label: {
        Image(systemName: "slider.horizontal.3")
          .font(.system(size: 16, weight: .medium))
          .foregroundStyle(theme.fgSecondary)
          .frame(width: DS.Control.iconButton, height: DS.Control.iconButton)
          .background(theme.surface, in: RoundedRectangle(cornerRadius: DS.Radius.md))
          .overlay(RoundedRectangle(cornerRadius: DS.Radius.md).stroke(theme.border, lineWidth: 1))
      }
      .accessibilityLabel("Settings")
    }
    .padding(.horizontal, DS.Space.lg)
    .padding(.top, DS.Space.lg)
    .padding(.bottom, DS.Space.md)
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
            if selecting { exitSelectionMode() }
            withAnimation(.snappy(duration: 0.22)) {
              model.activeTab = tab
              model.selectedEntity = nil
              if tab == .date { model.daysVisible = 30 }
            }
          } label: {
            HStack(spacing: DS.Space.xs) {
              Text(tab.title)
                .font(active ? DS.Font.controlActive : DS.Font.control)
              if let count {
                Text("(\(count))")
                  .font(DS.Font.meta)
                  .foregroundStyle(theme.fgDim)
              }
            }
            .foregroundStyle(active ? theme.fg : theme.fgSecondary)
            .padding(.horizontal, DS.Space.md)
            .padding(.vertical, 7)
            .background(active ? theme.hover : .clear, in: RoundedRectangle(cornerRadius: DS.Radius.sm))
          }
        }
      }
      .padding(.horizontal, DS.Space.lg)
      .padding(.top, 2)
      .padding(.bottom, DS.Space.md)
      .contentShape(Rectangle())
    }
    .contentShape(Rectangle())
  }

  private func selectedEntityBar(_ entity: BrainEntity) -> some View {
    HStack {
      Button {
        if selecting { exitSelectionMode() }
        withAnimation(.snappy(duration: 0.22)) {
          model.selectedEntity = nil
        }
      } label: {
        HStack(spacing: 6) {
          Image(systemName: "chevron.left")
            .font(.system(size: 13, weight: .semibold))
          Text("All \(entity.type.pluralLabel)")
            .font(.system(size: 14, weight: .medium))
        }
        .foregroundStyle(theme.fgSecondary)
        .padding(.vertical, 4)
      }
      Spacer()
      Text(entity.name)
        .font(DS.Font.title)
        .foregroundStyle(theme.fg)
    }
    .padding(.horizontal, DS.Space.lg)
    .padding(.vertical, DS.Space.md)
    .background(theme.surface)
  }

  @ViewBuilder
  private var contentBody: some View {
    if !model.isCloudConfigured && model.snippets.isEmpty {
      VStack(spacing: 14) {
        Spacer()
        Text("Connect Sync")
          .font(.system(size: 17, weight: .semibold))
          .foregroundStyle(theme.fg)
        Text("Add your Sync URL and secret token in Settings.")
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
        .transition(.opacity)
    } else {
      snippetList
        .transition(.opacity)
    }
  }

  private var entityDirectory: some View {
    let sections = model.directorySections()
    return GooeyRefreshScrollView(
      accent: theme.accent,
      bg: theme.bg,
      isRefreshing: model.isSyncing,
      onRefresh: { await model.syncNow() }
    ) {
      LazyVStack(alignment: .leading, spacing: 14) {
        ForEach(sections) { section in
          VStack(alignment: .leading, spacing: 8) {
            if let title = section.title {
              HStack {
                Text(title.uppercased())
                  .font(DS.Font.section)
                  .tracking(0.6)
                  .foregroundStyle(theme.fgDim)
                Spacer()
                Text("\(section.items.count)")
                  .font(DS.Font.chip)
                  .foregroundStyle(theme.fgDim)
              }
              .padding(.horizontal, 2)
            }

            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 10) {
              ForEach(section.items) { entity in
                let chip = theme.chipColors(for: entity.type)
                Button {
                  withAnimation(.snappy(duration: 0.22)) {
                    model.selectedEntity = entity
                  }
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
                      if entity.latestAt > 0 {
                        Text(shortDate(Date(timeIntervalSince1970: entity.latestAt / 1000)))
                          .font(DS.Font.meta)
                          .monospacedDigit()
                          .foregroundStyle(theme.fgDim.opacity(0.85))
                      }
                      Spacer()
                      Text("\(entity.snippetCount)")
                        .font(DS.Font.chip)
                        .foregroundStyle(chip.fg)
                        .padding(.horizontal, DS.Space.sm)
                        .padding(.vertical, 2)
                        .background(chip.bg, in: Capsule())
                    }
                  }
                  .padding(DS.Space.md)
                  .frame(maxWidth: .infinity, alignment: .leading)
                  .background(theme.surface, in: RoundedRectangle(cornerRadius: DS.Radius.md))
                  .overlay(RoundedRectangle(cornerRadius: DS.Radius.md).stroke(theme.border, lineWidth: 1))
                  .opacity(section.isArchived ? 0.6 : 1.0)
                }
                .contextMenu {
                  Button {
                    withAnimation(.snappy(duration: 0.22)) {
                      model.toggleArchiveEntity(entity)
                    }
                  } label: {
                    Label(
                      entity.isArchived ? "Restore" : "Archive",
                      systemImage: entity.isArchived ? "arrow.uturn.backward" : "archivebox"
                    )
                  }
                }
              }
            }
          }
        }
      }
      .padding(16)
      .padding(.bottom, 72)
    }
  }

  private var snippetList: some View {
    let computed = model.sections()
    return GooeyRefreshScrollView(
      accent: theme.accent,
      bg: theme.bg,
      isRefreshing: model.isSyncing,
      onRefresh: { await model.syncNow() }
    ) {
      LazyVStack(alignment: .leading, spacing: 0, pinnedViews: [.sectionHeaders]) {
        if model.activeTab == .logbook && !model.archivedSnippets.isEmpty && !selecting {
          Button {
            confirmEmptyLogbook = true
          } label: {
            Text("Empty Logbook")
              .font(.system(size: 13, weight: .medium))
              .foregroundStyle(theme.fgSecondary)
              .frame(maxWidth: .infinity)
              .padding(.vertical, 11)
              .background(theme.surface, in: RoundedRectangle(cornerRadius: 10))
              .overlay(RoundedRectangle(cornerRadius: 10).stroke(theme.border, lineWidth: 1))
          }
          .padding(.horizontal, 16)
          .padding(.top, 14)
          .padding(.bottom, 4)
        }
        ForEach(computed.sections) { section in
          Section {
            ForEach(section.items) { snippet in
              SwipeSelectableRow(
                isSelecting: selecting,
                isSelected: selectedIds.contains(snippet.uuid),
                accent: theme.accent,
                bg: theme.bg,
                hover: theme.hover,
                onActivateSelection: { activateSelection(for: snippet) }
              ) {
                snippetRowContent(snippet)
              }
              .onTapGesture {
                if selecting {
                  activateSelection(for: snippet)
                } else {
                  openAssignPanel(for: snippet)
                }
              }
              Divider().overlay(theme.border).padding(.leading, 36)
            }
          } header: {
            HStack {
              HStack(spacing: DS.Space.sm) {
                Text(section.title.uppercased())
                  .font(DS.Font.section)
                  .tracking(0.6)
                  .foregroundStyle(theme.fgSecondary)
                if let sub = section.subtitle {
                  Text(sub)
                    .font(DS.Font.meta)
                    .foregroundStyle(theme.fgDim)
                }
              }
              Spacer()
              Text("\(section.items.count)")
                .font(DS.Font.chip)
                .foregroundStyle(theme.fgDim)
            }
            .padding(.horizontal, DS.Space.lg)
            .padding(.vertical, DS.Space.md)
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
      .padding(.bottom, 96)
    }
  }

  private var bulkActionBar: some View {
    let inLogbook = model.activeTab == .logbook
    let count = selectedIds.count

    return HStack(spacing: 14) {
      Button {
        exitSelectionMode()
      } label: {
        Image(systemName: "xmark")
          .font(.system(size: 14, weight: .semibold))
          .foregroundStyle(theme.fgSecondary)
          .frame(width: 30, height: 30)
          .background(theme.hover, in: Circle())
      }
      .accessibilityLabel("Cancel selection")

      Text("\(count)")
        .font(.system(size: 13, weight: .semibold))
        .monospacedDigit()
        .foregroundStyle(theme.fg)

      Spacer()

      Button {
        bulkTagSheetPresented = true
      } label: {
        Label("Tag", systemImage: "tag")
          .font(.system(size: 13, weight: .medium))
      }
      .foregroundStyle(theme.fg)
      .disabled(count == 0)

      Menu {
        ForEach(SnippetKind.allCases, id: \.self) { option in
          Button(option.label) {
            model.bulkSetKind(selectedIds, kind: option)
            exitSelectionMode()
          }
        }
      } label: {
        Label("Kind", systemImage: "circle.grid.2x2")
          .font(.system(size: 13, weight: .medium))
          .foregroundStyle(theme.fg)
      }
      .disabled(count == 0)

      if inLogbook {
        Button {
          model.bulkUnarchive(selectedIds)
          exitSelectionMode()
        } label: {
          Label("Restore", systemImage: "arrow.uturn.backward")
            .font(.system(size: 13, weight: .medium))
        }
        .foregroundStyle(theme.accent)
        .disabled(count == 0)

        Button(role: .destructive) {
          model.bulkDelete(selectedIds)
          exitSelectionMode()
        } label: {
          Image(systemName: "trash")
            .font(.system(size: 15, weight: .medium))
            .foregroundStyle(.red)
        }
        .disabled(count == 0)
        .accessibilityLabel("Delete permanently")
      } else {
        Button {
          model.bulkArchive(selectedIds)
          exitSelectionMode()
        } label: {
          Label("Archive", systemImage: "archivebox")
            .font(.system(size: 13, weight: .semibold))
        }
        .foregroundStyle(theme.accent)
        .disabled(count == 0)
      }
    }
    .padding(.horizontal, 16)
    .padding(.vertical, 12)
    .background(theme.surface, in: RoundedRectangle(cornerRadius: 16))
    .overlay(RoundedRectangle(cornerRadius: 16).stroke(theme.border, lineWidth: 1))
    .shadow(color: .black.opacity(0.16), radius: 16, y: 6)
    .padding(.horizontal, 16)
    .padding(.bottom, 18)
  }

  private func snippetRowContent(_ snippet: BrainSnippet) -> some View {
    let isThread = snippet.kind == .thread
    let isResolved = isThread && snippet.status == .resolved

    return HStack(alignment: .top, spacing: 10) {
      if isThread {
        Button {
          if selecting {
            activateSelection(for: snippet)
          } else {
            model.toggleThread(snippet)
          }
        } label: {
          Circle()
            .fill(isResolved ? .clear : theme.accent)
            .overlay(Circle().stroke(isResolved ? theme.fgDim : theme.accent, lineWidth: 1.5))
            .frame(width: 9, height: 9)
            .frame(width: 20, height: 22)
        }
        .accessibilityLabel(isResolved ? "Reopen thread" : "Resolve thread")
      } else if snippet.kind == .decision {
        Image(systemName: "checkmark")
          .font(.system(size: 11, weight: .bold))
          .foregroundStyle(theme.decisionChip.fg)
          .frame(width: 20, height: 22)
          .accessibilityLabel("Decision")
      } else {
        Color.clear.frame(width: 20, height: 1)
      }

      VStack(alignment: .leading, spacing: 6) {
        markdownText(snippet.body)
          .font(DS.Font.body)
          .foregroundStyle(isResolved ? theme.fgDim : theme.fg)
          .tint(theme.accent)
          .frame(maxWidth: .infinity, alignment: .leading)

        HStack(alignment: .center, spacing: 6) {
          let semScore = model.semanticScores[snippet.uuid]
          if semScore != nil || !snippet.tags.isEmpty {
            FlowChips(spacing: 5) {
              if let score = semScore {
                Text("\(Int((score * 100).rounded()))% match")
                  .font(DS.Font.chip)
                  .foregroundStyle(theme.accent)
                  .padding(.horizontal, DS.Space.sm)
                  .padding(.vertical, 3)
                  .background(theme.accent.opacity(0.14), in: Capsule())
              }
              ForEach(snippet.tags) { tag in
                let tone = theme.chipColors(for: tag.type)
                let name = model.entity(for: tag)?.name ?? tag.slug
                Button(name) {
                  if selecting { activateSelection(for: snippet) }
                  else { openAssignPanel(for: snippet) }
                }
                .font(DS.Font.chip)
                .foregroundStyle(tone.fg)
                .padding(.horizontal, DS.Space.sm)
                .padding(.vertical, 3)
                .background(tone.bg, in: Capsule())
              }
            }
          }
          Spacer(minLength: DS.Space.xs)
          Text(shortDate(snippet.createdDate))
            .font(DS.Font.meta)
            .monospacedDigit()
            .foregroundStyle(theme.fgDim)
        }
      }
    }
    .padding(.horizontal, DS.Space.lg)
    .padding(.vertical, DS.Space.md)
    .overlay(alignment: .leading) {
      if model.isLeaving(snippet) {
        Rectangle()
          .fill(theme.fgDim.opacity(0.45))
          .frame(width: 2)
          .padding(.vertical, 6)
      }
    }
    .opacity(model.isLeaving(snippet) ? 0.56 : 1.0)
    .animation(.easeInOut(duration: 0.16), value: model.isLeaving(snippet))
    .contentShape(Rectangle())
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

/// Things 3-inspired subtle horizontal pull-to-the-right gesture that enters
/// multi-selection mode with a vertically centered right-side indicator (zero line-wrap shift).
private struct SwipeSelectableRow<Content: View>: View {
  let isSelecting: Bool
  let isSelected: Bool
  let accent: Color
  let bg: Color
  let hover: Color
  let onActivateSelection: () -> Void
  @ViewBuilder let content: () -> Content

  @State private var dragOffset: CGFloat = 0
  @State private var didTrigger = false
  private let triggerThreshold: CGFloat = 62

  var body: some View {
    ZStack(alignment: .leading) {
      if !isSelecting && dragOffset > 8 {
        let progress = min(dragOffset / triggerThreshold, 1.0)
        Image(systemName: "checkmark.circle.fill")
          .font(.system(size: 20, weight: .medium))
          .foregroundStyle(accent)
          .scaleEffect(0.65 + progress * 0.35)
          .opacity(progress)
          .padding(.leading, 18)
      }

      content()
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(isSelected ? hover : bg)
        .overlay(alignment: .trailing) {
          if isSelecting {
            ZStack {
              Circle()
                .fill(isSelected ? hover : bg)
                .frame(width: 26, height: 26)
              Image(systemName: isSelected ? "checkmark.circle.fill" : "circle")
                .font(.system(size: 20, weight: .medium))
                .foregroundStyle(isSelected ? accent : .secondary.opacity(0.55))
            }
            .padding(.trailing, 15)
            .transition(.scale(scale: 0.8).combined(with: .opacity))
          }
        }
        .offset(x: isSelecting ? 0 : dragOffset)
    }
    .contentShape(Rectangle())
    .simultaneousGesture(
      DragGesture(minimumDistance: 28, coordinateSpace: .local)
        .onChanged { value in
          guard !isSelecting, !didTrigger else { return }
          let dx = value.translation.width
          let dy = value.translation.height
          guard dx > 0, dx > abs(dy) * 2.0 else { return }
          let rubber = min(dx * 0.55, 74)
          dragOffset = rubber
          if rubber >= triggerThreshold {
            didTrigger = true
            onActivateSelection()
            withAnimation(.spring(response: 0.3, dampingFraction: 0.8)) {
              dragOffset = 0
            }
          }
        }
        .onEnded { _ in
          didTrigger = false
          if dragOffset != 0 {
            withAnimation(.spring(response: 0.28, dampingFraction: 0.82)) {
              dragOffset = 0
            }
          }
        }
    )
  }
}

private struct BulkTagSheet: View {
  let model: BrainModel
  let theme: BrainTheme
  let onPick: (BrainEntity) -> Void

  @Environment(\.dismiss) private var dismiss
  @State private var query = ""

  var body: some View {
    NavigationStack {
      VStack(spacing: 0) {
        TextField("Filter labels…", text: $query)
          .textInputAutocapitalization(.never)
          .autocorrectionDisabled()
          .font(.system(size: 15))
          .padding(.horizontal, 16)
          .padding(.vertical, 12)
          .background(theme.surface)

        Divider().overlay(theme.border)

        List(filtered) { entity in
          let tone = theme.chipColors(for: entity.type)
          Button {
            onPick(entity)
            dismiss()
          } label: {
            HStack {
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
          }
          .listRowBackground(theme.surface)
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
      }
      .background(theme.bg)
      .navigationTitle("Add Label")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button("Cancel") { dismiss() }
        }
      }
    }
    .presentationDetents([.medium, .large])
  }

  private var filtered: [BrainEntity] {
    let q = query.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    if q.isEmpty { return model.entities }
    return model.entities.filter { $0.name.lowercased().contains(q) || $0.slug.contains(q) }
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
