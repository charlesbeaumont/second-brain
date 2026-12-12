import AppIntents
import SwiftUI
import UIKit

@Observable
@MainActor
final class QuickCaptureBridge {
  static let shared = QuickCaptureBridge()
  var pendingCaptureText: String?
  var openCaptureTrigger = 0

  func triggerCapture(prefill: String? = nil) {
    pendingCaptureText = prefill
    openCaptureTrigger += 1
  }
}

struct OpenCaptureIntent: AppIntent {
  static let title: LocalizedStringResource = "Capture to Second Brain"
  static let description = IntentDescription("Open Second Brain ready to capture a note or link.")
  static let openAppWhenRun: Bool = true

  @Parameter(title: "Note")
  var text: String?

  @MainActor
  func perform() async throws -> some IntentResult {
    QuickCaptureBridge.shared.triggerCapture(prefill: text)
    return .result()
  }
}

struct SecondBrainShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: OpenCaptureIntent(),
      phrases: [
        "Capture to \(.applicationName)",
        "New note in \(.applicationName)",
      ],
      shortTitle: "New Capture",
      systemImageName: "plus.circle"
    )
  }
}

final class AppDelegate: NSObject, UIApplicationDelegate {
  func application(
    _ application: UIApplication,
    configurationForConnecting connectingSceneSession: UISceneSession,
    options: UIScene.ConnectionOptions
  ) -> UISceneConfiguration {
    if let item = options.shortcutItem,
       item.type == "com.charlesbeaumont.second-brain.capture" {
      Task { @MainActor in
        QuickCaptureBridge.shared.triggerCapture()
      }
    }
    let config = UISceneConfiguration(name: nil, sessionRole: connectingSceneSession.role)
    config.delegateClass = SceneDelegate.self
    return config
  }
}

final class SceneDelegate: NSObject, UIWindowSceneDelegate {
  func windowScene(
    _ windowScene: UIWindowScene,
    performActionFor shortcutItem: UIApplicationShortcutItem,
    completionHandler: @escaping (Bool) -> Void
  ) {
    if shortcutItem.type == "com.charlesbeaumont.second-brain.capture" {
      Task { @MainActor in
        QuickCaptureBridge.shared.triggerCapture()
      }
      completionHandler(true)
    } else {
      completionHandler(false)
    }
  }
}

@main
struct SecondBrainApp: App {
  @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
  @State private var model = BrainModel()

  var body: some Scene {
    WindowGroup {
      BrainHomeView(model: model)
        .onOpenURL { url in
          guard url.scheme == "secondbrain", url.host == "capture" else { return }
          let comps = URLComponents(url: url, resolvingAgainstBaseURL: false)
          let text = comps?.queryItems?.first(where: { $0.name == "text" })?.value
          QuickCaptureBridge.shared.triggerCapture(prefill: text)
        }
    }
  }
}
