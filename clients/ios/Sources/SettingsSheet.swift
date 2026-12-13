import SwiftUI

struct SettingsSheet: View {
  @Bindable var model: BrainModel
  let theme: BrainTheme

  @Environment(\.dismiss) private var dismiss
  @State private var urlInput = ""
  @State private var tokenInput = ""
  @State private var encKeyInput = ""

  var body: some View {
    NavigationStack {
      Form {
        Section("Appearance") {
          Picker("Theme", selection: $model.themeName) {
            Text("System").tag("System")
            ForEach(BrainTheme.presets) { preset in
              Text(preset.name).tag(preset.name)
            }
          }
        }

        Section("Sync") {
          if model.isCloudConfigured, let cfg = model.store.storedConfig {
            HStack {
              VStack(alignment: .leading, spacing: 2) {
                Text(URL(string: cfg.url)?.host ?? cfg.url)
                  .font(.system(size: 14, weight: .medium))
                  .lineLimit(1)
                if let last = model.lastSyncedAt {
                  Text(
                    (cfg.encryptionKey?.isEmpty == false ? "Encrypted · " : "") +
                      "Synced \(last.formatted(date: .abbreviated, time: .shortened))"
                  )
                    .font(.caption)
                    .foregroundStyle(.secondary)
                }
              }
              Spacer()
              Image(systemName: "checkmark.circle.fill")
                .foregroundStyle(.green)
            }

            Button {
              Task { await model.syncNow() }
            } label: {
              HStack {
                Text(model.isSyncing ? "Syncing…" : "Sync Now")
                Spacer()
                if model.isSyncing { ProgressView() }
              }
            }
            .disabled(model.isSyncing)

            Button("Full Resync") {
              Task { await model.syncNow(fullPull: true) }
            }
            .disabled(model.isSyncing)

            Button("Disconnect", role: .destructive) {
              model.disconnectCloud()
            }
          } else {
            TextField("Sync URL", text: $urlInput)
              .textInputAutocapitalization(.never)
              .autocorrectionDisabled()
              .keyboardType(.URL)
            SecureField("Secret token", text: $tokenInput)
              .textInputAutocapitalization(.never)
              .autocorrectionDisabled()
            SecureField("Encryption key (optional)", text: $encKeyInput)
              .textInputAutocapitalization(.never)
              .autocorrectionDisabled()

            Button {
              Task {
                await model.connectCloud(url: urlInput, token: tokenInput, encryptionKey: encKeyInput)
                tokenInput = ""
                encKeyInput = ""
              }
            } label: {
              HStack {
                Text(model.isSyncing ? "Connecting…" : "Connect")
                  .fontWeight(.semibold)
                Spacer()
                if model.isSyncing { ProgressView() }
              }
            }
            .foregroundStyle(theme.accent)
            .disabled(
              model.isSyncing ||
                urlInput.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ||
                tokenInput.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            )
          }

          if let err = model.lastError, err.lowercased() != "cancelled" {
            Text(err)
              .font(.caption)
              .foregroundStyle(.red)
          }
        }
      }
      .navigationTitle("Settings")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .confirmationAction) {
          Button("Done") { dismiss() }
        }
      }
      .onAppear {
        if model.lastError?.lowercased() == "cancelled" {
          model.lastError = nil
        }
        if let cfg = model.store.storedConfig {
          urlInput = cfg.url
        }
      }
    }
  }
}
