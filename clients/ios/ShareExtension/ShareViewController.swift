import UIKit
import UniformTypeIdentifiers

/// Free-Apple-ID Share Extension: extracts shared URLs (with page title when available)
/// or selected text and opens Second Brain straight into a pre-filled CaptureSheet.
final class ShareViewController: UIViewController {
  private var didStart = false

  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    guard !didStart else { return }
    didStart = true
    Task { @MainActor in
      let captured = await extractSharedText()
      if let text = captured, !text.isEmpty {
        openMainApp(with: text)
      }
      extensionContext?.completeRequest(returningItems: nil)
    }
  }

  private func extractSharedText() async -> String? {
    guard let items = extensionContext?.inputItems as? [NSExtensionItem] else { return nil }
    var foundUrl: String?
    var foundTitle: String?
    var foundText: String?

    for item in items {
      if let attrTitle = item.attributedTitle?.string.trimmingCharacters(in: .whitespacesAndNewlines),
         !attrTitle.isEmpty, foundTitle == nil {
        foundTitle = attrTitle
      }
      if let attrText = item.attributedContentText?.string.trimmingCharacters(in: .whitespacesAndNewlines),
         !attrText.isEmpty, foundText == nil {
        foundText = attrText
      }
      for provider in item.attachments ?? [] {
        if foundUrl == nil, provider.hasItemConformingToTypeIdentifier(UTType.url.identifier) {
          if let loaded = try? await provider.loadItem(forTypeIdentifier: UTType.url.identifier) {
            if let url = loaded as? URL {
              foundUrl = url.absoluteString
            } else if let nsUrl = loaded as? NSURL, let abs = nsUrl.absoluteString {
              foundUrl = abs
            } else if let data = loaded as? Data, let str = String(data: data, encoding: .utf8) {
              foundUrl = str.trimmingCharacters(in: .whitespacesAndNewlines)
            } else if let str = loaded as? String {
              foundUrl = str.trimmingCharacters(in: .whitespacesAndNewlines)
            }
          }
        }
        if foundText == nil, provider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) {
          if let loaded = try? await provider.loadItem(forTypeIdentifier: UTType.plainText.identifier) {
            let raw: String? = if let str = loaded as? String {
              str
            } else if let data = loaded as? Data {
              String(data: data, encoding: .utf8)
            } else {
              nil
            }
            if let trimmed = raw?.trimmingCharacters(in: .whitespacesAndNewlines), !trimmed.isEmpty {
              foundText = trimmed
            }
          }
        }
      }
    }

    if let url = foundUrl {
      let label = foundTitle ?? (foundText != nil && foundText != url ? foundText : nil)
      if let label, !label.isEmpty, !label.contains(url) {
        return "[\(label)](\(url))"
      }
      return url
    }
    return foundText
  }

  @MainActor
  private func openMainApp(with text: String) {
    var comps = URLComponents()
    comps.scheme = "secondbrain"
    comps.host = "capture"
    comps.queryItems = [URLQueryItem(name: "text", value: text)]
    guard let deepLink = comps.url else { return }

    // Walk responder chain to invoke UIApplication.open without needing App Groups
    var responder: UIResponder? = self
    while let current = responder {
      if let app = current as? UIApplication {
        app.open(deepLink, options: [:], completionHandler: nil)
        return
      }
      responder = current.next
    }
  }
}
